import { create } from 'zustand'
import { normalizeReaderSettings, READER_PARCHMENT_THEME } from '../lib/novelUtils'

/**
 * novelStore - Zustand 状态管理
 * 合并自 Pinia 的 booksStore、readingStore、settingsStore
 * 持久化通过 electronAPI.store.read/write（JSON 文件存储）
 */

// ===== 持久化工具函数 =====
function hasElectronStore() {
  return typeof window !== 'undefined' && window.electronAPI && window.electronAPI.store
}

function hasLocalStorage() {
  try {
    return typeof localStorage !== 'undefined'
  } catch {
    return false
  }
}

async function loadData(key) {
  // 优先使用 Electron 文件存储
  if (hasElectronStore()) {
    try {
      const result = await window.electronAPI.store.read(key)
      if (result && result.success && result.data) return result.data
    } catch (e) {
      console.warn(`[novelStore] 读取 ${key} 失败:`, e)
    }
  }
  // 浏览器环境回退到 localStorage
  if (hasLocalStorage()) {
    try {
      const raw = localStorage.getItem('novel_' + key)
      if (raw) return JSON.parse(raw)
    } catch (e) {
      console.warn(`[novelStore] localStorage 读取 ${key} 失败:`, e)
    }
  }
  return null
}

async function saveData(key, data) {
  // 优先使用 Electron 文件存储
  if (hasElectronStore()) {
    try {
      await window.electronAPI.store.write(key, data)
    } catch (e) {
      console.warn(`[novelStore] 保存 ${key} 失败:`, e)
    }
  }
  // 浏览器环境回退到 localStorage
  if (hasLocalStorage()) {
    try {
      localStorage.setItem('novel_' + key, JSON.stringify(data))
    } catch (e) {
      // 配额超限（QuotaExceededError）时尝试清理旧的阅读章节数据
      console.warn(`[novelStore] localStorage 保存 ${key} 失败:`, e)
      if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
        console.warn('[novelStore] localStorage 配额超限，尝试清理章节数据后重试')
        try {
          // 清理所有 chapters 缓存 key，腾出空间
          const keysToRemove = []
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i)
            if (k && k.startsWith('novel_chapters_')) {
              keysToRemove.push(k)
            }
          }
          keysToRemove.forEach(k => localStorage.removeItem(k))
          // 重试保存
          localStorage.setItem('novel_' + key, JSON.stringify(data))
          console.warn('[novelStore] 清理后重试保存成功')
        } catch (e2) {
          console.error('[novelStore] 清理后仍无法保存:', e2)
        }
      }
    }
  }
}

// ===== IndexedDB 章节存储（绕过 localStorage 配额限制） =====
const IDB_NAME = 'novel-reader-db'
const IDB_STORE = 'chapters'
const idbAvailable = typeof indexedDB !== 'undefined'

