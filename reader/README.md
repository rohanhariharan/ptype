# foreword

A markdown reader with live preview. One pane: the file is rendered as you
type, and the syntax appears only on the line the cursor is on.

The page takes 58rem and the rail narrows at 900px, disappearing under 720px.

The app is called foreword. The macOS menu bar carries the settings: View →
Theme, Model (the local models Ollama reports, with the current one checked),
and Connectors (attach or detach a folder, with the ones that do not exist yet
shown disabled). The rail lists that folder as **Library** once it is attached.

The window is one sheet of glass: translucent, rounded, with macOS vibrancy
blurring the desktop behind it. The sidebar sits directly on that sheet; the
page is a lighter card on top of it, because that is where words are read.

The window is a frame holding two rounded panels: a sidebar (ask, open, source,
theme, and the recent files) and the page. 8px of chrome around the edge, no
hairlines between.

The bar over the page is a breadcrumb: segments click through to Finder, the
file name is the only thing in ink.

```sh
npm install
npm start
```

- The bar over the page is a breadcrumb: click any folder to reveal it in Finder
- The sidebar opens files, toggles source, toggles the theme, and lists recents
- First run is three cards: what it is, the model, and the connectors. Set
  anything up later from the menu bar
- Connectors are explicit and separate: This Mac (a folder you pick), with
  Messages, Mail and Calendar shown as unavailable until they exist, and the
  web panel marked built in
- **Ask** opens a chat with the model on this machine. Answers stream in as
  they are written, and **+** starts over. No tools yet: it answers from the
  conversation alone and says so when asked to look something up
- **⌘O** open · drag a file onto the window · recent files on the empty state
- `.ipynb` notebooks open read-only: markdown cells as prose, code cells as
  code, outputs as quoted blocks. The notebook file is never rewritten
- **⌘S** save · **⇧⌘S** save as · **saves itself ten seconds after you stop typing**
- A third panel slides in from the right, beside the page rather than over it:
  links open there in an embedded browser, and **Slides** turns the document
  into a deck — markdown separated by `---`, or **Make slides** and the local
  model lays one out: title, section, bullets, columns, stat, quote, with the
  display and body faces chosen per document
- The browser panel floats a circular reload and a link pill: a closed lock for
  https, a struck-through lock for http, and a tooltip that says what that means
- The panel has no title bar of its own: the host lives in the pill and the ×
  floats over the top-right corner
- **⌘F** find and replace in the document
- **⌘E** toggle the raw source
- **⇧⌘L** light / dark · **⌘+ / ⌘−** text size
- Images render in place: several on consecutive lines sit in one row, rounded,
  with a vignette and the filename on hover
- Right-click a selection for Create Diagram / Explain / Summarise / Rewrite /
  Translate — answered by a local model through Ollama, never a cloud
- **Create Diagram** inserts a placeholder with a progress bar under the end of
  the paragraph, has the model write Mermaid, renders it to SVG, saves it in
  `diagrams/` beside the document and swaps the markdown image in
- Diagrams are wide (`flowchart LR`), coloured through four classDefs, and mix
  shapes and arrow types; the palette follows the theme at generation time
- The reader remembers where you were in each file, and reloads it if it
  changes on disk while you are only reading
- Headings, bold and italic, inline code, links, quotes, bullets, task lists,
  tables and fenced code all render in place

Built on CodeMirror 6 with a decorations plugin for the preview and a state
field for block widgets (tables, image rows), bundled with esbuild into
`renderer/bundle.js`.

The AI actions call `http://127.0.0.1:11434` from the main process, so no CORS
and no model key. It uses `llama3.2:3b` unless `READER_MODEL` or
`localStorage.reader.model` says otherwise.

```
main.js        window, menus, dialogs, file IO
preload.js     the only bridge to the renderer
src/app.js     app wiring (open, save, recents, theme, zoom)
src/editor.js  CodeMirror setup and the live-preview plugin
renderer/      index.html, styles.css, bundle.js
```
