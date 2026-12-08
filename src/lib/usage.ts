// The month's Go allowance, read from OpenCode's own local server, and the two numbers derived from it.
// The server reports a rounded percent and the reset time; the forecast is the pace needed to finish the month.

export type GoUsage = {
  /** Whole percent of the rolling five-hour window already used, when the server reports it. */
  rolling?: number
  /** Whole percent of the month's Go allowance already used. */
  used: number
  /** Whole days until the allowance resets. */
  days: number
  /** Whole percent the month is on pace to reach, capped at the allowance. */
  forecast: number
}

/** A Go meter as the local server reports it: `percent` and `resetsAt` in milliseconds. */
type Meter = { percent?: unknown; resetsAt?: unknown }

const DAY = 86_400_000
/** A Go month is one billing month, 30 days, ending at `resetsAt`. */
const MONTH = 30 * DAY

/**
 * Turn a `/api/experimental/usage/limits` response's `data` into the panel's three figures.
 * The server's percent is rounded down, so the forecast is rounded up: that lands on what the
 * Console shows at the same moment, while keeping the display honest when the pace is exact.
 */
export function goUsageOf(data: unknown, now = Date.now()): GoUsage | undefined {
  if (typeof data !== 'object' || data === null) return undefined
  const go = (data as { go?: { rolling?: Meter; monthly?: Meter } }).go
  const monthly = go?.monthly
  if (monthly === undefined) return undefined
  const rollingMeter = go?.rolling
  const rolling = typeof rollingMeter?.percent === 'number' && Number.isFinite(rollingMeter.percent)
    ? Math.max(0, Math.min(100, Math.round(rollingMeter.percent)))
    : undefined
  const used = typeof monthly.percent === 'number' && Number.isFinite(monthly.percent) ? Math.max(0, Math.min(100, Math.round(monthly.percent))) : undefined
  const resetsAt = typeof monthly.resetsAt === 'number' && Number.isFinite(monthly.resetsAt) ? monthly.resetsAt : undefined
  if (used === undefined || resetsAt === undefined) return undefined

  const days = Math.max(0, Math.floor((resetsAt - now) / DAY))
  const elapsed = (now - (resetsAt - MONTH)) / MONTH
  const forecast = elapsed <= 0 || used === 0 ? used : Math.min(100, Math.max(used, Math.ceil(used / elapsed)))
  return { ...(rolling === undefined ? {} : { rolling }), used, days, forecast }
}
