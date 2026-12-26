import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { BUDGET, MAX_COST_PER_GAME, ModelDesk, liveProvider } from '../src/models.js';
import { playMatch } from '../src/engine.js';
import { pythonBot } from '../src/python-bot.js';
import { TEAMS, team } from '../src/sets.js';
import random from '../bots/random.js';

const dir = mkdtempSync(join(tmpdir(), 'cup-models-'));
const bot = async (name, body, options) => { const p = join(dir, `${name}.py`); writeFileSync(p, `import pokemoncup as cup\nclass ${name}:\n    notes = []\n    def move(player, g):\n${body.split('\n').map(l => `        ${l}`).join('\n')}\n`); return pythonBot(p, options); };
const play = (b, models, extra = {}) => playMatch({ seed: '3,3,3,3', teams: [team(TEAMS.Kanto), team(TEAMS.Power)], bots: [b, random], models: [models], ...extra });
const fake = (delay = 0) => async r => { if (delay) await new Promise(ok => setTimeout(ok, delay)); return { answer: r.kind === 'jev' ? { index: r.options.length - 1, confidence: 0.7 } : `${r.kind}:${r.prompt}`, tokens: [10, 5] }; };
const clean = r => r.log.filter(l => !l.startsWith('|t:|')).join('\n');

test('a bot gets exactly 1 Opus, 3 Sonnet and 5 Jev calls, then None', async () => {
  const desk = new ModelDesk({ provider: fake() });
  const b = await bot('Counts', `if g.phase == "teampreview":
    assert (cup.calls_left("opus"), cup.calls_left("sonnet"), cup.calls_left("jev")) == (1, 3, 5)
    assert [cup.ask_opus("a"), cup.ask_opus("b")] == ["opus:a", None]
    assert [cup.ask_sonnet(str(i)) for i in range(4)] == ["sonnet:0", "sonnet:1", "sonnet:2", None]
    assert [cup.ask_jev("q", ["x", "y"]) for i in range(6)] == [(1, 0.7)] * 5 + [None]
    assert cup.calls_left("jev") == 0
return g.legal_actions[0]`);
  const r = await play(b, desk);
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
  assert.equal(desk.log.length, 9);
});
test('with models off, every call returns None', async () => {
  const r = await play(await bot('Off', 'assert cup.ask_opus("a") is None and cup.ask_jev("a", ["x", "y"]) is None and cup.calls_left("opus") == 0\nreturn g.legal_actions[0]'));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
test('waiting for a model does not use the time limit, but thinking does', async () => {
  const waits = await play(await bot('Waits', 'if g.phase == "teampreview": Waits.notes.append(cup.ask_opus("a"))\nassert Waits.notes == ["opus:a"]\nreturn g.legal_actions[0]', { limit: 0.3 }), new ModelDesk({ provider: fake(3000) }));
  assert.deepEqual([waits.stats[0].errors, waits.stats[0].timeouts], [0, 0], waits.stats[0].lastError);
  const thinks = await play(await bot('Thinks', 'if g.phase == "teampreview":\n    cup.ask_opus("a")\n    while True: pass\nreturn g.legal_actions[0]', { limit: 0.3 }), new ModelDesk({ provider: fake() }));
  assert.equal(thinks.stats[0].timeouts, 1);
});
test('saved answers replay the match exactly, with no new calls', async () => {
  const b = await bot('Replays', 'pick = cup.ask_jev(str(g.turn), [str(a) for a in g.legal_actions]) if len(g.legal_actions) > 1 else None\nreturn g.legal_actions[pick[0]] if pick else g.legal_actions[0]');
  const desk = new ModelDesk({ provider: fake() }), first = await play(b, desk, { keepLog: true });
  const tape = JSON.parse(JSON.stringify(desk.log));
  assert.equal(clean(await play(b, new ModelDesk({ tape }), { keepLog: true })), clean(first));
  tape[0].id = 'different';
  await assert.rejects(play(b, new ModelDesk({ tape })), /something different/);
});
test('an outage abandons the match instead of blaming the bot', async () => {
  const down = new ModelDesk({ provider: async () => { throw Object.assign(new Error('opus: 529'), { fatal: true }); } });
  await assert.rejects(play(await bot('Outage', 'cup.ask_opus("a")\nreturn g.legal_actions[0]'), down), /529/);
});
test('oversized or malformed questions are refused without using a call', async () => {
  const desk = new ModelDesk({ provider: fake() });
  await assert.rejects(desk.ask({ kind: 'opus', prompt: 'é'.repeat(12_001) }), /takes up to 24000/);
  await assert.rejects(desk.ask({ kind: 'jev', prompt: 'a', options: ['one'] }), /2 to 255/);
  await assert.rejects(desk.ask({ kind: 'fable', prompt: 'a' }), /no model/);
  assert.equal(desk.log.length, 0);
});
test('Claude requests carry the caps, and refusals and errors are told apart', async () => {
  const sent = [];
  let next = { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: ' surf ' }], usage: { input_tokens: 9, output_tokens: 4 } };
  const anthropic = { messages: { create: async body => { sent.push(body); if (next instanceof Error) throw next; return next; } } };
  const ask = await liveProvider({ anthropic, jevKey: 'k' });
  assert.deepEqual(await ask({ kind: 'opus', prompt: 'p', system: 's' }), { answer: 'surf', tokens: [9, 4] });
  assert.deepEqual(sent[0], { model: 'claude-opus-5-6', max_tokens: 4000, system: 's', output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'p' }] });
  next = { ...next, stop_reason: 'refusal' };
  assert.equal((await ask({ kind: 'sonnet', prompt: 'p', system: '' })).answer, null);
  next = new Anthropic.APIConnectionTimeoutError();
  assert.equal((await ask({ kind: 'sonnet', prompt: 'p', system: '' })).answer, null);
  next = Anthropic.APIError.generate(529, { error: { message: 'overloaded' } }, 'overloaded', new Headers());
  await assert.rejects(ask({ kind: 'sonnet', prompt: 'p', system: '' }), err => err.fatal === true);
});
test('Jev answers are parsed, and retried when the service is busy', async () => {
  let n = 0;
  const fetchJev = async (_url, init) => { n++; assert.deepEqual(Object.keys(JSON.parse(init.body).questions.pick.criteria), ['o0', 'o1']);
    return n === 1 ? { ok: false, status: 429 } : { ok: true, json: async () => ({ answers: { pick: { choice: 'o1', probabilities: { o1: 0.8 } } }, usage: { input_tokens: 7 } }) }; };
  const ask = await liveProvider({ anthropic: {}, jevKey: 'k', fetchJev });
  assert.deepEqual(await ask({ kind: 'jev', prompt: 'p', options: ['a', 'b'] }), { answer: { index: 1, confidence: 0.8 }, tokens: [7, 0] });
  assert.equal(n, 2);
});
test('the budget is what the rules say', () => {
  assert.deepEqual(Object.values(BUDGET).map(b => b.calls), [1, 3, 5]);
  assert.ok(MAX_COST_PER_GAME > 0.35 && MAX_COST_PER_GAME < 0.45, String(MAX_COST_PER_GAME));
});
