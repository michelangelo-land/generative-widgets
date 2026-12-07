# Generative Widgets

Widgets that write themselves.

A small, open specification for AI-generated iOS widgets: a tiny on-device model turns a short intent into a compact JSON document, and a fixed native renderer draws it in WidgetKit. No WebView, no server round trip, no per-render cost.

## The idea in one paragraph

Home-screen widgets are the only surface people see without opening an app, yet they are almost always static mirrors of data someone else owns. Generative Widgets treat the widget as a *micro-app*: what gets generated is not another screen inside the app, but the widget itself. The output is deliberately tiny — a title and a handful of primitives — so a sub-1B model can produce it offline, and the widget extension only has to render data. The full app still exists for depth; the widget is the daily surface.

## How it works

```
intent  ──▶  tiny model (app / App Intent)  ──▶  spec.json (≤ 2 KB)  ──▶  WidgetKit renderer
```

- **The model never runs inside the widget extension.** Extensions have a small memory budget and short execution windows. The model runs in the app process (or an App Intent / background task) and writes the spec to the shared App Group.
- **The renderer is a fixed library of primitives** (`text`, `metric`, `list`, `progress`, `iconRow`, `image`, `divider`). The spec selects and fills them; it cannot draw arbitrary UI. That constraint is what makes native rendering possible and what keeps the surface safe.
- **Failure is explicit.** An invalid or low-confidence spec falls back to a template. A widget must never be blank.

## Why this is interesting

- **Return trigger.** A widget that changes is a reason to look at the phone, and then to open the app.
- **Zero marginal cost.** On-device generation has no API bill, which matches a model where the app is free and the API is paid.
- **Private by default.** The intent and the output never leave the device.
- **Native by construction.** It is still SwiftUI: no HTML sandbox, no WebView, no layout drift.
- **A reusable brick.** The same spec and renderer can power a Share Extension, a Live Activity, a watch complication or a StandBy screen.

## This repository

- [`SPEC.md`](SPEC.md) — the v0 schema, rendering rules, limits and failure modes.
- [`EVALS.md`](EVALS.md) — how to measure whether a model produces valid, useful widgets.
- [`CASE-STUDY.md`](CASE-STUDY.md) — the experiment end to end: the bet, the numbers, the traps.
- [`demo.html`](demo.html) — dependency-free web preview of a spec in the small and medium families. Live: <https://michelangelo-land.github.io/generative-widgets/demo.html>.
- [`IMPLEMENTATION.md`](IMPLEMENTATION.md) — wiring a spec-driven widget into a WidgetKit extension.
- [`evals/`](evals) — pilot intents, few-shot examples and recorded results.
- [`examples/`](examples) — sample specs.
- [`schema/widget-spec.v0.json`](schema/widget-spec.v0.json) — JSON Schema (draft 2020-12).
- [`tools/validate.mjs`](tools/validate.mjs) — dependency-free validator that enforces the spec limits.
- [`tools/smoke.mjs`](tools/smoke.mjs) — pilot harness: intent → spec on a local Ollama model.
- [`tools/skeleton.mjs`](tools/skeleton.mjs) — deterministic spec skeleton: primitive and values from app state.
- [`tools/copy.mjs`](tools/copy.mjs) — copy-only pilot: the model writes the title and one line, the app assembles.

Run the validator:

```sh
node tools/validate.mjs examples/*.json
```

Status: **v0 draft**. A first reference renderer is running on a development branch of Michelangelo Land's `expo-widgets` target; [`IMPLEMENTATION.md`](IMPLEMENTATION.md) describes the wiring.

Status and decision: v0 ships with a **deterministic spec builder and template copy**. The pilot (see [`EVALS.md`](EVALS.md)) showed that a 0.8B model produces valid specs but invents values and truncates copy; the model is an optional layer behind a quality gate, not a dependency. Numbers always come from the app.

## Non-goals

- Arbitrary UI generated inside the widget.
- Running the model inside the extension.
- Server-generated widget content.
- A visual builder. The spec is an internal contract, not a product surface.

## License

MIT — see [LICENSE](LICENSE).
