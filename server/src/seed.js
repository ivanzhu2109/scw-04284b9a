import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const seedPath = path.resolve(__dirname, '..', 'data', 'seed.json')

export async function loadSeedBlueprint() {
  const raw = await readFile(seedPath, 'utf8')
  return JSON.parse(raw)
}

export async function createInitialState() {
  const seed = await loadSeedBlueprint()
  const users = seed.users.map((user) => ({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    team: user.team,
    passwordHash: bcrypt.hashSync(user.password, 10),
    failedAttempts: 0,
    lockedUntil: null
  }))

  return {
    users,
    tickets: seed.tickets.map((ticket) => ({
      ...ticket,
      activeTicket: false
    })),
    articles: seed.articles,
    templates: seed.templates,
    auditLogs: seed.auditLogs || [],
    sessions: seed.sessions || {},
    snippets: seed.snippets || {}
  }
}
