# Reader

A markdown reader with live preview. One pane: the file is rendered as you
type, and the syntax appears only on the line the cursor is on.

The window is a frame holding two rounded panels: a sidebar (open, source,
theme, and the recent files) and the page. 10px of chrome around the edge,
hairlines between.

The bar over the page is a breadcrumb: segments click through to Finder, the
file name is the only thing in ink.

```sh
npm install
npm start
```

- The bar over the page is a breadcrumb: click any folder to reveal it in Finder
- The sidebar opens files, toggles source, toggles the theme, and lists recents
- **⌘O** open · drag a file onto the window · recent files on the empty state
- **⌘S** save · **⇧⌘S** save as · **saves itself ten seconds after you stop typing**
- **⌘E** toggle the raw source
- **⇧⌘L** light / dark · **⌘+ / ⌘−** text size
- Headings, bold and italic, inline code, links, quotes, bullets, task lists,
  tables and fenced code all render in place

Built on CodeMirror 6 with a decorations plugin for the preview and a state
field for block widgets (tables), bundled with esbuild into
`renderer/bundle.js`.

```
main.js        window, menus, dialogs, file IO
preload.js     the only bridge to the renderer
src/app.js     app wiring (open, save, recents, theme, zoom)
src/editor.js  CodeMirror setup and the live-preview plugin
renderer/      index.html, styles.css, bundle.js
```
