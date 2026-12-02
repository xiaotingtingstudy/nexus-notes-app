// 划线 / 批注数据与渲染辅助。
// 每条标注记录以“章节 + 段落 + 段内字符区间”定位，避免依赖整章原始字符串偏移。
// 存储按书分 key 放在 localStorage，随应用数据目录持久化。

import { splitReaderParagraphs } from './readerSearch'

export const HIGHLIGHT_COLORS = [
  { id: 'yellow', label: '黄色', bg: 'rgba(255, 214, 10, 0.42)', border: 'rgba(255, 214, 10, 0.95)' },
  { id: 'green', label: '绿色', bg: 'rgba(82, 196, 26, 0.38)', border: 'rgba(82, 196, 26, 0.9)' },
  { id: 'blue', label: '蓝色', bg: 'rgba(22, 119, 255, 0.38)', border: 'rgba(22, 119, 255, 0.9)' },
  { id: 'pink', label: '粉色', bg: 'rgba(235, 47, 150, 0.34)', border: 'rgba(235, 47, 150, 0.85)' },
]

const ANNOTATION_KEY_PREFIX = 'nexus-notes-reader-annotations-'
const MAX_NOTE_LENGTH = 2000

export function getColorById(id) {
  return HIGHLIGHT_COLORS.find(item => item.id === id) || HIGHLIGHT_COLORS[0]
}

