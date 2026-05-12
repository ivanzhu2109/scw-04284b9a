import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadState, getState, saveState } from './db.js'
import { getAuthorizedUser, loginUser, sanitizeUser, requireRole } from './auth.js'
import { buildSuggestions } from './suggestions.js'
import { buildKnowledgeTree, addArticle, listArticles, recordArticleFeedback } from './knowledgeBase.js'
import { buildAnalyticsSummary } from './analytics.js'
import { addAuditLog, persistAudit } from './audit.js'
import { decorateTicket, listWorkspaceTickets, reassignTicket, appendReply } from './tickets.js'
import { formatTraceId } from './utils.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const publicDir = path.resolve(__dirname, '..', 'public')

class ApiError extends Error {
  constructor(message, statusCode, code) {
    super(message)
    this.statusCode = statusCode
    this.code = code
  }
}

function wrap(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res, next)
    } catch (error) {
      next(error)
    }
  }
}

function userSummary(user) {
  return {
    id: user.id,
    displayName: user.displayName,
    role: user.role,
    team: user.team
  }
}

function jsonOk(res, data) {
  res.json({ ok: true, data })
}

function getTraceId(req, res) {
  const traceId = req.headers['x-trace-id'] || formatTraceId()
  res.setHeader('x-trace-id', traceId)
  return traceId
}

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '1mb' }))

await loadState()

app.use((req, res, next) => {
  req.traceId = getTraceId(req, res)
  next()
})

app.get('/api/health', (req, res) => {
  jsonOk(res, { status: 'ok', traceId: req.traceId })
})

app.post(
  '/api/login',
  wrap(async (req, res) => {
    const state = getState()
    const result = await loginUser(
      state,
      { username: req.body.username, password: req.body.password },
      req.traceId
    )
    await saveState()
    jsonOk(res, result)
  })
)

app.get(
  '/api/me',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) {
      throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    }
    jsonOk(res, { user: sanitizeUser(user) })
  })
)

app.get(
  '/api/workspace',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) {
      throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    }

    const ticketId = req.query.ticketId || null
    const tickets = listWorkspaceTickets(state, user)
    const selectedTicket = ticketId
      ? tickets.find((ticket) => ticket.id === ticketId) || tickets[0] || null
      : tickets[0] || null

    const boot = {
      user: sanitizeUser(user),
      tickets,
      suggestions: selectedTicket ? buildSuggestions(state, selectedTicket) : [],
      templates: state.templates,
      snippets: state.snippets[user.id] || [],
      knowledgeTree: buildKnowledgeTree(state.articles),
      assignableUsers: state.users
        .filter((entry) => entry.role !== 'agent' || entry.team === user.team || user.role === 'admin')
        .map(userSummary),
      analytics: buildAnalyticsSummary(state, Number(req.query.window || 30))
    }

    if (selectedTicket) {
      addAuditLog(state, {
        actorId: user.id,
        actorRole: user.role,
        action: 'workspace.suggestions.loaded',
        resource: `ticket:${selectedTicket.id}`,
        before: null,
        after: { suggestions: boot.suggestions.map((entry) => entry.id) },
        traceId: req.traceId
      })
      await saveState()
    }

    jsonOk(res, boot)
  })
)

app.get(
  '/api/tickets',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    jsonOk(res, { tickets: listWorkspaceTickets(state, user) })
  })
)

app.post(
  '/api/tickets/:ticketId/reassign',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    const ticket = state.tickets.find((entry) => entry.id === req.params.ticketId)
    if (!ticket) throw new ApiError('Ticket not found', 404, 'TICKET_NOT_FOUND')

    const beforeTicket = { assignedTo: ticket.assignedTo, version: ticket.version }
    const change = reassignTicket(state, ticket, req.body.assignedTo, user)
    await persistAudit(state, {
      actorId: user.id,
      actorRole: user.role,
      action: 'ticket.reassigned',
      resource: `ticket:${ticket.id}`,
      before: beforeTicket,
      after: change.after,
      traceId: req.traceId
    })
    await saveState()
    jsonOk(res, { ticket: decorateTicket(ticket, state.users), change })
  })
)

app.post(
  '/api/tickets/:ticketId/reply',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    const ticket = state.tickets.find((entry) => entry.id === req.params.ticketId)
    if (!ticket) throw new ApiError('Ticket not found', 404, 'TICKET_NOT_FOUND')

    const change = appendReply(ticket, String(req.body.body || ''), user)
    await persistAudit(state, {
      actorId: user.id,
      actorRole: user.role,
      action: 'ticket.reply.sent',
      resource: `ticket:${ticket.id}`,
      before: null,
      after: change.after,
      traceId: req.traceId
    })
    await saveState()
    jsonOk(res, { ticket: decorateTicket(ticket, state.users) })
  })
)

app.get(
  '/api/suggestions',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    const ticket = state.tickets.find((entry) => entry.id === req.query.ticketId)
    if (!ticket) throw new ApiError('Ticket not found', 404, 'TICKET_NOT_FOUND')
    jsonOk(res, { suggestions: buildSuggestions(state, ticket) })
  })
)

app.post(
  '/api/suggestions/:suggestionId/feedback',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    const article = state.articles.find((entry) => entry.id === req.params.suggestionId)
    if (article) {
      const beforeHelpfulness = article.helpfulness
      recordArticleFeedback(article, Number(req.body.score || 0))
      await persistAudit(state, {
        actorId: user.id,
        actorRole: user.role,
        action: req.body.score > 0 ? 'suggestion.accepted' : 'suggestion.rejected',
        resource: `article:${article.id}`,
        before: { helpfulness: beforeHelpfulness },
        after: { helpfulness: article.helpfulness },
        traceId: req.traceId
      })
      await saveState()
    }
    jsonOk(res, { ok: true })
  })
)

app.get(
  '/api/knowledge-base/articles',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    jsonOk(res, { articles: listArticles(state) })
  })
)

app.post(
  '/api/knowledge-base/articles',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    requireRole(user, ['admin'])
    const article = addArticle(state, req.body)
    await persistAudit(state, {
      actorId: user.id,
      actorRole: user.role,
      action: 'knowledge.article.created',
      resource: `article:${article.id}`,
      before: null,
      after: article,
      traceId: req.traceId
    })
    await saveState()
    jsonOk(res, { article })
  })
)

app.get(
  '/api/analytics/summary',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    requireRole(user, ['admin', 'supervisor'])
    jsonOk(res, buildAnalyticsSummary(state, Number(req.query.window || 30)))
  })
)

app.get(
  '/api/audit',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    requireRole(user, ['admin', 'supervisor'])
    jsonOk(res, { auditLogs: state.auditLogs.slice(0, 100) })
  })
)

app.get(
  '/api/users',
  wrap(async (req, res) => {
    const state = getState()
    const user = getAuthorizedUser(state, req.headers.authorization)
    if (!user) throw new ApiError('Unauthorized', 401, 'AUTH_REQUIRED')
    requireRole(user, ['admin'])
    jsonOk(res, { users: state.users.map(sanitizeUser) })
  })
)

app.use(express.static(publicDir))

app.get('*', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'))
})

app.use((error, req, res, next) => {
  const statusCode = error.statusCode || 500
  const code = error.code || 'UNEXPECTED_ERROR'
  res.status(statusCode).json({
    ok: false,
    error: {
      code,
      message: error.message || 'Unexpected error',
      traceId: req.traceId || null
    }
  })
})

const port = Number(process.env.PORT || 8080)
app.listen(port, '0.0.0.0', () => {
  console.log(`Support Copilot Workbench listening on http://0.0.0.0:${port}`)
})
