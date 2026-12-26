"""Verification loop for the match loop and the organizer. Adapted from the Camel Up Cup's verify/run.py.

  npm run verify                     everything (about a minute)
  python3 verify/run.py --fast       skip the seeded bugs
  python3 verify/run.py --matches 300 --cups 200 --seed 42

  1. Model checking: every reachable state of small matches and cups.
  2. Trace validation: TLC replays real matches and cup runs, full of failing
     bots, dying workers and organizer crashes, against the specs.
  3. Seeded bugs, in the specs and in copies of the real code. Each must be
     caught, which shows the checks have teeth.

Exits 0 only if every check passes and every seeded bug is caught.
"""
import argparse
import concurrent.futures as futures
import hashlib
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TLA = os.path.join(HERE, "tla")
JAR = os.path.join(HERE, ".tools", "tla2tools.jar")
JAR_URL = "https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar"
JAR_SHA256 = "936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88"

MODEL_CHECKS = [("Match", "MC_Match"), ("Match", "MC_MatchEnds"), ("Cup", "MC_Cup"), ("Cup", "MC_CupEnds")]
TRACES = {"Match": ("trace-match.js", "MatchData.tla", "TraceMatch"), "Cup": ("trace-cup.js", "CupData.tla", "TraceCup")}

# (name, spec, exact text, replacement, the check that must catch it)
SPEC_BUGS = [
    ("commit_after_one_choice", "Match", "Ready   == \\A s \\in needs : got[s] # \"none\"", "Ready   == \\E s \\in needs : got[s] # \"none\"", "MC_Match"),
    ("no_turn_limit", "Match", "Playing == phase # \"over\" /\\ turn <= MaxTurns", "Playing == phase # \"over\"", "MC_Match"),
    ("loser_wins", "Match", "IF alive[0] = 0 THEN 1 ELSE 0", "IF alive[0] = 0 THEN 0 ELSE 1", "MC_Match"),
    ("double_knockout_not_a_tie", "Match", "THEN Tie ELSE IF alive[0] = 0", "THEN 0 ELSE IF alive[0] = 0", "MC_Match"),
    ("endless_baton_pass", "Match", "/\\ passes' = passes + Cardinality(Pass) /\\ UNCHANGED turn", "/\\ passes' = passes /\\ UNCHANGED turn", "MC_MatchEnds"),
    ("game_given_out_twice", "Cup", "Games \\ (done \\cup Running)", "Games \\ done", "MC_Cup"),
    ("forgets_results_on_restart", "Cup", "/\\ done' = OnDisk", "/\\ done' = {}", "MC_Cup"),
    ("half_line_left_in_file", "Cup", "/\\ up' = TRUE /\\ torn' = FALSE", "/\\ up' = TRUE /\\ torn' = torn", "MC_Cup"),
    ("publishes_early", "Cup", "/\\ up /\\ ~published /\\ done = Games", "/\\ up /\\ ~published", "MC_Cup"),
    ("never_restarts_after_halt", "Cup", "/\\ up' = FALSE /\\ Blank /\\ act' = \"stop\"", "/\\ FALSE /\\ up' = FALSE /\\ Blank /\\ act' = \"stop\"", "MC_CupEnds"),
    ("same_side_always_first", "Cup", "IF g[3] % 2 = 0 THEN g[1] ELSE g[2]", "g[1]", "MC_Cup"),
]
# (name, spec whose traces must catch it, file, exact text, replacement)
CODE_BUGS = [
    ("illegal_choice_accepted", "Match", "src/engine.js", "if (!failed && !view.legal[index]) { failed = true;", "if (!failed && !view.legal[index]) {"),
    ("crash_not_noticed", "Match", "src/engine.js", "failed = true; stats[me].errors++;", "stats[me].errors++;"),
    ("turn_limit_off_by_one", "Match", "src/engine.js", "battle.turn <= maxTurns)", "battle.turn < maxTurns)"),
    ("limit_favours_loser", "Match", "src/engine.js", "left[0] > left[1] ? 0 : 1", "left[0] > left[1] ? 1 : 0"),
    ("winner_swapped", "Match", "src/engine.js", "SIDES.indexOf(battle.winner)", "1 - SIDES.indexOf(battle.winner)"),
    ("half_line_kept", "Cup", "src/organizer.js", "if (end < raw.length) {", "if (false) {"),
    ("results_ignored_on_restart", "Cup", "src/organizer.js", "new Set(ledger.records.keys())", "new Set()"),
    ("running_game_given_out_again", "Cup", "src/organizer.js", "!done.has(g.id) && !jobs.some(j => j?.id === g.id)", "!done.has(g.id)"),
    ("lost_game_skipped", "Cup", "src/organizer.js", "        jobs[w] = null;\n        tries.set(", "        jobs[w] = null; done.add(game.id);\n        tries.set("),
    ("counted_but_not_saved", "Cup", "src/organizer.js", "      ledger.append(record);", "      if (game.sides[0]) ledger.append(record);"),
    ("never_gives_up", "Cup", "src/organizer.js", ">= MAX_TRIES) halted", ">= 1e9) halted"),
    ("publishes_partial_cup", "Cup", "src/organizer.js", "if (!table.complete) throw", "if (false) throw"),
    ("sides_not_alternated", "Cup", "src/organizer.js", "k % 2 ? [b, a] : [a, b]", "[a, b]"),
]


