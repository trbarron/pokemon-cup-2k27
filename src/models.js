// Model calls for bots. The engine makes them, so every entry gets the same models and the same budget.
// Everything goes through OpenRouter: one key covers all the companies.
import { createHash } from 'node:crypto';

/** Per bot, per game. Output includes the model's thinking. `usd` is dollars per million input and output tokens. */
export const BUDGET = {
  large: { calls: 1, maxInputBytes: 24_000, maxOutputTokens: 4000, models: {
    anthropic: { id: 'anthropic/claude-sonnet-5.6', label: 'Claude Sonnet', usd: [2, 10] },
    openai: { id: 'openai/gpt-6.2-sol', label: 'GPT Sol', usd: [2, 10] },
    google: { id: 'google/gemini-helium', label: 'Gemini Helium', usd: [1.5, 7.5] },
  } },
  small: { calls: 3, maxInputBytes: 12_000, maxOutputTokens: 2000, models: {
    anthropic: { id: 'anthropic/claude-haiku-5.5', label: 'Claude Haiku', usd: [0.1, 0.5] },
    openai: { id: 'openai/gpt-6-luna', label: 'GPT Luna', usd: [0.1, 0.5] },
    google: { id: 'google/gemini-2.5-flash-lite', label: 'Gemini Flash-Lite', usd: [0.1, 0.4] },
  } },
  jev: { calls: 5, maxInputBytes: 12_000, maxOutputTokens: 0, models: { typesafe: { id: 'typesafe/jev-1.13', label: 'Jev', usd: [0.042, 0] } } },
};
export const labelOf = call => BUDGET[call.kind].models[call.company].label;
const BYTES_PER_TOKEN = 3; // rough, for estimates only
const API = 'https://openrouter.ai/api';
const priceOf = (b, usd) => (b.maxInputBytes / BYTES_PER_TOKEN * usd[0] + b.maxOutputTokens * usd[1]) / 1e6;
export const MAX_COST_PER_GAME = 2 * Object.values(BUDGET).reduce((s, b) => s + b.calls * Math.max(...Object.values(b.models).map(m => priceOf(b, m.usd))), 0);
export const costOf = calls => calls.reduce((s, c) => s + c.usd, 0);

const sha = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
/** An error that is nobody's fault in the match: the game must be played again, not scored. */
const outage = message => Object.assign(new Error(message), { fatal: true });

/** One bot's model calls for one match. With a tape of earlier answers, it replays them
 *  instead of calling. With a provider too, it calls again when the tape ends. */
export class ModelDesk {
  constructor({ provider = null, tape = null } = {}) { this.provider = provider; this.tape = tape; this.log = []; this.answered = 0; }
  /** The calls that got an answer. One still in flight when a match is abandoned is not lost. */
  get saved() { return this.log.slice(0, this.answered).map(c => ({ ...c })); }
  left(kind = null) {
    if (kind === null) return Object.fromEntries(Object.keys(BUDGET).map(k => [k, this.left(k)]));
    if (!Object.hasOwn(BUDGET, kind)) throw new Error(`no model size called ${kind}. Use large, small or jev`);
    return this.provider || this.tape ? BUDGET[kind].calls - this.log.filter(c => c.kind === kind).length : 0;
  }
  /** Resolves to text (large, small), { index, confidence } (jev), or null when there is no answer. */
  async ask({ kind, prompt, system = '', options = null, company = kind === 'jev' ? 'typesafe' : 'anthropic' }) {
    const left = this.left(kind);
    if (!Object.hasOwn(BUDGET[kind].models, company)) throw new Error(`no company called ${company}. Use ${Object.keys(BUDGET[kind].models).join(', ')}`);
    if (typeof prompt !== 'string' || !prompt || typeof system !== 'string') throw new Error('the prompt must be text');
    if (kind === 'jev' && !(Array.isArray(options) && options.length >= 2 && options.length <= 255 && options.every(o => typeof o === 'string' && o))) throw new Error('ask_jev needs a list of 2 to 255 options, each some text');
    const request = { kind, company, prompt: prompt.toWellFormed(), system: system.toWellFormed(), options: options?.map(o => o.toWellFormed()) ?? null };
    const size = Buffer.byteLength(prompt + system + (options ?? []).join(''));
    if (size > BUDGET[kind].maxInputBytes) throw new Error(`that is ${size} bytes; ${kind} takes up to ${BUDGET[kind].maxInputBytes}`);
    if (left <= 0) return null;
    const id = sha(JSON.stringify(request)), entry = { kind, company, id, turn: this.turn ?? 0, answer: null, tokens: [0, 0], usd: 0 };
    const slot = this.log.push(entry) - 1; // counted before the wait, so a call can't be spent twice
    if (this.tape && (slot < this.tape.length || !this.provider)) {
      const was = this.tape[slot];
      if (was?.kind !== kind || was.id !== id) throw outage('the replay asked a model something different');
      Object.assign(entry, was);
    } else Object.assign(entry, await this.provider(request));
    this.answered++;
    return entry.answer;
  }
}

