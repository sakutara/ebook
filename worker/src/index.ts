import { handle, type Env } from './handler'
import { siteStore } from './tally'

/** Deletes site_stats rows past the one-year retention. Unbound COUNTS: nothing to prune, resolves 0. */
export function pruneSite(env: Env, nowMs: number): Promise<number> {
  if (!env.COUNTS) return Promise.resolve(0)
  return siteStore(env.COUNTS).prune(nowMs)
}

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handle(req, env, ctx, caches.default)
  },
  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil(pruneSite(env, Date.now()))
  },
}
