export function deepClone(value) {
  return JSON.parse(JSON.stringify(value))
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function minutesBetween(start, end) {
  return Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000))
}

export function hoursBetween(start, end) {
  return minutesBetween(start, end) / 60
}

export function formatTimeLabel(isoDate) {
  const date = new Date(isoDate)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const year = date.getFullYear()
  let hour = date.getHours()
  const minute = String(date.getMinutes()).padStart(2, '0')
  const suffix = hour >= 12 ? 'PM' : 'AM'
  hour = hour % 12 || 12
  return `${month}/${day}/${year} ${String(hour).padStart(2, '0')}:${minute} ${suffix}`
}

export function toCreatedLabel(isoDate) {
  return formatTimeLabel(isoDate)
}

export function simpleStem(token) {
  return token
    .replace(/(ingly|edly|ing|edly|edly|ed|ly|es|s)$/u, '')
    .replace(/(ation|tion|ment)$/u, '')
}

export function maskString(value) {
  if (typeof value !== 'string' || value.length <= 4) return value
  const start = value.slice(0, 2)
  const end = value.slice(-2)
  return `${start}***${end}`
}

export function maskSensitive(value) {
  if (Array.isArray(value)) {
    return value.map((item) => maskSensitive(item))
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        if (/email|phone|contact|name/i.test(key)) {
          return [key, maskString(String(item))]
        }
        return [key, maskSensitive(item)]
      })
    )
  }
  return value
}

export function formatTraceId() {
  return crypto.randomUUID().slice(0, 8)
}

export function ticketAgeHours(ticket, now = new Date()) {
  return hoursBetween(ticket.createdAt, now.toISOString())
}
