import { clamp, maskSensitive, formatTimeLabel } from './utils.js'
import { saveState } from './db.js'

export function addAuditLog(state, entry) {
  const isoTimestamp = entry.timestamp || new Date().toISOString()
  state.auditLogs.unshift({
    id: `audit-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    actorId: entry.actorId,
    actorRole: entry.actorRole,
    action: entry.action,
    resource: entry.resource,
    before: maskSensitive(entry.before ?? null),
    after: maskSensitive(entry.after ?? null),
    traceId: entry.traceId,
    timestamp: isoTimestamp,
    timestampLabel: formatTimeLabel(isoTimestamp)
  })
  if (state.auditLogs.length > 500) {
    state.auditLogs.length = 500
  }
}

export async function persistAudit(state, entry) {
  addAuditLog(state, entry)
  await saveState()
}

export function updateHelpfulScore(article, delta) {
  article.helpfulness = clamp(Number((article.helpfulness + delta).toFixed(2)), 0, 1)
}
