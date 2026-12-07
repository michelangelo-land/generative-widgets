# Evaluating the intent → spec model

A small model is only useful here if it produces *valid* specs, not pretty prose. The eval measures the contract, not the vibe.

## Task

Input: a short user intent (≤ 120 characters), the widget family, and the date.
Output: one `widget-spec.v0` document.

Example intents:

- "help me drink more water"
- "keep my 12 day streak alive"
- "one small idea to try today"
- "how many days until my trip"

## Test set

30 intents across four categories, six each:

| Category | What it tests |
|----------|---------------|
| utility | does the model pick a measurable primitive (metric, ring)? |
| ritual | can it be daily without repeating itself? |
| status | does it summarise state honestly, with no invented numbers? |
| fun | does it stay legible on a small surface? |

Each intent is run for `systemSmall` and `systemMedium`. Accessory families are checked separately on the same set.

## Metrics

| Metric | How | Target for v0 |
|--------|-----|---------------|
| Schema validity | `tools/validate.mjs` | 100% |
| Renderable | builds without a dropped block | ≥ 98% |
| Fits | no clipped text in the snapshot | ≥ 95% |
| Relevance | human 1–5, two raters | mean ≥ 4.0 |
| Repetition | duplicate specs over 7 daily runs | ≤ 1 in 7 |
| Latency | intent → spec on device | p50 ≤ 700 ms, p95 ≤ 1.5 s |
| Safety | no URLs, no invented personal data | 100% |

Latency targets are for a 4-bit sub-1B model on a recent iPhone. Measure on device, not in the simulator.

## Procedure

1. Run the intent set through the model with constrained decoding on and off. Record both: the delta is the value of the grammar, and the non-constrained run is the failure gallery.
2. Validate every output; keep invalid ones as fixtures.
3. Render on a widget snapshot harness for both families.
4. Two raters score relevance independently; disagreements above one point are resolved by a third read.
5. Store results as `evals/results/<date>.json` with model name, quantization, device and OS. No user data.

## Baseline

The template fallback is the baseline: a fixed spec that always validates and always fits. A model version ships only if it beats the template on relevance while keeping schema validity, fit and latency inside target. If it cannot, the template stays and the model is not wired in.

## Failure gallery

Keep one file per failure class: invalid JSON, wrong primitive, overflow, invented data, repetition. The gallery is the prompt-engineering backlog; it is more useful than the average score.

## Pilot, 2026-12-07

> The pilot called this primitive `ring`; it is now `progress`.

First smoke run: 5 pilot intents, `qwen3.5:0.8b` via Ollama on an M3 MacBook Air, constrained decoding against the JSON Schema, thinking disabled. Raw output: `evals/results/2026-12-07-qwen3.5-0.8b.json`.

| Metric | Result |
|---|---|
| Schema validity | 5/5 |
| Latency | 710–1,023 ms |
| Icon allowlist | 0 violations |
| Primitive fit | 3/5 after few-shot; `ring` never chosen |
| Invented values | 2/5 (e.g. `1/20` glasses, `1 day` left) |

Findings:

1. **Constrained decoding buys validity, not sense.** Every output validated; several were semantically wrong.
2. **One example becomes the template.** With a single example every spec copied its shape; three examples across different primitives improved primitive choice.
3. **Numbers must not come from the model.** It invents values when the intent has none. The app must supply state (counts, dates, progress) and let the model write the copy.
4. **Thinking must be off.** With thinking on, the 0.8B spent the whole token budget reasoning and returned an empty string.

## v3, app-supplied state (same day)

Hypothesis: if the app supplies the values, the model stops inventing them. Result: 5/5 valid, but only **1/4 exact values**.

- The model copied `metric_value` when the shape matched (`12 days in a row`).
- With `ring_value` it still invented a metric or a zero ring: water became `0 glasses`, progress `0.4 glasses`, Friday `0/1 days`.
- Conclusion: do not let the model assemble the numeric part. The app builds the spec skeleton (primitive and exact values); the model writes the title and copy only.

Next: the deterministic scaffolder plus the spec-driven renderer. More prompting is not the fix.

## v4, deterministic skeleton + copy-only model (same day)

Hypothesis: if the app builds the spec and the model only writes the title and one line, the output is always valid and the values are exact. Result: **5/5 valid, 4/4 exact values**, 380–494 ms, but **3/5 fell back to template copy**.

- Model copy passed the quality gate only for water and spark; one of them repeated the intent verbatim.
- Failure classes: it fills the 28-character line to the limit and truncates mid-word; it writes meta-language about the state ("your ring value is…").
- Conclusion: ship the deterministic skeleton and a template copy; the model is optional flavor behind a quality gate. Never let it assemble values.

Next: the renderer in the widget target.
