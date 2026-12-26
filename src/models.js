// Model calls for bots. The engine makes them, so every entry gets the same models and the same budget.
import { createHash } from 'node:crypto';

/** Per bot, per game. Output includes the model's thinking. `usd` is dollars per million input and output tokens. */
export const BUDGET = {
  opus: { calls: 1, model: 'claude-opus-5-6', maxInputBytes: 24_000, maxOutputTokens: 4000, usd: [4, 20] },
  sonnet: { calls: 3, model: 'claude-sonnet-5-6', maxInputBytes: 12_000, maxOutputTokens: 2000, usd: [2, 10] },
  jev: { calls: 5, model: 'jev-latest', maxInputBytes: 12_000, maxOutputTokens: 0, usd: [0.042, 0] },
};
const BYTES_PER_TOKEN = 3; // rough, for estimates only
const WAIT_MS = 90_000;    // a slower answer counts as no answer
export const MAX_COST_PER_GAME = 2 * Object.values(BUDGET).reduce((s, b) => s + b.calls * (b.maxInputBytes / BYTES_PER_TOKEN * b.usd[0] + b.maxOutputTokens * b.usd[1]) / 1e6, 0);
export const costOf = calls => calls.reduce((s, c) => s + (c.tokens[0] * BUDGET[c.kind].usd[0] + c.tokens[1] * BUDGET[c.kind].usd[1]) / 1e6, 0);

const sha = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
/** An error that is nobody's fault in the match: the game must be played again, not scored. */
const outage = message => Object.assign(new Error(message), { fatal: true });

/** One bot's model calls for one match. With a tape of earlier answers, it replays them instead of calling. */
export class ModelDesk {
  constructor({ provider = null, tape = null } = {}) { this.provider = provider; this.tape = tape; this.log = []; }
  left(kind) {
    if (!Object.hasOwn(BUDGET, kind)) throw new Error(`no model called ${kind}`);
    return this.provider || this.tape ? BUDGET[kind].calls - this.log.filter(c => c.kind === kind).length : 0;
  }
  /** Resolves to text (opus, sonnet), { index, confidence } (jev), or null when there is no answer. */
  async ask({ kind, prompt, system = '', options = null }) {
    const left = this.left(kind);
    if (typeof prompt !== 'string' || !prompt || typeof system !== 'string') throw new Error('the prompt must be text');
    if (kind === 'jev' && !(Array.isArray(options) && options.length >= 2 && options.length <= 255 && options.every(o => typeof o === 'string' && o))) throw new Error('ask_jev needs a list of 2 to 255 options, each some text');
    const request = { kind, prompt, system, options }, size = Buffer.byteLength(prompt + system + (options ?? []).join(''));
    if (size > BUDGET[kind].maxInputBytes) throw new Error(`that is ${size} bytes; ${kind} takes up to ${BUDGET[kind].maxInputBytes}`);
    if (left <= 0) return null;
    const id = sha(JSON.stringify(request)), entry = { kind, id, turn: this.turn ?? 0, answer: null, tokens: [0, 0] };
    const slot = this.log.push(entry) - 1; // counted before the wait, so a call can't be spent twice
    if (this.tape) {
      const was = this.tape[slot];
      if (was?.kind !== kind || was.id !== id) throw outage('the replay asked a model something different');
      Object.assign(entry, was);
    } else Object.assign(entry, await this.provider(request));
    return entry.answer;
  }
}

/** Calls the real services. Resolves to { answer, tokens }, or throws an outage. */
export async function liveProvider({ anthropic, fetchJev = fetch, jevKey = process.env.TYPESAFE_API_KEY } = {}) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = anthropic ?? new Anthropic();
  if (!jevKey) throw new Error('Set TYPESAFE_API_KEY so bots can call Jev');
  async function claude({ kind, prompt, system }) {
    const { model, maxOutputTokens } = BUDGET[kind];
    let r;
    try {
      r = await client.messages.create({ model, max_tokens: maxOutputTokens, ...(system && { system }), output_config: { effort: 'low' }, messages: [{ role: 'user', content: prompt }] }, { signal: AbortSignal.timeout(WAIT_MS) });
    } catch (err) {
      if (err instanceof Anthropic.APIUserAbortError || err instanceof Anthropic.APIConnectionTimeoutError) return { answer: null, tokens: [0, 0] };
      if (err instanceof Anthropic.APIError) throw outage(`${kind}: ${err.message}`);
      throw err;
    }
    const text = r.stop_reason === 'refusal' ? '' : r.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
    return { answer: text || null, tokens: [r.usage.input_tokens, r.usage.output_tokens] };
  }
  async function jev({ prompt, options }) {
    for (let attempt = 1; ; attempt++) {
      let res;
      try {
        res = await fetchJev('https://api.typesafe.ai/v1/systemone', { method: 'POST', signal: AbortSignal.timeout(10_000),
          headers: { Authorization: `Bearer ${jevKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: BUDGET.jev.model, state: prompt, questions: { pick: { type: 'choice', instructions: 'Pick the best option.', criteria: Object.fromEntries(options.map((o, i) => [`o${i}`, o])) } } }) });
      } catch (err) { if (attempt < 3) continue; throw outage(`jev: ${err.message}`); }
      if (!res.ok) {
        if (attempt < 3 && (res.status === 429 || res.status >= 500)) { await new Promise(ok => setTimeout(ok, 500 * attempt)); continue; }
        throw outage(`jev: HTTP ${res.status}`);
      }
      const data = await res.json(), picked = data.answers?.pick, index = Number(String(picked?.choice).slice(1));
      const ok = Number.isInteger(index) && index >= 0 && index < options.length;
      return { answer: ok ? { index, confidence: picked.probabilities?.[picked.choice] ?? picked.confidence ?? null } : null,
        tokens: [data.usage?.input_tokens ?? Math.ceil(Buffer.byteLength(prompt + options.join('')) / BYTES_PER_TOKEN), 0] };
    }
  }
  return request => request.kind === 'jev' ? jev(request) : claude(request);
}
