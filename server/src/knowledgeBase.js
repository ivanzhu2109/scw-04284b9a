import { updateHelpfulScore } from './audit.js'

export function buildKnowledgeTree(articles) {
  const map = new Map()
  for (const article of articles) {
    const path = article.categoryPath?.slice(0, 3) || ['Unsorted']
    const key = path.join(' / ')
    map.set(key, (map.get(key) || 0) + 1)
  }
  return [...map.entries()].map(([key, count]) => ({
    path: key.split(' / '),
    count
  }))
}

export function listArticles(state) {
  return state.articles
}

export function addArticle(state, article) {
  const next = {
    id: `a-${Date.now()}`,
    title: article.title,
    body: article.body,
    tags: article.tags || [],
    categoryPath: article.categoryPath?.slice(0, 3) || ['Unsorted'],
    helpfulness: 0.5
  }
  state.articles.unshift(next)
  return next
}

export function recordArticleFeedback(article, score) {
  updateHelpfulScore(article, score > 0 ? 0.03 : -0.04)
}
