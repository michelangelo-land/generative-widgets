#!/usr/bin/env node
// Smoke run: intent → spec against a local Ollama model, validated by the spec.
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

const SYSTEM = `You are a widget compiler. Given an intent, output one widget spec as JSON.
Rules:
- 1 to 3 blocks, never more.
- title max 24 characters.
- If the intent has a number, amount, countdown or progress, use "metric" or "ring" with that value. Do not replace numbers with prose.
- "iconRow" may only use these SF Symbols: drop.fill, flame.fill, checkmark.circle.fill, calendar, clock.fill, timer, cup.and.saucer.fill, chart.bar.fill, target, sparkles, bolt.fill, heart.fill.
- Never add buttons, taps or actions: the spec has no interactive primitive.
- Never invent personal numbers or dates; use only numbers present in the intent.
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

function audit(spec) {
  const blocks = Array.isArray(spec?.blocks) ? spec.blocks : [];
  const primitives = blocks.map((block) => block?.type);
  const icons = blocks.flatMap((block) => (block?.type === 'iconRow' && Array.isArray(block.icons) ? block.icons : []));
  return {
    primitives,
    icon_violations: icons.filter((icon) => !ICONS.has(icon)),
  };
}

async function compile(intent) {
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
      prompt: `Intent: "${intent}"\nWidget family: systemSmall`,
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
  return { latency_ms, valid: errors.length === 0, errors, warnings, spec, ...audit(spec) };
}

const runs = [];
for (const item of pilot) {
  const result = await compile(item.intent);
  runs.push({ ...item, ...result });
  const status = result.error
    ? `ERROR ${result.error}`
    : result.valid
      ? `valid [${(result.primitives ?? []).join('+')}]`
      : `invalid: ${result.errors.join('; ')}`;
  const icons = result.icon_violations?.length ? `  icons: ${result.icon_violations.join(', ')}` : '';
  console.log(`${item.id.padEnd(9)} ${String(result.latency_ms).padStart(6)}ms  ${status}${icons}`);
}

const summary = {
  date: new Date().toISOString(),
  model: MODEL,
  host: `${process.platform} ${process.arch}`,
  runs,
  valid: runs.filter((r) => r.valid).length,
  total: runs.length,
};

mkdirSync(join(ROOT, 'evals/results'), { recursive: true });
const slug = MODEL.replace(/[^A-Za-z0-9._-]+/g, '-');
const out = join(ROOT, 'evals/results', `${summary.date.slice(0, 10)}-${slug}.json`);
writeFileSync(out, `${JSON.stringify(summary, null, 2)}\n`);
console.log(`\n${summary.valid}/${summary.total} valid → ${out}`);
