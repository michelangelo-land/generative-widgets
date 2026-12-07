# Widget Spec v0

The spec is a JSON document (≤ 2 KB serialized) that describes one widget screen. It is data, never code: the renderer decides every pixel.

## Envelope

```json
{
  "v": 0,
  "title": "Water today",
  "theme": "dark",
  "accent": "#A78BFA",
  "blocks": []
}
```

| Field   | Type   | Required | Rules |
|---------|--------|----------|-------|
| `v`     | number | yes      | must be `0` |
| `title` | string | yes      | 1–24 characters, plain text |
| `theme` | string | no       | `system` (default), `dark`, `light` |
| `accent`| string | no       | `#RRGGBB`; the renderer may ignore it for accessibility |
| `link`  | string | no       | `michelangelo://…` opened on tap; the renderer appends `source=widget` |
| `blocks`| array  | yes      | 1–8 blocks, rendered top to bottom |

Unknown top-level fields are ignored. Unknown block types are ignored (not fatal).

## Blocks

Every block has a `type`. All text is plain: no HTML, no Markdown, no control characters, no URLs rendered as links in v0.

### `text`

```json
{ "type": "text", "text": "2 glasses to go", "style": "headline" }
```

- `text`: 1–40 characters (required)
- `style`: `large` | `headline` (default) | `caption` | `footnote`

### `metric`

```json
{ "type": "metric", "value": "8", "unit": "glasses", "label": "today" }
```

- `value`: 1–6 characters (required)
- `unit`: 0–8 characters
- `label`: 0–20 characters

The renderer draws `value` at the largest available type size, with `unit` and `label` secondary.

### `progress`

```json
{ "type": "progress", "value": 0.4, "label": "8/20" }
```

- `value`: number, 0–1 (required)
- `label`: 0–12 characters

A progress bar is the only block allowed to animate. Values outside 0–1 are clamped.

### `list`

```json
{
  "type": "list",
  "items": [
    { "text": "08:00", "trailing": "250 ml" },
    { "text": "12:30", "trailing": "500 ml" }
  ]
}
```

- `items`: 1–5 entries (required)
- `text`: 1–24 characters; `trailing`: 0–12 characters

### `iconRow`

```json
{ "type": "iconRow", "icons": ["drop.fill", "drop.fill", "drop"] }
```

- `icons`: 1–6 SF Symbol names from the app's allowlist (required)

The allowlist is shipped with the renderer, not with the spec. An icon outside the allowlist is dropped; if all are dropped the block is dropped.

### `image`

```json
{ "type": "image", "uri": "file:///.../spark.png", "height": 64 }
```

- `uri`: an absolute `file://` URI inside the app group (required).
- `height`: 24–120 points.

Remote images are not allowed: `http(s)` URIs are rejected. The app writes the file and puts its absolute URI in the spec; the extension only reads it. The URI is absolute because the widget extension cannot resolve the app-group container from a filename alone.

### `divider`

```json
{ "type": "divider" }
```

## Rendering rules

1. Blocks are rendered in order, top to bottom.
2. When the family's height runs out, the renderer drops blocks from the end. It never scrolls.
3. The title is always drawn by the renderer, never by a block.
4. `systemSmall` keeps the first 2–3 blocks; `systemMedium` up to 5; accessory families keep the first 1–2.
5. If dropping leaves no blocks, the renderer uses the template for that family.
6. Fonts, spacing and colors come from the app's design tokens. The spec cannot set them.

## Failure modes

| Condition | Behaviour |
|-----------|-----------|
| JSON does not parse | template fallback |
| `v` is not 0 | template fallback |
| No valid blocks after filtering | template fallback |
| Serialized size > 2 KB | spec rejected, template fallback |
| Field shorter/longer than allowed | offending block dropped |
| Unknown block type | block dropped |

The model's confidence is a renderer-side decision, not part of the spec: below the threshold, the app writes the template instead of the model output.

## Versioning

`v` is the schema version. Additive primitives may ship inside `v: 0` while the renderer ignores unknown types; removing or changing a field requires `v: 1`. The app must be able to render a spec produced by an older version for as long as that version is accepted by the API, if a server ever serves specs.

## Why so small

The 2 KB ceiling is not arbitrary. It keeps the spec comfortably inside what the app can write to the App Group on every refresh, it makes the model task cheap enough to run on a sub-1B model with constrained decoding, and it forces the spec to stay a *layout contract* instead of an app generator.
