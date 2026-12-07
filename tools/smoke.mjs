#!/usr/bin/env node
// Smoke run: intent + app state → spec against a local Ollama model.
// Usage: node tools/smoke.mjs [model]
// Results land in evals/results/<date>-<model>.json.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { validate } from './validate.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const MODEL = process.argv[2] ?? process.env.OLLAMA_MODEL ?? 'qwen3.5:0.8b';
const ENDPOINT = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434/api/generate';
const schema = JSON.parse(readFileSync(join(ROOT, 'schema/widget-spec.v0.json'), 'utf8'));
const pilot = JSON.parse(readFileSync(join(ROOT, 'evals/intents.json'), 'utf8')).pilot;
const fewshot = JSON.parse(readFileSync(join(ROOT, 'evals/fewshot.json'), 'utf8')).examples;
const EXAMPLES = fewshot
  .map((example) => `Intent: "${example.intent}"\n${JSON.stringify(example.spec)}`)
  .join('\n\n');

const SYSTEM = `You are a widget compiler. Given an intent and app state, output one widget spec as JSON.
Rules:
- 1 to 3 blocks, never more.
- title max 24 characters.
- State is authoritative: use its numbers exactly. Never compute, round or change them.
- If State has progress_value, include a ring block with exactly that value and label.
- If State has metric_value, include a metric block with exactly value, unit and label.
- If State is empty, use text blocks only; do not add metric or ring.
- "iconRow" may only use these SF Symbols: drop.fill, flame.fill, checkmark.circle.fill, calendar, clock.fill, timer, cup.and.saucer.fill, chart.bar.fill, target, sparkles, bolt.fill, heart.fill.
- Never add buttons, taps or actions: the spec has no interactive primitive.
- Keep every line short: it must fit a small widget.
Examples:
${EXAMPLES}`;

const ICONS = new Set([
  'drop.fill',
  'flame.fill',
  'checkmark.circle.fill',
  'calendar',
  'clock.fill',
  'timer',
  'cup.and.saucer.fill',
  'chart.bar.fill',
  'target',
  'sparkles',
  'bolt.fill',
  'heart.fill',
]);

function resolveState(item) {
  const state = { ...(item.state ?? {}) };
  if (state.days_until_friday) {
    state.metric_value = String((5 - new Date().getDay() + 7) % 7);
    delete state.days_until_friday;
  }
  return state;
}

function audit(spec, state) {
  const blocks = Array.isArray(spec?.blocks) ? spec.blocks : [];
  const primitives = blocks.map((block) => block?.type);
  const icons = blocks.flatMap((block) => (block?.type === 'iconRow' && Array.isArray(block.icons) ? block.icons : []));

  let values_ok = null;
  if (state.progress_value !== undefined) {
    const ring = blocks.find((block) => block?.type === 'progress');
    values_ok = Boolean(ring) && ring.value === state.progress_value && ring.label === state.label;
  } else if (state.metric_value !== undefined) {
    const metric = blocks.find((block) => block?.type === 'metric');
    values_ok =
      Boolean(metric) &&
      metric.value === state.metric_value &&
      metric.unit === state.unit &&
      metric.label === state.label;
  }

  return {
    primitives,
    icon_violations: icons.filter((icon) => !ICONS.has(icon)),
    values_ok,
  };
}

async function compile(intent, state) {
  const started = Date.now();
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(120_000),
    body: JSON.stringify({
      model: MODEL,
      stream: false,
      format: schema,
      think: false,
      system: SYSTEM,
      prompt: `Intent: "${intent}"\nWidget family: systemSmall\nState: ${JSON.stringify(state)}`,
      options: { temperature: 0.2, top_p: 0.9, num_predict: 400 },
    }),
  });
  const latency_ms = Date.now() - started;
  if (!response.ok) {
    return { latency_ms, error: `HTTP ${response.status}: ${await response.text()}` };
  }
  const body = await response.json();
  let spec;
  try {
    spec = JSON.parse(body.response);
  } catch {
    return { latency_ms, error: 'response is not JSON', raw: body.response };
  }
  const { errors, warnings } = validate(spec);
  return { latency_ms, valid: errors.length === 0, errors, warnings, spec, ...audit(spec, state) };
}

const runs = [];
for (const item of pilot) {
  const state = resolveState(item);
  const result = await compile(item.intent, state);
  runs.push({ ...item, state, ...result });
  const status = result.error
    ? `ERROR ${result.error}`
    : result.valid
      ? `valid [${(result.primitives ?? []).join('+')}]`
      : `invalid: ${result.errors.join('; ')}`;
  const icons = result.icon_violations?.length ? `  icons: ${result.icon_violations.join(', ')}` : '';
  const values = result.values_ok === null ? '  values: n/a' : `  values: ${result.values_ok ? 'ok' : 'MISMATCH'}`;
  console.log(`${item.id.padEnd(9)} ${String(result.latency_ms).padStart(6)}ms  ${status}${values}${icons}`);
}

const summary = {
  date: new Date().toISOString(),
  model: MODEL,
  host: `${process.platform} ${process.arch}`,
  runs,
  valid: runs.filter((r) => r.valid).length,
  values_ok: runs.filter((r) => r.values_ok === true).length,
  values_checked: runs.filter((r) => r.values_ok !== null).length,
  total: runs.length,
};

mkdirSync(join(ROOT, 'evals/results'), { recursive: true });
const slug = MODEL.replace(/[^A-Za-z0-9._-]+/g, '-');
const out = join(ROOT, 'evals/results', `${summary.date.slice(0, 10)}-${slug}.json`);
writeFileSync(out, `${JSON.stringify(summary, null, 2)}\n`);
console.log(
  `\n${summary.valid}/${summary.total} valid, ${summary.values_ok}/${summary.values_checked} values exact → ${out}`,
);
