<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const tokenKey = 'scw.token'
const userKey = 'scw.user'

const token = ref(localStorage.getItem(tokenKey) || '')
const user = ref(JSON.parse(localStorage.getItem(userKey) || 'null'))
const boot = ref(null)
const activeTicketId = ref(null)
const composeText = ref('')
const loginForm = ref({
  username: 'agent1',
  password: 'agent123'
})
const loading = ref(false)
const error = ref('')
const pollHandle = ref(null)

const activeTicket = computed(() => {
  if (!boot.value) return null
  return boot.value.tickets.find((ticket) => ticket.id === activeTicketId.value) || boot.value.tickets[0] || null
})

const visibleSuggestions = computed(() => boot.value?.suggestions || [])
const visibleTemplates = computed(() => boot.value?.templates || [])
const quickSnippets = computed(() => boot.value?.snippets || [])
const analytics = computed(() => boot.value?.analytics || null)
const knowledgeTree = computed(() => boot.value?.knowledgeTree || [])

function authHeaders() {
  return token.value ? { Authorization: `Bearer ${token.value}` } : {}
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...(options.headers || {})
    },
    ...options
  })
  const payload = await response.json()
  if (!response.ok) {
    throw new Error(payload?.error?.message || 'Request failed')
  }
  return payload.data
}

