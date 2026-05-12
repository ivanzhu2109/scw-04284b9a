import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { persistAudit } from './audit.js'
import { saveState } from './db.js'

const MAX_FAILURES = 5
const LOCK_MINUTES = 15

export function sanitizeUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    team: user.team
  }
}

export function getUserByToken(state, token) {
  const userId = state.sessions[token]
  if (!userId) return null
  return state.users.find((user) => user.id === userId) || null
}

export function requireRole(user, roles) {
  if (!roles.includes(user.role)) {
    const error = new Error('Insufficient permissions')
    error.statusCode = 403
    error.code = 'AUTH_FORBIDDEN'
    throw error
  }
}

export async function loginUser(state, { username, password }, traceId) {
  const user = state.users.find((entry) => entry.username === username)
  if (!user) {
    const error = new Error('Invalid username or password')
    error.statusCode = 401
    error.code = 'AUTH_INVALID'
    throw error
  }

  const lockedUntil = user.lockedUntil ? new Date(user.lockedUntil) : null
  if (lockedUntil && lockedUntil.getTime() > Date.now()) {
    const error = new Error('Account is locked for 15 minutes')
    error.statusCode = 423
    error.code = 'AUTH_LOCKED'
    throw error
  }

  const ok = await bcrypt.compare(password, user.passwordHash)
  if (!ok) {
    user.failedAttempts += 1
    if (user.failedAttempts >= MAX_FAILURES) {
      const lockUntil = new Date(Date.now() + LOCK_MINUTES * 60000)
      user.lockedUntil = lockUntil.toISOString()
    }
    await persistAudit(state, {
      actorId: user.id,
      actorRole: user.role,
      action: 'auth.login.failed',
      resource: `user:${user.id}`,
      before: { failedAttempts: user.failedAttempts - 1 },
      after: { failedAttempts: user.failedAttempts, lockedUntil: user.lockedUntil },
      traceId
    })
    await saveState()
    const error = new Error('Invalid username or password')
    error.statusCode = 401
    error.code = 'AUTH_INVALID'
    throw error
  }

  user.failedAttempts = 0
  user.lockedUntil = null
  const token = crypto.randomUUID()
  state.sessions[token] = user.id
  await persistAudit(state, {
    actorId: user.id,
    actorRole: user.role,
    action: 'auth.login.success',
    resource: `user:${user.id}`,
    before: null,
    after: { token },
    traceId
  })
  await saveState()
  return { token, user: sanitizeUser(user) }
}

export function getAuthorizedUser(state, authorizationHeader) {
  const token = authorizationHeader?.startsWith('Bearer ') ? authorizationHeader.slice(7) : null
  if (!token) return null
  return getUserByToken(state, token)
}
