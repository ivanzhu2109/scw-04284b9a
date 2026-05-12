import { minutesBetween } from './utils.js'

export function buildAnalyticsSummary(state, windowDays = 30) {
  const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000
  const windowTickets = state.tickets.filter((ticket) => new Date(ticket.createdAt).getTime() >= cutoff)
  const resolved = windowTickets.filter((ticket) => ticket.resolvedAt)
  const averageResolutionMinutes = resolved.length
    ? Math.round(
        resolved.reduce((sum, ticket) => sum + minutesBetween(ticket.createdAt, ticket.resolvedAt), 0) / resolved.length
      )
    : 0

  const suggestionAcceptances = state.auditLogs.filter(
    (entry) => entry.action === 'suggestion.accepted' && new Date(entry.timestamp).getTime() >= cutoff
  ).length
  const suggestionDisplays = Math.max(
    suggestionAcceptances,
    state.auditLogs.filter((entry) => entry.action === 'workspace.suggestions.loaded' && new Date(entry.timestamp).getTime() >= cutoff).length
  )

  const agentBuckets = new Map()
  for (const ticket of resolved) {
    const userId = ticket.assignedTo || 'unassigned'
    const current = agentBuckets.get(userId) || { tickets: 0, minutes: 0 }
    current.tickets += 1
    current.minutes += minutesBetween(ticket.createdAt, ticket.resolvedAt)
    agentBuckets.set(userId, current)
  }

  const topArticles = [...state.articles]
    .sort((left, right) => right.helpfulness - left.helpfulness)
    .slice(0, 20)
    .map((article) => ({
      id: article.id,
      title: article.title,
      helpfulness: article.helpfulness
    }))

  const slaWarnings = windowTickets.reduce(
    (acc, ticket) => {
      const ageHours = minutesBetween(ticket.createdAt, new Date().toISOString()) / 60
      if (ticket.status !== 'resolved' && ageHours >= 8) acc.red += 1
      else if (ticket.status !== 'resolved' && ageHours >= 4) acc.yellow += 1
      return acc
    },
    { yellow: 0, red: 0 }
  )

  return {
    windowDays,
    averageResolutionMinutes,
    suggestionAcceptanceRate: suggestionDisplays ? suggestionAcceptances / suggestionDisplays : 0,
    acceptanceRate: suggestionDisplays ? suggestionAcceptances / suggestionDisplays : 0,
    topArticles,
    slaWarnings,
    perAgent: [...agentBuckets.entries()].map(([userId, stats]) => ({
      userId,
      ticketsResolved: stats.tickets,
      averageResolutionMinutes: stats.tickets ? Math.round(stats.minutes / stats.tickets) : 0
    }))
  }
}
