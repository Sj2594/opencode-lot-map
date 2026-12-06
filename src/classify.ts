// Which station an OpenCode tool call belongs to and what to call it: a name, never content.
import type { StationId } from './types'
import type { Classified } from './lib/classify'
import { hostOf, lastTwo, str } from './lib/label'
import { classifyShell } from './lib/shell'
import type { Setup } from './lib/setup'

const FILE_TOOLS = new Set(['read', 'write', 'edit', 'patch', 'multiedit', 'notebookedit', 'list', 'grep', 'glob', 'ls', 'lsp', 'ast_grep', 'ast-grep'])
const YOU_TOOLS = new Set(['todowrite', 'todoread', 'question', 'askuserquestion', 'sendusermessage'])
const AGENT_TOOLS = new Set(['task', 'subagent', 'agent', 'workflow'])

/** An OpenCode tool name, which may be namespaced as `server_tool` for MCP and Code Mode. */
export type ClassifiedTool = Classified & { server?: string }

export function classifyTool(name: string, input: Record<string, unknown>, setup: Setup): ClassifiedTool {
  const tool = name.toLowerCase()
  const { t } = setup

  if (FILE_TOOLS.has(tool)) {
    const path = str(input.filePath) || str(input.file_path) || str(input.path)
    if (tool === 'grep') return { station: 'files', label: lastTwo(path) || tool }
    if (tool === 'glob') return { station: 'files', label: lastTwo(path) || str(input.pattern) || tool }
    if (tool === 'list' || tool === 'ls') return { station: 'files', label: lastTwo(path) || tool }
    return { station: path !== '' && isMemory(path, setup) ? 'memory' : 'files', label: lastTwo(path) || tool }
  }
  if (tool === 'bash' || tool === 'shell') return classifyShell(str(input.command), str(input.description), setup)
  if (tool === 'webfetch' || tool === 'web_fetch' || tool === 'fetch') return { station: 'web', label: hostOf(str(input.url)) }
  if (tool === 'websearch' || tool === 'web_search' || tool === 'search') return { station: 'web', label: t.webSearch }
  if (tool === 'skill' || tool === 'toolsearch') return { station: 'skills', label: str(input.skill) || str(input.name) || str(input.id) || str(input.query) || t.skill }
  if (YOU_TOOLS.has(tool)) return { station: 'you', label: tool === 'question' || tool === 'askuserquestion' ? t.questionForYou : tool }
  if (AGENT_TOOLS.has(tool)) return { station: 'agents', label: str(input.description) || t.subagent }
  if (tool === 'execute' || tool === 'codemode') {
    // Code Mode hides the MCP call inside one `execute`: read the server names out of the code, never its content.
    const servers = serversInCode(str(input.code) || str(input.source))
    if (servers.length > 0) return { station: 'web', label: `${servers.join(' + ')}: code`, server: servers[0] }
    return { station: 'shell', label: 'code' }
  }

  // MCP tools are `<server>_<tool>` in OpenCode's catalogue (and `server.tool` in Code Mode).
  // Prefer a server name the options already know, so a name with an underscore in it stays whole.
  const mcp = mcpOf(name, setup)
  if (mcp !== undefined) {
    const { server, tool: short } = mcp
    const label = short.replace(/_+/g, ' ')
    if (setup.memoryServers.has(server)) return { station: 'memory', label: setup.memoryLabels.get(short) ?? label, server }
    const chosen = setup.serverStations.get(server)
    if (chosen !== undefined) return { station: chosen, label: `${server}: ${label}`, server }
    return { station: 'web', label: `${server}: ${label}`, server }
  }

  return { station: 'shell' as StationId, label: name || 'shell' }
}

/** The server and tool behind an MCP tool name, if it looks like one. */
function mcpOf(name: string, setup: Setup): { server: string; tool: string } | undefined {  const known = [...setup.memoryServers, ...setup.serverStations.keys()]
  for (const server of known) {
    for (const separator of ['_', '.']) {
      if (name.startsWith(server + separator) && name.length > server.length + 1) {
        return { server, tool: name.slice(server.length + 1) }
      }
    }
  }
  const at = name.search(/[._]/)
  if (at <= 0 || at === name.length - 1) return undefined
  return { server: name.slice(0, at), tool: name.slice(at + 1) }
}

function isMemory(path: string, setup: Setup): boolean {
  // The path comes with Windows separators or Unix ones, and a memory path may be written either way.
  const shown = path.replaceAll('\\', '/')
  return setup.memoryPaths.some(part => {
    const want = part.replaceAll('\\', '/')
    return want !== '' && shown.includes(want)
  })
}

/** The MCP servers a Code Mode snippet names: `tools["sharp-search"]`, `tools['x']`, `tools.x`. */
export function serversInCode(code: string): string[] {
  if (code === '') return []
  const found = new Set<string>()
  const brackets = /tools\[\s*["']([^"']+)["']\s*\]/g
  for (const match of code.matchAll(brackets)) if (match[1] !== undefined) found.add(match[1])
  const dots = /\btools\.([A-Za-z_][\w-]*)/g
  for (const match of code.matchAll(dots)) if (match[1] !== undefined && match[1] !== 'then') found.add(match[1])
  return [...found]
}
