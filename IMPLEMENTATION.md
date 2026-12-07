# Implementing it with expo-widgets (iOS)

Notes from the reference implementation shipping in Michelangelo Land. They describe what a real WidgetKit integration has to do; they are not a dependency on the app's code.

## Wiring

1. Declare the widget in `app.json` under the `expo-widgets` config plugin, one entry per widget:

   ```json
   {
     "name": "SparkWidget",
     "displayName": "Michelangelo Spark",
     "description": "A widget generated from your library",
     "ios": { "supportedFamilies": ["systemSmall", "systemMedium", "accessoryRectangular"] }
   }
   ```

   The plugin generates a small Swift struct, the extension target and the Xcode wiring at prebuild. Adding a **new widget target** therefore needs a native rebuild.

2. Write the renderer with `createWidget` and Expo UI's SwiftUI primitives:

   ```tsx
   const SparkWidget = createWidget<SparkWidgetProps>('SparkWidget', (props, environment) => {
     'widget';
     // no hooks, no app imports, everything from props + environment
   });
   ```

3. Publish the spec from the app:

   ```ts
   SparkWidget.updateSnapshot({ spec });
   ```

   `updateSnapshot` writes the serialized layout function and the timeline to the shared App Group. The extension evaluates that function with the new props. Changing the renderer or the props does **not** need a native rebuild; only the widget target's shape does.

## What we learned

- **The model cannot live in the extension.** Widget extensions have a small memory budget and short execution windows. Run the model in the app or an App Intent and write the spec; the extension only renders.
- **The layout is serialized, not compiled per spec.** A fixed primitive library is what makes the spec safe and the extension small. The spec chooses and fills primitives; it cannot draw arbitrary UI.
- **Families decide what fits, not the spec.** The renderer drops blocks from the end until they fit, so the same spec can serve `systemSmall`, `systemMedium` and the accessory families.
- **Text must stay plain.** No HTML, no Markdown, no remote images: the extension has no WebView and the spec is data.
- **Colors come from the app.** The prototype uses the app's `#0A0A0A` background and `#256BC0` accent. `#111114` is the brand canvas for public branded material, not for a widget sitting next to a `#0A0A0A` app: the seam is visible.

## Reference

The first renderer was verified on the iPhone Duo simulator: the app published `{ title: "Library", blocks: [metric, text, iconRow] }` and the home-screen widget showed `30 apps`, `in your library`, and the latest project name. The screenshot stays out of this repository because it contains the account's own project names.