async function login() {
  loading.value = true
  error.value = ''
  try {
    const result = await requestJson('/api/login', {
      method: 'POST',
      body: JSON.stringify(loginForm.value)
    })
    token.value = result.token
    user.value = result.user
    localStorage.setItem(tokenKey, token.value)
    localStorage.setItem(userKey, JSON.stringify(user.value))
    await loadWorkspace()
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function loadWorkspace() {
  if (!token.value) return
  const ticketId = activeTicketId.value || ''
  boot.value = await requestJson(`/api/workspace${ticketId ? `?ticketId=${ticketId}` : ''}`)
  if (!activeTicketId.value && boot.value.tickets.length > 0) {
    activeTicketId.value = boot.value.tickets[0].id
  }
  if (activeTicketId.value && !boot.value.tickets.some((ticket) => ticket.id === activeTicketId.value)) {
    activeTicketId.value = boot.value.tickets[0]?.id || null
  }
}

async function loadActiveTicket() {
  if (!token.value || !activeTicketId.value) return
  boot.value = await requestJson(`/api/workspace?ticketId=${activeTicketId.value}`)
}

async function chooseTicket(ticket) {
  activeTicketId.value = ticket.id
  await loadActiveTicket()
}

async function applyTemplate(template) {
  if (!activeTicket.value) return
  const replacements = {
    '{{customer_name}}': activeTicket.value.customerName,
    '{{product_name}}': activeTicket.value.productName,
    '{{ticket_id}}': activeTicket.value.id
  }
  composeText.value = Object.entries(replacements).reduce(
    (text, [needle, value]) => text.split(needle).join(value),
    template.body
  )
}

async function sendReply() {
  if (!activeTicket.value || !composeText.value.trim()) return
  await requestJson(`/api/tickets/${activeTicket.value.id}/reply`, {
    method: 'POST',
    body: JSON.stringify({ body: composeText.value })
  })
  composeText.value = ''
  await loadActiveTicket()
}

async function rateSuggestion(suggestion, score) {
  await requestJson(`/api/suggestions/${suggestion.id}/feedback`, {
    method: 'POST',
    body: JSON.stringify({
      ticketId: activeTicket.value?.id || null,
      score
    })
  })
  await loadActiveTicket()
}

async function reassign(ticket, assignedTo) {
  await requestJson(`/api/tickets/${ticket.id}/reassign`, {
    method: 'POST',
    body: JSON.stringify({ assignedTo })
  })
  await loadWorkspace()
}

function startPolling() {
  stopPolling()
  pollHandle.value = window.setInterval(() => {
    if (activeTicketId.value) {
      loadActiveTicket().catch(() => {})
    }
  }, 2000)
}

function stopPolling() {
  if (pollHandle.value) {
    window.clearInterval(pollHandle.value)
    pollHandle.value = null
  }
}

watch(activeTicketId, () => {
  if (token.value && activeTicketId.value) {
    loadActiveTicket().catch(() => {})
  }
})

onMounted(async () => {
  if (token.value) {
    try {
      await loadWorkspace()
    } catch (err) {
      token.value = ''
      user.value = null
      localStorage.removeItem(tokenKey)
      localStorage.removeItem(userKey)
    }
  }
  startPolling()
})

onBeforeUnmount(() => stopPolling())

function logout() {
  token.value = ''
  user.value = null
  boot.value = null
  activeTicketId.value = null
  localStorage.removeItem(tokenKey)
  localStorage.removeItem(userKey)
}

function slaClass(ticket) {
  const ageHours = ticket.ageHours || 0
  if (ageHours >= 8) return 'sla sla-red'
  if (ageHours >= 4) return 'sla sla-yellow'
  return 'sla sla-green'
}
</script>

<template>
  <div class="shell">
    <aside class="hero">
      <div class="hero__mark">SCW</div>
      <h1>Support Copilot Workbench</h1>
      <p>
        Fast local ticket resolution with ranked knowledge articles, role-aware access, and
        live polling.
      </p>
      <div class="hero__stats" v-if="boot">
        <div>
          <strong>{{ boot.tickets.length }}</strong>
          <span>Open tickets</span>
        </div>
        <div>
          <strong>{{ visibleSuggestions.length }}</strong>
          <span>Top suggestions</span>
        </div>
        <div>
          <strong>{{ analytics?.averageResolutionMinutes ?? 0 }}m</strong>
          <span>Avg resolve</span>
        </div>
      </div>
      <div class="login-card" v-if="!user">
        <h2>Sign in</h2>
        <label>
          Username
          <input v-model="loginForm.username" autocomplete="username" />
        </label>
        <label>
          Password
          <input v-model="loginForm.password" type="password" autocomplete="current-password" />
        </label>
        <button @click="login" :disabled="loading">{{ loading ? 'Signing in...' : 'Enter workspace' }}</button>
        <p class="error" v-if="error">{{ error }}</p>
      </div>
      <div class="login-card" v-else>
        <div class="user-row">
          <div>
            <h2>{{ user.displayName }}</h2>
            <span>{{ user.role }}</span>
          </div>
          <button class="ghost" @click="logout">Logout</button>
        </div>
        <p class="muted">Agents see their queue, supervisors can reassign, admins can manage the library.</p>
      </div>
    </aside>

    <main class="workspace" v-if="user && boot">
      <section class="pane inbox">
        <div class="pane__header">
          <h2>Ticket Inbox</h2>
          <span class="chip">polled every 2s</span>
        </div>
        <div class="ticket-list">
          <button
            v-for="ticket in boot.tickets"
            :key="ticket.id"
            class="ticket"
            :class="{ active: activeTicketId === ticket.id }"
            @click="chooseTicket(ticket)"
          >
            <div class="ticket__top">
              <strong>{{ ticket.customerName }}</strong>
              <span :class="slaClass(ticket)">{{ ticket.priority }}</span>
            </div>
            <div class="ticket__subject">{{ ticket.subject }}</div>
            <div class="ticket__meta">
              <span>{{ ticket.createdLabel }}</span>
              <span>{{ ticket.status }}</span>
            </div>
          </button>
        </div>
      </section>

      <section class="pane copilot" v-if="activeTicket">
        <div class="pane__header">
          <div>
            <h2>Copilot</h2>
            <p>{{ activeTicket.subject }}</p>
          </div>
          <span class="chip">{{ activeTicket.assignedToLabel }}</span>
        </div>

        <div class="suggestion-list">
          <article v-for="suggestion in visibleSuggestions" :key="suggestion.id" class="suggestion">
            <div class="suggestion__head">
              <strong>{{ suggestion.title }}</strong>
              <span>{{ suggestion.score.toFixed(2) }}</span>
            </div>
            <p>{{ suggestion.preview }}</p>
            <div class="chips">
              <span v-for="tag in suggestion.tags" :key="tag" class="chip chip--soft">{{ tag }}</span>
            </div>
            <div class="actions">
              <button @click="rateSuggestion(suggestion, 1)">Helpful</button>
              <button class="ghost" @click="rateSuggestion(suggestion, -1)">Not useful</button>
            </div>
          </article>
        </div>

        <div class="composer">
          <div class="pane__header">
            <h3>Response draft</h3>
            <span class="chip">{{ visibleTemplates.length }} templates</span>
          </div>
          <div class="template-row">
            <button
              v-for="template in visibleTemplates"
              :key="template.id"
              class="ghost"
              @click="applyTemplate(template)"
            >
              {{ template.title }}
            </button>
          </div>
          <textarea v-model="composeText" rows="6" placeholder="Type a reply or apply a template..."></textarea>
          <div class="actions">
            <button @click="sendReply">Send reply</button>
          </div>
        </div>
      </section>

      <section class="pane side">
        <div class="pane__header">
          <h2>Workspace</h2>
          <span class="chip">{{ user.role }}</span>
        </div>
        <div class="side-card">
          <h3>Quick snippets</h3>
          <ul>
            <li v-for="snippet in quickSnippets" :key="snippet.id">{{ snippet.title }}</li>
          </ul>
        </div>
        <div class="side-card" v-if="user.role !== 'agent'">
          <h3>Knowledge tree</h3>
          <ul class="tree">
            <li v-for="node in knowledgeTree" :key="node.path.join(' / ')">
              <strong>{{ node.path.join(' / ') }}</strong>
              <span>{{ node.count }} articles</span>
            </li>
          </ul>
        </div>
        <div class="side-card" v-if="analytics">
          <h3>Analytics</h3>
          <dl>
            <div>
              <dt>Acceptance rate</dt>
              <dd>{{ Math.round(analytics.acceptanceRate * 100) }}%</dd>
            </div>
            <div>
              <dt>Yellow alerts</dt>
              <dd>{{ analytics.slaWarnings.yellow }}</dd>
            </div>
            <div>
              <dt>Red alerts</dt>
              <dd>{{ analytics.slaWarnings.red }}</dd>
            </div>
          </dl>
        </div>
        <div class="side-card" v-if="user.role === 'supervisor' || user.role === 'admin'">
          <h3>Reassign</h3>
          <button
            v-for="assignee in boot.assignableUsers"
            :key="assignee.id"
            class="ghost ghost--full"
            @click="reassign(activeTicket, assignee.id)"
          >
            {{ assignee.displayName }}
          </button>
        </div>
      </section>
    </main>

    <main class="workspace workspace--empty" v-else-if="!user">
      <section class="pane welcome">
        <h2>Working set</h2>
        <p>
          Open the local login form to load tickets, suggestions, templates, and performance
          metrics.
        </p>
      </section>
    </main>
  </div>
</template>