def find_java():
    candidates = [os.environ.get("JAVA"),
                  os.path.join(os.environ.get("JAVA_HOME", "/nonexistent"), "bin", "java"),
                  "/opt/homebrew/opt/openjdk/bin/java", "/usr/local/opt/openjdk/bin/java",
                  shutil.which("java")]
    for c in candidates:
        if c and os.path.exists(c) and subprocess.run([c, "-version"], capture_output=True).returncode == 0:
            return c
    sys.exit("No working Java runtime. Install one (macOS: brew install openjdk) or set JAVA=/path/to/java.")


def ensure_jar():
    if not os.path.exists(JAR):
        os.makedirs(os.path.dirname(JAR), exist_ok=True)
        print("downloading", JAR_URL)
        urllib.request.urlretrieve(JAR_URL, JAR)
    digest = hashlib.sha256(open(JAR, "rb").read()).hexdigest()
    if digest != JAR_SHA256:
        sys.exit(f"{JAR} sha256 {digest} != pinned {JAR_SHA256}; delete it to re-download.")


def distinct_states(out):
    # The final summary reads "N distinct states found, M states left"; progress lines differ.
    m = re.findall(r"([\d,]+) distinct states found, ", out)
    return int(m[-1].replace(",", "")) if m else None


class Loop:
    def __init__(self, args):
        self.args, self.java, self.results = args, find_java(), []
        self.scratch = tempfile.mkdtemp(prefix="cup-verify-")

    def tlc(self, spec_dir, module, cfg):
        meta = tempfile.mkdtemp(dir=self.scratch)
        # TLC unpacks its library modules into the temporary folder, so parallel runs must not share one.
        out = subprocess.run([self.java, "-XX:+UseSerialGC", "-Xmx1g", f"-Djava.io.tmpdir={meta}", "-cp", JAR, "tlc2.TLC", "-workers", "1", "-config", cfg + ".cfg",
                              "-metadir", meta, module + ".tla"], cwd=spec_dir, capture_output=True, text=True).stdout
        if "Model checking completed. No error has been found." in out:
            return "pass", f"{distinct_states(out)} states", out
        if "Parsing or semantic analysis failed" in out or "Could not find or load main class" in out:
            return "error", "TLC could not run the spec: " + " ".join(re.findall(r"^\*\*\*.*|^Could not.*|.*[Ee]rror.*", out, re.M))[:300], out
        # Only a real violation counts as a catch. Anything else is a broken check.
        found = re.search(r"[Ii]nvariant (\w+) is violated|The invariant of (\w+) is equal to FALSE|Action property (\w+) is violated|Temporal properties were violated|Deadlock reached", out)
        if found:
            name = next((g for g in found.groups() if g), None)
            return "fail", f"{name} violated" if name else found.group(0), out
        errors = [l for l in out.splitlines() if l.startswith("Error")]
        return "error", errors[0] if errors else out.strip().splitlines()[-1], out

    def spec_copy(self, spec=None, old="", new=""):
        d = os.path.join(tempfile.mkdtemp(dir=self.scratch), "tla")
        shutil.copytree(TLA, d)
        if spec:
            path = os.path.join(d, spec + ".tla")
            text = open(path).read()
            if text.count(old) != 1:
                raise LookupError(f"seeded bug no longer matches {spec}.tla")
            open(path, "w").write(text.replace(old, new))
        return d

    def record_traces(self, spec, root, d, count):
        """Runs the real code and writes its trace into d. Returns (recorded states or None, summary)."""
        script, data, _ = TRACES[spec]
        try:
            gen = subprocess.run(["node", os.path.join(HERE, script), root, str(count), str(self.args.seed)], capture_output=True, text=True, timeout=40)
        except subprocess.TimeoutExpired:
            return None, "the code never finished"
        if gen.returncode:
            lines = [l for l in gen.stderr.splitlines() if "Error" in l]
            return None, "the code crashed: " + (lines[0] if lines else gen.stderr.strip()[-200:])
        open(os.path.join(d, data), "w").write(gen.stdout)
        return int(re.search(r"(\d+) states", gen.stderr).group(1)), gen.stderr.strip()

    def replay(self, spec, d, states):
        got, detail, out = self.tlc(d, *[TRACES[spec][2]] * 2)
        if got == "pass" and distinct_states(out) != states:
            return "fail", f"only {distinct_states(out)} of {states} recorded states were checked", out
        return got, detail, out

    def note(self, name, ok, detail, out=""):
        self.results.append(ok)
        print(f"[{'ok ' if ok else 'BAD'}] {name:<42} {detail}", flush=True)
        if not ok and self.args.verbose:
            print(out)

    def model(self, spec, cfg):
        got, detail, out = self.tlc(self.spec_copy(), spec, cfg)
        self.note(f"model:{cfg}", got == "pass", detail, out)

    def trace(self, spec):
        d = self.spec_copy()
        states, summary = self.record_traces(spec, ROOT, d, self.count(spec))
        if states is None:
            return self.note(f"trace:{spec}", False, summary)
        got, detail, out = self.replay(spec, d, states)
        self.note(f"trace:{spec}", got == "pass", f"{summary}; {detail}", out)

    def count(self, spec):
        return self.args.matches if spec == "Match" else self.args.cups

    def spec_bug(self, name, spec, old, new, check):
        d = self.spec_copy(spec, old, new)
        if check == "trace":
            states, _ = self.record_traces(spec, ROOT, d, 40)
            got, detail, out = self.replay(spec, d, states)
        else:
            got, detail, out = self.tlc(d, spec, check)
        self.note(f"spec bug:{name}", got == "fail", f"caught by {check}: {detail}" if got == "fail" else f"NOT CAUGHT ({got}): {detail}", out)

    def code_bug(self, name, spec, path, old, new):
        root = tempfile.mkdtemp(dir=self.scratch)
        for part in ("src", "bots", "data", "python"):
            shutil.copytree(os.path.join(ROOT, part), os.path.join(root, part))
        for part in ("package.json", "package-lock.json"):
            shutil.copy(os.path.join(ROOT, part), root)
        os.symlink(os.path.join(ROOT, "node_modules"), os.path.join(root, "node_modules"))
        text = open(os.path.join(root, path)).read()
        if text.count(old) != 1:
            raise LookupError(f"seeded bug {name} no longer matches {path}")
        open(os.path.join(root, path), "w").write(text.replace(old, new))
        d = self.spec_copy()
        states, summary = self.record_traces(spec, root, d, 40)
        got, detail, out = ("fail", summary, "") if states is None else self.replay(spec, d, states)
        self.note(f"code bug:{name}", got == "fail", f"caught: {detail}" if got == "fail" else f"NOT CAUGHT ({got}): {detail}", out)

    def stage(self, title, jobs):  # each job uses about one core
        print(f"== {title}")
        with futures.ThreadPoolExecutor(self.args.jobs) as pool:
            for job in futures.as_completed([pool.submit(f, *a) for f, *a in jobs]):
                try:
                    job.result()
                except LookupError as e:  # the code moved on: update the seeded bug
                    self.note("stale check", False, str(e))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--matches", type=int, default=90)
    ap.add_argument("--cups", type=int, default=60)
    ap.add_argument("--seed", type=int, default=random.randrange(10**4))
    ap.add_argument("--jobs", type=int, default=max(1, min(4, (os.cpu_count() or 2) - 1)))
    ap.add_argument("--fast", action="store_true", help="skip the seeded bugs")
    ap.add_argument("-v", "--verbose", action="store_true", help="print TLC output for failures")
    args = ap.parse_args()
    ensure_jar()
    loop = Loop(args)
    try:
        loop.stage("1. model checking, and 2. real runs replayed against the specs (seed %d)" % args.seed,
                   [(loop.model, *m) for m in MODEL_CHECKS] + [(loop.trace, s) for s in TRACES])
        if not args.fast:
            loop.stage("3. seeded bugs, which must all be caught", [(loop.spec_bug, *b) for b in SPEC_BUGS] + [(loop.code_bug, *b) for b in CODE_BUGS])
    finally:
        shutil.rmtree(loop.scratch, ignore_errors=True)
    print(f"\n{sum(loop.results)}/{len(loop.results)} as expected (seed {args.seed})")
    sys.exit(0 if all(loop.results) else 1)


if __name__ == "__main__":
    main()
