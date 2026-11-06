// 网页阅读入口数据：内置官方入口 + 用户自建入口。
// 这里只做纯数据处理（地址补全/校验、名称冲突、持久化读写），
// 便于单独验证，UI 只负责展示与交互。

// 内置入口固定不可删改，只打开各站点官方网页版
export const WEB_READER_PRESETS = [
  { name: '七猫免费小说', url: 'https://www.qimao.com/' },
  { name: '番茄免费小说', url: 'https://fanqienovel.com/' },
]

export const WEB_READER_ENTRIES_KEY = 'nexus-notes-web-reader-entries'
export const WEB_READER_LAST_URL_KEY = 'nexus-notes-web-reader-url'

const SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:/
const MAX_NAME_LENGTH = 40

// 补全协议、校验地址。返回 { ok, url } 或 { ok: false, error }
export function normalizeWebReaderUrl(raw) {
  if (typeof raw !== 'string') return { ok: false, error: '请输入网页地址' }
  let value = raw.trim()
  if (!value) return { ok: false, error: '请输入网页地址' }
  if (/\s/.test(value)) return { ok: false, error: '地址中不能包含空格，请检查后重试' }

  // 用户没写协议时自动补 https://，例如 www.qimao.com → https://www.qimao.com
  if (!SCHEME_PATTERN.test(value)) value = `https://${value}`

  let parsed
  try {
    parsed = new URL(value)
  } catch {
    return { ok: false, error: '地址格式无效，请填写完整网址，例如 https://www.example.com' }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: '只支持 http/https 地址' }
  }
  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    return { ok: false, error: '地址缺少有效域名，请检查后重试' }
  }
  return { ok: true, url: parsed.toString() }
}

// 校验名称：非空、长度上限、与内置入口或其它自建入口重名（编辑时排除自身）
export function validateEntryName(name, entries, editingId) {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed) return { ok: false, error: '请填写入口名称' }
  if (trimmed.length > MAX_NAME_LENGTH) {
    return { ok: false, error: `名称最多 ${MAX_NAME_LENGTH} 个字符` }
  }
  const taken = new Set(
    [
      ...WEB_READER_PRESETS.map(item => item.name),
      ...(entries || []).filter(item => item.id !== editingId).map(item => item.name),
    ].map(item => item.toLowerCase())
  )
  if (taken.has(trimmed.toLowerCase())) {
    return { ok: false, error: `名称「${trimmed}」已存在，请换一个` }
  }
  return { ok: true, name: trimmed }
}

export function createEntryId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
  } catch {}
  return `entry_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

// 读取本地存储时做一次清洗：丢弃格式错误、重名或地址非法的记录，
// 避免手工改坏数据或旧版本残留导致整块功能不可用。
export function sanitizeStoredEntries(raw) {
  if (!Array.isArray(raw)) return []
  const seenNames = new Set(WEB_READER_PRESETS.map(item => item.name.toLowerCase()))
  const seenIds = new Set()
  const list = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, MAX_NAME_LENGTH) : ''
    if (!name) continue
    const normalized = normalizeWebReaderUrl(item.url)
    if (!normalized.ok) continue
    const nameKey = name.toLowerCase()
    if (seenNames.has(nameKey)) continue
    let id = typeof item.id === 'string' && item.id ? item.id : createEntryId()
    if (seenIds.has(id)) id = createEntryId()
    seenNames.add(nameKey)
    seenIds.add(id)
    list.push({ id, name, url: normalized.url })
  }
  return list
}

export function loadWebReaderEntries() {
  try {
    const raw = localStorage.getItem(WEB_READER_ENTRIES_KEY)
    if (!raw) return []
    return sanitizeStoredEntries(JSON.parse(raw))
  } catch {
    return []
  }
}

export function saveWebReaderEntries(entries) {
  try {
    localStorage.setItem(WEB_READER_ENTRIES_KEY, JSON.stringify(entries))
    return true
  } catch {
    return false
  }
}

export function loadLastWebReaderUrl() {
  try {
    return localStorage.getItem(WEB_READER_LAST_URL_KEY) || WEB_READER_PRESETS[0].url
  } catch {
    return WEB_READER_PRESETS[0].url
  }
}

export function saveLastWebReaderUrl(url) {
  try {
    localStorage.setItem(WEB_READER_LAST_URL_KEY, url)
  } catch {}
}
