// 阅读统计：按天累计时长、累计字数、按书记录字数，并计算连续阅读天数。
// 判定“真的在读”由页面侧负责（可见性 + 最近操作时间），这里只负责数据累加与持久化。

const STATS_KEY = 'nexus-notes-reading-stats'

export function todayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function safeNumber(value, max = Number.MAX_SAFE_INTEGER) {
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0) return 0
  return Math.min(Math.floor(num), max)
}

export function emptyStats() {
  return { totalSeconds: 0, totalChars: 0, days: {}, bookChars: {}, updatedAt: null }
}

export function sanitizeReadingStats(raw) {
  if (!raw || typeof raw !== 'object') return emptyStats()
  const days = {}
  if (raw.days && typeof raw.days === 'object') {
    for (const [key, value] of Object.entries(raw.days)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
        const seconds = safeNumber(value, 86400)
        if (seconds > 0) days[key] = seconds
      }
    }
  }
  const bookChars = {}
  if (raw.bookChars && typeof raw.bookChars === 'object') {
    for (const [key, value] of Object.entries(raw.bookChars)) {
      if (typeof key === 'string' && key) {
        const chars = safeNumber(value)
        if (chars > 0) bookChars[key] = chars
      }
    }
  }
  return {
    totalSeconds: safeNumber(raw.totalSeconds),
    totalChars: safeNumber(raw.totalChars),
    days,
    bookChars,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  }
}

export function loadReadingStats() {
  try {
    const raw = localStorage.getItem(STATS_KEY)
    if (!raw) return emptyStats()
    return sanitizeReadingStats(JSON.parse(raw))
  } catch {
    return emptyStats()
  }
}

export function saveReadingStats(stats) {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats))
    return true
  } catch {
    return false
  }
}

// 累加一次活跃时段与阅读字数，返回新对象（不修改入参）
export function recordActivity(stats, { seconds = 0, chars = 0, bookId = '', now = new Date() } = {}) {
  const base = sanitizeReadingStats(stats)
  const addSeconds = safeNumber(seconds, 3600)
  const addChars = safeNumber(chars)
  if (addSeconds === 0 && addChars === 0) return base
  const key = todayKey(now)
  const next = {
    totalSeconds: base.totalSeconds + addSeconds,
    totalChars: base.totalChars + addChars,
    days: { ...base.days },
    bookChars: { ...base.bookChars },
    updatedAt: now.toISOString(),
  }
  if (addSeconds > 0) next.days[key] = Math.min(86400, (next.days[key] || 0) + addSeconds)
  if (addChars > 0 && bookId) next.bookChars[bookId] = (next.bookChars[bookId] || 0) + addChars
  return next
}

// 连续阅读天数：从今天（没读则从昨天）向前数连续有记录的天数
export function computeStreak(stats, now = new Date()) {
  const days = (stats && stats.days) || {}
  let cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (!days[todayKey(cursor)]) {
    cursor = new Date(cursor.getTime() - 24 * 60 * 60 * 1000)
  }
  let streak = 0
  while (days[todayKey(cursor)]) {
    streak++
    cursor = new Date(cursor.getTime() - 24 * 60 * 60 * 1000)
  }
  return streak
}

export function computeTodaySeconds(stats, now = new Date()) {
  const days = (stats && stats.days) || {}
  return days[todayKey(now)] || 0
}

export function clearReadingStats() {
  try {
    localStorage.removeItem(STATS_KEY)
  } catch {}
  return emptyStats()
}

export function formatDuration(totalSeconds) {
  const seconds = safeNumber(totalSeconds)
  if (seconds < 60) return seconds > 0 ? '不到 1 分钟' : '0 分钟'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest > 0 ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`
}

export function formatChars(chars) {
  const num = safeNumber(chars)
  if (num < 10000) return `${num} 字`
  return `${(num / 10000).toFixed(1)} 万字`
}
