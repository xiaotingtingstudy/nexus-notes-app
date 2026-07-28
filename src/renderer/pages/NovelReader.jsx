import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import useNovelStore from '../store/novelStore'
import { parseTxt, parseEpub, parseMobi } from '../lib/novelParsers'

// ===== 颜色工具函数 =====
function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result
    ? { r: parseInt(result[1], 16), g: parseInt(result[2], 16), b: parseInt(result[3], 16) }
    : { r: 36, g: 36, b: 36 }
}

function getLuminance(r, g, b) {
  const a = [r, g, b].map(v => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722
}

function isDarkColor(hex) {
  const rgb = hexToRgb(hex)
  return getLuminance(rgb.r, rgb.g, rgb.b) < 0.5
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

  // 本地设置镜像
  const [localFontSize, setLocalFontSize] = useState(readerSettings.fontSize)
  const [localLineHeight, setLocalLineHeight] = useState(readerSettings.lineHeight)
  const [localFontFamily, setLocalFontFamily] = useState(readerSettings.fontFamily)
  const [localPageMode, setLocalPageMode] = useState(readerSettings.pageMode)
  const [localThemeId, setLocalThemeId] = useState(readerSettings.themeId)
  const [localCodeMode, setLocalCodeMode] = useState(readerSettings.codeMode || false)
  const [localEyeCareMode, setLocalEyeCareMode] = useState(readerSettings.eyeCareMode || false)
  const [localStarfieldMode, setLocalStarfieldMode] = useState(readerSettings.starfieldMode || false)

  // Refs
  const contentRef = useRef(null)
  const tocListRef = useRef(null)
  const scrollContentRef = useRef(null)
  const readingAreaRef = useRef(null)
  const starfieldCanvasRef = useRef(null)
  const hideTimerRef = useRef(null)
  const linesPerPageRef = useRef(20)
  const [linesPerPage, setLinesPerPage] = useState(20)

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

    currentContent.forEach(paragraph => {
      const paragraphLines = Math.ceil(paragraph.length / 40)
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
  }, [currentContent, pageMode, linesPerPage])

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

  const totalProgress = useMemo(() => {
    if (chapters.length === 0) return 0
    const chapterProgress = currentChapterIndex / (chapters.length - 1)
    const pageProgress = currentPage / Math.max(1, currentPageCount - 1)
    const chapterWeight = 1 / chapters.length
    return (chapterProgress + pageProgress * chapterWeight) * 100
  }, [chapters.length, currentChapterIndex, currentPage, currentPageCount])

  const filteredChapters = useMemo(() => {
    if (!tocSearchQuery.trim()) return chapters
    const q = tocSearchQuery.toLowerCase()
    return chapters.filter(ch => ch.title.toLowerCase().includes(q))
  }, [chapters, tocSearchQuery])

  // ===== 亮暗自适应 =====
  const bgColor = codeMode ? '#242424' : readerSettings.backgroundColor
  const isBgDark = isDarkColor(bgColor)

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
      bgColor: codeMode ? '#242424' : readerSettings.backgroundColor,
      textColor: codeMode ? '#a9b7c6' : readerSettings.textColor,
      btnBg, btnText, headerBorder, sidebarBg, sidebarBorder,
      activeColor, navBtnBg, navBtnBorder, navBtnText, navBtnHover,
    }
  }, [isBgDark, codeMode, readerSettings.backgroundColor, readerSettings.textColor])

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
    setLocalPageMode(readerSettings.pageMode)
    setLocalThemeId(readerSettings.themeId)
    setLocalCodeMode(readerSettings.codeMode || false)
    setLocalEyeCareMode(readerSettings.eyeCareMode || false)
    setLocalStarfieldMode(readerSettings.starfieldMode || false)
  }, [readerSettings])

  // 重新计算每页行数
  const recalculateLinesPerPage = useCallback(() => {
    if (contentRef.current) {
      const contentHeight = contentRef.current.clientHeight
      const lh = readerSettings.lineHeight * readerSettings.fontSize
      const newLp = Math.max(1, Math.floor(contentHeight / lh) - 2)
      linesPerPageRef.current = newLp
      setLinesPerPage(newLp)
    }
  }, [readerSettings.lineHeight, readerSettings.fontSize])

  useEffect(() => {
    recalculateLinesPerPage()
    window.addEventListener('resize', recalculateLinesPerPage)
    return () => window.removeEventListener('resize', recalculateLinesPerPage)
  }, [recalculateLinesPerPage, pageMode])

  // 内容变化后重新计算每页行数（确保容器已渲染并有正确高度）
  useEffect(() => {
    if (pageMode !== 'scroll') {
      // 用 requestAnimationFrame 等待 DOM 更新完成
      requestAnimationFrame(() => recalculateLinesPerPage())
    }
  }, [currentContent, pageMode, recalculateLinesPerPage])

  // 章节切换时重置页码并滚动到顶部
  useEffect(() => {
    setCurrentPage(0)
    if (scrollContentRef.current) {
      scrollContentRef.current.scrollTop = 0
    }
    if (contentRef.current) {
      contentRef.current.scrollTop = 0
    }
    // TOC 高亮滚动
    setTimeout(() => {
      if (tocListRef.current) {
        const activeEl = tocListRef.current.querySelector('[data-active="true"]')
        if (activeEl) {
          activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }
    }, 100)
  }, [currentChapterIndex])

  // 滚动进度保存
  useEffect(() => {
    const el = scrollContentRef.current
    if (!el || pageMode !== 'scroll') return

    let ticking = false
    const handler = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          const pct = el.scrollTop / (el.scrollHeight - el.clientHeight) * 100
          if (!isNaN(pct) && isFinite(pct)) {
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
  const saveProgress = useCallback(() => {
    if (!book) return
    store.setCurrentChapter(currentChapterIndex)
    store.setCurrentPosition(currentPage)
    saveReadingProgress(book.id)
    updateProgress(book.id, Math.round(totalProgress))
  }, [book, currentChapterIndex, currentPage, totalProgress, store, saveReadingProgress, updateProgress])

  const prevPage = useCallback(() => {
    if (currentPage > 0) {
      setCurrentPage(p => p - 1)
      saveProgress()
    } else if (currentChapterIndex > 0) {
      prevChapter()
    }
  }, [currentPage, currentChapterIndex])

  const nextPage = useCallback(() => {
    if (currentPage < currentPageCount - 1) {
      setCurrentPage(p => p + 1)
      saveProgress()
    } else if (currentChapterIndex < chapters.length - 1) {
      nextChapter()
    }
  }, [currentPage, currentPageCount, currentChapterIndex, chapters.length])

  const prevChapter = useCallback(() => {
    if (currentChapterIndex > 0) {
      setCurrentChapterIndex(currentChapterIndex - 1)
      setCurrentPage(0)
      saveProgress()
    }
  }, [currentChapterIndex, saveProgress])

  const nextChapter = useCallback(() => {
    if (currentChapterIndex < chapters.length - 1) {
      setCurrentChapterIndex(currentChapterIndex + 1)
      setCurrentPage(0)
      saveProgress()
    }
  }, [currentChapterIndex, chapters.length, saveProgress])

  const jumpToChapter = useCallback((index) => {
    const clamped = Math.max(0, Math.min(chapters.length - 1, index))
    setCurrentChapterIndex(clamped)
    setCurrentPage(0)
    setShowToc(false)
    saveProgress()
  }, [chapters.length, saveProgress])

  const jumpToBookmark = useCallback((bookmark) => {
    setCurrentChapterIndex(bookmark.chapterIndex)
    setCurrentPage(0)
    setShowBookmarks(false)
  }, [])

  const handleAddBookmark = useCallback(() => {
    if (!book || !currentChapter) return
    const text = currentChapter.content.substring(0, 100) + '...'
    storeAddBookmark(book.id, text)
  }, [book, currentChapter, storeAddBookmark])

  const handleRemoveBookmark = useCallback((bookmarkId) => {
    storeRemoveBookmark(bookmarkId)
  }, [storeRemoveBookmark])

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

  const handleBgColorChange = useCallback((color) => {
    updateReaderSettings({ backgroundColor: color })
  }, [updateReaderSettings])

  const handlePageModeChange = useCallback((val) => {
    setLocalPageMode(val)
    updateReaderSettings({ pageMode: val })
    setCurrentPage(0)
  }, [updateReaderSettings])

  const handleThemeChange = useCallback((val) => {
    setLocalThemeId(val)
    updateReaderSettings({ themeId: val })
  }, [updateReaderSettings])

  const handleEyeCareToggle = useCallback((val) => {
    setLocalEyeCareMode(val)
    updateReaderSettings({ eyeCareMode: val })
  }, [updateReaderSettings])

  const handleStarfieldToggle = useCallback((val) => {
    setLocalStarfieldMode(val)
    updateReaderSettings({ starfieldMode: val })
  }, [updateReaderSettings])

  const handleCodeModeToggle = useCallback((val) => {
    setLocalCodeMode(val)
    updateReaderSettings({ codeMode: val })
  }, [updateReaderSettings])

  // ===== 阅读区点击翻页 =====
  const handleReadingClick = useCallback((e) => {
    if (pageMode === 'scroll') return
    const target = e.target
    if (target.closest('[data-panel]') || target.closest('button') || target.closest('input') || target.closest('select')) return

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

  // 双击切换代码模式
  const handleDoubleClick = useCallback(() => {
    toggleCodeMode()
  }, [toggleCodeMode])

  // ===== 星空背景动画 =====
  useEffect(() => {
    if (!localStarfieldMode) return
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
  }, [localStarfieldMode])

  // ===== 键盘快捷键 =====
  useEffect(() => {
    const handler = (e) => {
      // 如果有面板打开或焦点在输入框，不处理
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return

      // Boss 模式下的特殊快捷键
      if (isBossMode) {
        if (e.key === 'Escape' || (e.key === 'L' && e.ctrlKey && e.shiftKey)) {
          e.preventDefault()
          setIsBossMode(false)
        }
        return
      }

      // 如果面板打开，只处理 Escape 关闭面板
      if (showSettings || showBookmarks || showToc) {
        if (e.key === 'Escape') {
          e.preventDefault()
          setShowSettings(false)
          setShowBookmarks(false)
          setShowToc(false)
        }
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
  }, [pageMode, showSettings, showBookmarks, showToc, isBossMode, localCodeMode, prevPage, nextPage, handleAddBookmark, toggleFullscreen, toggleCodeMode, toggleBossMode])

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
  const renderNormalContent = (paragraphs) => {
    return paragraphs.map((para, idx) => (
      <p key={idx} style={{
        margin: pageMode === 'scroll' ? '0 0 20px 0' : 0,
        textIndent: '2em',
        textAlign: 'justify',
        lineHeight: localLineHeight,
        fontSize: localFontSize,
        fontFamily: localFontFamily,
        color: localStarfieldMode ? '#c8d6e5' : localEyeCareMode ? '#3a3a2a' : readerSettings.textColor,
      }}>
        {para}
      </p>
    ))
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
  const contentFontSize = localFontSize
  const contentLineHeight = localLineHeight
  const contentFontFamily = localFontFamily
  const contentColor = codeMode ? '#a9b7c6' : readerSettings.textColor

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
            onClick={() => setShowToc(s => !s)}
            style={{ background: uiVars.btnBg, border: 'none', color: uiVars.btnText, borderRadius: 0, padding: '4px 12px', fontSize: 12, cursor: 'pointer' }}
            onMouseEnter={e => e.target.style.background = '#5a5d61'}
            onMouseLeave={e => e.target.style.background = uiVars.btnBg}
          >
            目录
          </button>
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
            overflow: pageMode === 'scroll' ? 'hidden' : 'hidden',
            // 星空模式用深空背景，护眼模式用暖色，其他透明
            background: localStarfieldMode
              ? '#0a0f14'
              : localEyeCareMode
                ? 'linear-gradient(to bottom, #f0f4e8 0%, #e8edd8 50%, #f2f6ea 100%)'
                : 'transparent',
            color: localStarfieldMode
              ? '#c8d6e5'
              : localEyeCareMode
                ? '#3a3a2a'
                : 'inherit',
          }}
          onClick={handleReadingClick}
          onDoubleClick={handleDoubleClick}
        >
          {/* 星空背景 canvas */}
          {localStarfieldMode && (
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
            color: codeMode ? '#cc7832' : (localStarfieldMode ? '#c8d6e5' : localEyeCareMode ? '#3a3a2a' : uiVars.textColor),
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
                flex: 1, overflowY: 'auto', padding: 16,
                position: 'relative', zIndex: 1,
              }}
            >
              <div style={{ maxWidth: 800, margin: '0 auto' }}>
                {codeMode
                  ? renderCodeContent(currentContent)
                  : renderNormalContent(currentContent)
                }
              </div>
            </div>
          )}

          {/* 单页模式 */}
          {pageMode === 'single' && (
            <div ref={contentRef} style={{ flex: 1, position: 'relative', overflow: 'hidden', padding: 16, zIndex: 1 }}>
              <div style={{
                maxWidth: 800, margin: '0 auto',
                display: 'flex',
                height: '100%',
              }}>
                <div style={{
                  flexShrink: 0, width: '100%', transition: 'transform 0.3s ease',
                }}>
                  {codeMode
                    ? renderCodeContent(currentPageContentForDisplay)
                    : renderNormalContent(currentPageContentForDisplay)
                  }
                </div>
              </div>
            </div>
          )}

          {/* 双页模式 */}
          {pageMode === 'double' && (
            <div ref={contentRef} style={{
              flex: 1, position: 'relative', overflow: 'hidden',
              padding: 20, display: 'flex', justifyContent: 'center',
            }}>
              <div style={{ display: 'flex', gap: 20, width: '100%', maxWidth: 1200, perspective: 2000 }}>
                {/* 左页 */}
                <div style={{
                  flex: 1, minWidth: 0, padding: '30px 40px', position: 'relative', overflow: 'hidden',
                  background: 'linear-gradient(to bottom, #f5f0e6 0%, #e8e0d0 50%, #f0e8d8 100%)',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.1), 0 4px 6px rgba(0,0,0,0.05), inset 0 0 60px rgba(139,119,101,0.05)',
                  borderRadius: 2, borderRight: '1px solid #d4c8b8', transformOrigin: 'right center',
                }}>
                  {/* 纸张纹理 */}
                  <div style={{
                    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none',
                    backgroundImage: 'radial-gradient(ellipse at 20% 30%, rgba(139,119,101,0.03) 0%, transparent 50%), radial-gradient(ellipse at 80% 70%, rgba(139,119,101,0.02) 0%, transparent 50%)',
                  }} />
                  <div style={{ position: 'relative', zIndex: 1 }}>
                    {codeMode
                      ? renderCodeContent(currentPageContentForDisplay)
                      : renderNormalContent(currentPageContentForDisplay)
                    }
                  </div>
                </div>
                {/* 右页 */}
                <div style={{
                  flex: 1, minWidth: 0, padding: '30px 40px', position: 'relative', overflow: 'hidden',
                  background: 'linear-gradient(to bottom, #f5f0e6 0%, #e8e0d0 50%, #f0e8d8 100%)',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.1), 0 4px 6px rgba(0,0,0,0.05), inset 0 0 60px rgba(139,119,101,0.05)',
                  borderRadius: 2, transformOrigin: 'left center',
                }}>
                  <div style={{
                    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none',
                    backgroundImage: 'radial-gradient(ellipse at 20% 30%, rgba(139,119,101,0.03) 0%, transparent 50%), radial-gradient(ellipse at 80% 70%, rgba(139,119,101,0.02) 0%, transparent 50%)',
                  }} />
                  <div style={{ position: 'relative', zIndex: 1 }}>
                    {codeMode
                      ? renderCodeContent(nextPageContent, currentPageContentForDisplay.length)
                      : renderNormalContent(nextPageContent)
                    }
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 百分比指示器 */}
          <div style={{
            position: 'fixed', bottom: 20, right: 20,
            padding: '6px 12px', background: 'rgba(0,0,0,0.7)',
            color: '#a9b7c6', borderRadius: 4, fontSize: 12, fontFamily: 'monospace',
            zIndex: 5,
          }}>
            {Math.round(totalProgress)}%
          </div>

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
        {pageMode !== 'scroll' && (
          <>
            <button
              onClick={prevPage}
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
          </>
        )}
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

          {/* 字体大小 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500, fontSize: 13, color: '#a9b7c6' }}>字体大小</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="range" min="12" max="32" value={localFontSize}
                onChange={e => handleFontSizeChange(Number(e.target.value))}
                style={{ flex: 1, accentColor: '#007acc' }}
              />
              <span style={{ fontSize: 12, color: '#007acc', fontFamily: 'monospace', minWidth: 36, textAlign: 'right' }}>{localFontSize}px</span>
            </div>
          </div>

          {/* 行高 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500, fontSize: 13, color: '#a9b7c6' }}>行高</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="range" min="1.2" max="3" step="0.1" value={localLineHeight}
                onChange={e => handleLineHeightChange(Number(e.target.value))}
                style={{ flex: 1, accentColor: '#007acc' }}
              />
              <span style={{ fontSize: 12, color: '#007acc', fontFamily: 'monospace', minWidth: 36, textAlign: 'right' }}>{localLineHeight.toFixed(1)}</span>
            </div>
          </div>

          {/* 字体选择 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500, fontSize: 13, color: '#a9b7c6' }}>字体</label>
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

          {/* 文字颜色 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500, fontSize: 13, color: '#a9b7c6' }}>文字颜色</label>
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
          </div>

          {/* 背景颜色 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500, fontSize: 13, color: '#a9b7c6' }}>背景颜色（{bgColors.length} 种）</label>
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
          </div>

          {/* 阅读模式切换 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500, fontSize: 13, color: '#a9b7c6' }}>阅读模式</label>
            <div style={{ display: 'flex', gap: 12 }}>
              {[
                { value: 'scroll', label: '滚动' },
                { value: 'single', label: '单页' },
                { value: 'double', label: '双页' },
              ].map(mode => (
                <label key={mode.value} style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 13, color: '#a9b7c6' }}>
                  <input
                    type="radio" name="pageMode" checked={localPageMode === mode.value}
                    onChange={() => handlePageModeChange(mode.value)}
                    style={{ accentColor: '#007acc' }}
                  />
                  {mode.label}
                </label>
              ))}
            </div>
          </div>

          {/* 护眼模式 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#a9b7c6' }}>
              <input
                type="checkbox" checked={localEyeCareMode}
                onChange={e => handleEyeCareToggle(e.target.checked)}
                style={{ accentColor: '#007acc' }}
              />
              护眼模式
              <span style={{ fontSize: 12, color: '#808080', marginLeft: 8 }}>（减少蓝光，保护眼睛）</span>
            </label>
          </div>

          {/* 星空背景模式 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#a9b7c6' }}>
              <input
                type="checkbox" checked={localStarfieldMode}
                onChange={e => handleStarfieldToggle(e.target.checked)}
                style={{ accentColor: '#007acc' }}
              />
              星空背景
              <span style={{ fontSize: 12, color: '#808080', marginLeft: 8 }}>（深空星海，沉浸阅读）</span>
            </label>
          </div>

          {/* 主题选择 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500, fontSize: 13, color: '#a9b7c6' }}>主题</label>
            <select
              value={localThemeId}
              onChange={e => handleThemeChange(e.target.value)}
              style={{
                width: '100%', height: 32, padding: '0 8px',
                background: '#1e1e1e', border: '1px solid #3c3c3c', borderRadius: 4,
                color: '#a9b7c6', fontSize: 12, outline: 'none', cursor: 'pointer',
              }}
            >
              {themes.map(t => (
                <option key={t.id} value={t.id} style={{ background: '#1e1e1e', color: '#a9b7c6' }}>{t.name}</option>
              ))}
            </select>
          </div>

          {/* 代码伪装模式 */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #3c3c3c' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#a9b7c6' }}>
              <input
                type="checkbox" checked={localCodeMode}
                onChange={e => handleCodeModeToggle(e.target.checked)}
                style={{ accentColor: '#007acc' }}
              />
              代码伪装模式
              <span style={{ fontSize: 12, color: '#808080', marginLeft: 8 }}>（适合上班摸鱼）</span>
            </label>
          </div>

          {/* 快捷键提示 */}
          <div style={{ padding: '12px 16px', borderTop: '1px solid #3c3c3c' }}>
            <div style={{ fontSize: 12, color: '#808080', marginBottom: 8 }}>快捷键</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', fontSize: 11, color: '#808080' }}>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>←</kbd><span>上一页</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>→</kbd><span>下一页</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>B</kbd><span>添加书签</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>F11</kbd><span>全屏</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>Ctrl+Shift+C</kbd><span>代码伪装</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>Ctrl+Shift+L</kbd><span>领导模式</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>Esc</kbd><span>关闭面板/退出伪装</span>
              <kbd style={{ display: 'inline-block', padding: '2px 6px', fontSize: 11, fontWeight: 600, color: '#a9b7c6', background: '#3c3c3c', border: '1px solid #5a5a5a', borderRadius: 4, fontFamily: 'monospace' }}>双击</kbd><span>切换代码伪装</span>
            </div>
          </div>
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
