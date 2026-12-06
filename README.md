# Lot Map for OpenCode

A live braille map of the session's work, drawn in a panel beside the chat. It is a port of
[alexeyw/lot-map](https://github.com/alexeyw/lot-map) for [OpenCode](https://opencode.ai).

Tool calls, model steps, subagents, skills and shell commands light up their station as they
happen. Everything runs on your machine; the map is derived from the session's own messages.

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
Windows. Then, in a session, run:

```
/lot-map
```

The map opens in the session panel. Press `f` for full screen; the braille map needs at least
50 columns, and the panel offers full screen when the terminal can.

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
| Memory | the server and command names you list in the options |

The rows under the map fold finished calls that follow one another on the same station.

**Which MCP is in use.** The map writes the server beside its station's name — `Network 4 x2 · sharp-search`
— for the MCP call running now, or the last one seen. The feed row names the tool too
(`sharp-search: fetch`). Code Mode hides the call inside its `execute` tool, so the map reads the server
names out of the code (`tools["sharp-search"]`) without keeping the code.

## Options

The options are the original mod's, read from the plugin entry's `options`:

`language`, `coreName`, `memoryServers`, `memoryCommands`, `memorySubcommands`, `memoryPaths`,
`memoryLabels`, `serverStations`, `commandStations`, `theme`, `background`, `paneBackground`,
`colors`, `layout`, `motion`, `textSize`, `logRows`, `terminalView`, `cellShape`, `openAtStart`,
`keepClosed`, `subagentNames`, `contextCost`, `contextWindow`, `hookRecords`, `hookReasons`,
`guardedHooks`.

`terminalView` is always `braille` here; the other views belong to the original mod's
terminal picture support, which OpenCode renders natively instead.

## Layout

```
src/
  tui.tsx        the OpenCode TUI part: the session panel, the /lot-map command
  board.ts       derives the board from OpenCode's messages
  classify.ts    OpenCode tool name -> station and label
  lib/           the original engine-free modules: drawing, braille, palette, strings
  types.d.ts     the original board types
scripts/
  smoke.ts       offline render of a made-up session
  live.ts        the same board over a real session in OpenCode's store
  preview.ts     a browser preview server
  render-test.tsx checks the terminal surface the panel draws on
upstream/        the original lot-map clone, for reference (not committed)
```

## Develop

```sh
npm install
npx tsc --noEmit
npx tsx scripts/smoke.ts          # offline render
npx tsx scripts/live.ts <session> # same board over a real session
npx tsx scripts/preview.ts        # browser preview on :4317
```

## License

MIT, as the original. The drawing code, palette and strings come from
[alexeyw/lot-map](https://github.com/alexeyw/lot-map).
