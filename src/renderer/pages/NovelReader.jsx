import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import useNovelStore from '../store/novelStore'
import { parseTxt, parseEpub, parseMobi } from '../lib/novelParsers'
import {
  resolveReaderAppearance,
  normalizePageMode,
  normalizePageEffect,
  READER_PARCHMENT_THEME,
  clampReaderNumber,
} from '../lib/novelUtils'
import {
  HIGHLIGHT_COLORS,
  getColorById,
  createAnnotationId,
  loadAnnotations,
  saveAnnotations,
  annotationsForParagraph,
  buildSegments,
  buildAnnotationsExport,
} from '../lib/readerHighlights'
import { searchBook, findPageForParagraph } from '../lib/readerSearch'
import {
  loadReadingStats,
  saveReadingStats,
  recordActivity,
  computeStreak,
  computeTodaySeconds,
  clearReadingStats,
  formatDuration,
  formatChars,
} from '../lib/readingStats'
import {
  isSpeechSupported,
  getVoicesAsync,
  pickPreferredVoice,
  SpeechReader,
} from '../lib/speechReader'

// 阅读模式与翻页动效是两个独立维度：
// pageMode 决定内容组织方式，pageEffect 决定单页/双页时的过场动画
const PAGE_EFFECT_OPTIONS = [
  { value: 'book', label: '仿真翻书' },
  { value: 'slide', label: '横向滑动' },
  { value: 'vertical', label: '上下滑动' },
  { value: 'none', label: '无动效' },
]

// 按剩余字数估算阅读时间（中文约 400 字/分钟）
const CHARS_PER_MINUTE = 400

function formatRemainingTime(totalChars) {
  if (!totalChars || totalChars <= 0) return '已读完'
  const minutes = Math.max(1, Math.round(totalChars / CHARS_PER_MINUTE))
  if (minutes < 60) return `剩余约 ${minutes} 分钟`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m > 0 ? `剩余约 ${h} 小时 ${m} 分` : `剩余约 ${h} 小时`
}

function computeTotalProgress(chapterIndex, page, pageCount, chapterCount) {
  if (chapterCount <= 0) return 0
  const chapterProgress = chapterCount === 1 ? 0 : chapterIndex / (chapterCount - 1)
  const pageProgress = pageCount <= 1 ? 0 : page / Math.max(1, pageCount - 1)
  const chapterWeight = 1 / chapterCount
  return Math.min(100, Math.max(0, (chapterProgress + pageProgress * chapterWeight) * 100))
}

// ===== 复制辅助函数 =====
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// 浏览器环境降级方案：用可编辑容器的选区执行复制，保留 HTML 排版
function copyRichTextFallback(bodyHtml) {
  const container = document.createElement('div')
  container.contentEditable = 'true'
  container.style.position = 'fixed'
  container.style.left = '-9999px'
  container.style.top = '0'
  container.style.opacity = '0'
  container.innerHTML = bodyHtml
  document.body.appendChild(container)

  const range = document.createRange()
  range.selectNodeContents(container)
  const selection = window.getSelection()
  selection.removeAllRanges()
  selection.addRange(range)

  let ok = false
  try {
    ok = document.execCommand('copy')
  } finally {
    selection.removeAllRanges()
    document.body.removeChild(container)
  }
  return ok
}

// ===== 代码高亮关键词 =====
const CODE_KEYWORDS = [
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while',
  'class', 'import', 'export', 'from', 'async', 'await', 'new', 'this',
  'try', 'catch', 'throw', 'switch', 'case', 'break', 'default', 'typeof',
  'interface', 'type', 'extends', 'implements', 'static', 'public', 'private',
  'protected', 'readonly', 'enum', 'namespace', 'module', 'declare',
]