export function createAnnotationId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  } catch {}
  return `ann_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

// 清洗单条记录：章节/段落/区间必须是有效数字，颜色必须存在，批注截断
export function normalizeAnnotation(item) {
  if (!item || typeof item !== 'object' || item.deleted) return null
  const chapterIndex = Number(item.chapterIndex)
  const paraIndex = Number(item.paraIndex)
  const start = Number(item.start)
  const end = Number(item.end)
  if (!Number.isInteger(chapterIndex) || chapterIndex < 0) return null
  if (!Number.isInteger(paraIndex) || paraIndex < 0) return null
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return null
  return {
    id: typeof item.id === 'string' && item.id ? item.id : createAnnotationId(),
    chapterIndex,
    paraIndex,
    start: Math.floor(start),
    end: Math.floor(end),
    color: getColorById(item.color).id,
    note: typeof item.note === 'string' ? item.note.slice(0, MAX_NOTE_LENGTH) : '',
    // 记录划词原文快照：笔记列表无需加载章节内容也能展示片段
    text: typeof item.text === 'string' ? item.text.slice(0, 400) : '',
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
  }
}

export function sanitizeAnnotations(raw) {
  if (!Array.isArray(raw)) return []
  const ids = new Set()
  const list = []
  for (const item of raw) {
    const normalized = normalizeAnnotation(item)
    if (!normalized) continue
    if (ids.has(normalized.id)) normalized.id = createAnnotationId()
    ids.add(normalized.id)
    list.push(normalized)
  }
  return list
}

export function loadAnnotations(bookId) {
  if (!bookId) return []
  try {
    const raw = localStorage.getItem(ANNOTATION_KEY_PREFIX + bookId)
    if (!raw) return []
    return sanitizeAnnotations(JSON.parse(raw))
  } catch {
    return []
  }
}

export function saveAnnotations(bookId, annotations) {
  if (!bookId) return false
  try {
    localStorage.setItem(ANNOTATION_KEY_PREFIX + bookId, JSON.stringify(annotations || []))
    return true
  } catch {
    return false
  }
}

export function clearAnnotations(bookId) {
  if (!bookId) return
  try {
    localStorage.removeItem(ANNOTATION_KEY_PREFIX + bookId)
  } catch {}
}

// 找出某段落上的标注，供分段渲染使用
export function annotationsForParagraph(annotations, chapterIndex, paraIndex, textLength) {
  return (annotations || [])
    .filter(item => item.chapterIndex === chapterIndex && item.paraIndex === paraIndex)
    .map(item => ({ ...item, end: Math.min(item.end, textLength) }))
    .filter(item => item.start < item.end)
}

// 把段落文本按标注与搜索命中切成分段，交给 React 渲染，避免直接改 DOM。
// extraMarks: [{ start, end, kind: 'search' | 'speech' }]
export function buildSegments(text, annotations, extraMarks = []) {
  const source = String(text || '')
  if (!source) return []
  const marks = []
  for (const item of annotations || []) {
    marks.push({ start: item.start, end: item.end, kind: 'annotation', color: item.color, id: item.id })
  }
  for (const item of extraMarks || []) {
    if (item && item.start < item.end) {
      marks.push({ start: item.start, end: item.end, kind: item.kind, color: item.color, id: item.id })
    }
  }
  if (marks.length === 0) return [{ text: source, marks: [] }]

  // 端点切片：把所有起止点排序后生成互不重叠的片段
  const points = new Set([0, source.length])
  for (const mark of marks) {
    points.add(Math.max(0, Math.min(source.length, mark.start)))
    points.add(Math.max(0, Math.min(source.length, mark.end)))
  }
  const sorted = Array.from(points).sort((a, b) => a - b)
  const segments = []
  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i]
    const end = sorted[i + 1]
    if (end <= start) continue
    const active = marks.filter(mark => mark.start < end && mark.end > start)
    segments.push({ text: source.slice(start, end), marks: active })
  }
  return segments
}

const DATE_FORMATTER = (value) => {
  try {
    return new Date(value).toLocaleString('zh-CN', { hour12: false })
  } catch {
    return ''
  }
}

// 导出某本书的划线/批注，format: 'markdown' | 'txt'
export function buildAnnotationsExport({ bookTitle, annotations, getChapterTitle, getChapterContent, format = 'markdown' }) {
  const list = sanitizeAnnotations(annotations || []).sort((a, b) =>
    a.chapterIndex - b.chapterIndex || a.paraIndex - b.paraIndex || a.start - b.start
  )
  const lines = []
  const isMd = format === 'markdown'

  if (isMd) {
    lines.push(`# ${bookTitle || '阅读笔记'}`)
    lines.push('')
    lines.push(`> 导出于 ${DATE_FORMATTER(new Date().toISOString())}，共 ${list.length} 条划线/批注。`)
    lines.push('')
  } else {
    lines.push(bookTitle || '阅读笔记')
    lines.push(`导出于 ${DATE_FORMATTER(new Date().toISOString())}，共 ${list.length} 条划线/批注。`)
    lines.push('')
  }

  let lastChapter = -1
  for (const item of list) {
    const chapterTitle = getChapterTitle ? getChapterTitle(item.chapterIndex) : `第 ${item.chapterIndex + 1} 章`
    if (item.chapterIndex !== lastChapter) {
      lastChapter = item.chapterIndex
      if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('')
      lines.push(isMd ? `## ${chapterTitle}` : `【${chapterTitle}】`)
    }
    let quote = ''
    const chapterContent = getChapterContent ? getChapterContent(item.chapterIndex) : ''
    if (chapterContent) {
      // 与阅读页保持同一分段规则（优先双换行），保证段落号可直接索引
      const paragraph = splitReaderParagraphs(chapterContent)[item.paraIndex] || ''
      quote = paragraph.slice(item.start, item.end)
    }
    if (!quote) quote = item.text || ''
    const color = getColorById(item.color)
    const time = DATE_FORMATTER(item.createdAt)
    if (isMd) {
      lines.push('')
      lines.push(`- **划线（${color.label}）**：${quote || '（原文已变化，无法取到片段）'}`)
      if (item.note) lines.push(`  - 批注：${item.note}`)
      lines.push(`  - 时间：${time}`)
    } else {
      lines.push('')
      lines.push(`- 划线（${color.label}）：${quote || '（原文已变化，无法取到片段）'}`)
      if (item.note) lines.push(`  批注：${item.note}`)
      lines.push(`  时间：${time}`)
    }
  }
  if (list.length === 0) {
    lines.push(isMd ? '_还没有划线或批注。_' : '还没有划线或批注。')
  }
  return lines.join('\n')
}
