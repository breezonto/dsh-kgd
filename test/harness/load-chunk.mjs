/**
 * dsh-kgd test harness — load a package-local client chunk's factory without a
 * browser, so its exported pure functions can be unit-tested in Node.
 *
 * Each `client.*.js` chunk registers itself via
 * `window.__ModuleLoader__.load({ id, chunk, factory })`. We evaluate the
 * script in the current realm with a minimal `window` that records the
 * registration, then materialize the factory with a strict `require` stub —
 * pure chunks never call `require`, so a stray call fails the test loudly.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const PLUGIN_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const CLIENT_DIR = join(PLUGIN_ROOT, 'src')

export function loadChunkRegistration(filePath) {
  const source = readFileSync(filePath, 'utf8')
  let registration = null

  const window = { console }
  window.window = window
  window.self = window
  window.__ModuleLoader__ = {
    load(reg) {
      if (registration !== null) throw new Error(`duplicate __ModuleLoader__.load in ${filePath}`)
      registration = reg
    },
  }

  const run = new Function('window', 'self', source)
  run(window, window)

  if (registration === null) throw new Error(`${filePath} did not call __ModuleLoader__.load`)
  return registration
}

export function materializeChunk(filePath) {
  const registration = loadChunkRegistration(filePath)
  const require = (specifier) => {
    throw new Error(`unexpected require("${specifier}") from pure chunk ${filePath}`)
  }
  require.async = async (specifier) => {
    throw new Error(`unexpected require.async("${specifier}") from pure chunk ${filePath}`)
  }
  require.asset = (reference) => reference
  const exports = registration.factory(require)
  if (exports === null || typeof exports !== 'object') {
    throw new Error(`${filePath} factory returned no exports object`)
  }
  return exports
}

export function loadModule(fileName) {
  return materializeChunk(join(CLIENT_DIR, fileName))
}

export function pluginRoot() {
  return PLUGIN_ROOT
}

export function clientDir() {
  return CLIENT_DIR
}
