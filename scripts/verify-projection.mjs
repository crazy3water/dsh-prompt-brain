/**
 * Verification against the real session-projection registry.
 *
 * The registration is an effect of the *service's* context, so it survives the
 * plugin unless the plugin releases it through the handle.
 */
import { Context } from '@deepseek-ai/cordis'
import SessionProjections from '@deepseek-ai/dsh-session-projection'
import { registerContextProjection } from '../lib/index.js'

const ctx = new Context()
const projections = new SessionProjections(ctx)

const registered = () =>
  [...projections.registrations.entries()]
    .filter(([, registration]) => registration.refs > 0)
    .map(([key]) => key)
    .sort()

const dispose = await registerContextProjection(ctx)
console.log('while the plugin lives:', JSON.stringify(registered()))

await dispose()
console.log('after the unload:', JSON.stringify(registered()))
