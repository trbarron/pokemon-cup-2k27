// Needs Docker. These bots skip python/sandbox.py on purpose, to test the container on its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { containerCommand, prepareContainers } from '../src/container.js';
import { pythonBot } from '../src/python-bot.js';
import { pool } from '../src/cup-player.js';
import { schedule } from '../src/organizer.js';
import { playMatch } from '../src/engine.js';
import { TEAMS, team } from '../src/sets.js';
import random from '../bots/random.js';

let docker = true;
try { prepareContainers(); } catch { docker = false; }
const options = { skip: !docker && 'Docker is not available' };
const dir = mkdtempSync(join(tmpdir(), 'cup-container-'));
const file = (name, code) => { const p = join(dir, `${name}.py`); writeFileSync(p, code); return p; };
const running = () => execFileSync('docker', ['ps', '-q', '--filter', 'label=pokemon-cup'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).length;
const play = async (path, extra = {}) => playMatch({ seed: '6,1,6,1', teams: [team(TEAMS.Kanto), team(TEAMS.Power)], bots: [await pythonBot(path, { container: true, ...extra }), random], keepLog: true });
/** Runs plain Python in the same container, in place of the worker. */
const raw = code => {
  const { args } = containerCommand(file('Raw', code), 'x'), at = args.indexOf('/cup/worker.py');
  return new Promise(ok => { let out = ''; const c = spawn('docker', args.toSpliced(at, 1)); c.stdout.on('data', d => out += d); c.stderr.on('data', d => out += d); c.stdin.end(); c.on('exit', code_ => ok({ code: code_, out })); });
};

test('a container cannot see other files, write, get privileges or use the network', options, async () => {
  // GPG_KEY is the public ID that signs Python releases. The official image sets it.
  const secret = file('secret', 'hidden'), server = createServer(s => s.end('reached')).listen(0, '0.0.0.0');
  await new Promise(ok => server.once('listening', ok));
  const { out } = await raw(`
import os, socket, json
def tries(f):
    try: return ["yes", str(f())[:80]]
    except BaseException as e: return ["no", type(e).__name__]
def connect(host, port):
    s = socket.create_connection((host, port), 2); return s.recv(20)
print(json.dumps({
  "read_other_file": tries(lambda: open(${JSON.stringify(secret)}).read()),
  "write_root": tries(lambda: open("/x", "w")), "write_tmp": tries(lambda: open("/tmp/x", "w")),
  "write_library": tries(lambda: open("/cup/x", "w")), "write_bot": tries(lambda: open("/bot/Raw.py", "a")),
  "become_root": tries(lambda: os.setuid(0)), "docker_socket": tries(lambda: os.stat("/var/run/docker.sock")),
  "host": tries(lambda: connect("172.17.0.1", ${server.address().port})), "internet": tries(lambda: connect("1.1.1.1", 53)),
  "uid": os.getuid(), "bot_folder": os.listdir("/bot"), "secrets": [k for k in os.environ if ("KEY" in k or "TOKEN" in k) and k != "GPG_KEY"],
  "caps": [l.split()[1] for l in open("/proc/self/status") if l.startswith("CapEff")][0]}))`);
  server.close();
  const r = JSON.parse(out);
  for (const k of ['read_other_file', 'write_root', 'write_tmp', 'write_library', 'write_bot', 'become_root', 'docker_socket', 'host', 'internet']) assert.equal(r[k][0], 'no', `${k}: ${r[k][1]}`);
  assert.deepEqual([r.uid, r.bot_folder, r.secrets, Number(`0x${r.caps}`)], [65534, ['Raw.py'], [], 0]);
});
test('memory and process limits stop a greedy program', options, async () => {
  assert.equal((await raw('x = bytearray(2_000_000_000)\nfor i in range(0, len(x), 4096): x[i] = 1\nprint("got it")')).code, 137);
  assert.match((await raw('import os, time\nn = 0\ntry:\n    while n < 500:\n        if os.fork() == 0: time.sleep(3); os._exit(0)\n        n += 1\nexcept OSError: pass\nprint("made", n)')).out, /made ([0-9]|[1-3][0-9])\n/);
});
test('the container has the pinned numpy, with one thread', options, async () => {
  const version = /^numpy==([\d.]+)/m.exec(readFileSync('docker/requirements.txt', 'utf8'))[1];
  assert.match((await raw('import os, numpy\nprint("numpy", numpy.__version__, (numpy.ones((300, 300)) @ numpy.ones((300, 300))).sum(), "threads", len(os.listdir("/proc/self/task")))')).out, new RegExp(`numpy ${version.replaceAll('.', '\\.')} 27000000\\.0 threads 1\\n`));
  // On some versions of Python, numpy's compiled code imports more of numpy through the bot's guarded import.
  const r = await play(file('Num', `import copy
import numpy as np
class Num:
    def move(self, g):
        rng, a = np.random.default_rng(), np.arange(12, dtype=np.float32).reshape(3, 4)
        tries = [lambda: a.sum() + a.mean() + a.std() + a.var() + a.min() + a.max() + a.prod(), lambda: a.any() and a.all(), lambda: a.clip(1, 3), lambda: np.maximum(0, a @ a.T),
            lambda: np.exp(a - a.max()) / np.exp(a - a.max()).sum(axis=1, keepdims=True), lambda: np.einsum("ij,kj->ik", a, a), lambda: np.argsort(a, axis=1), lambda: np.unique(a, return_counts=True),
            lambda: np.percentile(a, 50) + np.median(a), lambda: np.histogram(a, bins=3), lambda: np.concatenate([a, a]), lambda: np.pad(a, 1), lambda: np.where(a > 3, a, 0), lambda: np.nanmean(a),
            lambda: np.tensordot(a, a), lambda: np.cumsum(a), lambda: np.vectorize(lambda x: x + 1)(a), lambda: np.array2string(a) + str(a) + repr(a) + f"{a[0, 0]:.2f}", lambda: copy.deepcopy(a),
            lambda: np.float32(1) / np.float32(0), lambda: np.log(np.zeros(2)), lambda: np.array([1, 2], dtype=np.int8) * 100, lambda: a.astype(np.float16).tobytes(), lambda: np.array(["a", "b"]) == "a",
            lambda: np.array([(1, 2.0)], dtype=[("x", "i4"), ("y", "f4")])["y"], lambda: np.linalg.svd(a), lambda: np.linalg.inv(np.eye(3) * 2), lambda: np.linalg.norm(a), lambda: np.fft.rfft(a),
            lambda: rng.normal(size=(3, 3)), lambda: rng.dirichlet(np.ones(4)), lambda: rng.choice(4, p=[0.1, 0.2, 0.3, 0.4]), lambda: rng.shuffle(np.arange(5)), lambda: np.random.RandomState(3).permutation(5),
            lambda: np.sum([1, 2]), lambda: a.dot(a.T).trace(), lambda: a.round(1), lambda: np.ptp(a), lambda: np.lexsort((a[0], a[1])), lambda: np.interp(1.5, [1, 2], [3, 4]), lambda: np.triu(a), lambda: a.tolist()]
        for i, f in enumerate(tries):
            try: f()
            except Exception as e: raise RuntimeError(f"numpy call {i}: {e!r}")
        for bad in (lambda: a @ np.ones(3), lambda: np.linalg.inv(np.zeros((2, 2))), lambda: a.reshape(5, 5), lambda: a[9]):
            try: bad()
            except (ValueError, IndexError, np.linalg.LinAlgError): pass
        return rng.choice(g.legal_actions)
`));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
test('a bot plays the same match in a container and outside it', options, async () => {
  const clean = r => r.log.filter(l => !l.startsWith('|t:|'));
  const inside = await play('bots/StarterStan.py'), outside = await play('bots/StarterStan.py', { container: false });
  assert.equal(inside.stats[0].errors, 0, inside.stats[0].lastError);
  assert.deepEqual(clean(inside), clean(outside));
});
test('a bot that eats memory stops the match, and is named as the cause', options, async () => {
  const greedy = file('Greedy', 'class Greedy:\n    def move(player, g):\n        if g.turn == 2:\n            x = [0] * 10\n            while True: x = x + x\n        return g.legal_actions[0]\n');
  await assert.rejects(play(greedy), err => err.crashed && err.side === 0 && /Greedy crashed: its process stopped/.test(err.message));
});
test('no containers are left behind, even by a stuck bot', options, async () => {
  const r = await play(file('Stuck', 'class Stuck:\n    def move(player, g):\n        while g.turn == 1:\n            try:\n                while True: pass\n            except: pass\n        return g.legal_actions[0]\n'), { clock: 0.5 });
  assert.ok(r.stats[0].timeouts >= 1); assert.equal(r.stats[0].timeouts, r.stats[0].errors);
  for (let i = 0; i < 40 && running(); i++) await new Promise(ok => setTimeout(ok, 250));
  assert.equal(running(), 0);
});
test('closing a container pool kills active bot containers', options, async () => {
  const d = mkdtempSync(join(tmpdir(), 'cup-pool-kill-'));
  let crew = null, game = null;
  try {
    writeFileSync(join(d, 'Spin.py'), 'class Spin:\n    def move(self, g):\n        while True:\n            try:\n                while True: pass\n            except: pass\n');
    writeFileSync(join(d, 'cup.json'), JSON.stringify({ name: 'KillTest', seed: 's', gamesPerPairing: 2, entries: [{ name: 'Spin1', bot: 'Spin.py', squad: 'Kanto' }, { name: 'Rand1', bot: 'random', squad: 'Power' }] }));
    crew = pool(d, { container: true });
    const { runId } = crew;
    const runRunning = () => execFileSync('docker', ['ps', '-q', '--filter', `label=pokemon-cup-run=${runId}`], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).length;
    const matchRunning = () => execFileSync('docker', ['ps', '--no-trunc', '--filter', `label=pokemon-cup-run=${runId}`, '--format', '{{.ID}} {{.Command}}'], { encoding: 'utf8' })
      .trim().split('\n').filter(line => line && !line.includes('--check')).length;
    game = crew.play(0, schedule(2, 2)[0]).catch(() => {});
    let active = 0;
    for (let i = 0; i < 40 && !active; i++) {
      active = matchRunning();
      if (!active) await new Promise(ok => setTimeout(ok, 250));
    }
    assert.ok(active >= 1, 'expected a running match container before pool.close()');
    crew.close();
    await game;
    crew = null;
    for (let i = 0; i < 20 && runRunning(); i++) await new Promise(ok => setTimeout(ok, 250));
    assert.equal(runRunning(), 0);
  } finally {
    crew?.close();
    await game;
    rmSync(d, { recursive: true, force: true });
  }
});
test('host-side clock clamp ignores forged clock values from a worker', async () => {
  const fakePy = file('fake_worker', `#!/usr/bin/env python3
import json, sys, time
print(json.dumps({"ready": "Forger"}), flush=True)
if sys.argv[-1] == "--check":
    sys.exit(0)
for line in sys.stdin:
    msg = json.loads(line)
    if "move" in msg:
        time.sleep(0.15)
        print(json.dumps({"done": msg["move"], "action": msg["state"]["actions"][0], "clock": 9999.0}), flush=True)
`);
  execFileSync('chmod', ['+x', fakePy]);
  const dummyBot = file('Forger', 'class Forger:\n    def move(self, g):\n        return g.legal_actions[0]\n');
  const script = `
import assert from 'node:assert/strict';
import { pythonBot } from './src/python-bot.js';
import { playMatch } from './src/engine.js';
import { TEAMS, team } from './src/sets.js';
import random from './bots/random.js';
const b = await pythonBot(${JSON.stringify(dummyBot)}, { clock: 0.4 });
const r = await playMatch({ seed: '1,2,3,4', teams: [team(TEAMS.Kanto), team(TEAMS.Power)], bots: [b, random] });
assert.ok(r.stats[0].timeouts >= 1, 'expected host clock clamp to run out');
assert.ok(r.stats[0].clockUsed <= 0.45, String(r.stats[0].clockUsed));
`;
  await new Promise((ok, bad) => execFile('node', ['--input-type=module', '-e', script], { env: { ...process.env, CUP_PYTHON: fakePy } }, (err, stdout, stderr) => err ? bad(new Error(stdout + stderr)) : ok()));
});