function highlightCode(text) {
  let result = text
  result = result.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  result = result.replace(/(\d+)/g, '<span style="color:#6897bb">$1</span>')
  CODE_KEYWORDS.forEach(keyword => {
    const regex = new RegExp(`\\b(${keyword})\\b`, 'g')
    result = result.replace(regex, '<span style="color:#cc7832;font-weight:500">$1</span>')
  })
  result = result.replace(/([&quot;\'`])(.*?)\1/g, '<span style="color:#6a8759">$1$2$1</span>')
  result = result.replace(/(\/\/.*$)/gm, '<span style="color:#808080;font-style:italic">$1</span>')
  return result
}

function generateLineNumbers(count) {
  return Array.from({ length: count }, (_, i) => i + 1)
}

// ===== 羊皮纸纹理 =====
// 渐变层负责色斑/折痕/暗角，SVG feTurbulence 负责细纤维与低频色斑；
// 两层都是静态绘制，滚动正文时不会触发重绘。
function ParchmentTexture() {
  return (
    <>
      <div className="reader-parchment-texture" aria-hidden="true" />
      <svg
        className="reader-parchment-noise"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <filter id="parchmentFiber" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="4" seed="11" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncA type="linear" slope="0.18" intercept="0" />
            </feComponentTransfer>
          </filter>
          <filter id="parchmentMottle" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="5" seed="7" stitchTiles="stitch" />
            <feColorMatrix
              type="matrix"
              values="0.62 0 0 0 0.30
                      0.55 0 0 0 0.20
                      0.40 0 0 0 0.08
                      0    0 0 0.34 0"
            />
          </filter>
        </defs>
        <rect width="100%" height="100%" filter="url(#parchmentFiber)" opacity="0.36" />
        <rect width="100%" height="100%" filter="url(#parchmentMottle)" opacity="0.32" />
      </svg>
    </>
  )
}

function formatBookmarkTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function highlightMatch(text, query, activeColor) {
  if (!query.trim()) return text
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(${escaped})`, 'gi')
  const parts = text.split(re)
  return parts.map((part, i) =>
    re.test(part)
      ? React.createElement('mark', { key: i, style: { background: 'rgba(0,122,204,0.3)', color: activeColor, padding: '0 2px', borderRadius: 2 } }, part)
      : part
  )
}

// ===== 主组件 =====
export default function NovelReader() {
  const { id: novelId } = useParams()
  const navigate = useNavigate()
  const store = useNovelStore()

  const {
    books,
    readerSettings,
    themes,
    fonts,
    textColors,
    bgColors,
    updateReaderSettings,
    saveReadingProgress,
    getReadingProgress,
    getBookmarksByBook,
    addBookmark: storeAddBookmark,
    removeBookmark: storeRemoveBookmark,
    updateProgress,
  } = store

  // 获取当前书籍
  const book = useMemo(() => books.find(b => b.id === novelId), [books, novelId])

  // ===== 本地状态 =====
  const [chapters, setChapters] = useState([])
  const [currentChapterIndex, setCurrentChapterIndex] = useState(0)
  const [currentPage, setCurrentPage] = useState(0)
  const [showSettings, setShowSettings] = useState(false)
  const [showBookmarks, setShowBookmarks] = useState(false)
  const [showToc, setShowToc] = useState(false)
  const [isHeaderHidden, setIsHeaderHidden] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [tocSearchQuery, setTocSearchQuery] = useState('')
  const [isBossMode, setIsBossMode] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  // ===== 阅读工具：全文搜索 / 划线批注 / 朗读 / 统计 =====
  const [readerPanel, setReaderPanel] = useState(null) // search | notes | speech | stats
  const [annotations, setAnnotations] = useState([])
  const [selectionToolbar, setSelectionToolbar] = useState(null)
  const [selectionColor, setSelectionColor] = useState('yellow')
  const [annotationDraft, setAnnotationDraft] = useState('')
  const [searchInputValue, setSearchInputValue] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchVisibleCount, setSearchVisibleCount] = useState(30)
  const [searchProgress, setSearchProgress] = useState({ scanned: 0, total: 0 })
  const [searching, setSearching] = useState(false)
  const [searchTruncated, setSearchTruncated] = useState(false)
  const [searchActiveIndex, setSearchActiveIndex] = useState(-1)
  const [locateTarget, setLocateTarget] = useState(null)
  const [speechState, setSpeechState] = useState('idle')
  const [speechError, setSpeechError] = useState('')
  const [speechParagraph, setSpeechParagraph] = useState(-1)
  const searchTokenRef = useRef(0)
  const searchInputRef = useRef(null)
  const locateAppliedRef = useRef('')
  const speechReaderRef = useRef(null)
  const pendingSpeechRef = useRef(null)
  const speechWatchdogRef = useRef(null)
  const statsRef = useRef({
    stats: loadReadingStats(),
    lastActiveAt: Date.now(),
    lastSaveAt: 0,
  })
  const [stats, setStats] = useState(() => loadReadingStats())

  // 本地设置镜像
  const [localFontSize, setLocalFontSize] = useState(readerSettings.fontSize)
  const [localLineHeight, setLocalLineHeight] = useState(readerSettings.lineHeight)
  const [localFontFamily, setLocalFontFamily] = useState(readerSettings.fontFamily)
  const [localPageMode, setLocalPageMode] = useState(normalizePageMode(readerSettings.pageMode))
  const [localPageEffect, setLocalPageEffect] = useState(normalizePageEffect(readerSettings.pageEffect))
  const [localThemeId, setLocalThemeId] = useState(readerSettings.themeId)
  const [localCodeMode, setLocalCodeMode] = useState(readerSettings.codeMode || false)
  const [localEyeCareMode, setLocalEyeCareMode] = useState(readerSettings.eyeCareMode || false)
  const [localStarfieldMode, setLocalStarfieldMode] = useState(readerSettings.starfieldMode || false)
  const [localPageMargin, setLocalPageMargin] = useState(clampReaderNumber(readerSettings.pageMargin, 0, 80, 20))
  const [localParagraphSpacing, setLocalParagraphSpacing] = useState(clampReaderNumber(readerSettings.paragraphSpacing, 0, 40, 20))
  const [localBrightness, setLocalBrightness] = useState(clampReaderNumber(readerSettings.brightness, 30, 100, 100))
  const [localAutoPageEnabled, setLocalAutoPageEnabled] = useState(!!readerSettings.autoPageEnabled)
  const [localAutoPageInterval, setLocalAutoPageInterval] = useState(clampReaderNumber(readerSettings.autoPageInterval, 5, 120, 30))
  const [copyStatus, setCopyStatus] = useState('idle') // idle | success | error
  const [scrollRatio, setScrollRatio] = useState(0)
  const [pageFx, setPageFx] = useState(null) // 翻页动效：{ direction, layer, pages }
  const [autoCountdown, setAutoCountdown] = useState(0)
  const [autoPulse, setAutoPulse] = useState(0)
  const [autoNotice, setAutoNotice] = useState('')
  const [isWindowActive, setIsWindowActive] = useState(true)

  // Refs
  const contentRef = useRef(null)
  const tocListRef = useRef(null)
  const scrollContentRef = useRef(null)
  const readingAreaRef = useRef(null)
  const starfieldCanvasRef = useRef(null)
  const hideTimerRef = useRef(null)
  const copyTimerRef = useRef(null)
  const fxTimerRef = useRef(null)
  const autoNoticeTimerRef = useRef(null)
  const autoScrollingRef = useRef(false)
  const touchStartRef = useRef(null)
  const suppressClickRef = useRef(false)
  const suppressClickTimerRef = useRef(null)
  const linesPerPageRef = useRef(20)
  const [linesPerPage, setLinesPerPage] = useState(20)

  // 清理各类定时器
  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    if (fxTimerRef.current) clearTimeout(fxTimerRef.current)
    if (autoNoticeTimerRef.current) clearTimeout(autoNoticeTimerRef.current)
    if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current)
  }, [])

  // 按书加载划线/批注；切书时清空只属于这本书的搜索与划词状态
  useEffect(() => {
    setAnnotations(loadAnnotations(novelId))
    setSelectionToolbar(null)
    setSearchTerm('')
    setSearchResults([])
    setSearchActiveIndex(-1)
    setReaderPanel(null)
  }, [novelId])

  // 打开全文搜索时聚焦输入框（不干扰内容区快捷键）
  useEffect(() => {
    if (readerPanel !== 'search') return
    const timer = setTimeout(() => {
      if (searchInputRef.current) searchInputRef.current.focus()
    }, 0)
    return () => clearTimeout(timer)
  }, [readerPanel])

  // ===== 书签 =====
  const bookmarks = useMemo(() => (book ? getBookmarksByBook(book.id) : []), [book, getBookmarksByBook, store.bookmarks])

  // ===== 计算值 =====
  const currentTheme = useMemo(() => {
    return themes.find(t => t.id === localThemeId) || themes[2] // 默认 Darcula
  }, [themes, localThemeId])

  const pageMode = localPageMode
  const codeMode = localCodeMode

  // ===== 按需加载当前章节内容 =====
  const [currentChapterContent, setCurrentChapterContent] = useState('')
  const [isLoadingChapter, setIsLoadingChapter] = useState(false)
  const chapterLoadTokenRef = useRef(0)

  const currentChapter = useMemo(() => {
    if (!chapters.length) return null
    return chapters[currentChapterIndex] || chapters[0]
  }, [chapters, currentChapterIndex])

  const currentContent = useMemo(() => {
    if (!currentChapter) return []
    // 按需加载模式：内容从 currentChapterContent 获取
    // 全量加载模式：内容从 currentChapter.content 获取
    const rawContent = book?.useOnDemandLoading ? currentChapterContent : currentChapter.content
    if (!rawContent) return []
    // 兼容双换行（\n\n）和单换行（\n）分段：
    // 先按双换行切，如果没有双换行则按单换行切
    let paragraphs = rawContent.includes('\n\n')
      ? rawContent.split(/\n\n+/)
      : rawContent.split(/\n/)
    return paragraphs.map(p => p.trim()).filter(p => p.length > 0)
  }, [currentChapter, book, currentChapterContent])

  // 分页逻辑（移植自原始 Vue 代码）
  const paginatedContent = useMemo(() => {
    if (pageMode === 'scroll') return [currentContent]
    const lp = linesPerPage
    const pages = []
    let pageContent = []
    let lineCount = 0
    // 段落间距会占用页面高度，分页估算时换算成等效行数，避免文字溢出页面
    const lineUnit = Math.max(1, localFontSize * localLineHeight)
    const spacingLines = localParagraphSpacing > 0 ? Math.ceil(localParagraphSpacing / lineUnit) : 0

    currentContent.forEach(paragraph => {
      const paragraphLines = Math.ceil(paragraph.length / 40) + spacingLines
      if (lineCount + paragraphLines > lp && pageContent.length > 0) {
        pages.push(pageContent)
        pageContent = []
        lineCount = 0
      }
      pageContent.push(paragraph)
      lineCount += paragraphLines
    })

    if (pageContent.length > 0) pages.push(pageContent)
    return pages.length > 0 ? pages : [currentContent]
  }, [currentContent, pageMode, linesPerPage, localFontSize, localLineHeight, localParagraphSpacing])

  const currentPageCount = paginatedContent.length

  const currentPageContentForDisplay = useMemo(() => {
    const pages = paginatedContent
    if (pages.length === 0) return []
    return pages[currentPage] || []
  }, [paginatedContent, currentPage])

  const nextPageContent = useMemo(() => {
    const pages = paginatedContent
    if (pages.length === 0) return []
    const nextIdx = currentPage + 1
    return nextIdx < pages.length ? pages[nextIdx] : []
  }, [paginatedContent, currentPage])

  // 每页的起始段落号：分页是按段落切分的，所以段落号 → 页码的映射是精确的
  const pageParaStarts = useMemo(() => {
    const starts = []
    let accumulated = 0
    for (const page of paginatedContent) {
      starts.push(accumulated)
      accumulated += (page && page.length) || 0
    }
    return starts
  }, [paginatedContent])

  const totalProgress = useMemo(
    () => computeTotalProgress(currentChapterIndex, currentPage, currentPageCount, chapters.length),
    [chapters.length, currentChapterIndex, currentPage, currentPageCount]
  )

  // 剩余时间估算：当前章剩余字数 + 后续章节按当前章字数估算
  const remainingText = useMemo(() => {
    const chapterChars = currentContent.reduce((sum, para) => sum + para.length, 0)
    if (!chapterChars) return ''
    const consumed = pageMode === 'scroll'
      ? scrollRatio
      : (currentPageCount <= 1 ? 0 : currentPage / currentPageCount)
    const currentRemaining = chapterChars * Math.max(0, 1 - consumed)
    const avgChapterChars = chapterChars
    const futureChars = avgChapterChars * Math.max(0, chapters.length - currentChapterIndex - 1)
    return formatRemainingTime(currentRemaining + futureChars)
  }, [currentContent, pageMode, scrollRatio, currentPage, currentPageCount, chapters.length, currentChapterIndex])

  const filteredChapters = useMemo(() => {
    if (!tocSearchQuery.trim()) return chapters
    const q = tocSearchQuery.toLowerCase()
    return chapters.filter(ch => ch.title.toLowerCase().includes(q))
  }, [chapters, tocSearchQuery])

  // ===== 统一外观解析 =====
  // 优先级：代码伪装 > 星空背景 > 护眼模式 > 主题/自定义背景色
  const appearance = useMemo(
    () => resolveReaderAppearance({ ...readerSettings, codeMode }),
    [readerSettings, codeMode]
  )
  const isBgDark = appearance.isDark
  // 羊皮纸只在基础层生效：高优先级模式开启时不渲染纹理，避免叠加覆盖
  // 颜色统一小写比较：normalizeHexColor 会把 #E8D9B5 规范成 #e8d9b5
  const isParchment =
    appearance.mode === 'base' &&
    appearance.themeId === 'parchment' &&
    appearance.backgroundColor.toLowerCase() === READER_PARCHMENT_THEME.backgroundColor.toLowerCase()
  const appearanceLabel = appearance.mode === 'codeMode'
    ? '代码伪装'
    : appearance.mode === 'starfield'
      ? '星空背景'
      : appearance.mode === 'eyeCare'
        ? '护眼模式'
        : isParchment
          ? '羊皮纸主题'
          : '主题/自定义背景'

  const uiVars = useMemo(() => {
    const btnBg = isBgDark ? '#4a4d51' : '#e0e0e0'
    const btnText = isBgDark ? '#a9b7c6' : '#333333'
    const headerBorder = isBgDark ? '#2a2d2f' : '#d0d0d0'
    const sidebarBg = isBgDark ? '#252526' : '#f5f5f5'
    const sidebarBorder = isBgDark ? '#3c3c3c' : '#e0e0e0'
    const activeColor = isBgDark ? '#007acc' : '#4CAF50'
    const navBtnBg = isBgDark ? '#3c3c3c' : '#cccccc'
    const navBtnBorder = isBgDark ? '#5a5a5a' : '#bbbbbb'
    const navBtnText = isBgDark ? '#a9b7c6' : '#333333'
    const navBtnHover = isBgDark ? '#4a4a4a' : '#d5d5d5'

    return {
      bgColor: appearance.backgroundColor,
      textColor: appearance.textColor,
      btnBg, btnText, headerBorder, sidebarBg, sidebarBorder,
      activeColor, navBtnBg, navBtnBorder, navBtnText, navBtnHover,
    }
  }, [isBgDark, appearance.backgroundColor, appearance.textColor])

  // ===== 加载书籍章节列表 =====
  // 按需加载模式：章节列表是轻量索引，内容按 currentChapterIndex 实时加载
  // 全量加载模式：章节列表含完整内容，从 IndexedDB 加载
  useEffect(() => {
    async function loadBookContent() {
      // store 未初始化完成时等待，避免 reload 后 books 为空导致卡在加载中
      if (!store._initialized) return
      // 从 store 获取最新 book，避免闭包引用旧值
      const currentBook = useNovelStore.getState().books.find(b => b.id === novelId)
      if (!currentBook) {
        // store 已初始化但书籍不存在，跳回书架
        navigate('/novel')
        return
      }
      setIsLoading(true)

      try {
        let parsedChapters = []

        if (currentBook.useOnDemandLoading && currentBook.chapterIndex) {
          // 按需加载：chapterIndex 是轻量索引（title + start + end），不含 content
          // 转换为阅读器需要的格式（content 延迟加载）
          parsedChapters = currentBook.chapterIndex.map(ch => ({
            title: ch.title,
            content: '', // 占位，实际内容在 loadCurrentChapter 中按需加载
          }))
        } else {
          // 全量加载：从 IndexedDB 读取完整章节
          parsedChapters = await store.loadChapters(currentBook.id)

          // IndexedDB 没有则回退实时解析（Electron 环境）
          if (!parsedChapters || parsedChapters.length === 0) {
            const { path, format } = currentBook
            if (format === 'TXT') {
              const result = await window.electronAPI?.novel?.readFile(path)
              const text = (result && result.success) ? (result.content || result.data || '') : ''
              const parsed = await parseTxt(text)
              parsedChapters = parsed.chapters || []
            } else if (format === 'EPUB') {
              const parsed = await parseEpub(path)
              parsedChapters = parsed.chapters || []
            } else if (format === 'MOBI') {
              const parsed = await parseMobi(path)
              parsedChapters = parsed.chapters || []
            }
          }
        }

        setChapters(parsedChapters)

        // 恢复阅读进度
        const progress = getReadingProgress(currentBook.id)
        if (progress) {
          setCurrentChapterIndex(progress.chapterIndex || 0)
          setCurrentPage(progress.position || 0)
        }
      } catch (error) {
        console.error('加载书籍失败:', error)
      } finally {
        setIsLoading(false)
      }
    }

    loadBookContent()
  }, [novelId, store._initialized])

  useEffect(() => {
    async function loadCurrentChapter() {
      if (!book || !book.useOnDemandLoading || !chapters[currentChapterIndex]) return

      const token = ++chapterLoadTokenRef.current
      setIsLoadingChapter(true)

      try {
        // 用 useNovelStore.getState() 获取稳定引用，避免 store 对象变化导致无限循环
        const result = await useNovelStore.getState().readChapterOnDemand(book, currentChapterIndex)
        // 防止竞态：只接受最新一次请求的结果
        if (token === chapterLoadTokenRef.current && result) {
          setCurrentChapterContent(result.content)

          // 预加载下一章（不阻塞当前渲染）
          if (book.chapterIndex[currentChapterIndex + 1]) {
            useNovelStore.getState().readChapterOnDemand(book, currentChapterIndex + 1).catch(() => {})
          }
        }
      } catch (error) {
        console.error('按需加载章节失败:', error)
      } finally {
        if (token === chapterLoadTokenRef.current) {
          setIsLoadingChapter(false)
        }
      }
    }

    loadCurrentChapter()
  }, [book, currentChapterIndex, chapters])

  // 同步 store 设置到本地
  useEffect(() => {
    setLocalFontSize(readerSettings.fontSize)
    setLocalLineHeight(readerSettings.lineHeight)
    setLocalFontFamily(readerSettings.fontFamily)
    setLocalPageMode(normalizePageMode(readerSettings.pageMode))
    setLocalPageEffect(normalizePageEffect(readerSettings.pageEffect))
    setLocalThemeId(readerSettings.themeId)
    setLocalCodeMode(readerSettings.codeMode || false)
    setLocalEyeCareMode(readerSettings.eyeCareMode || false)
    setLocalStarfieldMode(readerSettings.starfieldMode || false)
    setLocalPageMargin(clampReaderNumber(readerSettings.pageMargin, 0, 80, 20))
    setLocalParagraphSpacing(clampReaderNumber(readerSettings.paragraphSpacing, 0, 40, 20))
    setLocalBrightness(clampReaderNumber(readerSettings.brightness, 30, 100, 100))
    setLocalAutoPageEnabled(!!readerSettings.autoPageEnabled)
    setLocalAutoPageInterval(clampReaderNumber(readerSettings.autoPageInterval, 5, 120, 30))
  }, [readerSettings])

  // 重新计算每页行数
  const recalculateLinesPerPage = useCallback(() => {
    if (contentRef.current) {
      // clientHeight 含内边距；双页还包含页卡内边距，需要一并扣除
      const extraVertical = pageMode === 'double' ? 60 : 0
      const contentHeight = Math.max(80, contentRef.current.clientHeight - localPageMargin * 2 - extraVertical)
      const lh = readerSettings.lineHeight * readerSettings.fontSize
      const newLp = Math.max(1, Math.floor(contentHeight / lh) - 1)
      linesPerPageRef.current = newLp
      setLinesPerPage(newLp)
    }
  }, [readerSettings.lineHeight, readerSettings.fontSize, localPageMargin, pageMode])

  useEffect(() => {
    recalculateLinesPerPage()
    window.addEventListener('resize', recalculateLinesPerPage)
    return () => window.removeEventListener('resize', recalculateLinesPerPage)
  }, [recalculateLinesPerPage, pageMode, localPageMargin])

  // 内容变化后重新计算每页行数（确保容器已渲染并有正确高度）
  useEffect(() => {
    if (pageMode !== 'scroll') {
      // 用 requestAnimationFrame 等待 DOM 更新完成
      requestAnimationFrame(() => recalculateLinesPerPage())
    }
  }, [currentContent, pageMode, recalculateLinesPerPage])

  // 章节切换时重置页码、滚动与动效快照
  useEffect(() => {
    setCurrentPage(0)
    setScrollRatio(0)
    setPageFx(null)
    if (scrollContentRef.current) {
      scrollContentRef.current.scrollTop = 0
    }
    if (contentRef.current) {
      contentRef.current.scrollTop = 0
    }
  }, [currentChapterIndex])

  // 打开目录或切换章节时，直接定位到当前章节（滚动到可视区中间）
  useEffect(() => {
    if (!showToc) return
    const timer = setTimeout(() => {
      const list = tocListRef.current
      if (!list) return
      const activeEl = list.querySelector('[data-active="true"]')
      if (!activeEl) return
      const containerRect = list.getBoundingClientRect()
      const activeRect = activeEl.getBoundingClientRect()
      const offsetInList = activeRect.top - containerRect.top + list.scrollTop
      const targetTop = offsetInList - list.clientHeight / 2 + activeEl.clientHeight / 2
      list.scrollTo({ top: Math.max(0, targetTop), behavior: 'auto' })
    }, 60)
    return () => clearTimeout(timer)
  }, [showToc, currentChapterIndex, tocSearchQuery])

  // 滚动进度保存
  useEffect(() => {
    const el = scrollContentRef.current
    if (!el || pageMode !== 'scroll') return

    let ticking = false
    const handler = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          const raw = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight)
          if (!isNaN(raw) && isFinite(raw)) {
            const pct = raw * 100
            setScrollRatio(Math.min(1, Math.max(0, raw)))
            updateProgress(book?.id, Math.round(pct))
          }
          ticking = false
        })
        ticking = true
      }
    }
    el.addEventListener('scroll', handler, { passive: true })
    return () => el.removeEventListener('scroll', handler)
  }, [book?.id, pageMode, updateProgress])

  // 自动隐藏顶部栏
  const handleMouseMove = useCallback(() => {
    setIsHeaderHidden(false)
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => {
      setIsHeaderHidden(true)
    }, 3000)
  }, [])

  // 全屏事件
  useEffect(() => {
    const handler = () => {
      setIsFullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])

  // ===== 操作函数 =====
  const showAutoNotice = useCallback((message) => {
    setAutoNotice(message)
    if (autoNoticeTimerRef.current) clearTimeout(autoNoticeTimerRef.current)
    autoNoticeTimerRef.current = setTimeout(() => setAutoNotice(''), 3000)
  }, [])

  const stopAutoPage = useCallback((message) => {
    setLocalAutoPageEnabled(false)
    updateReaderSettings({ autoPageEnabled: false })
    setAutoCountdown(0)
    if (message) showAutoNotice(message)
  }, [updateReaderSettings, showAutoNotice])

  // 用户手动翻页/跳章/滚动时终止自动翻页
  const interruptAuto = useCallback(() => {
    if (localAutoPageEnabled) stopAutoPage('已手动翻页，自动翻页已停止')
  }, [localAutoPageEnabled, stopAutoPage])

  // 阅读字数埋点：翻页/读完一章时累加，空字符不计数
  const recordReadChars = useCallback((chars) => {
    if (!chars || chars <= 0) return
    const next = recordActivity(statsRef.current.stats, { chars, bookId: novelId })
    statsRef.current.stats = next
    setStats(next)
  }, [novelId])

  // 保存进度时允许传入目标章节/页码，避免闭包里拿到上一页的旧值
  const saveProgress = useCallback((override = {}) => {
    if (!book) return
    const chapterIdx = override.chapterIndex ?? currentChapterIndex
    const page = override.page ?? currentPage
    const pages = override.pageCount ?? currentPageCount
    store.setCurrentChapter(chapterIdx)
    store.setCurrentPosition(page)
    saveReadingProgress(book.id)
    updateProgress(book.id, Math.round(computeTotalProgress(chapterIdx, page, pages, chapters.length)))
  }, [book, currentChapterIndex, currentPage, currentPageCount, chapters.length, store, saveReadingProgress, updateProgress])

  const clearPageFx = useCallback(() => {
    if (fxTimerRef.current) clearTimeout(fxTimerRef.current)
    setPageFx(null)
  }, [])

  // 记录旧页快照，让离场内容在动画期间继续可见
  const startPageFx = useCallback((direction, pages, layer, baseStarts = [0, 0]) => {
    if (pageMode === 'scroll' || localPageEffect === 'none') return
    setPageFx({ direction, pages, layer, baseStarts, key: Date.now() })
    if (fxTimerRef.current) clearTimeout(fxTimerRef.current)
    // 与 CSS 中 620ms 的翻书动画对齐，留 40ms 余量避免动画末尾被截断
    fxTimerRef.current = setTimeout(() => setPageFx(null), 660)
  }, [pageMode, localPageEffect])

  const prevChapter = useCallback((opts = {}) => {
    if (!opts.auto) interruptAuto()
    if (currentChapterIndex > 0) {
      const target = currentChapterIndex - 1
      setCurrentChapterIndex(target)
      setCurrentPage(0)
      clearPageFx()
      saveProgress({ chapterIndex: target, page: 0 })
      return true
    }
    return false
  }, [currentChapterIndex, interruptAuto, clearPageFx, saveProgress])

  const nextChapter = useCallback((opts = {}) => {
    if (!opts.auto) interruptAuto()
    if (currentChapterIndex < chapters.length - 1) {
      const target = currentChapterIndex + 1
      setCurrentChapterIndex(target)
      setCurrentPage(0)
      clearPageFx()
      saveProgress({ chapterIndex: target, page: 0 })
      return true
    }
    return false
  }, [currentChapterIndex, chapters.length, interruptAuto, clearPageFx, saveProgress])

  const prevPage = useCallback((opts = {}) => {
    if (!opts.auto) interruptAuto()
    // 滚动模式：按一屏高度向上翻，到顶后进入上一章
    if (pageMode === 'scroll') {
      const el = scrollContentRef.current
      if (!el) return false
      if (el.scrollTop > 4) {
        if (opts.auto) {
          autoScrollingRef.current = true
          setTimeout(() => { autoScrollingRef.current = false }, 900)
        }
        el.scrollBy({ top: -Math.max(200, el.clientHeight * 0.9), behavior: 'smooth' })
        return true
      }
      return prevChapter({ auto: opts.auto })
    }
    if (currentPage > 0) {
      const target = currentPage - 1
      startPageFx('prev', [currentPageContentForDisplay, pageMode === 'double' ? nextPageContent : null], pageMode, [pageParaStarts[currentPage] || 0, pageParaStarts[currentPage + 1] || 0])
      setCurrentPage(target)
      saveProgress({ page: target })
      return true
    }
    return prevChapter({ auto: opts.auto })
  }, [pageMode, currentPage, interruptAuto, prevChapter, startPageFx, currentPageContentForDisplay, nextPageContent, saveProgress, pageParaStarts])

  const nextPage = useCallback((opts = {}) => {
    if (!opts.auto) interruptAuto()
    // 滚动模式：按一屏高度向下翻，到底后进入下一章
    if (pageMode === 'scroll') {
      const el = scrollContentRef.current
      if (!el) return false
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 4
      if (atBottom) {
        const moved = nextChapter({ auto: opts.auto })
        // 滚动读完一章后计入字数，避免仅靠时间估算
        if (moved) recordReadChars(currentContent.reduce((sum, para) => sum + para.length, 0))
        return moved
      }
      if (opts.auto) {
        autoScrollingRef.current = true
        setTimeout(() => { autoScrollingRef.current = false }, 900)
      }
      el.scrollBy({ top: Math.max(200, el.clientHeight * 0.9), behavior: 'smooth' })
      return true
    }
    if (currentPage < currentPageCount - 1) {
      const target = currentPage + 1
      startPageFx('next', [currentPageContentForDisplay, pageMode === 'double' ? nextPageContent : null], pageMode, [pageParaStarts[currentPage] || 0, pageParaStarts[currentPage + 1] || 0])
      // 前进时把离开的页面字数计入统计（双页模式含右侧页）
      const visibleChars =
        currentPageContentForDisplay.reduce((sum, para) => sum + para.length, 0) +
        (pageMode === 'double' ? nextPageContent.reduce((sum, para) => sum + para.length, 0) : 0)
      recordReadChars(visibleChars)
      setCurrentPage(target)
      saveProgress({ page: target })
      return true
    }
    return nextChapter({ auto: opts.auto })
  }, [pageMode, currentPage, currentPageCount, interruptAuto, nextChapter, startPageFx, currentPageContentForDisplay, nextPageContent, saveProgress, pageParaStarts, recordReadChars, currentContent])

  const jumpToChapter = useCallback((index) => {
    interruptAuto()
    const clamped = Math.max(0, Math.min(chapters.length - 1, index))
    setCurrentChapterIndex(clamped)
    setCurrentPage(0)
    clearPageFx()
    setShowToc(false)
    saveProgress({ chapterIndex: clamped, page: 0 })
  }, [chapters.length, interruptAuto, clearPageFx, saveProgress])

  const jumpToBookmark = useCallback((bookmark) => {
    interruptAuto()
    setCurrentChapterIndex(bookmark.chapterIndex)
    setCurrentPage(0)
    clearPageFx()
    setShowBookmarks(false)
    saveProgress({ chapterIndex: bookmark.chapterIndex, page: 0 })
  }, [interruptAuto, clearPageFx, saveProgress])

  const handleAddBookmark = useCallback(() => {
    if (!book || !currentChapter) return
    const text = currentChapter.content.substring(0, 100) + '...'
    storeAddBookmark(book.id, text)
  }, [book, currentChapter, storeAddBookmark])

  const handleRemoveBookmark = useCallback((bookmarkId) => {
    storeRemoveBookmark(bookmarkId)
  }, [storeRemoveBookmark])

  // ===== 划线 / 批注 =====
  const persistAnnotations = useCallback((next) => {
    setAnnotations(next)
    saveAnnotations(novelId, next)
  }, [novelId])

  const handleReaderMouseUp = useCallback(() => {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed) {
      setSelectionToolbar(null)
      return
    }
    const text = selection.toString()
    if (!text.trim()) {
      setSelectionToolbar(null)
      return
    }
    try {
      const range = selection.getRangeAt(0)
      const startNode = range.startContainer
      const element = startNode.nodeType === 1 ? startNode : startNode.parentElement
      const paragraph = element && element.closest ? element.closest('p[data-para-index]') : null
      if (!paragraph) {
        setSelectionToolbar(null)
        return
      }
      const paraIndex = Number(paragraph.getAttribute('data-para-index'))
      const chapterIndex = Number(paragraph.getAttribute('data-chapter-index'))
      if (!Number.isInteger(paraIndex) || !Number.isInteger(chapterIndex)) return
      // 只支持同一段落内划词，跨段选择按第一段处理，避免区间错位
      const preRange = range.cloneRange()
      preRange.selectNodeContents(paragraph)
      preRange.setEnd(range.startContainer, range.startOffset)
      const start = preRange.toString().length
      const end = Math.min(paragraph.textContent.length, start + text.length)
      if (end <= start) {
        setSelectionToolbar(null)
        return
      }
      const rect = range.getBoundingClientRect()
      setSelectionToolbar({
        x: rect.left + rect.width / 2,
        y: rect.top,
        chapterIndex,
        paraIndex,
        start,
        end,
        text: text.slice(0, 200),
      })
      setAnnotationDraft('')
    } catch {
      setSelectionToolbar(null)
    }
  }, [])

  const handleAddHighlight = useCallback((colorId) => {
    if (!selectionToolbar) return
    const item = {
      id: createAnnotationId(),
      chapterIndex: selectionToolbar.chapterIndex,
      paraIndex: selectionToolbar.paraIndex,
      start: selectionToolbar.start,
      end: selectionToolbar.end,
      color: getColorById(colorId).id,
      note: annotationDraft.trim(),
      text: selectionToolbar.text,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    persistAnnotations([...annotations, item])
    setSelectionToolbar(null)
    setAnnotationDraft('')
    try { window.getSelection().removeAllRanges() } catch {}
  }, [selectionToolbar, annotationDraft, annotations, persistAnnotations])

  const handleDeleteAnnotation = useCallback((annotationId) => {
    persistAnnotations(annotations.filter(item => item.id !== annotationId))
  }, [annotations, persistAnnotations])

  // 跳回标注位置：切章后由 locateTarget 的副作用换算页码/滚动定位
  const jumpToAnnotation = useCallback((annotation) => {
    locateAppliedRef.current = ''
    setLocateTarget({
      chapterIndex: annotation.chapterIndex,
      paraIndex: annotation.paraIndex,
      token: Date.now(),
    })
    setReaderPanel(null)
    if (currentChapterIndex !== annotation.chapterIndex) {
      interruptAuto()
      setCurrentChapterIndex(annotation.chapterIndex)
      setCurrentPage(0)
      clearPageFx()
      saveProgress({ chapterIndex: annotation.chapterIndex, page: 0 })
    }
  }, [currentChapterIndex, interruptAuto, clearPageFx, saveProgress])

  // 阅读工具面板开关：同一时间只保留一个，避免遮挡阅读区
  const toggleReaderPanel = useCallback((name) => {
    setReaderPanel(prev => (prev === name ? null : name))
    setShowSettings(false)
    setShowBookmarks(false)
    setShowToc(false)
    setSelectionToolbar(null)
  }, [])

  const handlePreventSleepToggle = useCallback((checked) => {
    updateReaderSettings({ preventSleep: !!checked })
  }, [updateReaderSettings])

  const handleClearStats = useCallback(() => {
    if (!window.confirm('确定清空本机全部阅读统计？此操作不可恢复。')) return
    const cleared = clearReadingStats()
    statsRef.current.stats = cleared
    setStats(cleared)
  }, [])

  // ===== 全文搜索 =====
  const getChapterContentForSearch = useCallback(async (chapterIndex) => {
    const cached = chapters[chapterIndex]
    if (cached && typeof cached.content === 'string' && cached.content) return cached.content
    if (book && store.readChapterOnDemand) {
      try {
        const loaded = await store.readChapterOnDemand(book, chapterIndex)
        if (loaded && typeof loaded.content === 'string' && loaded.content) return loaded.content
      } catch {}
    }
    return (cached && cached.content) || ''
  }, [chapters, book, store])

  const jumpToSearchResult = useCallback((result) => {
    if (!result) return
    locateAppliedRef.current = ''
    setLocateTarget({ ...result, token: Date.now() })
    if (currentChapterIndex !== result.chapterIndex) {
      interruptAuto()
      setCurrentChapterIndex(result.chapterIndex)
      setCurrentPage(0)
      clearPageFx()
      saveProgress({ chapterIndex: result.chapterIndex, page: 0 })
    }
  }, [currentChapterIndex, interruptAuto, clearPageFx, saveProgress])

  const runSearch = useCallback(async () => {
    const term = searchInputValue.trim()
    if (!term) {
      setSearchResults([])
      setSearchTerm('')
      setSearchActiveIndex(-1)
      return
    }
    const token = searchTokenRef.current + 1
    searchTokenRef.current = token
    setSearching(true)
    setSearchTerm(term)
    setSearchActiveIndex(-1)
    setSearchVisibleCount(30)
    setSearchResults([])
    setSearchProgress({ scanned: 0, total: chapters.length })
    try {
      const data = await searchBook({
        term,
        chapterCount: chapters.length,
        getChapterContent: getChapterContentForSearch,
        onProgress: (scanned, total) => {
          if (searchTokenRef.current === token) setSearchProgress({ scanned, total })
        },
        shouldStop: () => searchTokenRef.current !== token,
      })
      if (searchTokenRef.current !== token) return
      setSearchResults(data.results)
      setSearchTruncated(data.truncated)
      if (data.results.length > 0) {
        setSearchActiveIndex(0)
        jumpToSearchResult(data.results[0])
      }
    } catch {
      if (searchTokenRef.current === token) setSearchResults([])
    } finally {
      if (searchTokenRef.current === token) setSearching(false)
    }
  }, [searchInputValue, chapters.length, getChapterContentForSearch, jumpToSearchResult])

  const stepSearchResult = useCallback((delta) => {
    if (searchResults.length === 0) return
    const base = searchActiveIndex < 0 ? 0 : searchActiveIndex
    const next = (base + delta + searchResults.length) % searchResults.length
    setSearchActiveIndex(next)
    if (next > searchVisibleCount - 1) setSearchVisibleCount(next + 10)
    jumpToSearchResult(searchResults[next])
  }, [searchResults, searchActiveIndex, searchVisibleCount, jumpToSearchResult])

  const clearSearch = useCallback(() => {
    // 递增 token 让正在进行的搜索立即失效
    searchTokenRef.current += 1
    setSearchInputValue('')
    setSearchTerm('')
    setSearchResults([])
    setSearchVisibleCount(30)
    setSearchProgress({ scanned: 0, total: chapters.length })
    setSearchActiveIndex(-1)
    setSearchTruncated(false)
    setSearching(false)
  }, [chapters.length])

  // 定位副作用：等目标章节内容就绪后，换算页码或滚动到段落
  useEffect(() => {
    if (!locateTarget) return
    if (currentChapterIndex !== locateTarget.chapterIndex) return
    if (!currentContent || currentContent.length === 0) return
    const key = String(locateTarget.token)
    if (locateAppliedRef.current === key) return
    locateAppliedRef.current = key
    if (pageMode === 'scroll') {
      const container = scrollContentRef.current
      const element = container && container.querySelector(`[data-para-index="${locateTarget.paraIndex}"]`)
      if (element && element.scrollIntoView) element.scrollIntoView({ block: 'center' })
    } else {
      const counts = paginatedContent.map(page => (page && page.length) || 0)
      const targetPage = findPageForParagraph(counts, locateTarget.paraIndex)
      setCurrentPage(Math.max(0, Math.min(targetPage, currentPageCount - 1)))
    }
  }, [locateTarget, currentChapterIndex, currentContent, paginatedContent, currentPageCount, pageMode])

  // ===== 朗读（系统 TTS） =====
  const nextChapterRef = useRef(nextChapter)
  useEffect(() => { nextChapterRef.current = nextChapter }, [nextChapter])
  const chaptersLengthRef = useRef(chapters.length)
  useEffect(() => { chaptersLengthRef.current = chapters.length }, [chapters.length])
  // 朗读回调在播放期间触发，用 ref 拿最新的章节号，避免闭包停留在开始朗读时的章节
  const currentChapterIndexRef = useRef(currentChapterIndex)
  useEffect(() => { currentChapterIndexRef.current = currentChapterIndex }, [currentChapterIndex])

  const clearSpeechWatchdog = useCallback(() => {
    if (speechWatchdogRef.current) {
      clearTimeout(speechWatchdogRef.current)
      speechWatchdogRef.current = null
    }
  }, [])

  const stopSpeech = useCallback(() => {
    pendingSpeechRef.current = false
    clearSpeechWatchdog()
    if (speechReaderRef.current) speechReaderRef.current.stop()
    setSpeechParagraph(-1)
  }, [clearSpeechWatchdog])

  const startSpeech = useCallback(async () => {
    if (!isSpeechSupported()) {
      setSpeechError('当前环境不支持系统语音朗读（Web Speech API 不可用）。')
      return
    }
    clearSpeechWatchdog()
    const voices = await getVoicesAsync()
    setSpeechError('')
    if (speechReaderRef.current) speechReaderRef.current.stop()
    const reader = new SpeechReader({
      onStateChange: setSpeechState,
      onParagraphStart: (paraIndex) => {
        clearSpeechWatchdog()
        setSpeechParagraph(paraIndex)
      },
      onBoundary: ({ paraIndex }) => setSpeechParagraph(paraIndex),
      onError: (reason) => {
        clearSpeechWatchdog()
        const message = reason === 'not-allowed'
          ? '播放被系统阻止，请再点一次朗读按钮。'
          : `朗读失败：${reason || '未知原因'}`
        setSpeechError(message)
        setSpeechParagraph(-1)
      },
      onFinished: () => {
        setSpeechParagraph(-1)
        const lastIndex = chaptersLengthRef.current - 1
        if (currentChapterIndexRef.current >= lastIndex) {
          setSpeechState('idle')
          setSpeechError('已朗读到全书末尾。')
          return
        }
        // 章节朗读完毕自动续读下一章，队列入队由 currentContent 变化后的副作用触发
        pendingSpeechRef.current = true
        nextChapterRef.current()
      },
    })
    reader.voice = pickPreferredVoice(voices)
    speechReaderRef.current = reader
    const startPara = pageMode === 'scroll' ? 0 : (pageParaStarts[currentPage] || 0)
    const queued = reader.load(currentContent, startPara, readerSettings.speechRate)
    if (queued === 0) {
      setSpeechError('当前章节没有可朗读的文字。')
      return
    }
    reader.play()
    // 看门狗：部分系统在 speak() 后既不播报也不触发 onstart，避免一直显示“朗读中”
    speechWatchdogRef.current = setTimeout(() => {
      if (speechReaderRef.current === reader && !reader.hasStarted()) {
        reader.stop()
        setSpeechParagraph(-1)
        setSpeechError(
          voices.length === 0
            ? '系统里没有检测到可用语音，请先在 Windows「设置 → 时间和语言 → 语音」安装语音包后再试。'
            : '系统语音引擎没有响应，请检查系统语音设置或更换默认语音后再试。'
        )
      }
    }, 4500)
  }, [currentContent, currentChapterIndex, pageMode, pageParaStarts, currentPage, readerSettings.speechRate, clearSpeechWatchdog])

  const handleSpeechToggle = useCallback(() => {
    const reader = speechReaderRef.current
    if (speechState === 'speaking' && reader) {
      reader.pause()
      return
    }
    if (speechState === 'paused' && reader) {
      reader.resume()
      return
    }
    startSpeech()
  }, [speechState, startSpeech])

  // 自动续读：章节切换且有待读标记时，读新章节
  useEffect(() => {
    if (!pendingSpeechRef.current) return
    pendingSpeechRef.current = false
    if (!currentContent || currentContent.length === 0 || !speechReaderRef.current) return
    const queued = speechReaderRef.current.load(currentContent, 0, readerSettings.speechRate)
    if (queued > 0) speechReaderRef.current.play()
  }, [currentContent, readerSettings.speechRate])

  // 朗读位置跟随：分页模式自动翻到朗读段落所在页，滚动模式滚动到该段
  useEffect(() => {
    if (speechParagraph < 0) return
    if (pageMode === 'scroll') {
      const container = scrollContentRef.current
      const element = container && container.querySelector(`[data-para-index="${speechParagraph}"]`)
      if (element && element.scrollIntoView) element.scrollIntoView({ block: 'center', behavior: 'smooth' })
    } else {
      const counts = paginatedContent.map(page => (page && page.length) || 0)
      const targetPage = findPageForParagraph(counts, speechParagraph)
      if (targetPage !== currentPage) setCurrentPage(Math.max(0, Math.min(targetPage, currentPageCount - 1)))
    }
  }, [speechParagraph, pageMode, paginatedContent, currentPage, currentPageCount])

  // 语速调整：持久化并在播放中从当前朗读段落重新排队，立即生效
  const handleSpeechRateChange = useCallback((value) => {
    const rate = clampReaderNumber(value, 0.5, 2, 1)
    updateReaderSettings({ speechRate: rate })
    if ((speechState === 'speaking' || speechState === 'paused') && speechReaderRef.current) {
      const startPara = speechParagraph >= 0 ? speechParagraph : 0
      const queued = speechReaderRef.current.load(currentContent, startPara, rate)
      if (queued > 0) speechReaderRef.current.play()
    }
  }, [speechState, speechParagraph, currentContent, updateReaderSettings])

  // 离开阅读页或书切换时停止朗读
  useEffect(() => () => {
    clearSpeechWatchdog()
    if (speechReaderRef.current) speechReaderRef.current.stop()
  }, [novelId, clearSpeechWatchdog])

  // ===== 阅读统计 =====
  useEffect(() => {
    const markActive = () => { statsRef.current.lastActiveAt = Date.now() }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart']
    events.forEach(name => window.addEventListener(name, markActive, { passive: true }))
    const flush = () => {
      saveReadingStats(statsRef.current.stats)
      statsRef.current.lastSaveAt = Date.now()
    }
    const timer = setInterval(() => {
      // 页面不可见或超过 2 分钟无操作，不计入阅读时长
      if (document.hidden) return
      if (Date.now() - statsRef.current.lastActiveAt > 120000) return
      const next = recordActivity(statsRef.current.stats, { seconds: 10, bookId: novelId })
      statsRef.current.stats = next
      setStats(next)
      if (Date.now() - statsRef.current.lastSaveAt > 30000) flush()
    }, 10000)
    const onVisibility = () => {
      if (document.hidden) flush()
      else statsRef.current.lastActiveAt = Date.now()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(timer)
      events.forEach(name => window.removeEventListener(name, markActive))
      document.removeEventListener('visibilitychange', onVisibility)
      flush()
    }
  }, [novelId])

  // ===== 阅读时防息屏 =====
  useEffect(() => {
    const api = window.electronAPI && window.electronAPI.powerSave
    if (!api) return
    let active = false
    const apply = () => {
      const shouldBlock = readerSettings.preventSleep !== false && !document.hidden
      if (shouldBlock && !active) {
        active = true
        Promise.resolve(api.start()).catch(() => {})
      } else if (!shouldBlock && active) {
        active = false
        Promise.resolve(api.stop()).catch(() => {})
      }
    }
    apply()
    document.addEventListener('visibilitychange', apply)
    return () => {
      document.removeEventListener('visibilitychange', apply)
      if (active) Promise.resolve(api.stop()).catch(() => {})
    }
  }, [readerSettings.preventSleep])

  // ===== 导出划线/批注 =====
  const [annotationsMsg, setAnnotationsMsg] = useState('')
  const handleExportAnnotations = useCallback(async (format) => {
    if (!book) return
    setAnnotationsMsg('正在整理笔记...')
    const contentMap = {}
    const uniqueChapters = Array.from(new Set(annotations.map(item => item.chapterIndex)))
    for (const index of uniqueChapters) {
      const cached = chapters[index]
      if (cached && typeof cached.content === 'string' && cached.content) {
        contentMap[index] = cached.content
      } else if (store.readChapterOnDemand) {
        try {
          const loaded = await store.readChapterOnDemand(book, index)
          contentMap[index] = (loaded && loaded.content) || ''
        } catch {
          contentMap[index] = ''
        }
      } else {
        contentMap[index] = ''
      }
    }
    const content = buildAnnotationsExport({
      bookTitle: book.title,
      annotations,
      getChapterTitle: index => (chapters[index] && chapters[index].title) || `第 ${index + 1} 章`,
      getChapterContent: index => contentMap[index] || '',
      format,
    })
    const defaultName = `${book.title || '阅读笔记'}-${format === 'markdown' ? '笔记.md' : '笔记.txt'}`
    if (window.electronAPI?.novel?.exportText) {
      const result = await window.electronAPI.novel.exportText({ content, defaultName })
      if (result?.canceled) {
        setAnnotationsMsg('已取消导出。')
      } else if (result?.success) {
        setAnnotationsMsg(`已导出到 ${result.path}`)
      } else {
        setAnnotationsMsg(`导出失败：${result?.error || '未知错误'}`)
      }
    } else {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = defaultName
      link.click()
      URL.revokeObjectURL(url)
      setAnnotationsMsg('已导出（浏览器下载）。')
    }
  }, [book, annotations, chapters, store])


  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {})
    } else {
      document.exitFullscreen?.().catch(() => {})
    }
  }, [])

  const toggleCodeMode = useCallback(() => {
    const newMode = !localCodeMode
    setLocalCodeMode(newMode)
    updateReaderSettings({ codeMode: newMode })
  }, [localCodeMode, updateReaderSettings])

  // 打开目录时清空搜索，确保当前章节一定在列表中并可定位
  const toggleToc = useCallback(() => {
    if (!showToc) {
      setTocSearchQuery('')
      setShowToc(true)
    } else {
      setShowToc(false)
    }
  }, [showToc])

  const toggleBossMode = useCallback(() => {
    setIsBossMode(m => !m)
  }, [])

  // ===== 设置更新 =====
  const handleFontSizeChange = useCallback((val) => {
    setLocalFontSize(val)
    updateReaderSettings({ fontSize: val })
    recalculateLinesPerPage()
  }, [updateReaderSettings, recalculateLinesPerPage])

  const handleLineHeightChange = useCallback((val) => {
    setLocalLineHeight(val)
    updateReaderSettings({ lineHeight: val })
    recalculateLinesPerPage()
  }, [updateReaderSettings, recalculateLinesPerPage])

  const handleFontFamilyChange = useCallback((val) => {
    setLocalFontFamily(val)
    updateReaderSettings({ fontFamily: val })
  }, [updateReaderSettings])

  const handleTextColorChange = useCallback((color) => {
    updateReaderSettings({ textColor: color })
  }, [updateReaderSettings])

  // 选自定义背景色即退出羊皮纸主题，避免纹理残留在自定义底色上
  const handleBgColorChange = useCallback((color) => {
    setLocalThemeId('custom')
    updateReaderSettings({ backgroundColor: color, themeId: 'custom' })
  }, [updateReaderSettings])

  const handlePageModeChange = useCallback((val) => {
    const nextMode = normalizePageMode(val)
    setLocalPageMode(nextMode)
    updateReaderSettings({ pageMode: nextMode })
    setCurrentPage(0)
    clearPageFx()
  }, [updateReaderSettings, clearPageFx])

  // 翻页动效独立于阅读模式保存；滚动模式下不播放
  const handlePageEffectChange = useCallback((val) => {
    const nextEffect = normalizePageEffect(val)
    setLocalPageEffect(nextEffect)
    updateReaderSettings({ pageEffect: nextEffect })
    clearPageFx()
  }, [updateReaderSettings, clearPageFx])

  const handlePageMarginChange = useCallback((val) => {
    const next = clampReaderNumber(val, 0, 80, 20)
    setLocalPageMargin(next)
    updateReaderSettings({ pageMargin: next })
  }, [updateReaderSettings])

  const handleParagraphSpacingChange = useCallback((val) => {
    const next = clampReaderNumber(val, 0, 40, 20)
    setLocalParagraphSpacing(next)
    updateReaderSettings({ paragraphSpacing: next })
  }, [updateReaderSettings])

  const handleBrightnessChange = useCallback((val) => {
    const next = clampReaderNumber(val, 30, 100, 100)
    setLocalBrightness(next)
    updateReaderSettings({ brightness: next })
  }, [updateReaderSettings])

  const toggleAutoPage = useCallback(() => {
    if (localAutoPageEnabled) {
      setLocalAutoPageEnabled(false)
      updateReaderSettings({ autoPageEnabled: false })
      setAutoCountdown(0)
    } else {
      setLocalAutoPageEnabled(true)
      updateReaderSettings({ autoPageEnabled: true })
    }
  }, [localAutoPageEnabled, updateReaderSettings])

  const handleAutoPageIntervalChange = useCallback((val) => {
    const next = clampReaderNumber(val, 5, 120, 30)
    setLocalAutoPageInterval(next)
    updateReaderSettings({ autoPageInterval: next })
  }, [updateReaderSettings])

  // 主题作为基础层配色预设，同步写入背景色与文字色
  const handleThemeChange = useCallback((val) => {
    const theme = themes.find(t => t.id === val)
    setLocalThemeId(val)
    updateReaderSettings(theme
      ? { themeId: val, backgroundColor: theme.backgroundColor, textColor: theme.textColor }
      : { themeId: val })
  }, [themes, updateReaderSettings])

  // 护眼与星空使用同一块阅读区背景，二者互斥，避免叠加覆盖
  const handleEyeCareToggle = useCallback((val) => {
    setLocalEyeCareMode(val)
    if (val) {
      setLocalStarfieldMode(false)
      updateReaderSettings({ eyeCareMode: true, starfieldMode: false })
    } else {
      updateReaderSettings({ eyeCareMode: false })
    }
  }, [updateReaderSettings])

  const handleStarfieldToggle = useCallback((val) => {
    setLocalStarfieldMode(val)
    if (val) {
      setLocalEyeCareMode(false)
      updateReaderSettings({ starfieldMode: true, eyeCareMode: false })
    } else {
      updateReaderSettings({ starfieldMode: false })
    }
  }, [updateReaderSettings])

  const handleCodeModeToggle = useCallback((val) => {
    setLocalCodeMode(val)
    updateReaderSettings({ codeMode: val })
  }, [updateReaderSettings])

  // ===== 自动翻页 =====
  // 失焦/切后台时暂停，回到前台继续
  useEffect(() => {
    const syncActive = () => setIsWindowActive(!document.hidden && document.hasFocus())
    syncActive()
    window.addEventListener('focus', syncActive)
    window.addEventListener('blur', syncActive)
    document.addEventListener('visibilitychange', syncActive)
    return () => {
      window.removeEventListener('focus', syncActive)
      window.removeEventListener('blur', syncActive)
      document.removeEventListener('visibilitychange', syncActive)
    }
  }, [])

  // 自动滚动期间用户主动滚动，视为手动干预并停止自动翻页
  useEffect(() => {
    if (!localAutoPageEnabled || pageMode !== 'scroll') return
    const el = scrollContentRef.current
    if (!el) return
    const handler = () => {
      if (!autoScrollingRef.current) interruptAuto()
    }
    el.addEventListener('scroll', handler, { passive: true })
    return () => el.removeEventListener('scroll', handler)
  }, [localAutoPageEnabled, pageMode, interruptAuto])

  const autoPaused =
    !isWindowActive || showSettings || showToc || showBookmarks || isBossMode || isLoading || isLoadingChapter
  const autoAtBookEnd =
    chapters.length > 0 &&
    currentChapterIndex >= chapters.length - 1 &&
    pageMode !== 'scroll' &&
    currentPage >= currentPageCount - 1

  useEffect(() => {
    if (!localAutoPageEnabled) {
      setAutoCountdown(0)
      return
    }
    if (autoPaused) {
      setAutoCountdown(0)
      return
    }
    if (autoAtBookEnd) {
      stopAutoPage('已到全书末尾，自动翻页已停止')
      return
    }

    setAutoCountdown(localAutoPageInterval)
    const tick = setInterval(() => {
      setAutoCountdown(prev => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    // 每次成功翻页后 autoPulse 变化，effect 重新计时
    const advance = setTimeout(() => {
      const advanced = nextPage({ auto: true })
      if (advanced) {
        setAutoPulse(p => p + 1)
      } else {
        stopAutoPage('已到全书末尾，自动翻页已停止')
      }
    }, localAutoPageInterval * 1000)

    return () => {
      clearInterval(tick)
      clearTimeout(advance)
    }
  }, [localAutoPageEnabled, localAutoPageInterval, autoPaused, autoAtBookEnd, autoPulse, pageMode, currentChapterIndex, currentPage, nextPage, stopAutoPage])

  // 切回滚动模式或选择无动效时，立即清掉可能残留的翻页快照
  useEffect(() => {
    if (pageMode === 'scroll' || localPageEffect === 'none') clearPageFx()
  }, [pageMode, localPageEffect, clearPageFx])

  // 一键复制当前整章（纯文本 + HTML，粘贴后保留段落、缩进与行距）
  const copyCurrentChapter = useCallback(async () => {
    if (!currentChapter || currentContent.length === 0) return

    const title = currentChapter.title || book?.title || ''
    const fontFamily = (localFontFamily === 'default' ? 'SimSun' : localFontFamily)
      .replace(/["'<>]/g, '')
    const bodyHtml = [
      `<h2 style="margin:0 0 1em 0;text-align:center;font-family:'${fontFamily}';font-size:${localFontSize + 4}px;font-weight:700;color:#111111;">${escapeHtml(title)}</h2>`,
      ...currentContent.map(para =>
        `<p style="margin:0 0 0.8em 0;text-indent:2em;text-align:justify;line-height:${localLineHeight};font-size:${localFontSize}px;font-family:'${fontFamily}';color:#1f1f1f;">${escapeHtml(para)}</p>`
      ),
    ].join('')
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;">${bodyHtml}</body></html>`
    const text = `${title}\n\n${currentContent.map(para => `　　${para}`).join('\n\n')}`

    try {
      let copied = false
      if (window.electronAPI?.novel?.copyChapter) {
        const result = await window.electronAPI.novel.copyChapter({ text, html })
        copied = !!result?.success
        if (!copied) throw new Error(result?.error || '复制失败')
      } else if (navigator.clipboard?.write && window.ClipboardItem) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': new Blob([text], { type: 'text/plain' }),
            'text/html': new Blob([html], { type: 'text/html' }),
          }),
        ])
        copied = true
      } else {
        copied = copyRichTextFallback(bodyHtml)
      }
      if (!copied) throw new Error('复制失败')
      setCopyStatus('success')
    } catch (error) {
      console.error('复制章节失败:', error)
      setCopyStatus('error')
    } finally {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopyStatus('idle'), 2000)
    }
  }, [currentChapter, currentContent, book?.title, localFontSize, localLineHeight, localFontFamily])

  // ===== 阅读区点击翻页 =====
  const handleReadingClick = useCallback((e) => {
    if (pageMode === 'scroll') return
    // 触摸滑动手势结束后会补发 click，避免连续翻两页
    if (suppressClickRef.current) return
    // 划词选中或点击高亮/批注时，不触发翻页，避免和划线操作抢事件
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed && selection.toString().trim()) return
    const target = e.target
    if (target.closest('[data-panel]') || target.closest('button') || target.closest('input') || target.closest('select') || target.closest('mark')) return

    const clientX = e.clientX
    const windowWidth = window.innerWidth
    if (clientX < windowWidth * 0.4) {
      prevPage()
    } else if (clientX > windowWidth * 0.6) {
      nextPage()
    }
  }, [pageMode, prevPage, nextPage])

  // 阅读区滚轮翻页（用原生事件监听器，设置 passive: false 以确保 preventDefault 生效）
  const handleReadingWheel = useCallback((e) => {
    if (pageMode === 'scroll') return
    e.preventDefault()
    if (e.deltaY > 0) {
      nextPage()
    } else {
      prevPage()
    }
  }, [pageMode, nextPage, prevPage])

  useEffect(() => {
    const readingArea = readingAreaRef.current
    if (!readingArea) return
    const wheelHandler = (e) => handleReadingWheel(e)
    readingArea.addEventListener('wheel', wheelHandler, { passive: false })
    return () => readingArea.removeEventListener('wheel', wheelHandler)
  }, [handleReadingWheel])

  // 单页/双页模式下的左右滑动触摸手势
  const handleReadingTouchStart = useCallback((e) => {
    if (pageMode === 'scroll') return
    const touch = e.touches[0]
    if (!touch) return
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }, [pageMode])

  const handleReadingTouchEnd = useCallback((e) => {
    if (pageMode === 'scroll') return
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start) return
    const touch = e.changedTouches[0]
    if (!touch) return
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return

    suppressClickRef.current = true
    if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current)
    suppressClickTimerRef.current = setTimeout(() => { suppressClickRef.current = false }, 400)
    if (dx < 0) nextPage()
    else prevPage()
  }, [pageMode, nextPage, prevPage])

  // 双击切换代码模式
  const handleDoubleClick = useCallback(() => {
    toggleCodeMode()
  }, [toggleCodeMode])

  // ===== 星空背景动画 =====
  // 依赖 localStarfieldMode 和 isLoading：
  // 加载界面期间 canvas 未渲染，需在 isLoading 变为 false 后重新启动动画
  useEffect(() => {
    if (!localStarfieldMode) return
    if (isLoading) return
    const canvas = starfieldCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let w, h
    let animId

    const stars = []
    const shootingStars = []

    const resize = () => {
      const rect = canvas.parentElement.getBoundingClientRect()
      w = canvas.width = rect.width
      h = canvas.height = rect.height
      stars.length = 0
      const count = Math.floor((w * h) / 6000)
      for (let i = 0; i < count; i++) {
        stars.push({
          x: Math.random() * w,
          y: Math.random() * h,
          size: Math.random() * 1.5 + 0.3,
          baseAlpha: Math.random() * 0.6 + 0.2,
          alpha: 0,
          twinkleSpeed: Math.random() * 0.02 + 0.005,
          twinkleOffset: Math.random() * Math.PI * 2,
          hue: Math.random() > 0.85 ? (180 + Math.random() * 40) : 0,
          saturation: Math.random() > 0.85 ? 60 : 0,
        })
      }
    }

    const spawnShootingStar = () => {
      if (shootingStars.length < 2 && Math.random() < 0.003) {
        shootingStars.push({
          x: Math.random() * w * 0.8,
          y: Math.random() * h * 0.3,
          vx: 4 + Math.random() * 4,
          vy: 2 + Math.random() * 3,
          life: 1,
          decay: 0.015 + Math.random() * 0.01,
          length: 60 + Math.random() * 80,
        })
      }
    }

    const draw = (time) => {
      ctx.clearRect(0, 0, w, h)
      const t = time * 0.001

      for (const star of stars) {
        star.alpha = star.baseAlpha + Math.sin(t * star.twinkleSpeed * 60 + star.twinkleOffset) * 0.3
        star.alpha = Math.max(0, Math.min(1, star.alpha))
        ctx.beginPath()
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2)
        if (star.saturation > 0) {
          ctx.fillStyle = `hsla(${star.hue}, ${star.saturation}%, 75%, ${star.alpha})`
        } else {
          ctx.fillStyle = `rgba(200, 220, 255, ${star.alpha})`
        }
        ctx.fill()
        if (star.size > 1.2 && star.alpha > 0.5) {
          ctx.beginPath()
          ctx.arc(star.x, star.y, star.size * 3, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(0, 240, 255, ${star.alpha * 0.06})`
          ctx.fill()
        }
      }

      spawnShootingStar()
      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const s = shootingStars[i]
        s.x += s.vx
        s.y += s.vy
        s.life -= s.decay
        if (s.life <= 0) { shootingStars.splice(i, 1); continue }
        const grad = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * s.length / 5, s.y - s.vy * s.length / 5)
        grad.addColorStop(0, `rgba(0, 240, 255, ${s.life * 0.8})`)
        grad.addColorStop(0.3, `rgba(200, 230, 255, ${s.life * 0.4})`)
        grad.addColorStop(1, 'rgba(200, 230, 255, 0)')
        ctx.beginPath()
        ctx.moveTo(s.x, s.y)
        ctx.lineTo(s.x - s.vx * s.length / 5, s.y - s.vy * s.length / 5)
        ctx.strokeStyle = grad
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(s.x, s.y, 2, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255, 255, 255, ${s.life * 0.9})`
        ctx.fill()
      }

      animId = requestAnimationFrame(draw)
    }

    resize()
    window.addEventListener('resize', resize)
    animId = requestAnimationFrame(draw)

    return () => {
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(animId)
    }
  }, [localStarfieldMode, isLoading])

  // ===== 键盘快捷键 =====
  useEffect(() => {
    const handler = (e) => {
      // Ctrl/Cmd+F：打开整本书搜索（即使焦点在输入框也允许）
      if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault()
        setReaderPanel('search')
        setShowSettings(false)
        setShowBookmarks(false)
        setShowToc(false)
        return
      }
      // Escape 优先关闭阅读工具面板与划词工具条
      if (e.key === 'Escape' && (readerPanel || selectionToolbar)) {
        e.preventDefault()
        setReaderPanel(null)
        setSelectionToolbar(null)
        return
      }
      // 如果有面板打开或焦点在输入框/按钮，不处理
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON') return

      // Boss 模式下的特殊快捷键
      if (isBossMode) {
        if (e.key === 'Escape' || (e.key === 'L' && e.ctrlKey && e.shiftKey)) {
          e.preventDefault()
          setIsBossMode(false)
        }
        return
      }

      // 如果面板打开，只处理 Escape 关闭面板
      if (showSettings || showBookmarks || showToc || readerPanel) {
        if (e.key === 'Escape') {
          e.preventDefault()
          setShowSettings(false)
          setShowBookmarks(false)
          setShowToc(false)
          setReaderPanel(null)
        }
        return
      }

      // 通用翻页快捷键：空格/PageDown 下一页，PageUp 上一页
      if (e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault()
        nextPage()
        return
      }
      if (e.key === 'PageUp') {
        e.preventDefault()
        prevPage()
        return
      }

      // 翻页快捷键
      if (pageMode === 'scroll') {
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          if (scrollContentRef.current) {
            scrollContentRef.current.scrollBy({ top: -200, behavior: 'smooth' })
          }
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          if (scrollContentRef.current) {
            scrollContentRef.current.scrollBy({ top: 200, behavior: 'smooth' })
          }
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault()
          prevPage()
        } else if (e.key === 'ArrowRight') {
          e.preventDefault()
          nextPage()
        }
      } else {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault()
          prevPage()
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault()
          nextPage()
        }
      }

      // 书签
      if (e.key === 'b' || e.key === 'B') {
        e.preventDefault()
        handleAddBookmark()
      }

      // F11 全屏
      if (e.key === 'F11') {
        e.preventDefault()
        toggleFullscreen()
      }

      // Ctrl+Shift+C 代码伪装
      if (e.key === 'C' && e.ctrlKey && e.shiftKey) {
        e.preventDefault()
        toggleCodeMode()
      }

      // Escape 退出代码模式
      if (e.key === 'Escape') {
        e.preventDefault()
        if (localCodeMode) {
          toggleCodeMode()
        }
      }

      // Ctrl+Shift+L 领导模式
      if (e.key === 'L' && e.ctrlKey && e.shiftKey) {
        e.preventDefault()
        toggleBossMode()
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [pageMode, showSettings, showBookmarks, showToc, isBossMode, localCodeMode, readerPanel, selectionToolbar, prevPage, nextPage, handleAddBookmark, toggleFullscreen, toggleCodeMode, toggleBossMode])

  // ===== 返回书架 =====
  const goBack = useCallback(() => {
    navigate('/novel-shelf')
  }, [navigate])

  // ===== 未找到书籍 =====
  if (!book) {
    return (
      <div style={{ padding: 48, textAlign: 'center', background: '#242424', color: '#a9b7c6', height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ fontSize: 16, color: '#808080' }}>未找到该书籍</p>
        <button
          onClick={goBack}
          style={{ marginTop: 16, padding: '8px 24px', background: '#007acc', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontSize: 14 }}
        >
          返回书架
        </button>
      </div>
    )
  }

  // ===== 加载中 =====
  if (isLoading && chapters.length === 0) {
    return (
      <div style={{ padding: 48, textAlign: 'center', background: '#242424', color: '#a9b7c6', height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontSize: 18, marginBottom: 16 }}>正在加载书籍...</div>
        <div style={{ width: 200, height: 3, background: '#3c3c3c', borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ width: '40%', height: '100%', background: '#007acc', borderRadius: 2, animation: 'loading 1.5s ease-in-out infinite' }} />
        </div>
      </div>
    )
  }

  // ===== 渲染代码伪装内容块 =====
  const renderCodeContent = (paragraphs, startLineNum) => {
    return (
      <div style={{ display: 'flex' }}>
        <div style={{
          flexShrink: 0, width: 50, padding: '8px 0', textAlign: 'right',
          background: '#252526', borderRight: '1px solid #3c3c3c', userSelect: 'none',
        }}>
          {generateLineNumbers(paragraphs.length).map(num => (
            <span key={num} style={{ display: 'block', lineHeight: 1.6, fontSize: 13, color: '#808080', paddingRight: 8 }}>
              {startLineNum ? num + startLineNum : num}
            </span>
          ))}
        </div>
        <div style={{ flex: 1, padding: '8px 16px' }}>
          {paragraphs.map((para, idx) => (
            <p key={idx} style={{ margin: 0, lineHeight: 1.6, fontSize: 13, color: '#a9b7c6', whiteSpace: 'pre-wrap', wordWrap: 'break-word' }} dangerouslySetInnerHTML={{ __html: highlightCode(para) }} />
          ))}
        </div>
      </div>
    )
  }

  // ===== 渲染普通内容块 =====
  // baseParaIndex 让分页模式也能拿到章节内的真实段落号，
  // 划词标注与搜索结果据此精确定位；高亮只在段落内部切段，不改变分页结果。
  const renderNormalContent = (paragraphs, baseParaIndex = 0, chapterIndex = currentChapterIndex) => {
    return paragraphs.map((para, idx) => {
      const paraIndex = baseParaIndex + idx
      const paraAnnotations = annotationsForParagraph(annotations, chapterIndex, paraIndex, para.length)
      const extraMarks = []
      if (searchTerm) {
        const lowerPara = para.toLowerCase()
        const lowerTerm = searchTerm.toLowerCase()
        let from = 0
        while (lowerTerm && from <= lowerPara.length) {
          const offset = lowerPara.indexOf(lowerTerm, from)
          if (offset === -1) break
          extraMarks.push({ start: offset, end: offset + searchTerm.length, kind: 'search' })
          from = offset + Math.max(1, searchTerm.length)
        }
      }
      if (speechParagraph === paraIndex) {
        extraMarks.push({ start: 0, end: para.length, kind: 'speech' })
      }
      const segments = buildSegments(para, paraAnnotations, extraMarks)
      return (
        <p
          key={`${chapterIndex}-${paraIndex}`}
          data-para-index={paraIndex}
          data-chapter-index={chapterIndex}
          style={{
            margin: `0 0 ${localParagraphSpacing}px 0`,
            textIndent: '2em',
            textAlign: 'justify',
            lineHeight: localLineHeight,
            fontSize: localFontSize,
            fontFamily: localFontFamily === 'default' ? 'inherit' : localFontFamily,
            color: appearance.textColor,
          }}
        >
          {segments.map((segment, segIdx) => {
            if (!segment.marks || segment.marks.length === 0) return segment.text
            const annotationMark = segment.marks.find(mark => mark.kind === 'annotation')
            const searchMark = segment.marks.find(mark => mark.kind === 'search')
            const speechMark = segment.marks.find(mark => mark.kind === 'speech')
            const color = annotationMark ? getColorById(annotationMark.color) : null
            const style = {
              background: color ? color.bg : searchMark ? 'rgba(0, 240, 255, 0.32)' : 'rgba(0, 240, 255, 0.12)',
              borderBottom: color
                ? `2px solid ${color.border}`
                : speechMark
                  ? '2px dashed var(--primary)'
                  : '2px solid rgba(0, 240, 255, 0.75)',
              borderRadius: 2,
              padding: '0 1px',
            }
            return (
              <mark
                key={segIdx}
                data-annotation-id={annotationMark ? annotationMark.id : undefined}
                title={annotationMark && annotationMark.note ? annotationMark.note : undefined}
                style={{ ...style, color: 'inherit', cursor: annotationMark ? 'pointer' : 'text' }}
              >
                {segment.text}
              </mark>
            )
          })}
        </p>
      )
    })
  }

  // 翻页动效 class：book 按单页/双页方向区分，滑动类按方向位移
  const getPageFxClass = (direction, layer) => {
    if (localPageEffect === 'book') return `reader-fx-book-${layer}-${direction}`
    if (localPageEffect === 'slide') return `reader-fx-slide-${direction}`
    if (localPageEffect === 'vertical') return `reader-fx-vertical-${direction}`
    return ''
  }

  // ===== Boss Mode 渲染 =====
  if (isBossMode) {
    const bossChapters = chapters.slice(0, 10)
    return (
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: '#1e1e1e', color: '#cccccc', fontFamily: "'Segoe UI', sans-serif",
        zIndex: 10000, display: 'flex', flexDirection: 'column', fontSize: 13,
      }} onMouseMove={handleMouseMove}>
        {/* VSCode 菜单栏 */}
        <div style={{ display: 'flex', alignItems: 'center', padding: '0 8px', height: 30, background: '#3c3c3c', borderBottom: '1px solid #2a2d2f', fontSize: 12, color: '#cccccc' }}>
          {['文件', '编辑', '选择', '查看', '终端', '帮助'].map(item => (
            <span key={item} style={{ padding: '2px 8px', cursor: 'pointer', borderRadius: 2 }}
              onMouseEnter={e => e.target.style.background = '#505050'}
              onMouseLeave={e => e.target.style.background = 'transparent'}>
              {item}
            </span>
          ))}
        </div>

        {/* VSCode 标题栏 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 30, background: '#252526', borderBottom: '1px solid #2a2d2f', fontSize: 12, color: '#999' }}>
          <span>{book.title}.ts - Visual Studio Code</span>
        </div>

        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* VSCode 侧栏 */}
          <div style={{ width: 200, background: '#252526', borderRight: '1px solid #3c3c3c', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '8px 12px', fontSize: 11, color: '#bbbbbb', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '1px solid #3c3c3c' }}>
              资源管理器
            </div>
            <div style={{ padding: '4px 0', flex: 1, overflowY: 'auto' }}>
              <div style={{ padding: '4px 12px', fontSize: 11, color: '#bbbbbb', fontWeight: 500 }}>
                {book.title}
              </div>
              {bossChapters.map((ch, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '3px 12px 3px 24px', fontSize: 12, cursor: 'pointer',
                    color: idx === currentChapterIndex ? '#ffffff' : '#cccccc',
                    background: idx === currentChapterIndex ? '#094771' : 'transparent',
                  }}
                  onClick={() => { setCurrentChapterIndex(idx); setCurrentPage(0) }}
                  onMouseEnter={e => { if (idx !== currentChapterIndex) e.target.style.background = '#2a2d2e' }}
                  onMouseLeave={e => { if (idx !== currentChapterIndex) e.target.style.background = 'transparent' }}
                >
                  <span style={{ color: '#cccccc', marginRight: 4 }}>{idx === 0 ? '\u2514' : '\u2502'}</span>
                  {ch.title.length > 20 ? ch.title.substring(0, 20) + '...' : ch.title}.ts
                </div>
              ))}
              {chapters.length > 10 && (
                <div style={{ padding: '3px 12px 3px 24px', fontSize: 11, color: '#808080' }}>
                  ... 还有 {chapters.length - 10} 个文件
                </div>
              )}
            </div>
          </div>

          {/* VSCode 编辑区 */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {/* Tab 栏 */}
            <div style={{ display: 'flex', alignItems: 'stretch', height: 35, background: '#252526', borderBottom: '1px solid #3c3c3c' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px', background: '#1e1e1e', borderTop: '1px solid #007acc', fontSize: 12, color: '#ffffff' }}>
                <span style={{ fontSize: 11 }}>TS</span>
                <span>{currentChapter ? currentChapter.title : book.title}.ts</span>
              </div>
            </div>

            {/* 编辑器内容 */}
            <div style={{ flex: 1, display: 'flex', overflow: 'auto', background: '#1e1e1e' }}>
              <div style={{ flexShrink: 0, width: 50, padding: '8px 0', textAlign: 'right', background: '#1e1e1e', userSelect: 'none' }}>
                {generateLineNumbers(currentContent.length).map(num => (
                  <span key={num} style={{ display: 'block', lineHeight: 1.6, fontSize: 13, color: '#858585', paddingRight: 12 }}>{num}</span>
                ))}
              </div>
              <div style={{ flex: 1, padding: '8px 16px', overflowY: 'auto' }}>
                {currentContent.map((para, idx) => (
                  <p key={idx} style={{ margin: 0, lineHeight: 1.6, fontSize: 13, color: '#d4d4d4', whiteSpace: 'pre-wrap', wordWrap: 'break-word', fontFamily: "'Consolas', 'Courier New', monospace" }} dangerouslySetInnerHTML={{ __html: highlightCode(para) }} />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* VSCode 终端区域 */}
        <div style={{ height: 120, background: '#1e1e1e', borderTop: '1px solid #3c3c3c', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '0 12px', height: 28, background: '#252526', borderBottom: '1px solid #3c3c3c', fontSize: 11, color: '#cccccc' }}>
            <span style={{ fontWeight: 500 }}>终端</span>
            <span style={{ color: '#808080' }}>Problems</span>
            <span style={{ color: '#808080' }}>Output</span>
          </div>
          <div style={{ flex: 1, padding: '4px 12px', fontFamily: "'Consolas', 'Courier New', monospace", fontSize: 12, color: '#cccccc', overflowY: 'auto' }}>
            <div style={{ color: '#6a9955' }}>// TypeScript 编译成功</div>
            <div style={{ color: '#6a9955' }}>// 0 errors, 0 warnings</div>
            <div style={{ color: '#cccccc' }}>{`> tsc --watch`}</div>
            <div style={{ color: '#808080' }}>[Watching for file changes...]</div>
          </div>
        </div>

        {/* VSCode 状态栏 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 24, background: '#007acc', padding: '0 12px', fontSize: 11, color: '#ffffff' }}>
          <div style={{ display: 'flex', gap: 16 }}>
            <span>main</span>
            <span>0 errors</span>
          </div>
          <div style={{ display: 'flex', gap: 16 }}>
            <span>Ln {currentChapterIndex + 1}, Col {currentPage + 1}</span>
            <span>Spaces: 4</span>
            <span>UTF-8</span>
            <span>TypeScript React</span>
          </div>
        </div>

        {/* Boss 模式提示 */}
        <div style={{
          position: 'fixed', bottom: 32, left: '50%', transform: 'translateX(-50%)',
          padding: '4px 12px', background: 'rgba(0,0,0,0.6)', color: '#808080',
          borderRadius: 4, fontSize: 11, pointerEvents: 'none',
        }}>
          按 Escape 或 Ctrl+Shift+L 退出领导模式
        </div>
      </div>
    )
  }

  // ===== 主渲染 =====
  return (
    <div
      style={{
        display: 'flex', flexDirection: 'column', height: '100vh', position: 'relative', overflow: 'hidden',
        background: uiVars.bgColor, color: uiVars.textColor,
        fontFamily: "'Consolas', 'Monaco', 'Courier New', monospace",
      }}
      onMouseMove={handleMouseMove}
    >
      {/* ===== 顶部栏 ===== */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '12px 24px', background: codeMode ? '#3c3f41' : uiVars.bgColor,
        borderBottom: `1px solid ${uiVars.headerBorder}`,
        transition: 'opacity 0.3s, visibility 0.3s',
        zIndex: 10,
        opacity: isHeaderHidden ? 0 : 1,
        visibility: isHeaderHidden ? 'hidden' : 'visible',
      }}>
        {/* 左侧 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={goBack}
            style={{ background: uiVars.btnBg, border: 'none', color: uiVars.btnText, borderRadius: 0, padding: '4px 12px', fontSize: 12, cursor: 'pointer' }}
            onMouseEnter={e => e.target.style.background = '#5a5d61'}
            onMouseLeave={e => e.target.style.background = uiVars.btnBg}
          >
            返回书架
          </button>
          <button
            onClick={toggleToc}
            style={{ background: uiVars.btnBg, border: 'none', color: uiVars.btnText, borderRadius: 0, padding: '4px 12px', fontSize: 12, cursor: 'pointer' }}
            onMouseEnter={e => e.target.style.background = '#5a5d61'}
            onMouseLeave={e => e.target.style.background = uiVars.btnBg}
          >
            目录
          </button>
          <button
            onClick={copyCurrentChapter}
            disabled={currentContent.length === 0 || isLoadingChapter}
            title="复制当前整章，粘贴后保留段落、缩进和行距"
            style={{
              background: copyStatus === 'success' ? '#4CAF50' : uiVars.btnBg,
              border: 'none', color: copyStatus === 'success' ? '#ffffff' : uiVars.btnText,
              borderRadius: 0, padding: '4px 12px', fontSize: 12,
              cursor: (currentContent.length === 0 || isLoadingChapter) ? 'not-allowed' : 'pointer',
              opacity: (currentContent.length === 0 || isLoadingChapter) ? 0.5 : 1,
            }}
            onMouseEnter={e => { if (copyStatus !== 'success') e.target.style.background = '#5a5d61' }}
            onMouseLeave={e => { if (copyStatus !== 'success') e.target.style.background = uiVars.btnBg }}
          >
            {copyStatus === 'success' ? '已复制' : copyStatus === 'error' ? '复制失败' : '一键复制'}
          </button>
          {/* 阅读工具入口：搜索 / 笔记 / 朗读 / 统计 */}
          {[
            { key: 'search', label: '搜索', title: 'Ctrl+F 整本书搜索' },
            { key: 'notes', label: annotations.length > 0 ? `笔记 ${annotations.length}` : '笔记', title: '划线、批注与导出' },
            { key: 'speech', label: speechState === 'speaking' ? '朗读中' : speechState === 'paused' ? '朗读暂停' : '朗读', title: '系统语音朗读当前章节' },
            { key: 'stats', label: '统计', title: '阅读时长与字数统计' },
          ].map(item => (
            <button
              key={item.key}
              onClick={() => toggleReaderPanel(item.key)}
              title={item.title}
              style={{
                background: readerPanel === item.key ? '#007acc' : uiVars.btnBg,
                border: 'none', color: readerPanel === item.key ? '#ffffff' : uiVars.btnText,
                borderRadius: 0, padding: '4px 10px', fontSize: 12, cursor: 'pointer',
              }}
              onMouseEnter={e => { if (readerPanel !== item.key) e.target.style.background = '#5a5d61' }}
              onMouseLeave={e => { if (readerPanel !== item.key) e.target.style.background = uiVars.btnBg }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 中间 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ fontWeight: 600, color: uiVars.textColor, fontSize: 13 }}>{book.title}</span>
          <span style={{ fontSize: 12, color: '#808080' }}>
            第 {currentChapterIndex + 1} / {chapters.length} 章
          </span>
          {currentPageCount > 1 && (
            <span style={{ fontSize: 12, color: '#6a6a6a' }}>
              第 {currentPage + 1} / {currentPageCount} 页
            </span>
          )}
        </div>

        {/* 右侧 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={toggleFullscreen}
            title="F11"
            style={{ background: uiVars.btnBg, border: 'none', color: uiVars.btnText, borderRadius: 0, padding: '4px 12px', fontSize: 12, cursor: 'pointer' }}
            onMouseEnter={e => e.target.style.background = '#5a5d61'}
            onMouseLeave={e => e.target.style.background = uiVars.btnBg}
          >
            {isFullscreen ? '退出全屏' : '全屏'}
          </button>
          <button
            onClick={toggleCodeMode}
            title="Ctrl + Shift + C"
            style={{
              background: localCodeMode ? '#007acc' : uiVars.btnBg,
              border: 'none', color: localCodeMode ? '#ffffff' : uiVars.btnText,
              borderRadius: 0, padding: '4px 12px', fontSize: 12, cursor: 'pointer',
            }}
            onMouseEnter={e => { if (!localCodeMode) e.target.style.background = '#5a5d61' }}
            onMouseLeave={e => { if (!localCodeMode) e.target.style.background = uiVars.btnBg }}
          >
            {localCodeMode ? '退出伪装' : '代码伪装'}
          </button>
          <button
            onClick={toggleBossMode}
            title="Ctrl + Shift + L"
            style={{
              background: isBossMode ? '#e81123' : uiVars.btnBg,
              border: 'none', color: isBossMode ? '#ffffff' : uiVars.btnText,
              borderRadius: 0, padding: '4px 12px', fontSize: 12, cursor: 'pointer',
            }}
            onMouseEnter={e => { if (!isBossMode) e.target.style.background = '#5a5d61' }}
            onMouseLeave={e => { if (!isBossMode) e.target.style.background = uiVars.btnBg }}
          >
            {isBossMode ? '退出领导模式' : '领导模式'}
          </button>
          <button
            onClick={toggleAutoPage}
            title="自动翻页：手动翻页、切后台或到达全书末尾时自动停止"
            style={{
              background: localAutoPageEnabled ? '#4CAF50' : uiVars.btnBg,
              border: 'none', color: localAutoPageEnabled ? '#ffffff' : uiVars.btnText,
              borderRadius: 0, padding: '4px 12px', fontSize: 12, cursor: 'pointer',
            }}
            onMouseEnter={e => { if (!localAutoPageEnabled) e.target.style.background = '#5a5d61' }}
            onMouseLeave={e => { if (!localAutoPageEnabled) e.target.style.background = uiVars.btnBg }}
          >
            {localAutoPageEnabled
              ? (autoPaused ? '自动暂停' : `自动 ${autoCountdown}s`)
              : '自动翻页'}
          </button>
          <button
            onClick={() => setShowSettings(s => !s)}
            title="设置"
            style={{ background: uiVars.btnBg, border: 'none', color: uiVars.btnText, borderRadius: 0, padding: '4px 12px', fontSize: 12, cursor: 'pointer' }}
            onMouseEnter={e => e.target.style.background = '#5a5d61'}
            onMouseLeave={e => e.target.style.background = uiVars.btnBg}
          >
            设置
          </button>
          <button
            onClick={() => setShowBookmarks(s => !s)}
            title="B"
            style={{ background: uiVars.btnBg, border: 'none', color: uiVars.btnText, borderRadius: 0, padding: '4px 12px', fontSize: 12, cursor: 'pointer' }}
            onMouseEnter={e => e.target.style.background = '#5a5d61'}
            onMouseLeave={e => e.target.style.background = uiVars.btnBg}
          >
            书签
          </button>
        </div>
      </div>

      {/* ===== 主体 ===== */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* ===== 目录侧栏 ===== */}
        {showToc && (
          <aside data-panel="toc" style={{
            width: 220, background: uiVars.sidebarBg,
            borderRight: `1px solid ${uiVars.sidebarBorder}`,
            display: 'flex', flexDirection: 'column',
          }}>
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: 12, borderBottom: `1px solid ${uiVars.sidebarBorder}`,
              background: isBgDark ? '#2d2d30' : '#eee',
            }}>
              <h3 style={{ margin: 0, fontSize: 12, fontWeight: 600, color: uiVars.textColor }}>章节目录</h3>
              <button onClick={() => setShowToc(false)} style={{ background: 'transparent', border: 'none', color: '#808080', cursor: 'pointer', padding: '2px 6px', fontSize: 12 }}>关闭</button>
            </div>
            <div style={{ padding: 8, borderBottom: `1px solid ${uiVars.sidebarBorder}` }}>
              <input
                placeholder="搜索章节名称..."
                value={tocSearchQuery}
                onChange={e => setTocSearchQuery(e.target.value)}
                style={{
                  width: '100%', height: 28, padding: '0 8px',
                  background: isBgDark ? '#1e1e1e' : '#fff',
                  border: `1px solid ${uiVars.sidebarBorder}`, borderRadius: 0,
                  color: uiVars.textColor, fontSize: 12, outline: 'none', boxSizing: 'border-box',
                }}
              />
            </div>
            <div ref={tocListRef} style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
              {filteredChapters.map((chapter, idx) => {
                const realIndex = chapters.indexOf(chapter)
                const isActive = realIndex === currentChapterIndex
                return (
                  <div
                    key={realIndex}
                    data-active={isActive}
                    onClick={() => jumpToChapter(realIndex)}
                    style={{
                      display: 'flex', alignItems: 'flex-start', padding: '6px 8px', cursor: 'pointer',
                      borderRadius: 3, transition: 'background-color 0.2s', fontSize: 12,
                      background: isActive ? uiVars.activeColor : 'transparent',
                      color: isActive ? '#ffffff' : uiVars.textColor,
                    }}
                    onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#3c3c3c' }}
                    onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent' }}
                  >
                    <span style={{ fontSize: 11, fontWeight: 500, minWidth: 20, flexShrink: 0, color: isActive ? '#ffffff' : '#808080', paddingTop: 1 }}>
                      {realIndex + 1}.
                    </span>
                    <span style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {highlightMatch(chapter.title, tocSearchQuery, isActive ? '#ffffff' : uiVars.textColor)}
                    </span>
                  </div>
                )
              })}
              {filteredChapters.length === 0 && (
                <div style={{ padding: 20, textAlign: 'center', color: '#808080', fontSize: 12 }}>无匹配章节</div>
              )}
            </div>
          </aside>
        )}

        {/* ===== 阅读区 ===== */}
        <div
          ref={readingAreaRef}
          className="reading-area"
          style={{
            flex: 1, position: 'relative', minHeight: 0,
            display: 'flex', flexDirection: 'column',
            overflow: 'hidden',
            // 统一外观：背景色与文字色由 resolveReaderAppearance 按优先级解析
            background: appearance.backgroundColor,
            color: appearance.textColor,
          }}
          onClick={handleReadingClick}
          onMouseUp={handleReaderMouseUp}
          onDoubleClick={handleDoubleClick}
          onTouchStart={handleReadingTouchStart}
          onTouchEnd={handleReadingTouchEnd}
        >
          {/* 羊皮纸纹理：仅基础层主题生效，高优先级模式自动隐藏 */}
          {isParchment && <ParchmentTexture />}
          {/* 星空背景 canvas（代码伪装优先级最高，开启时不显示星空） */}
          {localStarfieldMode && !localCodeMode && (
            <canvas
              ref={starfieldCanvasRef}
              style={{
                position: 'absolute', top: 0, left: 0,
                width: '100%', height: '100%',
                pointerEvents: 'none', zIndex: 0,
                transform: 'translateZ(0)',
              }}
            />
          )}
          {/* 代码伪装顶部标签栏 */}
          {codeMode && (
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '2px 12px', background: '#2d2d30',
              borderBottom: '1px solid #3c3c3c', flexShrink: 0,
            }}>
              <div style={{ display: 'flex', gap: 4 }}>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '4px 12px', background: '#3c3c3c',
                  borderTopLeftRadius: 4, borderTopRightRadius: 4,
                  fontSize: 12, color: uiVars.textColor, cursor: 'pointer',
                }}>
                  <span style={{ fontSize: 11 }}>TS</span>
                  <span>{book.title}.ts</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 16, fontSize: 11, color: '#808080' }}>
                <span>Ln {currentChapterIndex + 1}, Col {currentPage + 1}</span>
                <span>TypeScript</span>
                <span>UTF-8</span>
                <span>LF</span>
              </div>
            </div>
          )}

          {/* 章节标题 */}
          <div style={{
            fontSize: codeMode ? 14 : 18, fontWeight: codeMode ? 600 : 'bold',
            textAlign: codeMode ? 'left' : 'center',
            marginBottom: codeMode ? 0 : 24, padding: codeMode ? '12px 16px' : 16,
            borderBottom: `1px solid ${uiVars.sidebarBorder}`,
            background: codeMode ? '#2d2d30' : 'transparent',
            color: codeMode ? '#cc7832' : uiVars.textColor,
            fontStyle: codeMode ? 'italic' : 'normal',
            flexShrink: 0,
            position: 'relative', zIndex: 1,
          }}>
            {currentChapter ? currentChapter.title : ''}
          </div>

          {/* 滚动模式 */}
          {pageMode === 'scroll' && (
            <div
              ref={scrollContentRef}
              style={{
                flex: 1, overflowY: 'auto', padding: localPageMargin,
                position: 'relative', zIndex: 1,
              }}
            >
              <div style={{ maxWidth: 800, margin: '0 auto' }}>
                {codeMode
                  ? renderCodeContent(currentContent)
                  : renderNormalContent(currentContent, 0, currentChapterIndex)
                }
              </div>
            </div>
          )}

          {/* 单页模式 */}
          {pageMode === 'single' && (
            <div ref={contentRef} style={{ flex: 1, position: 'relative', overflow: 'hidden', padding: localPageMargin, zIndex: 1, perspective: 1600 }}>
              <div style={{
                maxWidth: 800, margin: '0 auto',
                display: 'flex',
                height: '100%',
              }}>
                <div style={{
                  flexShrink: 0, width: '100%',
                }}>
                  {codeMode
                    ? renderCodeContent(currentPageContentForDisplay)
                    : renderNormalContent(currentPageContentForDisplay, pageParaStarts[currentPage] || 0, currentChapterIndex)
                  }
                </div>
              </div>
              {/* 单页翻页动效：旧页快照在动画结束后移除 */}
              {pageFx && pageFx.layer === 'single' && localPageEffect !== 'none' && (
                <div
                  key={pageFx.key}
                  className={getPageFxClass(pageFx.direction, 'single')}
                  style={{
                    position: 'absolute', inset: 0, padding: localPageMargin, zIndex: 2,
                    pointerEvents: 'none', overflow: 'hidden',
                    background: appearance.backgroundColor, color: appearance.textColor,
                  }}
                >
                  <div style={{ maxWidth: 800, margin: '0 auto', width: '100%', height: '100%' }}>
                    {codeMode
                      ? renderCodeContent(pageFx.pages[0] || [])
                      : renderNormalContent(pageFx.pages[0] || [], pageFx.baseStarts?.[0] || 0, currentChapterIndex)
                    }
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 双页模式 */}
          {pageMode === 'double' && (
            <div ref={contentRef} style={{
              flex: 1, position: 'relative', overflow: 'hidden',
              padding: localPageMargin, display: 'flex', justifyContent: 'center',
            }}>
              <div style={{ display: 'flex', gap: 20, width: '100%', maxWidth: 1200, perspective: 2000 }}>
                {/* 左页 */}
                <div style={{
                  flex: 1, minWidth: 0, padding: '30px 40px', position: 'relative', overflow: 'hidden',
                  background: appearance.backgroundColor,
                  boxShadow: isBgDark
                    ? '0 1px 3px rgba(0,0,0,0.35), 0 4px 6px rgba(0,0,0,0.25)'
                    : '0 1px 3px rgba(0,0,0,0.1), 0 4px 6px rgba(0,0,0,0.05)',
                  borderRadius: 2, borderRight: `1px solid ${uiVars.sidebarBorder}`, transformOrigin: 'right center',
                }}>
                  <div style={{ position: 'relative', zIndex: 1 }}>
                    {codeMode
                      ? renderCodeContent(currentPageContentForDisplay)
                      : renderNormalContent(currentPageContentForDisplay, pageParaStarts[currentPage] || 0, currentChapterIndex)
                    }
                  </div>
                </div>
                {/* 右页 */}
                <div style={{
                  flex: 1, minWidth: 0, padding: '30px 40px', position: 'relative', overflow: 'hidden',
                  background: appearance.backgroundColor,
                  boxShadow: isBgDark
                    ? '0 1px 3px rgba(0,0,0,0.35), 0 4px 6px rgba(0,0,0,0.25)'
                    : '0 1px 3px rgba(0,0,0,0.1), 0 4px 6px rgba(0,0,0,0.05)',
                  borderRadius: 2, transformOrigin: 'left center',
                }}>
                  <div style={{ position: 'relative', zIndex: 1 }}>
                    {codeMode
                      ? renderCodeContent(nextPageContent, currentPageContentForDisplay.length)
                      : renderNormalContent(nextPageContent, pageParaStarts[currentPage + 1] || 0, currentChapterIndex)
                    }
                  </div>
                </div>
              </div>

              {/* 双页翻页动效：仿真翻书只动单侧页，滑动类动效整屏位移 */}
              {pageFx && pageFx.layer === 'double' && localPageEffect !== 'none' && (
                <div
                  key={pageFx.key}
                  style={{
                    position: 'absolute', inset: 0, padding: localPageMargin, zIndex: 2,
                    pointerEvents: 'none', overflow: 'hidden',
                    display: 'flex', justifyContent: 'center',
                  }}
                >
                  {localPageEffect === 'book' ? (
                    <div style={{ display: 'flex', gap: 20, width: '100%', maxWidth: 1200, perspective: 2000 }}>
                      <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
                        {pageFx.direction === 'prev' && (
                          <div
                            className={getPageFxClass('prev', 'double')}
                            style={{
                              position: 'absolute', inset: 0, padding: '30px 40px', overflow: 'hidden',
                              background: appearance.backgroundColor, color: appearance.textColor,
                              borderRadius: 2,
                            }}
                          >
                            {codeMode
                              ? renderCodeContent(pageFx.pages[0] || [])
                              : renderNormalContent(pageFx.pages[0] || [], pageFx.baseStarts?.[0] || 0, currentChapterIndex)}
                          </div>
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
                        {pageFx.direction === 'next' && (
                          <div
                            className={getPageFxClass('next', 'double')}
                            style={{
                              position: 'absolute', inset: 0, padding: '30px 40px', overflow: 'hidden',
                              background: appearance.backgroundColor, color: appearance.textColor,
                              borderRadius: 2,
                            }}
                          >
                            {codeMode
                              ? renderCodeContent(pageFx.pages[1] || [])
                              : renderNormalContent(pageFx.pages[1] || [], pageFx.baseStarts?.[1] || 0, currentChapterIndex)}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      className={getPageFxClass(pageFx.direction, 'spread')}
                      style={{ display: 'flex', gap: 20, width: '100%', maxWidth: 1200 }}
                    >
                      {[0, 1].map(idx => (
                        <div key={idx} style={{
                          flex: 1, minWidth: 0, padding: '30px 40px', overflow: 'hidden',
                          background: appearance.backgroundColor, color: appearance.textColor,
                          boxShadow: isBgDark
                            ? '0 1px 3px rgba(0,0,0,0.35), 0 4px 6px rgba(0,0,0,0.25)'
                            : '0 1px 3px rgba(0,0,0,0.1), 0 4px 6px rgba(0,0,0,0.05)',
                          borderRadius: 2,
                        }}>
                          {codeMode
                            ? renderCodeContent(pageFx.pages[idx] || [])
                            : renderNormalContent(pageFx.pages[idx] || [], pageFx.baseStarts?.[idx] || 0, currentChapterIndex)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 亮度遮罩：100 为原始亮度，向下只做变暗，避免影响面板与文字对比 */}
          {localBrightness < 100 && (
            <div style={{
              position: 'absolute', inset: 0, background: '#000000',
              opacity: (100 - localBrightness) / 100,
              pointerEvents: 'none', zIndex: 4,
            }} />
          )}

          {/* 进度与剩余时间指示器 */}
          <div style={{
            position: 'fixed', bottom: 20, right: 20,
            padding: '6px 12px', background: 'rgba(0,0,0,0.7)',
            color: '#a9b7c6', borderRadius: 4, fontSize: 12, fontFamily: 'monospace',
            zIndex: 5, display: 'flex', gap: 8,
          }}>
            <span>{Math.round(totalProgress)}%</span>
            {remainingText && <span style={{ color: '#8f9aa5' }}>· {remainingText}</span>}
          </div>

          {/* 自动翻页状态提示 */}
          {autoNotice && (
            <div style={{
              position: 'fixed', bottom: 92, left: '50%', transform: 'translateX(-50%)',
              padding: '6px 14px', borderRadius: 4, background: 'rgba(0,0,0,0.78)',
              color: '#ffffff', fontSize: 12, zIndex: 11, pointerEvents: 'none',
            }}>
              {autoNotice}
            </div>
          )}

          {/* 翻页提示（非代码模式） */}
          {!codeMode && pageMode !== 'scroll' && (
            <div style={{
              position: 'fixed', bottom: 60, left: 0, right: 0,
              display: 'flex', justifyContent: 'space-between',
              padding: '0 60px', color: 'rgba(169,183,198,0.3)', fontSize: 11,
              pointerEvents: 'none', zIndex: 5,
            }}>
              <span>点击左侧翻上一页</span>
              <span>点击右侧翻下一页</span>
            </div>
          )}
        </div>
      </div>

      {/* ===== 底部导航按钮 ===== */}
      <div style={{
        position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)',
        display: 'flex', gap: 8, zIndex: 10,
      }}>
        <button
          onClick={prevChapter}
          disabled={currentChapterIndex === 0}
          style={{
            padding: '6px 16px', borderRadius: 4,
            background: uiVars.navBtnBg, border: `1px solid ${uiVars.navBtnBorder}`,
            color: uiVars.navBtnText, fontSize: 12, cursor: currentChapterIndex === 0 ? 'not-allowed' : 'pointer',
            opacity: currentChapterIndex === 0 ? 0.5 : 1,
          }}
          onMouseEnter={e => { if (currentChapterIndex > 0) e.target.style.background = uiVars.navBtnHover }}
          onMouseLeave={e => e.target.style.background = uiVars.navBtnBg}
        >
          上一章
        </button>
        <button
          onClick={prevPage}
          title={pageMode === 'scroll' ? '向上滚动一屏，到顶后进入上一章' : '上一页'}
          style={{
            padding: '6px 16px', borderRadius: 4,
            background: uiVars.navBtnBg, border: `1px solid ${uiVars.navBtnBorder}`,
            color: uiVars.navBtnText, fontSize: 12, cursor: 'pointer',
          }}
          onMouseEnter={e => e.target.style.background = uiVars.navBtnHover}
          onMouseLeave={e => e.target.style.background = uiVars.navBtnBg}
        >
          上一页
        </button>
        <button
          onClick={nextPage}
          title={pageMode === 'scroll' ? '向下滚动一屏，到底后进入下一章' : '下一页'}
          style={{
            padding: '6px 16px', borderRadius: 4,
            background: uiVars.navBtnBg, border: `1px solid ${uiVars.navBtnBorder}`,
            color: uiVars.navBtnText, fontSize: 12, cursor: 'pointer',
          }}
          onMouseEnter={e => e.target.style.background = uiVars.navBtnHover}
          onMouseLeave={e => e.target.style.background = uiVars.navBtnBg}
        >
          下一页
        </button>
        <button
          onClick={nextChapter}
          disabled={currentChapterIndex >= chapters.length - 1}
          style={{
            padding: '6px 16px', borderRadius: 4,
            background: uiVars.navBtnBg, border: `1px solid ${uiVars.navBtnBorder}`,
            color: uiVars.navBtnText, fontSize: 12, cursor: currentChapterIndex >= chapters.length - 1 ? 'not-allowed' : 'pointer',
            opacity: currentChapterIndex >= chapters.length - 1 ? 0.5 : 1,
          }}
          onMouseEnter={e => { if (currentChapterIndex < chapters.length - 1) e.target.style.background = uiVars.navBtnHover }}
          onMouseLeave={e => e.target.style.background = uiVars.navBtnBg}
        >
          下一章
        </button>
      </div>

      {/* ===== 划词工具条（选中文字后出现） ===== */}
      {selectionToolbar && (
        <div
          data-panel="selection-toolbar"
          onMouseUp={e => e.stopPropagation()}
          style={{
            position: 'fixed',
            left: Math.max(180, Math.min(window.innerWidth - 180, selectionToolbar.x)),
            top: selectionToolbar.y > 180 ? selectionToolbar.y - 8 : selectionToolbar.y + 24,
            transform: selectionToolbar.y > 180 ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
            width: 320, padding: 10, zIndex: 120,
            background: '#2d2d30', border: '1px solid #3c3c3c', borderRadius: 8,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          }}
        >
          <div style={{ fontSize: 11, color: '#808080', marginBottom: 8, lineHeight: 1.5, maxHeight: 34, overflow: 'hidden' }}>
            已选中：{selectionToolbar.text.length > 48 ? `${selectionToolbar.text.slice(0, 48)}…` : selectionToolbar.text}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ fontSize: 11, color: '#a9b7c6' }}>划线颜色</span>
            {HIGHLIGHT_COLORS.map(color => (
              <button
                key={color.id}
                title={color.label}
                onClick={() => setSelectionColor(color.id)}
                style={{
                  width: 22, height: 22, borderRadius: 4, cursor: 'pointer',
                  background: color.bg,
                  border: selectionColor === color.id ? '2px solid #007acc' : `1px solid ${color.border}`,
                }}
              />
            ))}
            <button
              onClick={() => { setSelectionToolbar(null); setAnnotationDraft('') }}
              style={{
                marginLeft: 'auto', background: 'transparent', border: 'none',
                color: '#808080', fontSize: 11, cursor: 'pointer', padding: '2px 4px',
              }}
            >取消</button>
          </div>
          <textarea
            value={annotationDraft}
            onChange={e => setAnnotationDraft(e.target.value)}
            placeholder="批注（可选）"
            rows={2}
            style={{
              width: '100%', boxSizing: 'border-box', resize: 'none', padding: '6px 8px',
              background: '#1e1e1e', border: '1px solid #3c3c3c', borderRadius: 4,
              color: '#a9b7c6', fontSize: 12, lineHeight: 1.5, outline: 'none',
            }}
          />
          <button
            onClick={() => handleAddHighlight(selectionColor)}
            style={{
              width: '100%', marginTop: 8, padding: '7px 0', borderRadius: 4, border: 'none',
              background: '#007acc', color: '#ffffff', fontSize: 12, cursor: 'pointer',
            }}
          >保存划线{annotationDraft.trim() ? '与批注' : ''}</button>
        </div>
      )}

      {/* ===== 阅读工具面板（搜索 / 笔记 / 朗读 / 统计） ===== */}
      {readerPanel && (
        <div data-panel="reader-tools" style={{
          position: 'fixed', top: 60, right: 20, width: 340,
          background: '#2d2d30', borderRadius: 8,
          boxShadow: '0 4px 20px rgba(0,0,0,0.3)', zIndex: 100,
          border: '1px solid #3c3c3c', maxHeight: 'calc(100vh - 120px)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid #3c3c3c', flexShrink: 0 }}>
            <h3 style={{ margin: 0, fontSize: 14, color: '#a9b7c6' }}>
              {{ search: '全文搜索', notes: '划线笔记', speech: '语音朗读', stats: '阅读统计' }[readerPanel]}
            </h3>
            <button onClick={() => setReaderPanel(null)} style={{ background: 'transparent', border: 'none', color: '#808080', cursor: 'pointer', padding: '2px 6px' }}>关闭</button>
          </div>

          {/* ----- 全文搜索 ----- */}
          {readerPanel === 'search' && (
            <>
              <div style={{ display: 'flex', gap: 6, padding: 12, borderBottom: '1px solid #3c3c3c', flexShrink: 0 }}>
                <input
                  ref={searchInputRef}
                  value={searchInputValue}
                  onChange={e => setSearchInputValue(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') runSearch() }}
                  placeholder="在整本书中搜索关键词"
                  style={{
                    flex: 1, minWidth: 0, height: 30, padding: '0 8px',
                    background: '#1e1e1e', border: '1px solid #3c3c3c', borderRadius: 4,
                    color: '#a9b7c6', fontSize: 12, outline: 'none', boxSizing: 'border-box',
                  }}
                />
                <button onClick={runSearch} disabled={searching || !searchInputValue.trim()} style={{
                  padding: '0 12px', height: 30, borderRadius: 4, border: 'none',
                  background: searching ? '#3c3c3c' : '#007acc', color: '#ffffff',
                  fontSize: 12, cursor: searching ? 'not-allowed' : 'pointer',
                }}>{searching ? '搜索中' : '搜索'}</button>
                <button onClick={clearSearch} style={{
                  padding: '0 10px', height: 30, borderRadius: 4,
                  background: '#1e1e1e', border: '1px solid #3c3c3c', color: '#a9b7c6',
                  fontSize: 12, cursor: 'pointer',
                }}>清除</button>
              </div>

              <div style={{ padding: '8px 12px', borderBottom: '1px solid #3c3c3c', fontSize: 11, color: '#808080', lineHeight: 1.6, flexShrink: 0 }}>
                {searching
                  ? `正在扫描 ${searchProgress.scanned}/${searchProgress.total || chapters.length} 章…`
                  : searchTerm
                    ? `「${searchTerm}」共 ${searchResults.length} 处${searchTruncated ? '（已达上限，结果可能不完整）' : ''}`
                    : '输入关键词后按回车或点搜索；结果按章节顺序列出。'}
              </div>

              {searchResults.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderBottom: '1px solid #3c3c3c', flexShrink: 0 }}>
                  <button onClick={() => stepSearchResult(-1)} style={{
                    padding: '4px 10px', borderRadius: 4, background: '#1e1e1e',
                    border: '1px solid #3c3c3c', color: '#a9b7c6', fontSize: 12, cursor: 'pointer',
                  }}>上一处</button>
                  <button onClick={() => stepSearchResult(1)} style={{
                    padding: '4px 10px', borderRadius: 4, background: '#1e1e1e',
                    border: '1px solid #3c3c3c', color: '#a9b7c6', fontSize: 12, cursor: 'pointer',
                  }}>下一处</button>
                  <span style={{ marginLeft: 'auto', fontSize: 11, color: '#808080', fontFamily: 'monospace' }}>
                    {searchActiveIndex + 1} / {searchResults.length}
                  </span>
                </div>
              )}

              <div style={{ flex: 1, minHeight: 80, maxHeight: 400, overflowY: 'auto' }}>
                {searchResults.length === 0 && !searching && searchTerm && (
                  <div style={{ padding: 28, textAlign: 'center', color: '#808080', fontSize: 12 }}>
                    没有找到「{searchTerm}」
                    <div style={{ marginTop: 6, fontSize: 11 }}>换个关键词试试，或检查是否只加载了部分章节。</div>
                  </div>
                )}
                {searchResults.slice(0, searchVisibleCount).map((result, idx) => (
                  <div
                    key={`${result.chapterIndex}-${result.paraIndex}-${result.offset}`}
                    onClick={() => { setSearchActiveIndex(idx); jumpToSearchResult(result) }}
                    style={{
                      padding: '9px 12px', borderBottom: '1px solid #3c3c3c', cursor: 'pointer',
                      background: idx === searchActiveIndex ? 'rgba(0,122,204,0.18)' : 'transparent',
                    }}
                    onMouseEnter={e => { if (idx !== searchActiveIndex) e.currentTarget.style.background = '#3c3c3c' }}
                    onMouseLeave={e => { if (idx !== searchActiveIndex) e.currentTarget.style.background = 'transparent' }}
                  >
                    <div style={{ fontSize: 11, color: '#007acc', marginBottom: 3 }}>
                      {(chapters[result.chapterIndex] && chapters[result.chapterIndex].title) || `第 ${result.chapterIndex + 1} 章`}
                    </div>
                    <div style={{ fontSize: 12, color: '#a9b7c6', lineHeight: 1.6, wordBreak: 'break-word' }}>
                      {result.snippetBefore}
                      <mark style={{ background: 'rgba(0,240,255,0.35)', color: 'inherit', borderBottom: '2px solid rgba(0,240,255,0.8)' }}>{result.snippetMatch}</mark>
                      {result.snippetAfter}
                    </div>
                  </div>
                ))}
                {searchResults.length > searchVisibleCount && (
                  <button
                    onClick={() => setSearchVisibleCount(c => c + 30)}
                    style={{ width: '100%', padding: '8px 0', background: '#252526', border: 'none', color: '#a9b7c6', fontSize: 12, cursor: 'pointer' }}
                  >
                    加载更多（还有 {searchResults.length - searchVisibleCount} 处）
                  </button>
                )}
              </div>
            </>
          )}

          {/* ----- 划线笔记 ----- */}
          {readerPanel === 'notes' && (
            <>
              <div style={{ display: 'flex', gap: 6, padding: '10px 12px', borderBottom: '1px solid #3c3c3c', flexShrink: 0 }}>
                <button onClick={() => handleExportAnnotations('markdown')} disabled={annotations.length === 0} style={{
                  flex: 1, padding: '6px 0', borderRadius: 4, background: '#007acc', border: 'none',
                  color: '#ffffff', fontSize: 12, cursor: annotations.length === 0 ? 'not-allowed' : 'pointer',
                  opacity: annotations.length === 0 ? 0.5 : 1,
                }}>导出 Markdown</button>
                <button onClick={() => handleExportAnnotations('txt')} disabled={annotations.length === 0} style={{
                  flex: 1, padding: '6px 0', borderRadius: 4, background: '#1e1e1e',
                  border: '1px solid #3c3c3c', color: '#a9b7c6', fontSize: 12,
                  cursor: annotations.length === 0 ? 'not-allowed' : 'pointer',
                  opacity: annotations.length === 0 ? 0.5 : 1,
                }}>导出 TXT</button>
              </div>
              {annotationsMsg && (
                <div style={{ padding: '6px 12px', fontSize: 11, color: '#d7ba7d', borderBottom: '1px solid #3c3c3c', wordBreak: 'break-all', flexShrink: 0 }}>
                  {annotationsMsg}
                </div>
              )}
              <div style={{ flex: 1, minHeight: 80, overflowY: 'auto' }}>
                {annotations.length === 0 ? (
                  <div style={{ padding: 28, textAlign: 'center', color: '#808080', fontSize: 12, lineHeight: 1.8 }}>
                    还没有划线或批注。
                    <div style={{ marginTop: 6, fontSize: 11 }}>在正文中选中文字，松开鼠标后选择颜色即可划线，批注可选。</div>
                  </div>
                ) : (
                  [...annotations]
                    .sort((a, b) => a.chapterIndex - b.chapterIndex || a.paraIndex - b.paraIndex || a.start - b.start)
                    .map(item => {
                      const color = getColorById(item.color)
                      return (
                        <div
                          key={item.id}
                          onClick={() => jumpToAnnotation(item)}
                          style={{ padding: '9px 12px', borderBottom: '1px solid #3c3c3c', cursor: 'pointer', position: 'relative' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#3c3c3c'}
                          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#808080', marginBottom: 4 }}>
                            <span style={{ width: 9, height: 9, borderRadius: 2, background: color.bg, border: `1px solid ${color.border}`, flexShrink: 0 }} />
                            <span style={{ color: '#007acc' }}>
                              {(chapters[item.chapterIndex] && chapters[item.chapterIndex].title) || `第 ${item.chapterIndex + 1} 章`}
                            </span>
                            <span style={{ marginLeft: 'auto' }}>
                              {new Date(item.createdAt).toLocaleDateString('zh-CN')}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: '#a9b7c6', lineHeight: 1.6, paddingRight: 40, wordBreak: 'break-word' }}>
                            {item.text || `第 ${item.start + 1}–${item.end} 字`}
                          </div>
                          {item.note && (
                            <div style={{ marginTop: 4, fontSize: 11, color: '#d7ba7d', lineHeight: 1.6, paddingRight: 40, wordBreak: 'break-word' }}>
                              批注：{item.note}
                            </div>
                          )}
                          <button
                            onClick={e => { e.stopPropagation(); handleDeleteAnnotation(item.id) }}
                            style={{
                              position: 'absolute', right: 10, top: 8, background: 'transparent',
                              border: '1px solid #5a5a5a', color: '#808080', fontSize: 11,
                              borderRadius: 2, padding: '1px 6px', cursor: 'pointer',
                            }}
                          >删除</button>
                        </div>
                      )
                    })
                )}
              </div>
            </>
          )}

          {/* ----- 语音朗读 ----- */}
          {readerPanel === 'speech' && (
            <div style={{ padding: 16, overflowY: 'auto' }}>
              <div style={{ fontSize: 12, color: '#a9b7c6', marginBottom: 10 }}>
                状态：<span style={{ color: speechState === 'speaking' ? '#4CAF50' : speechState === 'paused' ? '#d7ba7d' : '#808080' }}>
                  {speechState === 'speaking' ? '朗读中' : speechState === 'paused' ? '已暂停' : '未开始'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button onClick={handleSpeechToggle} style={{
                  flex: 1, padding: '8px 0', borderRadius: 4, border: 'none',
                  background: speechState === 'speaking' ? '#d7ba7d' : '#007acc',
                  color: speechState === 'speaking' ? '#1e1e1e' : '#ffffff', fontSize: 12, cursor: 'pointer',
                }}>
                  {speechState === 'speaking' ? '暂停' : speechState === 'paused' ? '继续' : '开始朗读'}
                </button>
                <button onClick={stopSpeech} disabled={speechState === 'idle'} style={{
                  padding: '8px 14px', borderRadius: 4, background: '#1e1e1e',
                  border: '1px solid #3c3c3c', color: '#a9b7c6', fontSize: 12,
                  cursor: speechState === 'idle' ? 'not-allowed' : 'pointer',
                  opacity: speechState === 'idle' ? 0.5 : 1,
                }}>停止</button>
              </div>

              <label style={{ display: 'block', marginBottom: 6, fontSize: 12, color: '#a9b7c6' }}>语速</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <input
                  type="range" min="0.5" max="2" step="0.1"
                  value={clampReaderNumber(readerSettings.speechRate, 0.5, 2, 1)}
                  onChange={e => handleSpeechRateChange(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#007acc' }}
                />
                <span style={{ fontSize: 12, color: '#007acc', fontFamily: 'monospace', minWidth: 42, textAlign: 'right' }}>
                  {clampReaderNumber(readerSettings.speechRate, 0.5, 2, 1).toFixed(1)}x
                </span>
              </div>

              {speechError && (
                <div style={{
                  padding: '8px 10px', borderRadius: 4, marginBottom: 10,
                  background: 'rgba(255, 120, 80, 0.12)', border: '1px solid rgba(255, 120, 80, 0.35)',
                  color: '#e8a08a', fontSize: 11, lineHeight: 1.7,
                }}>{speechError}</div>
              )}

              <div style={{ fontSize: 11, color: '#808080', lineHeight: 1.8 }}>
                · 使用系统 TTS（Web Speech API），不联网、不读取云端内容。
                <br />
                · 从当前页起始段落开始朗读，读完自动续读下一章。
                <br />
                · 朗读时正文会高亮当前段落，分页模式会自动翻到对应页。
                <br />
                · 系统没有可用语音时会在这里给出提示。
              </div>
            </div>
          )}

          {/* ----- 阅读统计 ----- */}
          {readerPanel === 'stats' && (
            <div style={{ padding: 16, overflowY: 'auto' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
                {[
                  { label: '今日阅读', value: formatDuration(computeTodaySeconds(stats)) },
                  { label: '累计阅读', value: formatDuration(stats.totalSeconds) },
                  { label: '累计字数', value: formatChars(stats.totalChars) },
                  { label: '连续天数', value: `${computeStreak(stats)} 天` },
                ].map(item => (
                  <div key={item.label} style={{ padding: '10px 12px', background: '#252526', border: '1px solid #3c3c3c', borderRadius: 4 }}>
                    <div style={{ fontSize: 11, color: '#808080', marginBottom: 4 }}>{item.label}</div>
                    <div style={{ fontSize: 15, color: '#007acc', fontFamily: 'monospace' }}>{item.value}</div>
                  </div>
                ))}
              </div>

              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#808080', marginBottom: 5 }}>
                  <span>本书完成度</span>
                  <span style={{ color: '#007acc', fontFamily: 'monospace' }}>{Math.round(totalProgress)}%</span>
                </div>
                <div style={{ height: 6, background: '#1e1e1e', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{ width: `${Math.round(totalProgress)}%`, height: '100%', background: '#007acc', borderRadius: 3 }} />
                </div>
                <div style={{ marginTop: 6, fontSize: 11, color: '#808080' }}>
                  本书累计阅读字数：{formatChars((stats.bookChars && stats.bookChars[novelId]) || 0)}
                </div>
              </div>

              <div style={{ fontSize: 11, color: '#808080', lineHeight: 1.8, marginBottom: 12 }}>
                · 仅统计前台可见且 2 分钟内有操作的时段，开着窗口不读不计时。
                <br />
                · 数据保存在本机 localStorage，可随时清空。
              </div>

              <button onClick={handleClearStats} style={{
                width: '100%', padding: '8px 0', borderRadius: 4,
                background: 'rgba(200, 60, 60, 0.15)', border: '1px solid rgba(200, 60, 60, 0.45)',
                color: '#e8a08a', fontSize: 12, cursor: 'pointer',
              }}>清空阅读统计</button>
            </div>
          )}
        </div>
      )}

      {/* ===== 设置面板（右侧浮窗 320px） ===== */}
      {showSettings && (
        <div data-panel="settings" style={{
          position: 'fixed', top: 60, right: 20, width: 320,
          background: '#2d2d30', borderRadius: 8,
          boxShadow: '0 4px 20px rgba(0,0,0,0.3)', zIndex: 100,
          border: '1px solid #3c3c3c', maxHeight: 'calc(100vh - 120px)', overflowY: 'auto',
        }}>
          {/* 面板头部 */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <h3 style={{ margin: 0, fontSize: 14, color: '#a9b7c6' }}>阅读设置</h3>
            <button onClick={() => setShowSettings(false)} style={{ background: 'transparent', border: 'none', color: '#808080', cursor: 'pointer', padding: '2px 6px' }}>关闭</button>
          </div>

          {/* 背景效果优先级说明 */}
          <div style={{ padding: '8px 16px', borderBottom: '1px solid #3c3c3c', fontSize: 11, lineHeight: 1.7, color: '#808080' }}>
            生效优先级：代码伪装 &gt; 星空背景 &gt; 护眼模式 &gt; 主题/背景颜色
            <br />
            羊皮纸属于「主题」基础层；当前生效：<span style={{ color: '#007acc' }}>{appearanceLabel}</span>
          </div>

          {/* 1. 阅读模式与翻页动效（放在面板最上方） */}
          <details open style={{ borderBottom: '1px solid #3c3c3c' }}>
            <summary style={{ padding: '10px 16px', cursor: 'pointer', fontSize: 13, color: '#a9b7c6' }}>阅读模式与翻页动效</summary>
            <div style={{ padding: '0 16px 12px' }}>
              <label style={{ display: 'block', marginBottom: 8, fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>阅读模式（内容如何组织）</label>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                {[
                  { value: 'scroll', label: '滚动模式' },
                  { value: 'single', label: '单页翻页' },
                  { value: 'double', label: '双页翻页' },
                ].map(mode => (
                  <label key={mode.value} style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 12, color: '#a9b7c6' }}>
                    <input
                      type="radio" name="pageMode" value={mode.value} checked={localPageMode === mode.value}
                      onChange={() => handlePageModeChange(mode.value)}
                      style={{ accentColor: '#007acc' }}
                    />
                    {mode.label}
                  </label>
                ))}
              </div>

              <label style={{ display: 'block', margin: '12px 0 6px', fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>翻页动效（仅单页/双页播放）</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
                {PAGE_EFFECT_OPTIONS.map(effect => (
                  <button
                    key={effect.value}
                    onClick={() => handlePageEffectChange(effect.value)}
                    style={{
                      padding: '6px 8px', fontSize: 12, borderRadius: 4, cursor: 'pointer',
                      background: localPageEffect === effect.value ? '#007acc' : '#1e1e1e',
                      color: localPageEffect === effect.value ? '#ffffff' : '#a9b7c6',
                      border: localPageEffect === effect.value ? '1px solid #007acc' : '1px solid #3c3c3c',
                    }}
                  >
                    {effect.label}
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 8, fontSize: 11, lineHeight: 1.6, color: '#808080' }}>
                两个维度独立保存：滚动模式自动停用动效，切回单页/双页会恢复所选动效；低性能设备可选「无动效」。
                {localPageMode === 'scroll' && <span style={{ color: '#d7ba7d' }}> 当前滚动模式，动效未参与。</span>}
              </div>
            </div>
          </details>

          {/* 2. 自动翻页 */}
          <details open style={{ borderBottom: '1px solid #3c3c3c' }}>
            <summary style={{ padding: '10px 16px', cursor: 'pointer', fontSize: 13, color: '#a9b7c6' }}>自动翻页</summary>
            <div style={{ padding: '0 16px 12px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#a9b7c6' }}>
                <input
                  type="checkbox" checked={localAutoPageEnabled}
                  onChange={() => toggleAutoPage()}
                  style={{ accentColor: '#007acc' }}
                />
                启用自动翻页
                {localAutoPageEnabled && (
                  <span style={{ fontSize: 11, color: autoPaused ? '#d7ba7d' : '#4CAF50', marginLeft: 6 }}>
                    {autoPaused ? '已暂停（面板/失焦）' : `下次 ${autoCountdown}s`}
                  </span>
                )}
              </label>
              <label style={{ display: 'block', margin: '12px 0 6px', fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>翻页间隔</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="range" min="5" max="120" step="5" value={localAutoPageInterval}
                  onChange={e => handleAutoPageIntervalChange(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#007acc' }}
                />
                <span style={{ fontSize: 12, color: '#007acc', fontFamily: 'monospace', minWidth: 40, textAlign: 'right' }}>{localAutoPageInterval}s</span>
              </div>
              <div style={{ marginTop: 8, fontSize: 11, lineHeight: 1.6, color: '#808080' }}>
                章节末自动进入下一章；手动翻页、滚动、跳章或到达全书末尾会停止；切后台/失焦时暂停。
              </div>
            </div>
          </details>

          {/* 3. 字体与排版 */}
          <details open style={{ borderBottom: '1px solid #3c3c3c' }}>
            <summary style={{ padding: '10px 16px', cursor: 'pointer', fontSize: 13, color: '#a9b7c6' }}>字体与排版</summary>
            <div style={{ padding: '0 16px 12px' }}>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>字体大小</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="range" min="12" max="32" value={localFontSize}
                  onChange={e => handleFontSizeChange(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#007acc' }}
                />
                <span style={{ fontSize: 12, color: '#007acc', fontFamily: 'monospace', minWidth: 36, textAlign: 'right' }}>{localFontSize}px</span>
              </div>

              <label style={{ display: 'block', margin: '10px 0 6px', fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>行高</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="range" min="1.2" max="3" step="0.1" value={localLineHeight}
                  onChange={e => handleLineHeightChange(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#007acc' }}
                />
                <span style={{ fontSize: 12, color: '#007acc', fontFamily: 'monospace', minWidth: 36, textAlign: 'right' }}>{localLineHeight.toFixed(1)}</span>
              </div>

              <label style={{ display: 'block', margin: '10px 0 6px', fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>段落间距</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="range" min="0" max="40" step="2" value={localParagraphSpacing}
                  onChange={e => handleParagraphSpacingChange(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#007acc' }}
                />
                <span style={{ fontSize: 12, color: '#007acc', fontFamily: 'monospace', minWidth: 36, textAlign: 'right' }}>{localParagraphSpacing}px</span>
              </div>

              <label style={{ display: 'block', margin: '10px 0 6px', fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>页边距</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="range" min="0" max="80" step="4" value={localPageMargin}
                  onChange={e => handlePageMarginChange(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#007acc' }}
                />
                <span style={{ fontSize: 12, color: '#007acc', fontFamily: 'monospace', minWidth: 36, textAlign: 'right' }}>{localPageMargin}px</span>
              </div>

              <label style={{ display: 'block', margin: '10px 0 6px', fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>字体</label>
              <select
                value={localFontFamily}
                onChange={e => handleFontFamilyChange(e.target.value)}
                style={{
                  width: '100%', height: 32, padding: '0 8px',
                  background: '#1e1e1e', border: '1px solid #3c3c3c', borderRadius: 4,
                  color: '#a9b7c6', fontSize: 12, outline: 'none', cursor: 'pointer',
                }}
              >
                {fonts.map(f => (
                  <option key={f.id} value={f.id} style={{ background: '#1e1e1e', color: '#a9b7c6' }}>{f.name}</option>
                ))}
              </select>
            </div>
          </details>

          {/* 4. 颜色与外观 */}
          <details open style={{ borderBottom: '1px solid #3c3c3c' }}>
            <summary style={{ padding: '10px 16px', cursor: 'pointer', fontSize: 13, color: '#a9b7c6' }}>颜色与外观</summary>
            <div style={{ padding: '0 16px 12px' }}>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>羊皮纸质感</label>
              <button
                onClick={() => handleThemeChange('parchment')}
                style={{
                  width: '100%', padding: '8px 10px', borderRadius: 4, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 8, fontSize: 12,
                  background: 'linear-gradient(135deg, #F1E4C6 0%, #E2CCA2 55%, #D3B98B 100%)',
                  color: '#3E2C1C',
                  border: localThemeId === 'parchment' ? '2px solid #007acc' : '1px solid #b9a176',
                }}
              >
                <span style={{ width: 14, height: 14, borderRadius: 2, background: 'linear-gradient(135deg, #F7EDD5, #C9AE7E)', border: '1px solid #b9a176' }} />
                羊皮纸质感
                {localThemeId === 'parchment' && <span style={{ marginLeft: 'auto', fontSize: 11 }}>已启用</span>}
              </button>
              <div style={{ marginTop: 6, fontSize: 11, lineHeight: 1.6, color: '#808080' }}>
                作为基础层主题预设；点任意自定义背景色会自动退出羊皮纸，避免纹理叠在自定义底色上。
              </div>

              <label style={{ display: 'block', margin: '10px 0 6px', fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>文字颜色</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {textColors.map(c => (
                  <button
                    key={c.value}
                    title={c.name}
                    onClick={() => handleTextColorChange(c.value)}
                    style={{
                      width: 32, height: 32, borderRadius: 4, border: readerSettings.textColor === c.value ? '2px solid #007acc' : '2px solid transparent',
                      background: c.value, cursor: 'pointer', transition: 'all 0.2s',
                    }}
                  />
                ))}
              </div>

              <label style={{ display: 'block', margin: '10px 0 6px', fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>背景颜色（{bgColors.length} 种，基础层）</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 4 }}>
                {bgColors.map(c => (
                  <button
                    key={c.value}
                    title={c.name}
                    onClick={() => handleBgColorChange(c.value)}
                    style={{
                      width: '100%', aspectRatio: '1', borderRadius: 4,
                      border: readerSettings.backgroundColor === c.value ? '2px solid #007acc' : '2px solid transparent',
                      background: c.value, cursor: 'pointer', transition: 'all 0.2s', padding: 0,
                    }}
                  />
                ))}
              </div>
              <div style={{ marginTop: 8, fontSize: 11, color: '#808080' }}>
                当前生效：{appearanceLabel}；护眼/星空/代码伪装会覆盖基础层
              </div>

              <label style={{ display: 'block', margin: '10px 0 6px', fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>主题（基础配色预设）</label>
              <select
                value={localThemeId}
                onChange={e => handleThemeChange(e.target.value)}
                style={{
                  width: '100%', height: 32, padding: '0 8px',
                  background: '#1e1e1e', border: '1px solid #3c3c3c', borderRadius: 4,
                  color: '#a9b7c6', fontSize: 12, outline: 'none', cursor: 'pointer',
                }}
              >
                {localThemeId === 'custom' && (
                  <option value="custom" style={{ background: '#1e1e1e', color: '#a9b7c6' }}>自定义背景</option>
                )}
                {themes.map(t => (
                  <option key={t.id} value={t.id} style={{ background: '#1e1e1e', color: '#a9b7c6' }}>{t.name}</option>
                ))}
              </select>

              <div style={{ marginTop: 12 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#a9b7c6' }}>
                  <input type="checkbox" checked={localEyeCareMode}
                    onChange={e => handleEyeCareToggle(e.target.checked)}
                    style={{ accentColor: '#007acc' }}
                  />
                  护眼模式
                  <span style={{ fontSize: 11, color: '#808080', marginLeft: 6 }}>与星空互斥</span>
                </label>
              </div>
              <div style={{ marginTop: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#a9b7c6' }}>
                  <input type="checkbox" checked={localStarfieldMode}
                    onChange={e => handleStarfieldToggle(e.target.checked)}
                    style={{ accentColor: '#007acc' }}
                  />
                  星空背景
                  <span style={{ fontSize: 11, color: '#808080', marginLeft: 6 }}>与护眼互斥</span>
                </label>
              </div>
              <div style={{ marginTop: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#a9b7c6' }}>
                  <input type="checkbox" checked={localCodeMode}
                    onChange={e => handleCodeModeToggle(e.target.checked)}
                    style={{ accentColor: '#007acc' }}
                  />
                  代码伪装模式
                  <span style={{ fontSize: 11, color: '#808080', marginLeft: 6 }}>优先级最高</span>
                </label>
              </div>
            </div>
          </details>

          {/* 5. 显示 */}
          <details open style={{ borderBottom: '1px solid #3c3c3c' }}>
            <summary style={{ padding: '10px 16px', cursor: 'pointer', fontSize: 13, color: '#a9b7c6' }}>显示</summary>
            <div style={{ padding: '0 16px 12px' }}>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 500, fontSize: 12, color: '#a9b7c6' }}>亮度</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="range" min="30" max="100" step="5" value={localBrightness}
                  onChange={e => handleBrightnessChange(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#007acc' }}
                />
                <span style={{ fontSize: 12, color: '#007acc', fontFamily: 'monospace', minWidth: 40, textAlign: 'right' }}>{localBrightness}%</span>
              </div>
              <div style={{ marginTop: 6, fontSize: 11, color: '#808080' }}>仅调暗阅读区，不影响设置面板</div>

              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #3c3c3c' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#a9b7c6' }}>
                  <input
                    type="checkbox"
                    checked={readerSettings.preventSleep !== false}
                    onChange={e => handlePreventSleepToggle(e.target.checked)}
                    style={{ accentColor: '#007acc' }}
                  />
                  阅读时防息屏
                </label>
                <div style={{ marginTop: 6, fontSize: 11, color: '#808080', lineHeight: 1.7 }}>
                  默认开启：阅读页在前台时阻止屏幕休眠。离开阅读页、关闭窗口或切到后台会自动释放；长时间挂机会略增耗电。
                </div>
              </div>
            </div>
          </details>

          {/* 6. 快捷键提示 */}
          <details style={{ borderTop: '1px solid #3c3c3c' }}>
            <summary style={{ padding: '10px 16px', cursor: 'pointer', fontSize: 13, color: '#a9b7c6' }}>快捷键</summary>
            <div style={{ padding: '0 16px 12px', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', fontSize: 11, color: '#808080' }}>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>←</kbd><span>上一页</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>→</kbd><span>下一页</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>空格/PageDown</kbd><span>下一页</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>PageUp</kbd><span>上一页</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>B</kbd><span>添加书签</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>F11</kbd><span>全屏</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>Ctrl+F</kbd><span>整本书搜索</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>Ctrl+Shift+C</kbd><span>代码伪装</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>Ctrl+Shift+L</kbd><span>领导模式</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>Esc</kbd><span>关闭面板/退出伪装</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>双击</kbd><span>切换代码伪装</span>
            </div>
          </details>
        </div>
      )}

      {/* ===== 书签面板 ===== */}
      {showBookmarks && (
        <div data-panel="bookmarks" style={{
          position: 'fixed', top: 60, right: showSettings ? 350 : 20, width: 320,
          background: '#2d2d30', borderRadius: 8,
          boxShadow: '0 4px 20px rgba(0,0,0,0.3)', zIndex: 100,
          border: '1px solid #3c3c3c', maxHeight: 'calc(100vh - 120px)', overflow: 'hidden',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <h3 style={{ margin: 0, fontSize: 14, color: '#a9b7c6' }}>我的书签</h3>
            <button onClick={() => setShowBookmarks(false)} style={{ background: 'transparent', border: 'none', color: '#808080', cursor: 'pointer', padding: '2px 6px' }}>关闭</button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', background: '#252526', borderBottom: '1px solid #3c3c3c', fontSize: 12, color: '#808080' }}>
            <span>按</span>
            <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>B</kbd>
            <span>键快速添加书签</span>
          </div>

          {bookmarks.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#808080' }}>
              <p>暂无书签</p>
            </div>
          ) : (
            <div style={{ maxHeight: 400, overflowY: 'auto' }}>
              {bookmarks.map(bm => (
                <div
                  key={bm.id}
                  onClick={() => jumpToBookmark(bm)}
                  style={{
                    padding: '10px 16px', borderBottom: '1px solid #3c3c3c',
                    cursor: 'pointer', transition: 'background-color 0.2s',
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = '#3c3c3c'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <p style={{ margin: '0 0 4px 0', fontSize: 13, color: '#a9b7c6', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {bm.text || `第 ${bm.chapterIndex + 1} 章`}
                  </p>
                  <span style={{ fontSize: 11, color: '#808080' }}>第 {bm.chapterIndex + 1} 章</span>
                  <button
                    onClick={e => { e.stopPropagation(); handleRemoveBookmark(bm.id) }}
                    style={{
                      float: 'right', background: 'transparent', border: '1px solid #5a5a5a',
                      color: '#808080', padding: '2px 6px', borderRadius: 2, cursor: 'pointer', fontSize: 11,
                    }}
                    onMouseEnter={e => { e.target.style.background = '#4a4a4a'; e.target.style.color = '#a9b7c6' }}
                    onMouseLeave={e => { e.target.style.background = 'transparent'; e.target.style.color = '#808080' }}
                  >
                    删除
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

    </div>
  )
}