/** Deterministic stand-in for local testing with --mock-models. Enforces budgets and byte limits via ModelDesk. */
export function mockProvider() {
  return async request => {
    const tokens = [Math.ceil(Buffer.byteLength(request.prompt + request.system + (request.options ?? []).join('')) / BYTES_PER_TOKEN), request.kind === 'jev' ? 0 : 16];
    if (request.kind === 'jev') return { answer: { index: 0, confidence: 0.75 }, tokens, usd: 0 };
    return { answer: `mock ${request.kind} response (${request.company})`, tokens, usd: 0 };
  };
}

/**
 * Calls the real models. Resolves to { answer, tokens, usd }, with `why` when there is no answer.
 * What a bot can cause, such as a refusal or a blocked prompt, costs it the call. Anything else that
 * fails is an outage, so a bot can't stop the cup and an outage can't cost a bot the game.
 */
export function liveProvider({ fetcher = fetch, key = process.env.OPENROUTER_API_KEY, pause = 1000 } = {}) {
  if (!key) throw new Error('Set OPENROUTER_API_KEY so bots can call models');
  const none = (why, usage = {}) => ({ answer: null, why, ...spent(usage) });
  const spent = u => ({ tokens: [u.prompt_tokens ?? u.input_tokens ?? 0, u.completion_tokens ?? u.output_tokens ?? 0], usd: u.cost ?? 0 });
  /** Resolves to the response body, or { none: why } when the bot's request got no answer. */
  async function post(path, body, waitMs) {
    for (let attempt = 1; ; attempt++) {
      let status = 0, data = null, why;
      try {
        const res = await fetcher(API + path, { method: 'POST', signal: AbortSignal.timeout(waitMs), body: JSON.stringify(body),
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Pokemon Cup' } });
        status = res.status;
        data = await res.json();
        const error = data.error ?? data.choices?.[0]?.error; // a 200 can carry an error too
        if (res.ok && !error) return data;
        if (error) { status = Number(error.code) || status; why = error.message; }
      } catch (err) {
        if (err.name === 'TimeoutError') return { none: 'too slow' };
        why = err.message;
      }
      const blocked = status === 403 && !data?.error?.metadata?.limit_source; // a filter, not a spending limit
      if (blocked || [400, 413, 422].includes(status)) return { none: `refused (${status})` };
      if ([401, 402, 403, 404].includes(status) || attempt === 4) throw outage(`${body.model}: ${status || ''} ${why ?? 'no answer'}`);
      await new Promise(ok => setTimeout(ok, pause * 2 ** (attempt - 1)));
    }
  }
  async function chat({ kind, company, prompt, system }) {
    const r = await post('/v1/chat/completions', { model: BUDGET[kind].models[company].id, max_tokens: BUDGET[kind].maxOutputTokens, reasoning: { effort: 'low', exclude: true },
      messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }] }, 90_000);
    if (r.none) return none(r.none);
    const choice = r.choices?.[0], text = choice?.finish_reason === 'content_filter' ? '' : (choice?.message?.content ?? '').trim();
    return text ? { answer: text, ...spent(r.usage ?? {}) } : none(choice?.finish_reason ?? 'empty', r.usage);
  }
  async function jev({ prompt, options }) {
    const r = await post('/alpha/decisions', { model: BUDGET.jev.models.typesafe.id, state: prompt,
      questions: { pick: { type: 'choice', instructions: 'Pick the best option.', criteria: Object.fromEntries(options.map((o, i) => [`o${i}`, o])) } } }, 15_000);
    if (r.none) return none(r.none);
    const pick = r.answers?.pick, index = /^o\d+$/.test(pick?.choice) ? Number(pick.choice.slice(1)) : -1;
    if (index < 0 || index >= options.length) return none(pick?.type ?? 'empty', r.usage);
    return { answer: { index, confidence: pick.probabilities?.[pick.choice] ?? pick.confidence ?? null }, ...spent(r.usage ?? {}) };
  }
  return request => request.kind === 'jev' ? jev(request) : chat(request);
}

/** Makes sure that the key works and every model is still sold at the expected price. Costs nothing. */
export async function checkModels({ fetcher = fetch, key = process.env.OPENROUTER_API_KEY, spend = 0 } = {}) {
  if (!key) throw new Error('Set OPENROUTER_API_KEY so bots can call models');
  const get = async path => { const res = await fetcher(API + path, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) }); if (!res.ok) throw new Error(res.status === 401 ? 'OpenRouter does not accept OPENROUTER_API_KEY' : `OpenRouter answered ${res.status}`); return (await res.json()).data; };
  const { limit_remaining: room = null } = await get('/v1/key');
  if (room !== null && room < spend) throw new Error(`This cup can cost $${spend.toFixed(2)}, and the OpenRouter key can spend only $${room.toFixed(2)}`);
  const sold = new Map((await get('/v1/models')).map(m => [m.id, m])), problems = [];
  for (const b of [BUDGET.large, BUDGET.small]) for (const { id, usd } of Object.values(b.models)) {
    const m = sold.get(id), now = m && [m.pricing.prompt, m.pricing.completion].map(p => Number(p) * 1e6);
    if (!m) problems.push(`${id} is not available any more`);
    else if (now.some((p, i) => p > usd[i] * 1.001)) problems.push(`${id} now costs $${now[0]} in and $${now[1]} out for each million tokens`);
  }
  if (problems.length) throw new Error(problems.join('\n'));
}
