import { clamp } from './utils.js'

const STOPWORDS = new Set(
  [
    'a',
    'about',
    'above',
    'after',
    'again',
    'against',
    'all',
    'am',
    'an',
    'and',
    'any',
    'are',
    'as',
    'at',
    'be',
    'because',
    'been',
    'before',
    'being',
    'below',
    'between',
    'both',
    'but',
    'by',
    'can',
    'could',
    'did',
    'do',
    'does',
    'doing',
    'down',
    'during',
    'each',
    'few',
    'for',
    'from',
    'further',
    'had',
    'has',
    'have',
    'having',
    'he',
    'her',
    'here',
    'hers',
    'herself',
    'him',
    'himself',
    'his',
    'how',
    'i',
    'if',
    'in',
    'into',
    'is',
    'it',
    'its',
    'itself',
    'just',
    'me',
    'more',
    'most',
    'my',
    'myself',
    'no',
    'nor',
    'not',
    'of',
    'off',
    'on',
    'once',
    'only',
    'or',
    'other',
    'our',
    'ours',
    'ourselves',
    'out',
    'over',
    'own',
    'same',
    'she',
    'should',
    'so',
    'some',
    'such',
    'than',
    'that',
    'the',
    'their',
    'theirs',
    'them',
    'themselves',
    'then',
    'there',
    'these',
    'they',
    'this',
    'those',
    'through',
    'to',
    'too',
    'under',
    'until',
    'up',
    'very',
    'was',
    'we',
    'were',
    'what',
    'when',
    'where',
    'which',
    'while',
    'who',
    'whom',
    'why',
    'with',
    'would',
    'you',
    'your',
    'yours',
    'yourself',
    'yourselves',
    'couldn',
    'didn',
    'doesn',
    'hadn',
    'hasn',
    'haven',
    'isn',
    'ma',
    'mightn',
    'mustn',
    'needn',
    'shan',
    'shouldn',
    'wasn',
    'weren',
    'won',
    'wouldn'
  ]
)

function tokenize(text) {
  return String(text)
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    ?.filter((token) => token.length > 2 && !STOPWORDS.has(token))
    .map((token) => token.replace(/(ing|ed|es|s)$/u, ''))
    .filter(Boolean) || []
}

function scoreDocument(queryTokens, documentTokens, docFrequency, totalDocs) {
  const counts = new Map()
  for (const token of documentTokens) {
    counts.set(token, (counts.get(token) || 0) + 1)
  }

  let score = 0
  for (const token of queryTokens) {
    const tf = counts.get(token) || 0
    if (!tf) continue
    const idf = Math.log((1 + totalDocs) / (1 + (docFrequency.get(token) || 0))) + 1
    score += tf * idf
  }

  return clamp(score / 10, 0, 1)
}

function articleTokens(article) {
  return tokenize([article.title, article.body, ...(article.tags || [])].join(' '))
}

function ticketTokens(ticket) {
  return tokenize([ticket.subject, ticket.body, ...(ticket.tags || [])].join(' '))
}

export function buildSuggestions(state, ticket, threshold = 0.15) {
  const queryTokens = ticketTokens(ticket)
  const docs = state.articles.map((article) => ({
    type: 'article',
    item: article,
    tokens: articleTokens(article)
  }))

  const resolvedTickets = state.tickets.filter((entry) => entry.status === 'resolved')
  for (const resolved of resolvedTickets) {
    docs.push({
      type: 'ticket',
      item: resolved,
      tokens: tokenize([resolved.subject, resolved.resolution, resolved.body, ...(resolved.tags || [])].join(' '))
    })
  }

  const docFrequency = new Map()
  for (const doc of docs) {
    for (const token of new Set(doc.tokens)) {
      docFrequency.set(token, (docFrequency.get(token) || 0) + 1)
    }
  }

  const scored = docs
    .map((doc) => ({
      ...doc,
      score: scoreDocument(queryTokens, doc.tokens, docFrequency, docs.length)
    }))
    .filter((entry) => entry.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)

  return scored.map((entry) => {
    if (entry.type === 'article') {
      return {
        id: entry.item.id,
        kind: 'article',
        title: entry.item.title,
        preview: entry.item.body.slice(0, 140),
        tags: entry.item.tags,
        score: entry.score,
        helpfulness: entry.item.helpfulness
      }
    }
    return {
      id: entry.item.id,
      kind: 'reference',
      title: entry.item.subject,
      preview: entry.item.resolution || entry.item.body.slice(0, 140),
      tags: entry.item.tags,
      score: entry.score,
      helpfulness: null
    }
  })
}
