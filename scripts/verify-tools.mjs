/**
 * Verification against the real tools service.
 *
 * The unit test uses a fake registry; this script uses the real
 * `ToolsService`, so that the fix is checked against the code that actually
 * holds the registration: the registration is an effect of the *service's*
 * context and survives the plugin unless the plugin releases it.
 */
import { Context } from '@deepseek-ai/cordis'
import { ToolsService } from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase, PromptStore, registerPromptBrainTools } from '../lib/index.js'

const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
const database = openDatabase({ path: join(directory, 'brain.db') })
const store = new PromptStore(database.db)

const ctx = new Context()
new SystemPrompt(ctx, {})
const tools = new ToolsService(ctx)

const names = () => [...(tools.view(undefined).knownNames ?? [])].sort()
console.log('before the plugin:', JSON.stringify(names()))

const dispose = registerPromptBrainTools(ctx, store)
console.log('while the plugin lives:', JSON.stringify(names()))

dispose()
console.log('after the unload:', JSON.stringify(names()))

database.close()
rmSync(directory, { recursive: true, force: true })
