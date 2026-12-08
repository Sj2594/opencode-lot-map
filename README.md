# Lot Map for OpenCode

A live map of the session's work, drawn in a panel beside the chat: braille in the terminal, the
original's animated SVG in the desktop app. It is a port of
[alexeyw/lot-map](https://github.com/alexeyw/lot-map) for [OpenCode](https://opencode.ai).

Tool calls, model steps, subagents, skills and shell commands light up their station as they
happen. Everything runs on your machine; the map is derived from the session's own messages.
The map opens by itself when a session starts; `/lot-map`, or `alt+m` in the terminal, toggles it.

## Screenshots

![The desktop map: stations light up as calls run, with the line of now, the counts and the feed beneath](docs/lot-map.png)

![The terminal panel: the same board in braille, with the same lines beneath](docs/terminal.png)

## Install

Clone the repo, then add it to your CLI-only plugins in `~/.config/opencode/cli.json`:

```sh
git clone https://github.com/Sj2594/opencode-lot-map
npm install --prefix opencode-lot-map
```

```json
{
  "plugins": [
    "file:///home/you/code/opencode-lot-map"
  ]
}
```

The path is the clone's absolute path, in the form `file:///C:/code/opencode-lot-map` on
Windows. The map opens in the session panel by itself when a session starts, so there is
nothing to type. Press `f` for full screen, `alt+m` (or `/lot-map`) to toggle it; the braille
map needs at least 50 columns, and the panel offers full screen when the terminal can.

Set `openAtStart` to `false` to keep it closed until you ask, and `keepClosed` to `true` to
keep a session you closed it in shut when you come back to it.

## Desktop app

The desktop app loads a different half of a plugin, a prebuilt `./gui-experimental` bundle, and it
reads plugins from `opencode.json(c)` rather than `cli.json`. Build the bundle, then add the same
package to `plugins` there (a TUI install keeps its `cli.json` entry too):

```sh
npm run build --prefix opencode-lot-map
```

```json
{
  "plugins": [
    { "package": "file:///home/you/code/opencode-lot-map" }
  ]
}
```

The same `options` apply. The map opens by itself in the side panel when a session starts, so
there is nothing to type; you can also open it from the **+** menu by the side panel tabs, from
the command palette, or with `/lot-map`. The map is drawn as the original's SVG, with its
pulses, trails and breathing core animated by the browser, and the same line of now, counts and
feed rows beneath it.

The GUI API is experimental in OpenCode, so the bundle is built against the installed
`@opencode/plugin` and may need rebuilding after an app update.

Options can be passed in the object form:

```json
{
  "plugins": [
    {
      "package": "file:///home/you/code/opencode-lot-map",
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
| Skills | `skill` and tool search |
| Memory | the server and command names you list in the options, and reads and writes under `memoryPaths` |

The desktop panel's top row carries the month's Go usage: percent used at the left, days until it
resets in the middle and the forecast for the end of the month at the right. It reads the same Go
allowance the app does from the local server's `/api/experimental/usage/limits`, refreshes every five
minutes, and shows `…` when no server or no Go subscription is signed in. The forecast is the current
pace carried to the end of the 30-day month. The five-hour window's percent is drawn inside the
map's middle circle, below the model name and in its own colour.

The rows under the map fold finished calls that follow one another on the same station.

**What is at work.** Each station writes the name of its running call beside its count — `Files 2 · config.ts`,
`Skills 3 · frontend-design`, `Network 4 x2 · sharp-search` — or the last one seen. The Agents station lists
every child session still at work by its full task — `Agents 7 x3 · Standards review v0.4.0..v0.5.0,
Dependency audit across the tree, Memory path checks` — running ones bright and any waiting one (created but
not started) dim; when none is running, the last task seen is listed. A subagent tool call returns as soon as
the child is handed off, so the map reads the child sessions rather than that call. The list wraps up to three
lines on the desktop map and stays on one line in braille, cut with `…`. Model, Memory, Files, Agents and
Skills use their own colours, and an MCP call is green. The feed row names the MCP tool too (`sharp-search:
code`). Code Mode hides the call inside its `execute` tool, so the map reads the server names out of the code
(`tools["sharp-search"]`) without keeping the code.

## Options

The options are the original mod's, read from the plugin entry's `options`:

`language`, `coreName`, `memoryServers`, `memoryCommands`, `memorySubcommands`, `memoryPaths`,
`memoryLabels`, `serverStations`, `commandStations`, `theme`, `background`, `paneBackground`,
`colors`, `layout`, `motion`, `textSize`, `logRows`, `terminalView`, `cellShape`, `openAtStart`,
`keepClosed`, `subagentNames`, `contextCost`, `contextWindow`.

`terminalView` is always `braille` here; the other views belong to the original mod's
terminal picture support, which OpenCode renders natively instead.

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
npx tsx scripts/shots.ts          # rewrite docs/*.png (needs Chrome)
npx tsx scripts/live.ts <session> # same board over a real session
npx tsx scripts/preview.ts        # browser preview on :4317
```

## License

MIT, as the original. The drawing code, palette and strings come from
[alexeyw/lot-map](https://github.com/alexeyw/lot-map).
