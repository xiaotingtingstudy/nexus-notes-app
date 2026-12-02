// 全文搜索与整章结果扫描。
// 与阅读页保持同一套分段规则（双换行优先，否则单换行），
// 让搜索结果能精确落到某个段落，再由段落号换算页码。

export const SEARCH_TOTAL_LIMIT = 1000
export const SEARCH_PER_CHAPTER_LIMIT = 120

export function splitReaderParagraphs(rawContent) {
  if (!rawContent) return []
  const paragraphs = rawContent.includes('\n\n')
    ? rawContent.split(/\n\n+/)
    : rawContent.split(/\n/)
  return paragraphs.map(p => p.trim()).filter(p => p.length > 0)
}

export function buildSnippet(paragraph, offset, matchLength, radius = 28) {
  const text = String(paragraph || '')
  const start = Math.max(0, offset - radius)
  const end = Math.min(text.length, offset + matchLength + radius)
  return {
    before: (start > 0 ? '…' : '') + text.slice(start, offset),
    match: text.slice(offset, offset + matchLength),
    after: text.slice(offset + matchLength, end) + (end < text.length ? '…' : ''),
  }
}

// 在单章里找全部命中；返回段落号与段内偏移
export function findMatchesInParagraphs(paragraphs, term, perChapterLimit = SEARCH_PER_CHAPTER_LIMIT) {
  const keyword = String(term || '')
  if (!keyword) return []
  const lowerKeyword = keyword.toLowerCase()
  const matches = []
  for (let paraIndex = 0; paraIndex < paragraphs.length; paraIndex++) {
    const paragraph = paragraphs[paraIndex]
    const lowerParagraph = paragraph.toLowerCase()
    let from = 0
    while (from <= lowerParagraph.length) {
      const offset = lowerParagraph.indexOf(lowerKeyword, from)
      if (offset === -1) break
      matches.push({ paraIndex, offset, length: keyword.length, paragraph })
      if (matches.length >= perChapterLimit) return matches
      from = offset + Math.max(1, keyword.length)
    }
  }
  return matches
}

// 按章节顺序扫描整本书；每章之间让出主线程，避免大文件卡住界面。
// getChapterContent 返回 Promise<string>；shouldStop 用于用户取消。
export async function searchBook({
  term,
  chapterCount,
  getChapterContent,
  totalLimit = SEARCH_TOTAL_LIMIT,
  perChapterLimit = SEARCH_PER_CHAPTER_LIMIT,
  onProgress,
  shouldStop,
}) {
  const keyword = String(term || '').trim()
  if (!keyword) return { results: [], truncated: false, scannedChapters: 0 }
  const results = []
  let truncated = false
  let scannedChapters = 0

  for (let chapterIndex = 0; chapterIndex < chapterCount; chapterIndex++) {
    if (shouldStop && shouldStop()) break
    let rawContent = ''
    try {
      rawContent = await getChapterContent(chapterIndex)
    } catch {
      rawContent = ''
    }
    const paragraphs = splitReaderParagraphs(rawContent)
    const matches = findMatchesInParagraphs(paragraphs, keyword, perChapterLimit)
    for (const match of matches) {
      if (results.length >= totalLimit) {
        truncated = true
        break
      }
      const snippet = buildSnippet(match.paragraph, match.offset, match.length)
      results.push({
        chapterIndex,
        paraIndex: match.paraIndex,
        offset: match.offset,
        length: match.length,
        snippetBefore: snippet.before,
        snippetMatch: snippet.match,
        snippetAfter: snippet.after,
      })
    }
    scannedChapters = chapterIndex + 1
    if (onProgress) onProgress(scannedChapters, chapterCount)
    if (truncated) break
    // 时间切片：把控制权交回浏览器，输入与滚动不会被长任务阻塞
    await new Promise(resolve => setTimeout(resolve, 0))
  }

  return { results, truncated, scannedChapters }
}

// 由段落号换算页码（分页是按段落切分的，所以这里是精确的）
export function findPageForParagraph(paginatedParagraphCounts, paraIndex) {
  let accumulated = 0
  for (let page = 0; page < paginatedParagraphCounts.length; page++) {
    const count = paginatedParagraphCounts[page]
    if (paraIndex < accumulated + count) return page
    accumulated += count
  }
  return Math.max(0, paginatedParagraphCounts.length - 1)
}
