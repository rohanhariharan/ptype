# proto Engine — Electron shell

The console design, running over the real engine. Not a mockup: every turn is an
`/api/llm/stream` call against the local ptype server, and the composer's model
name is read from `/api/config`.

## Run

```sh
npm run build:api      # from the repo root — builds server/dist/server.mjs
cd electron-app
npm install
npm start
```

`npm start` spawns the engine itself. Nothing else needs to be running.

## How it is wired

```
main.js      spawns server/dist/server.mjs on a free port, opens the window,
             owns the native folder picker. The engine runs under Electron's
             own binary (ELECTRON_RUN_AS_NODE=1), so a packaged build needs no
             separate Node.
preload.js   exposes three things: engine base URL, pickFolder, platform.
renderer/    the UI. Talks to the engine over plain fetch; SSE is parsed by hand.
```

Its history lives in `.data/ptype.db`, deliberately separate from the real
console's database so running this never writes over your threads.

## What works

| | |
|---|---|
| Conversation | The full message history goes to the engine each turn, so it remembers what it just said. |
| Saved chats | Every completed turn is written with `POST /api/chats/log`; the engine titles the chat and writes a `.md` into the project. The turn's steps are kept in full — diffs up to 40k a side and the image cards — so reopening redraws exactly what the live turn drew. |
| Topics | The last five chats plus any folders you make. Each chat row is a truncated title with its age, and the folder it belongs to underneath. |
| Folders | `+` in the Topics header makes one. Drag a chat onto a folder to file it (one folder per chat); `⋯` renames it, picks one of six colours, or deletes it. |
| Preferences | Theme, mode, folders and recent workspaces live in the engine's SQLite under `ui.*`, read and written through `GET /api/ui` and `PUT /api/ui/:key`. localStorage is only the migration source, and is emptied once a value lands in SQL. |
| New chat | Clears the transcript and starts a fresh id; the old chat stays in Topics. |
| Turn shape | Your message is a bubble on the right; the agent answers in a grey bubble on the left. The bubble hugs its content and never grows past half the column, so lines break early. Text and tool calls appear inside it, in the order they happened, not text-then-tools. |
| Work log | Each run of steps is a segment on a spine, compressed to a tally when it ends: `Worked  2 Read  1 Write  1 Run`. Zero counts are omitted. Click to expand. |
| Changed files | Each written file is a row inside the log: language mark, name, `+n −n`, chevron. It opens a **side-by-side** diff — old lines left, new lines right, numbered, changes paired by line. |
| Stop | The send disc becomes a stop square; aborts the fetch and the run. |
| Theme | White-and-grey light mode and the dark console, from one token set. Toggle in the sidebar head; remembered. |
| Icons | Every mark in the chrome is [Iconoir](https://iconoir.com) (MIT), on its 24-unit grid. The pack is frozen into `renderer/icons.js` by `npm run icons` — the few dozen icons named in `scripts/build-icons.mjs` — so the renderer never reaches the network and the CSP stays shut. Stroke weight is solved per size, holding a constant 1.25px of ink so an 11px caret is not pale next to a 15px verb. Brand marks on changed files (the TS, MD, JSON tiles) are not from the pack: they are the languages' own logos. |
| Attachments | `+` in the composer takes up to six images (4 MB each). Each shows as a rounded card whose face is the picture with the filename inside it along the bottom; hover for a remove ✕. They travel with the message as data URLs and appear under your turn. |
| Tabs | **Agent** and **Chat** above the mark. Agent gets the full toolkit; Chat is limited to web search, memory and `render` — the engine advertises only those tools, so it cannot touch the disk. The choice is sent as `surface` and remembered. |
| Mode | Build / Plan / Explain / Research / Talk, sent as `mode`. Remembered across launches. |
| Folder | Native picker, plus a menu of recent workspaces, → `POST /api/projects/open`. |
| Repository | Branch and head commit read from `GET /api/projects/:id/git`, refreshed after every turn; clicking either lists the last commits. |
| Outputs | Built from the `diff` events of this session — path, and lines added/removed — plus every diagram drawn. |
| Diagrams | A ` ```mermaid ` fence renders to SVG in the transcript and is written to `diagrams/NN-<kind>.mmd` in the project, where Outputs lists it. A bare fence whose body starts with a diagram keyword is accepted too, because local models drop the tag. |
| Markdown | Prose is rendered through `marked`, sanitised with `DOMPurify`, and **re-rendered while the answer streams** (throttled to ~320 ms) so fences and bold appear as they arrive, not after. Links open externally. |
| Code blocks | Each fenced block gets a header naming its language plus a copy button, and the body is highlighted by `highlight.js` (vendored, common languages) with a palette built from the app's tokens. |
| Questions & permissions | When the engine stops to ask, the card **replaces the prompt bar** — lettered options with a progress bar and "Something else" for a question, Allow / Always allow / Deny for a permission. `A`/`B`/`C`, `Enter`, `Esc`, `A`/`W`/`D` work from the keyboard. Without an answer the run waits forever. |
| Inspector | `Ctrl`/`⌘`+`B` folds a small card out beside the prompt bar — the bar glides left to make room. Page 1 is a donut of the context with the share used in the middle and a legend; page 2 is a three-line summary of connected MCP servers, language servers and debug adapters; page 3 is subagents and is twice as tall. Dots and arrows move between pages, and the height springs between sizes. |
| Rewind | A turn that wrote files shows *Restore files* with a `⌘Z` key — faded in only while the turn is hovered or focused. `⌘Z` outside a text field restores the last turn's files. |
| Chat filter | The funnel in the Topics header filters chats by title. |
| Skills | The nav row opens a real list from `GET /api/skills`. |
| Mark | A chrome wireframe cube — nine wires rasterised white and run through the metal shader. The light-theme frame, on the paper tile, is `renderer/icon.png`, set as the dock icon at launch. |
| In-app browser | Links in the transcript open a Chromium `WebContentsView` docked beside the chat, with back / forward / reload, an address bar, and open-externally. The page is a separate process with no preload, so it cannot reach the app. When the agent calls `open_surface kind:"browser"` the engine streams a `surface` event and the panel opens that page itself; `check_ui` screenshots land in the turn as cards. |
| Image search | The agent has `find_images` (keyless: web search, then it pulls pictures out of the top pages). Results arrive as `cards` events and render directly. |
| Image cards | A ` ```cards ` fence holding `[{image,title,description,source}]` renders as a grid of rounded cards. A card whose image fails says so instead of leaving a hole. Each card credits its source as a circular favicon badge (the site's own `/favicon.ico`, with a lettered fallback). Needs `img-src https:` in the CSP and loads remote images from the page. |

## What is deliberately missing

Settings, tabs, rewind, checkpoints, permissions UI, the file tree, and the whole
tool-result vocabulary beyond `action`/`diff`. The engine emits more event kinds
than this shell draws; anything unhandled is simply not shown.

A reopened chat shows the same file rows, but only the counts — the diff body is
not kept in the log, so those chevrons are absent.

A chat with no folder open cannot be saved — `/api/chats/log` needs a project —
so it lives only until the window closes. The transcript says so when that
happens.

## Screenshots without grabbing the screen

```sh
npx electron . --shot /tmp/shot.png
```

Captures the web contents after load and quits. The native traffic lights are
window chrome, so they do not appear in the image.
