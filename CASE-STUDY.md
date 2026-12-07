# Case study: widgets that write themselves

A small experiment inside Michelangelo Land: can a tiny on-device model write a home-screen widget, instead of the app rendering a fixed layout?

## The bet

Widgets are the only surface people see without opening an app, and they are almost always static. We treated the widget as a micro-app: the thing generated is the widget itself, not another screen inside the app. The output is a compact JSON spec, rendered natively by a fixed primitive library.

## What we built

- **Spec v0** (`SPEC.md`): title plus 1–8 blocks from `text`, `metric`, `progress`, `list`, `iconRow`, `image`, `divider`; ≤ 2 KB serialized.
- **A native renderer** in a WidgetKit extension through `expo-widgets`. The app builds the spec from real state with a pure builder; the extension only draws.
- **A copy-only path**: the app owns primitives and values; the model writes the title and one line, behind a quality gate, with a template fallback.
- **A tap measurement**: the widget carries `michelangelo://?source=widget`; the app logs `widget.opened`.

## What the numbers said

Pilot on a local `qwen3.5:0.8b` (Ollama, M3 MacBook Air), constrained decoding against the JSON Schema, thinking disabled:

| Run | Result |
|---|---|
| Full spec, one example | 5/5 schema-valid, 710–1,023 ms; but the model invented values and copied the example shape |
| Full spec, app-supplied state | 5/5 valid, **1/4 exact values**: it still invented a metric or a zero progress bar |
| Copy only, deterministic skeleton | 5/5 valid, **4/4 exact values**, **3/5 fell back** to template copy |

The conclusion is architectural, not a prompt detail: **numbers must come from the app**. The model is an optional layer for copy, never the assembler.

## Three traps

1. **Constrained decoding buys validity, not sense.** Every output validated; several were semantically wrong.
2. **The widget color chain is filtered.** `containerBackground('#0A0A0A')` rendered `#232323`–`#2A2A2A`; a pure red container came out `255,18,18`. A full-bleed `Rectangle` with `foregroundStyle` renders exact (`10,10,10`). The default `Gauge` tint is the system blue `#0088FF`; `tint('#256BC0')` renders exact.
3. **Copy gets truncated at the character limit.** The model fills the line to the maximum and cuts mid-word. A 28-character budget plus a stopword check, with template fallback, is safer than a longer line.

## Measuring the return

A widget that no one taps is decoration. With `widgetURL` on the root view and a link listener in the app, the first tap produced `widget.opened` 0.4 s before `app.open` on the same launch. That is enough to count widget-driven returns instead of guessing.

## What is next

The reference implementation runs on a development branch of the app. Before shipping: a design pass on the header (bare title in the small family, mark and hairline in the medium), and a real cohort to compare widget users against the rest.

## Reproduce it

```sh
node tools/validate.mjs examples/*.json
node tools/copy.mjs qwen3.5:0.8b   # needs Ollama and the model
```
