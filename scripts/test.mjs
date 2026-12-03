// Runs vitest from the real, canonically cased repo path. Vitest 5 loads itself twice and fails every
// file ("reading 'config'") when the working directory has a lowercase drive letter (c:), as VS Code
// terminals on Windows often do.
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = realpathSync.native(fileURLToPath(new URL('..', import.meta.url)))
const args = [join(root, 'node_modules/vitest/vitest.mjs'), 'run', ...process.argv.slice(2)]
const { status } = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' })
process.exit(status ?? 1)
