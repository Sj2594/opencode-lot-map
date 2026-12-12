# Lot Map for OpenCode

A live map of the session's work in a panel beside the chat. It works best with the OpenCode desktop
app, where it is drawn as the original's animated SVG; in the terminal it is the same board in braille.
It is a [port of `alexeyw/lot-map`](https://github.com/alexeyw/lot-map) for
[OpenCode](https://opencode.ai).

**Status:** actively maintained. The desktop half uses OpenCode's
experimental GUI API and may need rebuilding after an app update. [MIT licensed](LICENSE).

## Why use it

Tool calls, model steps, subagents and skills light up their station as they happen, so you can see
where a session is spending its time without reading the transcript. If you already use the original
mod in Claude Code, this is its OpenCode equivalent; if you use no map, it replaces scrolling the
transcript to see what ran. Everything runs on your machine:
the map is derived from OpenCode's own messages, and the only request it makes is to the local OpenCode
server beside it, for the Go usage figures — nothing leaves the machine.

Compared with the original Claude Code mod, this port reads OpenCode's message store directly and
draws both surfaces from the same board — braille for the terminal and the original's SVG for the
desktop app. It deliberately does not run tools, store memory, or keep tool output: it maps work,
it does not do the work.

## Screenshots

![The desktop map: stations light up as calls run, with the line of now, the counts and the feed beneath](docs/lot-map.png)

![The terminal panel: the same board in braille, with the same lines beneath](docs/terminal.png)

## Install the desktop app

Lot Map works best in the desktop app, where the board is the original's animated SVG beside the
chat. Download the build for your platform from [opencode.ai/desktop](https://opencode.ai/desktop):

- **macOS:** `.dmg` for Apple silicon or Intel (or `brew install --cask opencode-desktop`)
- **Windows:** `.exe` for x64 or ARM64
- **Linux:** `.deb`, `.rpm` or AppImage, for x64 or ARM64

Open the app and start a session. No account is needed to try OpenCode itself; connect a model
provider when you are ready, as the [OpenCode docs](https://opencode.ai/docs/) describe.

## Install Lot Map

Lot Map is published on npm as
[`opencode-lot-map`](https://www.npmjs.com/package/opencode-lot-map). Add it to `plugins` in your
global `opencode.json(c)` and OpenCode installs the published package for you — nothing to clone
or build:

```json
{
  "plugins": ["opencode-lot-map"]
}
```

Or install it as a global package plugin from the CLI:

```sh
opencode plugin add opencode-lot-map
opencode plugin update opencode-lot-map   # later, to move to a newer release
```

Restart the desktop app. The map opens itself in the side panel when a session starts; you can also
open it any time from the **+** menu by the side panel tabs, from the command palette, or with
`/lot-map`. It is drawn as the original's SVG, with pulses, trails and a breathing core animated by
the browser, and the same line of now, counts and feed rows beneath it. When the OS asks for reduced
motion, the map respects it unless you set `motion` yourself.

Options can be passed in the object form:

```json
{
  "plugins": [
    {
      "package": "opencode-lot-map",
      "options": {
        "language": "en",
        "coreName": "OPENCODE",
        "motion": "reduced",
        "theme": "dark"
      }
    }
  ]
}
```

**In the terminal.** The same package also works in OpenCode's TUI. Add its name to your
CLI-only plugins in `~/.config/opencode/cli.json` instead (a TUI install keeps its `cli.json` entry
alongside the desktop one):

```json
{
  "plugins": [
    "opencode-lot-map"
  ]
}
```

The map opens in the session panel by itself when a session starts, so there is nothing to type.
Press `f` for full screen, `alt+m` (or `/lot-map`) to toggle it. The braille map needs at least 50
columns; when the terminal is narrower, full screen is offered.

Set `openAtStart` to `false` to keep it closed until you ask, and `keepClosed` to `true` to keep a
session you closed it in shut when you come back to it.

### From source instead

To hack on Lot Map, clone it instead. Building needs Node `>=26.4.0` or Bun `>=1.3.14` (the
current `@opentui/core` engine requirement). Clone, install, build the bundle the desktop app
loads, then verify the install:

```sh
git clone https://github.com/Sj2594/opencode-lot-map.git
cd opencode-lot-map
npm install
npm run build
npx tsc --noEmit
```

Then point `plugins` at the clone with an absolute path instead of the package name — on Windows
it looks like `file:///C:/code/opencode-lot-map`:

```json
{
  "plugins": [
    { "package": "file:///home/you/code/opencode-lot-map" }
  ]
}
```

## What it shows

| Station | Lights up when |
| --- | --- |
| You | a message arrives, a question is asked, a todo list changes |
| Model | a model step runs |
| Files | `read`, `write`, `edit`, `patch`, `grep`, `glob`, `list`, and file-only shell commands |
| Shell | every other shell command, and Code Mode's `execute` |
| Network | `webfetch`, `websearch`, and MCP tools (unless routed elsewhere) |
| Browser | browser tools |
| Agents | `task` and other subagent tools; a subagent's own calls start from here |
| Skills | `skill` and tool search; a loaded skill stays lit for the rest of the session |
| Memory | the server and command names you list in the options, and reads and writes under `memoryPaths` |

The middle circle is the session itself: the core name, the current model, and a ring that fills as
the context grows. A compaction is named at the core when the ring empties. A changed model rings at
the core and at the Model station.

The desktop panel's top row carries the month's Go usage: percent used at the left, days until it
resets in the middle and the forecast for the end of the month at the right. It reads the same Go
allowance the app does from the local server's `/api/experimental/usage/limits`, refreshes every five
minutes, and shows `…` when no server or no Go subscription is signed in. The forecast is the current
pace carried to the end of the 30-day month. The five-hour window's percent is drawn inside the
map's middle circle, below the model name and in its own colour.

**What is at work.** Each station writes the name of its running call beside its count — `Files 2 ·
config.ts`, `Skills 3 · frontend-design`, `Network 4 x2 · sharp-search` — or the last one seen. The
Agents station lists every child session still at work by its full task — `Agents 7 x3 · Standards
review v0.4.0..v0.5.0, Dependency audit across the tree, Memory path checks` — running ones bright
and any waiting one (created but not started) dim; when none is running, the last task seen is
listed. A subagent tool call returns as soon as the child is handed off, so the map reads the child
sessions rather than that call. The list wraps up to three lines on the desktop map and stays on one
line in braille, cut with `…`. Model, Memory, Files, Agents and Skills use their own colours, and an
MCP call is green. The feed row names the MCP tool too (`sharp-search: code`). Code Mode hides the
call inside its `execute` tool, so the map reads the server names out of the code
(`tools["sharp-search"]`) without keeping the code. Once a skill is loaded it stays in use for the rest of the
session, so using it again in a later turn — loaded afresh or not — still shows it: on the desktop map the Skills
station keeps its light, and a line under the map names every skill loaded so far —
`Skills in use: tdd, code-review`. This covers a skill the agent loads, one you name in your message, and one you
start through the app; only the name is ever shown, never the skill's text.

The rows under the map fold finished calls that follow one another on the same station. A `◆` marks
a model switch, `✓` an answer ready, and `✕` an interrupted turn or an error. A shell call whose
write is unmistakable carries `✎`: clear write commands, `sed -i`, write subcommands such as
`install` or `apply`, and output redirection. Commands that might only read stay unmarked.

On the desktop panel, click a station to filter the feed to it — the chip above the feed clears the
filter. Click a feed row's `▸` to read the whole entry; it turns to `▾` while open. Both work with
Enter or Space from the keyboard. Hovering a station or the core shows what it holds.

## Options

The options are the original mod's, read from the plugin entry's `options`:

`language`, `coreName`, `memoryServers`, `memoryCommands`, `memorySubcommands`, `memoryPaths`,
`memoryLabels`, `serverStations`, `commandStations`, `theme`, `background`, `paneBackground`,
`colors`, `layout`, `motion`, `textSize`, `logRows`, `terminalView`, `cellShape`, `openAtStart`,
`keepClosed`, `subagentNames`, `contextCost`, `contextWindow`.

`terminalView` is always `braille` here; the other views belong to the original mod's terminal
picture support, which OpenCode renders natively instead. `coreName` defaults to `OPENCODE`.
`logRows` defaults to 16, or set it to `fill` for more scrollable rows. `textSize` is `footnote`
by default, with `caption` and `body` as the other sizes. On the desktop panel `paneBackground`
paints the panel itself; `background` paints the map's own ground.

`openAtStart` (default `true`) opens the panel by itself when a session starts; with it off the
map waits for `/lot-map`. `keepClosed` (default `false`) keeps a session where you closed the map
shut when you come back to it; `/lot-map`, the **+** menu or the command palette opens it again.

## Layout

```
src/
  tui.tsx        the OpenCode TUI part: the session panel, its auto-open and toggle, /lot-map
  gui.tsx        the OpenCode Desktop part: the same board as the original's SVG in a side panel
  board.ts       derives the board from OpenCode's messages
  rows.ts        the line of now, the counts and the feed rows under the map
  classify.ts    OpenCode tool name -> station and label
  lib/           the original engine-free modules: drawing, braille, palette, strings
  types.d.ts     the original board types
vite.config.ts   builds ./gui-experimental with @opencode/plugin/gui/vite
scripts/
  smoke.ts       offline render of a made-up session
  memory-test.ts checks the memory path routing without the plugin config
  skill-test.ts  checks which skill is in use without the plugin config
  shots.ts       renders the README pictures into docs/
  live.ts        the same board over a real session in OpenCode's store
  preview.ts     a browser preview server
  render-test.tsx checks the terminal surface the panel draws on
memory/          the test memory: files here count as Memory (memoryPaths)
docs/            the README pictures
upstream/        the original lot-map clone, for reference (not committed)
```

## Develop

```sh
npm install
npx tsc --noEmit
npm run build                     # ./gui-experimental for the desktop app
npm run watch                     # rebuild ./gui-experimental whenever src changes
npx tsx scripts/smoke.ts          # offline render
npx tsx scripts/memory-test.ts    # check memory path routing
npx tsx scripts/skill-test.ts     # check which skill is in use
npx tsx scripts/shots.ts          # rewrite docs/*.png (needs Chrome)
npx tsx scripts/live.ts <session> # same board over a real session
npx tsx scripts/preview.ts        # browser preview on :4317
```

`render-test.tsx` needs the OpenTUI native library for the running runtime; where it is unavailable
the other checks above still cover the board and both drawings.

## License

[MIT](LICENSE), as the original. The drawing code, palette and strings come from
[alexeyw/lot-map](https://github.com/alexeyw/lot-map).
