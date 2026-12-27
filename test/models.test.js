import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BUDGET, MAX_COST_PER_GAME, ModelDesk, checkModels, labelOf, liveProvider } from '../src/models.js';
import { playMatch } from '../src/engine.js';
import { pythonBot } from '../src/python-bot.js';
import { TEAMS, team } from '../src/sets.js';
import random from '../bots/random.js';

const dir = mkdtempSync(join(tmpdir(), 'cup-models-'));
const bot = async (name, body, options) => { const p = join(dir, `${name}.py`); writeFileSync(p, `import pokemoncup as cup\nclass ${name}:\n    notes = []\n    def pick(player, g): return ${name}.move(player, g)\n    def move(player, g):\n${body.split('\n').map(l => `        ${l}`).join('\n')}\n`); return pythonBot(p, options); };
const play = (b, models, extra = {}) => playMatch({ seed: '3,3,3,3', teams: [team(TEAMS.Kanto), team(TEAMS.Power)], bots: [b, random], models: [models], ...extra });
const fake = (delay = 0) => async r => { if (delay) await new Promise(ok => setTimeout(ok, delay)); return { answer: r.kind === 'jev' ? { index: r.options.length - 1, confidence: 0.7 } : `${r.kind}:${r.prompt}`, tokens: [10, 5], usd: 0.001 }; };
const clean = r => r.log.filter(l => !l.startsWith('|t:|')).join('\n');

test('a bot gets exactly 1 large, 3 small and 5 Jev calls, then None', async () => {
  const desk = new ModelDesk({ provider: fake() });
  const b = await bot('Counts', `if g.phase == "teampreview":
    assert cup.calls_left() == {"large": 1, "small": 3, "jev": 5}
    assert (cup.calls_left("large"), cup.calls_left("small"), cup.calls_left("jev")) == (1, 3, 5)
    assert [cup.ask_large("a", company="openai"), cup.ask_large("b")] == ["large:a", None]
    assert [cup.ask_small(str(i), company=c) for i, c in enumerate(["google", "openai", "anthropic", "google"])] == ["small:0", "small:1", "small:2", None]
    assert [cup.ask_jev("q", ["x", "y"]) for i in range(6)] == [(1, 0.7)] * 5 + [None]
    assert cup.calls_left() == {"large": 0, "small": 0, "jev": 0}
return g.legal_actions[0]`);
  const r = await play(b, desk);
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
  assert.deepEqual(desk.log.map(labelOf), ['GPT Sol', 'Gemini Flash-Lite', 'GPT Luna', 'Claude Haiku', ...Array(5).fill('Jev')]);
});
test('with models off, every call returns None', async () => {
  const r = await play(await bot('Off', 'assert cup.ask_large("a") is None and cup.ask_jev("a", ["x", "y"]) is None and cup.calls_left("large") == 0\nreturn g.legal_actions[0]'));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
test('waiting for a model does not use the clock, but thinking does', async () => {
  const waits = await play(await bot('Waits', 'if g.phase == "teampreview": Waits.notes.append(cup.ask_large("a"))\nassert Waits.notes == ["large:a"]\nreturn g.legal_actions[0]', { clock: 1 }), new ModelDesk({ provider: fake(3000) }));
  assert.deepEqual([waits.stats[0].errors, waits.stats[0].timeouts], [0, 0], waits.stats[0].lastError);
  const thinks = await play(await bot('Thinks', 'if g.phase == "teampreview":\n    cup.ask_large("a")\n    while True: pass\nreturn g.legal_actions[0]', { clock: 1 }), new ModelDesk({ provider: fake() }));
  assert.equal(thinks.stats[0].timeouts, thinks.stats[0].errors); assert.ok(thinks.stats[0].timeouts > 1);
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
  const down = new ModelDesk({ provider: async () => { throw Object.assign(new Error('large: 529'), { fatal: true }); } });
  await assert.rejects(play(await bot('Outage', 'cup.ask_large("a")\nreturn g.legal_actions[0]'), down), /529/);
});
test('oversized or malformed questions are refused without using a call', async () => {
  const desk = new ModelDesk({ provider: fake() });
  await assert.rejects(desk.ask({ kind: 'large', prompt: 'é'.repeat(12_001) }), /takes up to 24000/);
  await assert.rejects(desk.ask({ kind: 'jev', prompt: 'a', options: ['one'] }), /2 to 255/);
  await assert.rejects(desk.ask({ kind: 'huge', prompt: 'a' }), /no model size/);
  await assert.rejects(desk.ask({ kind: 'small', prompt: 'a', company: 'typesafe' }), /no company/);
  await assert.rejects(desk.ask({ kind: 'small', prompt: 'a', company: 'toString' }), /no company/);
  assert.equal(desk.log.length, 0);
});
const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });
const live = (...replies) => { const sent = []; let i = 0;
  const ask = liveProvider({ key: 'k', pause: 1, fetcher: async (url, init) => { sent.push({ url, ...JSON.parse(init.body) }); const r = replies[Math.min(i++, replies.length - 1)]; if (r instanceof Error) throw r; return r; } });
  return { sent, ask: extra => ask({ kind: 'small', company: 'openai', prompt: 'p', system: '', options: null, ...extra }) }; };
