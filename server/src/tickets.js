import { minutesBetween, ticketAgeHours, toCreatedLabel } from './utils.js'

export function decorateTicket(ticket, users, now = new Date()) {
  const assignee = users.find((user) => user.id === ticket.assignedTo)
  return {
    ...ticket,
    createdLabel: toCreatedLabel(ticket.createdAt),
    ageHours: Number(ticketAgeHours(ticket, now).toFixed(1)),
    assignedToLabel: assignee ? `${assignee.displayName} (${assignee.role})` : 'Unassigned',
    slaState: ticketAgeHours(ticket, now) >= 8 ? 'red' : ticketAgeHours(ticket, now) >= 4 ? 'yellow' : 'green',
    ageMinutes: minutesBetween(ticket.createdAt, now.toISOString())
  }
}

export function listWorkspaceTickets(state, user) {
  const now = new Date()
  const visible = state.tickets.filter((ticket) => {
    if (user.role === 'admin') return true
    if (user.role === 'supervisor') return ticket.team === user.team
    return ticket.assignedTo === user.id
  })

  return visible
    .sort((left, right) => right.priority - left.priority || new Date(right.createdAt) - new Date(left.createdAt))
    .map((ticket) => decorateTicket(ticket, state.users, now))
}

export function getVisibleTicket(state, user, ticketId) {
  const ticket = state.tickets.find((entry) => entry.id === ticketId)
  if (!ticket) return null
  if (user.role === 'admin') return decorateTicket(ticket, state.users)
  if (user.role === 'supervisor' && ticket.team === user.team) return decorateTicket(ticket, state.users)
  if (ticket.assignedTo === user.id) return decorateTicket(ticket, state.users)
  return null
}

export function canReassign(user, ticket) {
  return user.role === 'admin' || user.role === 'supervisor'
}

export function reassignTicket(state, ticket, assignedTo, user) {
  if (!canReassign(user, ticket)) {
    const error = new Error('Reassignment not allowed')
    error.statusCode = 403
    error.code = 'TICKET_FORBIDDEN'
    throw error
  }
  const before = { assignedTo: ticket.assignedTo, version: ticket.version }
  ticket.assignedTo = assignedTo
  ticket.version += 1
  return { before, after: { assignedTo, version: ticket.version } }
}

export function appendReply(ticket, body, user) {
  ticket.lastReply = body
  ticket.status = 'pending'
  ticket.version += 1
  ticket.repliedBy = user.id
  return {
    before: null,
    after: {
      lastReply: body.slice(0, 120),
      status: ticket.status,
      version: ticket.version
    }
  }
}
