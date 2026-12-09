/**
 * The session projection the plugin publishes.
 *
 * The fold is deliberately tiny: a session's context is replaced by a surface
 * operation, and every replacement is a fold. The compaction events around it
 * (`compaction/start`, `compaction/summary`, `compaction/end`) are log-only
 * and never replace anything — and `compaction/end` also fires for an attempt
 * that failed — so the surface operation is the only honest signal.
 *
 * Because the projection is folded out of the session's durable log, the value
 * is correct even after a restart or a reconnect: the browser cannot miss a
 * fold it never saw.
 */
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import { CONTEXT_PROJECTION_KEY } from '../shared/projections'

/** The state the projection folds. */
const contextSchema = z.object({
  folds: z.number(),
  lastFoldAt: z.number(),
})

/**
 * Register the context projection on the host.
 *
 * The registration is awaited: the projection has to be ready before the
 * browser asks for its value.
 *
 * The registry is owned by the session-projection service, not by this plugin:
 * the registration is an effect of the *service's* context and therefore
 * outlives the plugin's own fiber. The returned disposer unregisters it again.
 *
 * @returns a disposer that unregisters the projection.
 */
export async function registerContextProjection(ctx: Context): Promise<() => Promise<void>> {
  const handle = await ctx.sessionProjections.register({
    key: CONTEXT_PROJECTION_KEY,
    stateSchema: contextSchema,
    init: () => ({ folds: 0, lastFoldAt: 0 }),
    apply: (state, event) => {
      const op = event.surfaceOp
      if (typeof op !== 'object' || op.op !== 'replace') return state
      return { folds: state.folds + 1, lastFoldAt: event.time }
    },
    wire: {
      viewSchema: contextSchema,
      view: (state) => state,
    },
    stateVersion: 1,
  })
  return () => handle.dispose()
}
