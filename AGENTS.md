# Project rules

## UI: no flavor text, no pills

Do not add decorative labels, micro-headings, pills, badges, chips, tags, or count strips to the app UI.

Specifically, never add:

- Uppercase micro-labels above content that already names itself: `PROJECT` above a project title, `ACTIVITY` above a commit heatmap, `VITALS`, `PIP ASKS`, `AGENT AUTONOMY`.
- Pill-shaped status/count badges: `ONLINE`, `PREVIEW`, `SOON`, `1 commit`, `3 files`, `2 changes`.
- Section labels whose only job is to announce the thing directly below them.
- Filler copy written to make a panel feel designed; if the control or data speaks for itself, ship it alone.

Rules for new UI:

1. Every label must carry information the person needs in order to act. If removing it loses nothing, remove it.
2. Prefer plain text and real headings over tags and pills. Use a pill only for a control the person must click, never as decoration.
3. Do not add counts next to headings. The list itself is the count.
4. Keep status visible only when it changes what the person can do next; otherwise leave it out.

This applies to every pane, modal, sidebar, and popover in `electron-app/renderer`.

## Building the engine

One bundle, no single-executable step:

```sh
npm run build:api     # server/index.ts → server/dist/server.mjs
```

The app reads that bundle at `server/dist/server.mjs` in development and from
`Resources/server/server.mjs` in a packaged build (`electron-builder`
`extraResources`). `npm run app` opens the shell; `npm run app:dist` packages it
into `electron-app/release/`.

Electron is the only desktop build. There is no Tauri shell and no SEA binary to
produce, so nothing has to be copied into a resources folder by hand.
