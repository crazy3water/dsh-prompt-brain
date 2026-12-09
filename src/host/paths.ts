/**
 * Where the plugin keeps its data.
 *
 * The database follows the harness-wide convention: everything a plugin owns
 * lives under `$DSH_HOME/storages/<plugin-name>/`. `$DSH_HOME` defaults to
 * `~/.dsh`.
 */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** Directory name used under `$DSH_HOME/storages`. */
export const STORAGE_DIR_NAME = 'prompt-brain'

/** File name of the SQLite database inside the storage directory. */
export const DATABASE_FILE_NAME = 'brain.db'

/**
 * Resolve the harness home directory.
 *
 * Precedence: an explicit override, then `$DSH_HOME`, then `~/.dsh`.
 * A blank `$DSH_HOME` counts as unset so it never resolves to the cwd.
 */
export function resolveDshHome(
  configured?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const fromEnv = env.DSH_HOME
  const home =
    configured && configured.trim() !== ''
      ? configured
      : typeof fromEnv === 'string' && fromEnv.trim() !== ''
        ? fromEnv
        : join(homedir(), '.dsh')
  return resolve(home)
}

/**
 * Absolute path of the plugin's storage directory.
 */
export function storageDir(
  configured?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return join(resolveDshHome(configured, env), 'storages', STORAGE_DIR_NAME)
}

/**
 * Absolute path of the plugin's SQLite database.
 */
export function databasePath(
  configured?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return join(storageDir(configured, env), DATABASE_FILE_NAME)
}
