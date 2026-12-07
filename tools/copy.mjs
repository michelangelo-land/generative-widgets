#!/usr/bin/env node
// Copy-only run: the app builds the spec skeleton (primitive + values);
// the model writes the title and one line. The assembled spec is validated.
// Usage: node tools/copy.mjs [model]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { validate } from './validate.mjs';
import { buildSkeleton, fillSkeleton } from './skeleton.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const MODEL = process.argv[2] ?? process.env.OLLAMA_MODEL ?? 'qwen3.5:0.8b';
const ENDPOINT = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434/api/generate';
const pilot = JSON.parse(readFileSync(join(ROOT, 'evals/intents.json'), 'utf8')).pilot;

const COPY_SCHEMA = {
  type: 'object',
  required: ['title', 'line'],
  additionalProperties: false,
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 24 },
    line: { type: 'string', minLength: 1, maxLength: 28 },
  },
};

const SYSTEM = `You write copy for a tiny iOS widget. Given an intent and state, output JSON with "title" and "line".
Rules:
- title max 24 characters, line max 28 characters.
- Do not use numbers that are not in State.
- No emoji, no exclamation marks, no call to action, no "tap".
- English, plain and concrete.`;

function resolveState(item) {
  const state = { ...(item.state ?? {}) };
  if (state.days_until_friday) {
    state.metric_value = String((5 - new Date().getDay() + 7) % 7);
    delete state.days_until_friday;
  }
  return state;
}

const BANNED = [/ring value/i, /\bstate\b/i, /\bapp\b/i, /current day/i, /showing/i, /\btap\b/i];
const STOPWORDS = new Set([
  'and',
  'or',
  'so',
  'but',
  'the',
  'a',
  'an',
  'to',
  'of',
  'in',
  'on',
  'at',
  'for',
  'with',
  'that',
  'this',
  'your',
  'you',
]);

function quality(copy) {
  const issues = [];
  for (const [field, max] of [
    ['title', 24],
    ['line', 28],
  ]) {
    const value = copy?.[field];
    if (typeof value !== 'string' || value.trim() === '') {
      issues.push(`${field} empty`);
      continue;
    }
    if (value.length > max) issues.push(`${field} too long`);
    if (value !== value.trim()) issues.push(`${field} has edge spaces`);
  }
  const line = copy?.line ?? '';
  if (typeof line === 'string' && line.length >= 28) issues.push('line at limit');
  if (typeof line === 'string' && line.length >= 26) {
    const lastWord = line.trim().split(/\s+/).pop()?.toLowerCase();
    if (STOPWORDS.has(lastWord)) issues.push('line looks truncated');
  }
  const text = `${copy?.title ?? ''} ${copy?.line ?? ''}`;
  if (BANNED.some((pattern) => pattern.test(text))) issues.push('meta language');
  return issues;
}

function fallbackCopy(item, state) {
  if (item.id === 'water' || item.id === 'progress') {
    return { title: 'Water', line: `${state.label} glasses today` };
  }
  if (item.id === 'streak') {
    return { title: 'Streak', line: `${state.metric_value} days in a row` };
  }
  if (item.id === 'friday') {
    return { title: 'Friday', line: `${state.metric_value} days to go` };
  }
  return { title: 'Today', line: 'One small idea to start' };
}

async function writeCopy(intent, state) {
  const started = Date.now();
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(120_000),
    body: JSON.stringify({
      model: MODEL,
      stream: false,
      format: COPY_SCHEMA,
      think: false,
      system: SYSTEM,
      prompt: `Intent: "${intent}"\nState: ${JSON.stringify(state)}`,
      options: { temperature: 0.2, top_p: 0.9, num_predict: 200 },
    }),
  });
  const latency_ms = Date.now() - started;
  if (!response.ok) return { latency_ms, error: `HTTP ${response.status}` };
  const body = await response.json();
  try {
    return { latency_ms, copy: JSON.parse(body.response) };
  } catch {
    return { latency_ms, error: 'copy is not JSON', raw: body.response };
  }
}

function valuesExact(spec, state) {
  const blocks = spec.blocks;
  if (state.progress_value !== undefined) {
    const ring = blocks.find((block) => block.type === 'progress');
    return Boolean(ring) && ring.value === state.progress_value && ring.label === state.label;
  }
  if (state.metric_value !== undefined) {
    const metric = blocks.find((block) => block.type === 'metric');
    return (
      Boolean(metric) &&
      metric.value === state.metric_value &&
      metric.unit === state.unit &&
      metric.label === state.label
    );
  }
  return null;
}

const runs = [];
for (const item of pilot) {
  const state = resolveState(item);
  const skeleton = buildSkeleton(item, state);
  const result = await writeCopy(item.intent, state);
  if (result.error) {
    runs.push({ ...item, state, latency_ms: result.latency_ms, error: result.error });
    console.log(`${item.id.padEnd(9)} ERROR ${result.error}`);
    continue;
  }
  const issues = quality(result.copy);
  const used = issues.length > 0 ? fallbackCopy(item, state) : result.copy;
  const spec = fillSkeleton(skeleton, used);
  const { errors } = validate(spec);
  const exact = valuesExact(spec, state);
  runs.push({
    ...item,
    state,
    latency_ms: result.latency_ms,
    model_copy: result.copy,
    copy_issues: issues,
    fallback: issues.length > 0,
    spec,
    valid: errors.length === 0,
    errors,
    values_ok: exact,
  });
  console.log(
    `${item.id.padEnd(9)} ${String(result.latency_ms).padStart(6)}ms  ${
      errors.length === 0 ? 'valid' : `invalid: ${errors.join('; ')}`
    }  values: ${exact === null ? 'n/a' : exact ? 'ok' : 'MISMATCH'}  copy: ${
      issues.length > 0 ? `FALLBACK (${issues.join(', ')})` : 'ok'
    }  "${used.title}" / "${used.line}"`,
  );
}

const summary = {
  date: new Date().toISOString(),
  model: MODEL,
  mode: 'copy-only',
  host: `${process.platform} ${process.arch}`,
  runs,
  valid: runs.filter((run) => run.valid).length,
  values_ok: runs.filter((run) => run.values_ok === true).length,
  values_checked: runs.filter((run) => run.values_ok !== undefined && run.values_ok !== null).length,
  fallbacks: runs.filter((run) => run.fallback).length,
  total: runs.length,
};

mkdirSync(join(ROOT, 'evals/results'), { recursive: true });
const slug = MODEL.replace(/[^A-Za-z0-9._-]+/g, '-');
const out = join(ROOT, 'evals/results', `${summary.date.slice(0, 10)}-copy-${slug}.json`);
writeFileSync(out, `${JSON.stringify(summary, null, 2)}\n`);
console.log(
  `\n${summary.valid}/${summary.total} valid, ${summary.values_ok}/${summary.values_checked} values exact, ${summary.fallbacks} fallback → ${out}`,
);