function idbOpen() {
  return new Promise((resolve, reject) => {
    if (!idbAvailable) return reject(new Error('IndexedDB 不可用'))
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'bookId' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function saveChaptersToIDB(bookId, chapters) {
  try {
    const db = await idbOpen()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put({ bookId, chapters })
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('[novelStore] IDB 保存章节失败:', e)
    return false
  }
}

async function loadChaptersFromIDB(bookId) {
  try {
    const db = await idbOpen()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).get(bookId)
      req.onsuccess = () => resolve(req.result ? req.result.chapters : null)
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.warn('[novelStore] IDB 读取章节失败:', e)
    return null
  }
}

async function deleteChaptersFromIDB(bookId) {
  try {
    const db = await idbOpen()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).delete(bookId)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('[novelStore] IDB 删除章节失败:', e)
    return false
  }
}

// ===== 工具函数 =====
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

function getFileExtension(filePath) {
  if (!filePath) return ''
  const idx = filePath.lastIndexOf('.')
  if (idx === -1) return ''
  return filePath.slice(idx + 1).toLowerCase() // 不带点号，如 "txt"、"epub"
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB'
}

// ===== 默认值 =====
const STORAGE_KEYS = {
  books: 'novel-books',
  bookmarks: 'novel-bookmarks',
  notes: 'novel-notes',
  progress: 'novel-progress',
  settings: 'novel-reader-settings',
}

const defaultReaderSettings = {
  fontSize: 18,
  fontFamily: 'Consolas',
  backgroundColor: '#242424',
  textColor: '#a9b7c6',
  lineHeight: 1.6,
  pageMode: 'scroll', // 'scroll' | 'single' | 'double'
  pageEffect: 'book', // 'book' | 'slide' | 'vertical' | 'none'，仅单页/双页生效
  autoPageEnabled: false,
  autoPageInterval: 30, // 秒/页
  pageMargin: 20,
  paragraphSpacing: 20,
  brightness: 100, // 30-100，100 为原始亮度
  themeId: 'darcula',
  codeMode: false,
  bossMode: false,
  eyeCareMode: false,
  starfieldMode: false, // 星空背景模式
  preventSleep: true, // 阅读页激活时阻止屏幕休眠（默认开启）
  speechRate: 1, // 语音朗读语速 0.5-2.0
}

// ===== 主题预设（5 个完整主题，含羊皮纸） =====
const defaultThemes = [
  {
    id: 'light',
    name: 'Light',
    backgroundColor: '#ffffff',
    textColor: '#333333',
    syntaxColor: '#000000',
    commentColor: '#808080',
    keywordColor: '#0000ff',
    stringColor: '#008000',
    numberColor: '#098658',
  },
  {
    id: 'idea',
    name: 'IDEA',
    backgroundColor: '#e6e6c8',
    textColor: '#333333',
    syntaxColor: '#000000',
    commentColor: '#808080',
    keywordColor: '#0000ff',
    stringColor: '#008000',
    numberColor: '#098658',
  },
  {
    id: 'darcula',
    name: 'Darcula',
    backgroundColor: '#242424',
    textColor: '#a9b7c6',
    syntaxColor: '#a9b7c6',
    commentColor: '#808080',
    keywordColor: '#cc7832',
    stringColor: '#6a8759',
    numberColor: '#6897bb',
  },
  {
    id: 'gruvbox',
    name: 'Gruvbox Dark',
    backgroundColor: '#282828',
    textColor: '#ebdbb2',
    syntaxColor: '#ebdbb2',
    commentColor: '#928374',
    keywordColor: '#fb4934',
    stringColor: '#b8bb26',
    numberColor: '#d3869b',
  },
  {
    // 羊皮纸属于基础层主题：选择它会同时写入纸色与深褐文字色
    id: 'parchment',
    name: '羊皮纸',
    ...READER_PARCHMENT_THEME,
    syntaxColor: '#3E2C1C',
    commentColor: '#6b5540',
    keywordColor: '#7a3b12',
    stringColor: '#4b5d2a',
    numberColor: '#5a3d8a',
  },
]

// ===== 字体列表（12 种） =====
const defaultFonts = [
  { id: 'default', name: '默认字体' },
  { id: 'SimSun', name: '宋体' },
  { id: 'SimHei', name: '黑体' },
  { id: 'KaiTi', name: '楷体' },
  { id: 'FangSong', name: '仿宋' },
  { id: 'Microsoft YaHei', name: '微软雅黑' },
  { id: 'STSong', name: '华文宋体' },
  { id: 'STHeiti', name: '华文黑体' },
  { id: 'STKaiti', name: '华文楷体' },
  { id: 'NSimSun', name: '新宋体' },
  { id: 'Consolas', name: 'Consolas' },
  { id: 'Monaco', name: 'Monaco' },
]

// ===== 文字颜色选项（10 种） =====
const defaultTextColors = [
  { value: '#333333', name: '深灰' },
  { value: '#555555', name: '中灰' },
  { value: '#8B4513', name: '棕色' },
  { value: '#800000', name: '暗红' },
  { value: '#2F4F4F', name: '暗青' },
  { value: '#006400', name: '暗绿' },
  { value: '#00008B', name: '暗蓝' },
  { value: '#4B0082', name: '靛色' },
  { value: '#a9b7c6', name: 'Darcula 灰' },
  { value: '#ebdbb2', name: 'Gruvbox 米' },
]

// ===== 背景颜色选项（50 种） =====
const defaultBgColors = [
  // 经典浅色（1-10）
  { value: '#C7EDCC', name: '经典豆沙绿' },
  { value: '#F5F0E6', name: '米黄/羊皮纸' },
  { value: '#FAFAD2', name: '浅黄' },
  { value: '#E8E8E8', name: '浅灰' },
  { value: '#ffffff', name: '纯白' },
  { value: '#F0F8FF', name: '爱丽丝蓝' },
  { value: '#F5F5DC', name: '米色' },
  { value: '#FFF8DC', name: '玉米丝色' },
  { value: '#FDF6E3', name: 'Solarized 米' },
  { value: '#FAF0E6', name: '亚麻色' },
  // 暖色护眼（11-20）
  { value: '#F4E8D0', name: '暖米黄' },
  { value: '#EDE4D3', name: '羊皮卷' },
  { value: '#E8DCC8', name: '复古纸' },
  { value: '#DCCDB4', name: '牛皮纸' },
  { value: '#F2EAD3', name: '宣纸' },
  { value: '#E6D5B8', name: '麦秆色' },
  { value: '#F0E68C', name: '卡其色' },
  { value: '#EEE8AA', name: '苍黄' },
  { value: '#F5DEB3', name: '小麦色' },
  { value: '#FFFAF0', name: '花白' },
  // 绿色护眼（21-25）
  { value: '#D1E8D1', name: '淡薄荷' },
  { value: '#C8E6C9', name: '清新绿' },
  { value: '#A8D8A8', name: '鼠尾草绿' },
  { value: '#B7E4C7', name: '竹青' },
  { value: '#98D8AA', name: '翠绿' },
  // 冷色护眼（26-30）
  { value: '#D6EAF8', name: '浅天蓝' },
  { value: '#E8F6F3', name: '冰川蓝' },
  { value: '#D4E6F1', name: '雾蓝' },
  { value: '#D5F5E3', name: '薄荷绿' },
  { value: '#EAEDED', name: '冷灰' },
  // 粉色系（31-35）
  { value: '#FADBD8', name: '浅粉' },
  { value: '#F5E1E8', name: '蔷薇粉' },
  { value: '#FDEDEC', name: '淡红' },
  { value: '#F4ECF7', name: '淡紫' },
  { value: '#EBDEF0', name: '薰衣草' },
  // 中性灰（36-40）
  { value: '#D3D3D3', name: '浅银灰' },
  { value: '#C0C0C0', name: '银灰' },
  { value: '#BEBEBE', name: '中灰' },
  { value: '#A9A9A9', name: '暗灰' },
  { value: '#778899', name: '亮石板灰' },
  // 深色系（41-50）
  { value: '#242424', name: 'Darcula 深色' },
  { value: '#282828', name: 'Gruvbox 深色' },
  { value: '#1e1e1e', name: 'VSCode 深色' },
  { value: '#1a1a2e', name: '深蓝黑' },
  { value: '#16213e', name: '午夜蓝' },
  { value: '#0f3460', name: '深海蓝' },
  { value: '#1a1a1a', name: '炭黑' },
  { value: '#2d2d30', name: '代码灰' },
  { value: '#002b36', name: 'Solarized 深色' },
  { value: '#3c3c3c', name: '深灰' },
]

// ===== Zustand Store =====
const useNovelStore = create(
  (set, get) => ({
    // ===== 书籍数据（对应 booksStore） =====
    books: [],
    selectedBookId: null,
    isLoading: false,
    error: null,
    _initialized: false, // 防止 _init 与 addBook 时序竞态

    // computed helpers
    getSelectedBook: () => {
      const state = get()
      return state.books.find(b => b.id === state.selectedBookId) || null
    },
    getSortedBooks: () => {
      return [...get().books].sort((a, b) => {
        const ta = a.lastReadAt ? new Date(a.lastReadAt).getTime() : 0
        const tb = b.lastReadAt ? new Date(b.lastReadAt).getTime() : 0
        if (ta !== tb) return tb - ta
        // 都未阅读时按添加时间降序
        return new Date(b.addedAt) - new Date(a.addedAt)
      })
    },

    addBook: async (filePathOrFile) => {
      // 等待 _init 完成，避免异步初始化覆盖已添加的书籍
      const waitForInit = () => {
        if (get()._initialized) return Promise.resolve()
        return new Promise(resolve => {
          const check = () => {
            if (get()._initialized) resolve()
            else setTimeout(check, 50)
          }
          check()
        })
      }
      await waitForInit()

      set({ isLoading: true, error: null })

      try {
        // 兼容两种入参：
        //   1. 字符串路径（Electron 环境，通过 IPC 读取）
        //   2. File 对象（浏览器环境，通过 File API 读取）
        const isFileObj = filePathOrFile && typeof filePathOrFile === 'object' && filePathOrFile instanceof File
        const fileName = isFileObj ? filePathOrFile.name : String(filePathOrFile || '')
        const filePath = isFileObj ? fileName : fileName // 浏览器环境用文件名作为 path 唯一标识

        // 1. 检查重复
        const existingBook = get().books.find(b => b.path === filePath)
        if (existingBook) {
          set({ isLoading: false, selectedBookId: existingBook.id })
          return existingBook
        }

        // 2. 获取文件信息
        let stats = { size: 0 }
        if (isFileObj) {
          stats = { size: filePathOrFile.size }
        } else if (hasElectronStore() && window.electronAPI.novel) {
          try {
            stats = await window.electronAPI.novel.getFileStats(filePath)
          } catch (e) {
            console.warn('[novelStore] 获取文件信息失败:', e)
          }
        }

        // getFileExtension 返回不带点号的小写扩展名
        const ext = getFileExtension(fileName)
        let title = ''
        let author = '未知作者'
        let format = 'TXT'
        let synopsis = ''
        let chapters = []
        let bookEncoding = ''      // TXT 按需加载时的文件编码
        let useOnDemandLoading = false  // 是否使用按需分章加载

        // 辅助函数：通过 IPC 读取文件文本内容
        const readFileTextViaIPC = async (fp) => {
          if (hasElectronStore() && window.electronAPI && window.electronAPI.novel) {
            const result = await window.electronAPI.novel.readFile(fp)
            if (result && result.success) {
              return result.content || result.data || ''
            }
          }
          return ''
        }

        // 辅助函数：通过 File API 读取文件文本内容（浏览器环境）
        // 使用 ArrayBuffer + TextDecoder 实现编码检测，支持 UTF-8 / GBK / Big5
        const readFileTextViaFile = async (file) => {
          const arrayBuffer = await file.arrayBuffer()
          const uint8 = new Uint8Array(arrayBuffer)

          // 检测 BOM
          if (uint8[0] === 0xef && uint8[1] === 0xbb && uint8[2] === 0xbf) {
            return new TextDecoder('utf-8').decode(uint8.slice(3))
          }
          if (uint8[0] === 0xff && uint8[1] === 0xfe) {
            return new TextDecoder('utf-16le').decode(uint8.slice(2))
          }
          if (uint8[0] === 0xfe && uint8[1] === 0xff) {
            return new TextDecoder('utf-16be').decode(uint8.slice(2))
          }

          // 启发式编码检测：尝试 UTF-8，失败则回退 GBK
          const tryDecode = (label) => {
            try {
              const decoder = new TextDecoder(label, { fatal: false })
              return decoder.decode(uint8)
            } catch {
              return null
            }
          }

          // 先试 UTF-8（无替换字符说明是有效 UTF-8）
          const utf8Text = tryDecode('utf-8')
          if (utf8Text && !utf8Text.includes('\uFFFD')) {
            return utf8Text
          }

          // 检查是否含 GBK 范围字节（高位字节比例高 → 大概率 GBK/Big5）
          let gbkLike = 0
          const sampleLen = Math.min(uint8.length, 4096)
          for (let i = 0; i < sampleLen; i++) {
            if (uint8[i] >= 0x80) gbkLike++
          }
          const ratio = gbkLike / sampleLen

          if (ratio > 0.1) {
            // 尝试 GBK（TextDecoder 在浏览器中支持 'gbk' / 'gb18030'）
            const gbkText = tryDecode('gb18030') || tryDecode('gbk')
            if (gbkText && !gbkText.includes('\uFFFD')) {
              return gbkText
            }
            // 尝试 Big5
            const big5Text = tryDecode('big5')
            if (big5Text && !big5Text.includes('\uFFFD')) {
              return big5Text
            }
          }

          // 最终回退：UTF-8（容忍替换字符）
          return utf8Text || ''
        }

        // 辅助函数：从路径/文件名提取回退标题
        const fallbackTitle = (regex) => {
          const fname = fileName.split(/[\\/]/).pop().replace(regex, '')
          return fname || '未知书名'
        }

        // 3. 根据扩展名调用对应解析器
        if (ext === 'epub') {
          format = 'EPUB'
          try {
            const { parseEpub } = await import('../lib/novelParsers')
            let parsed
            if (isFileObj) {
              // 浏览器环境：用 ArrayBuffer 方式解析 EPUB
              const arrayBuffer = await filePathOrFile.arrayBuffer()
              const EpubModule = await import('epubjs')
              const Epub = EpubModule.default || EpubModule
              const epubBook = Epub(arrayBuffer)
              const metadata = await epubBook.loaded.metadata
              title = metadata.title || fallbackTitle(/\.epub$/i)
              author = metadata.creator || metadata.author || '未知作者'
              // 提取章节
              const spine = await epubBook.loaded.spine
              const chList = []
              for (const item of spine.items) {
                try {
                  const doc = await epubBook.load(item.href)
                  const body = doc.body || doc.documentElement
                  if (body) {
                    const text = body.textContent || ''
                    if (text.trim().length >= 10) {
                      chList.push({ title: item.href || `章节 ${chList.length + 1}`, content: text.trim() })
                    }
                  }
                } catch {}
              }
              chapters = chList
              epubBook.destroy()
              parsed = { title, author, chapters }
            } else {
              parsed = await parseEpub(filePath)
            }
            title = parsed.title || fallbackTitle(/\.epub$/i)
            author = parsed.author || '未知作者'
            synopsis = 'EPUB 格式书籍'
            chapters = parsed.chapters || []
          } catch (e) {
            console.warn('[novelStore] EPUB 解析失败:', e)
            title = fallbackTitle(/\.epub$/i)
            synopsis = 'EPUB 格式书籍（解析失败）'
          }
        } else if (ext === 'mobi') {
          format = 'MOBI'
          try {
            const { parseMobi, parseMobiFromContent } = await import('../lib/novelParsers')
            let parsed
            if (isFileObj) {
              // 浏览器环境：读取文本后传给解析器
              const content = await readFileTextViaFile(filePathOrFile)
              parsed = parseMobiFromContent(content)
            } else {
              parsed = await parseMobi(filePath)
            }
            title = (parsed.title && parsed.title !== '未知书名') ? parsed.title : fallbackTitle(/\.mobi$/i)
            author = (parsed.author && parsed.author !== '未知作者') ? parsed.author : '未知作者'
            synopsis = 'MOBI 格式书籍'
            chapters = parsed.chapters || []
          } catch (e) {
            console.warn('[novelStore] MOBI 解析失败:', e)
            title = fallbackTitle(/\.mobi$/i)
            synopsis = 'MOBI 格式书籍（解析失败）'
          }
        } else {
          // TXT 或其他文本格式
          format = 'TXT'
          try {
            // Electron 环境优先使用按需分章加载：只建索引，不读全文
            if (!isFileObj && hasElectronStore() && window.electronAPI.novel && window.electronAPI.novel.buildIndex) {
              const indexResult = await window.electronAPI.novel.buildIndex(filePath)
              if (indexResult && indexResult.success) {
                // 从索引中提取标题和作者
                title = (indexResult.bookTitle && indexResult.bookTitle !== '未知书名')
                  ? indexResult.bookTitle
                  : fallbackTitle(/\.(txt|text)$/i)
                author = (indexResult.bookAuthor && indexResult.bookAuthor !== '未知作者')
                  ? indexResult.bookAuthor
                  : '未知作者'
                synopsis = 'TXT 格式书籍（按需加载）'

                // 章节索引存入 book 对象（轻量数据，每条只含 title + start + end）
                chapters = indexResult.chapters || []

                // 编码信息存入 book 对象，阅读器按需读取时需要
                bookEncoding = indexResult.encoding || 'utf-8'
                useOnDemandLoading = true
              } else {
                throw new Error('索引构建失败')
              }
            } else {
              // 浏览器环境或无 buildIndex API：回退到全量解析
              const { parseTxt } = await import('../lib/novelParsers')
              let content = ''
              if (isFileObj) {
                content = await readFileTextViaFile(filePathOrFile)
              } else {
                content = await readFileTextViaIPC(filePath)
              }
              const parsed = await parseTxt(content)
              title = (parsed.title && parsed.title !== '未知书名') ? parsed.title : fallbackTitle(/\.(txt|text)$/i)
              author = (parsed.author && parsed.author !== '未知作者') ? parsed.author : '未知作者'
              synopsis = 'TXT 格式书籍'
              chapters = parsed.chapters || []
            }
          } catch (e) {
            console.warn('[novelStore] TXT 解析失败:', e)
            title = fallbackTitle(/\.(txt|text)$/i)
            synopsis = '文本文件（解析失败）'
          }
        }

        // 4. 创建 book 对象
        // 按需加载：chapters 是轻量索引（title + start + end），可随元数据一起存
        // 全量加载：chapters 是完整内容，单独存 IndexedDB
        const book = {
          id: generateId(),
          title: title || '未知书名',
          author,
          path: filePath,
          format,
          size: stats.size || 0,
          sizeDisplay: stats.size ? formatFileSize(stats.size) : '未知',
          progress: 0,
          synopsis,
          addedAt: new Date().toISOString(),
          lastReadAt: null,
          // 按需加载相关字段
          useOnDemandLoading,
          encoding: bookEncoding || '',
          // 按需加载时 chapterIndex 是轻量索引；全量加载时为空（内容在 IndexedDB）
          chapterIndex: useOnDemandLoading ? chapters : [],
        }

        // 5. 添加到 books 数组
        set(state => ({
          books: [...state.books, book],
          selectedBookId: book.id,
          isLoading: false,
        }))

        // 6. 保存元数据到 localStorage / Electron store
        get()._saveBooks()

        // 7. 全量加载的章节数据单独存到 IndexedDB
        if (!useOnDemandLoading && chapters && chapters.length > 0) {
          saveChaptersToIDB(book.id, chapters)
        }

        return book
      } catch (e) {
        console.error('[novelStore] 添加书籍失败:', e)
        set({ isLoading: false, error: e.message || '添加书籍失败' })
        return null
      }
    },

    removeBook: (bookId) => {
      set(state => {
        const newBooks = state.books.filter(b => b.id !== bookId)
        const newSelectedBookId =
          state.selectedBookId === bookId ? null : state.selectedBookId
        return { books: newBooks, selectedBookId: newSelectedBookId }
      })
      // 同时清除该书相关的书签、笔记、进度
      const state = get()
      const newBookmarks = state.bookmarks.filter(b => b.bookId !== bookId)
      const newNotes = state.notes.filter(n => n.bookId !== bookId)
      const newProgress = state.readingProgress.filter(
        p => p.bookId !== bookId
      )
      set({
        bookmarks: newBookmarks,
        notes: newNotes,
        readingProgress: newProgress,
      })
      get()._saveBooks()
      get()._saveBookmarks()
      get()._saveNotes()
      get()._saveProgress()
      // 清理 IndexedDB 中的章节数据
      deleteChaptersFromIDB(bookId)
    },

    selectBook: (bookId) => {
      set({ selectedBookId: bookId })
    },

    updateProgress: (bookId, progress) => {
      set(state => ({
        books: state.books.map(b =>
          b.id === bookId
            ? { ...b, progress, lastReadAt: new Date().toISOString() }
            : b
        ),
      }))
      get()._saveBooks()
    },

    // ===== 阅读状态（对应 readingStore） =====
    currentChapterIndex: 0,
    currentPosition: 0,
    bookmarks: [],
    notes: [],
    readingProgress: [],

    addBookmark: (bookId, text) => {
      const state = get()
      const bookmark = {
        id: generateId(),
        bookId,
        chapterIndex: state.currentChapterIndex,
        position: state.currentPosition,
        text: text || '',
        createdAt: new Date().toISOString(),
      }
      set(s => ({ bookmarks: [...s.bookmarks, bookmark] }))
      get()._saveBookmarks()
      return bookmark
    },

    removeBookmark: (bookmarkId) => {
      set(state => ({
        bookmarks: state.bookmarks.filter(b => b.id !== bookmarkId),
      }))
      get()._saveBookmarks()
    },

    getBookmarksByBook: (bookId) => {
      return get().bookmarks.filter(b => b.bookId === bookId)
    },

    addNote: (bookId, content) => {
      const state = get()
      const note = {
        id: generateId(),
        bookId,
        chapterIndex: state.currentChapterIndex,
        position: state.currentPosition,
        content: content || '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      set(s => ({ notes: [...s.notes, note] }))
      get()._saveNotes()
      return note
    },

    updateNote: (noteId, content) => {
      set(state => ({
        notes: state.notes.map(n =>
          n.id === noteId
            ? { ...n, content, updatedAt: new Date().toISOString() }
            : n
        ),
      }))
      get()._saveNotes()
    },

    removeNote: (noteId) => {
      set(state => ({
        notes: state.notes.filter(n => n.id !== noteId),
      }))
      get()._saveNotes()
    },

    getNotesByBook: (bookId) => {
      return get().notes.filter(n => n.bookId === bookId)
    },

    setCurrentChapter: (index) => {
      set({ currentChapterIndex: index })
    },

    setCurrentPosition: (pos) => {
      set({ currentPosition: pos })
    },

    saveReadingProgress: (bookId) => {
      const state = get()
      const existing = state.readingProgress.findIndex(
        p => p.bookId === bookId
      )
      const record = {
        bookId,
        chapterIndex: state.currentChapterIndex,
        position: state.currentPosition,
        updatedAt: new Date().toISOString(),
      }

      let newProgress
      if (existing >= 0) {
        newProgress = [...state.readingProgress]
        newProgress[existing] = record
      } else {
        newProgress = [...state.readingProgress, record]
      }

      set({ readingProgress: newProgress })
      get()._saveProgress()
    },

    getReadingProgress: (bookId) => {
      return get().readingProgress.find(p => p.bookId === bookId) || null
    },

    // ===== 阅读设置（对应 settingsStore） =====
    readerSettings: { ...defaultReaderSettings },

    themes: defaultThemes,

    fonts: defaultFonts,

    textColors: defaultTextColors,

    bgColors: defaultBgColors,

    getCurrentTheme: () => {
      const s = get().readerSettings
      const theme = get().themes.find(t => t.id === s.themeId)
      return theme || get().themes[2] // 默认 Darcula
    },

    updateReaderSettings: (partial) => {
      set(state => ({
        // 统一做一次兜底，防止旧数据或异常值把阅读器带进非法状态
        readerSettings: normalizeReaderSettings({ ...state.readerSettings, ...partial }),
      }))
      get()._saveSettings()
    },

    // ===== 初始化和持久化 =====
    _init: async () => {
      try {
        // 并行读取所有持久化数据
        const [booksData, bookmarksData, notesData, progressData, settingsData] =
          await Promise.all([
            loadData(STORAGE_KEYS.books),
            loadData(STORAGE_KEYS.bookmarks),
            loadData(STORAGE_KEYS.notes),
            loadData(STORAGE_KEYS.progress),
            loadData(STORAGE_KEYS.settings),
          ])

        // 处理 Date 序列化还原
        const books = Array.isArray(booksData)
          ? booksData.map(b => ({
              ...b,
              addedAt: b.addedAt || new Date().toISOString(),
              lastReadAt: b.lastReadAt || null,
            }))
          : []

        const bookmarks = Array.isArray(bookmarksData)
          ? bookmarksData.map(b => ({
              ...b,
              createdAt: b.createdAt || new Date().toISOString(),
            }))
          : []

        const notes = Array.isArray(notesData)
          ? notesData.map(n => ({
              ...n,
              createdAt: n.createdAt || new Date().toISOString(),
              updatedAt: n.updatedAt || new Date().toISOString(),
            }))
          : []

        const readingProgress = Array.isArray(progressData)
          ? progressData.map(p => ({
              ...p,
              updatedAt: p.updatedAt || new Date().toISOString(),
            }))
          : []

        const readerSettings = normalizeReaderSettings(
          settingsData
            ? { ...defaultReaderSettings, ...settingsData }
            : { ...defaultReaderSettings }
        )

        set({
          books,
          bookmarks,
          notes,
          readingProgress,
          readerSettings,
          _initialized: true,
        })
      } catch (e) {
        console.error('[novelStore] 初始化失败:', e)
        set({
          books: [],
          bookmarks: [],
          notes: [],
          readingProgress: [],
          readerSettings: { ...defaultReaderSettings },
          _initialized: true,
        })
      }
    },

    // 从 IndexedDB 加载指定书籍的章节数据（全量加载模式）
    loadChapters: async (bookId) => {
      const chapters = await loadChaptersFromIDB(bookId)
      return chapters || []
    },

    // 按需读取单章内容（按需加载模式，通过 IPC 实时读取文件指定区间）
    readChapterOnDemand: async (book, chapterIndex) => {
      if (!book || !book.useOnDemandLoading || !book.chapterIndex) return null
      const ch = book.chapterIndex[chapterIndex]
      if (!ch) return null

      // 通过 IPC 读取文件指定字符区间
      if (hasElectronStore() && window.electronAPI.novel && window.electronAPI.novel.readChapter) {
        const result = await window.electronAPI.novel.readChapter(
          book.path, ch.start, ch.end, book.encoding
        )
        if (result && result.success) {
          return { title: ch.title, content: result.content }
        }
      }
      return null
    },

    _saveBooks: () => {
      saveData(STORAGE_KEYS.books, get().books)
    },

    _saveBookmarks: () => {
      saveData(STORAGE_KEYS.bookmarks, get().bookmarks)
    },

    _saveNotes: () => {
      saveData(STORAGE_KEYS.notes, get().notes)
    },

    _saveProgress: () => {
      saveData(STORAGE_KEYS.progress, get().readingProgress)
    },

    _saveSettings: () => {
      saveData(STORAGE_KEYS.settings, get().readerSettings)
    },
  })
)

export default useNovelStore
