// Needs Docker. These bots skip python/sandbox.py on purpose, to test the container on its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { containerCommand, prepareContainers } from '../src/container.js';
import { pythonBot } from '../src/python-bot.js';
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
test('a bot plays the same match in a container and outside it', options, async () => {
  const clean = r => r.log.filter(l => !l.startsWith('|t:|'));
  const inside = await play('bots/StarterStan.py'), outside = await play('bots/StarterStan.py', { container: false });
  assert.equal(inside.stats[0].errors, 0, inside.stats[0].lastError);
  assert.deepEqual(clean(inside), clean(outside));
});
test('a bot that eats memory loses its own choices, not the match', options, async () => {
  const r = await play(file('Greedy', 'class Greedy:\n    def move(player, g):\n        if g.turn == 2:\n            x = [0] * 10\n            while True: x = x + x\n        return g.legal_actions[0]\n'));
  assert.ok(r.stats[0].errors >= 1); assert.ok(r.stats[0].decisions > r.stats[0].errors + 1, JSON.stringify(r.stats[0]));
  assert.ok(r.stats[0].clockUsed > 0.2 && r.stats[0].clockUsed < 25, `the crash used ${r.stats[0].clockUsed} s of the clock`);
});
test('no containers are left behind, even by a stuck bot', options, async () => {
  const r = await play(file('Stuck', 'class Stuck:\n    def move(player, g):\n        while g.turn == 1:\n            try:\n                while True: pass\n            except: pass\n        return g.legal_actions[0]\n'), { clock: 0.5 });
  assert.ok(r.stats[0].timeouts >= 1); assert.equal(r.stats[0].timeouts, r.stats[0].errors);
  for (let i = 0; i < 40 && running(); i++) await new Promise(ok => setTimeout(ok, 250));
  assert.equal(running(), 0);
});
