import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInitialState } from './seed.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const dataDir = path.resolve(__dirname, '..', 'data')
const statePath = path.join(dataDir, 'state.json')

let state

function normalizeState(input) {
  return {
    users: input.users || [],
    tickets: input.tickets || [],
    articles: input.articles || [],
    templates: input.templates || [],
    auditLogs: input.auditLogs || [],
    sessions: input.sessions || {},
    snippets: input.snippets || {}
  }
}

export async function loadState() {
  await mkdir(dataDir, { recursive: true })
  try {
    const raw = await readFile(statePath, 'utf8')
    state = normalizeState(JSON.parse(raw))
  } catch {
    state = normalizeState(await createInitialState())
    await saveState()
  }
  return state
}

export function getState() {
  if (!state) {
    throw new Error('State not loaded')
  }
  return state
}

export async function saveState() {
  if (!state) return
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}