const text = (content, finish_reason = 'stop') => answer(200, { choices: [{ finish_reason, message: { content } }], usage: { prompt_tokens: 9, completion_tokens: 4, cost: 0.002 } });

test('each company and size goes to its own model, with the same caps', async () => {
  for (const kind of ['large', 'small']) for (const company of ['anthropic', 'openai', 'google']) {
    const { ask, sent } = live(text(' surf '));
    assert.deepEqual(await ask({ kind, company, system: 's' }), { answer: 'surf', tokens: [9, 4], usd: 0.002 });
    assert.equal(sent[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.ok(sent[0].model.startsWith(`${company}/`)); assert.equal(sent[0].max_tokens, kind === 'large' ? 4000 : 2000);
    assert.deepEqual(sent[0].messages, [{ role: 'system', content: 's' }, { role: 'user', content: 'p' }]);
  }
});
test('what a bot can cause costs it the call, and never stops the cup', async () => {
  const timeout = Object.assign(new Error('slow'), { name: 'TimeoutError' });
  for (const reply of [text('', 'length'), text('half an ans', 'content_filter'), answer(403, { error: { code: 403, message: 'flagged', metadata: { reasons: ['x'] } } }), answer(400, { error: { code: 400, message: 'bad' } }), timeout]) {
    const { ask, sent } = live(reply), r = await ask();
    assert.equal(r.answer, null); assert.ok(r.why); assert.equal(sent.length, 1);
  }
});
test('outages are retried, then the game is abandoned', async () => {
  const busy = answer(429, { error: { code: 429, message: 'busy' } });
  const ok = live(busy, answer(200, { error: { code: 502, message: 'upstream' } }), new Error('socket'), text('yes'));
  assert.equal((await ok.ask()).answer, 'yes'); assert.equal(ok.sent.length, 4);
  const down = live(busy); await assert.rejects(down.ask(), e => e.fatal && /busy/.test(e.message)); assert.equal(down.sent.length, 4);
  // No money or a bad key can't be fixed by trying again.
  for (const reply of [answer(402, { error: { code: 402, message: 'credits' } }), answer(401, { error: { code: 401, message: 'key' } }), answer(403, { error: { code: 403, message: 'limit', metadata: { limit_source: 'openrouter_key_limit' } } })]) {
    const { ask, sent } = live(reply); await assert.rejects(ask(), e => e.fatal === true); assert.equal(sent.length, 1);
  }
});
test('Jev answers are parsed, and odd ones count as no answer', async () => {
  const jev = pick => answer(200, { answers: { pick }, usage: { input_tokens: 7, output_tokens: 1, cost: 0.00001 } }), extra = { kind: 'jev', company: 'typesafe', options: ['a', 'b'] };
  const good = live(jev({ type: 'choice', choice: 'o1', confidence: 0.7, probabilities: { o0: 0.2, o1: 0.8 } }));
  assert.deepEqual(await good.ask(extra), { answer: { index: 1, confidence: 0.8 }, tokens: [7, 1], usd: 0.00001 });
  assert.equal(good.sent[0].url, 'https://openrouter.ai/api/alpha/decisions'); assert.deepEqual(good.sent[0].questions.pick.criteria, { o0: 'a', o1: 'b' });
  for (const pick of [{ type: 'refusal' }, { type: 'choice', choice: 'o9' }, { type: 'choice', choice: 'x' }, undefined]) assert.equal((await live(jev(pick)).ask(extra)).answer, null);
});
test('a cup does not start with a bad key, too little credit, or a model that changed', async () => {
  const models = Object.values(BUDGET).flatMap(b => Object.values(b.models)).map(m => ({ id: m.id, pricing: { prompt: String(m.usd[0] / 1e6), completion: String(m.usd[1] / 1e6) } }));
  const check = ({ room = null, list = models, status = 200, spend = 5 } = {}) => checkModels({ key: 'k', spend, fetcher: async url => url.endsWith('/key') ? answer(status, { data: { limit_remaining: room } }) : answer(200, { data: list }) });
  await check(); await check({ room: 5 });
  await assert.rejects(check({ status: 401 }), /does not accept/); await assert.rejects(check({ room: 4 }), /can spend only \$4/);
  await assert.rejects(check({ list: models.slice(1) }), /not available/);
  await assert.rejects(check({ list: models.map((m, i) => i ? m : { ...m, pricing: { prompt: '0.000009', completion: '0.00001' } }) }), /now costs \$9/);
});
test('the budget is what the rules say, and sizes cost about the same from every company', () => {
  assert.deepEqual(Object.values(BUDGET).map(b => b.calls), [1, 3, 5]);
  assert.ok(MAX_COST_PER_GAME > 0.12 && MAX_COST_PER_GAME < 0.125, String(MAX_COST_PER_GAME));
  for (const b of Object.values(BUDGET)) { const out = Object.values(b.models).map(m => m.usd[1]); assert.ok(Math.min(...out) >= 0.75 * Math.max(...out)); }
});
