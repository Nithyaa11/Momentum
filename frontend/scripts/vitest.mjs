// Runs Vitest with an upper-case drive letter on Windows.
// A terminal opened in "c:\..." makes Node load vitest twice ("C:" and "c:" look like
// different files), and every suite fails with "Cannot read properties of undefined
// (reading 'config')". Starting Vitest from "C:\..." avoids that. No effect elsewhere.
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const cwd = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase())
const cli = path.join(cwd, 'node_modules', 'vitest', 'vitest.mjs') // the package's bin entry
const { status } = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], {
  cwd,
  stdio: 'inherit',
})
process.exit(status ?? 1)
