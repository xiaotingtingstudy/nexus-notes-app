const { app, BrowserWindow, ipcMain, dialog, clipboard, Menu, shell, powerSaveBlocker } = require('electron')
const path = require('path')
const fs = require('fs')
const fsPromises = require('fs/promises')
const { resolveNewWindowAction } = require('./webReaderPolicy')

const isDev = !app.isPackaged

// ===== 第三方依赖（延迟加载，仅在首次使用时 require） =====
let jschardet = null
let iconv = null
let sharp = null

function getJschardet() {
  if (!jschardet) {
    try { jschardet = require('jschardet') } catch {}
  }
  return jschardet
}

function getIconv() {
  if (!iconv) {
    try { iconv = require('iconv-lite') } catch {}
  }
  return iconv
}

function getSharp() {
  if (!sharp) {
    try { sharp = require('sharp') } catch {}
  }
  return sharp
}

// ===== 数据存储目录 =====
const DATA_DIR = path.join(app.getPath('userData'), 'data')
const IMAGES_DIR = path.join(app.getPath('userData'), 'images')

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

// ===== 编码检测工具 =====
function detectEncoding(buffer) {
  let encoding = 'utf-8'
  const detector = getJschardet()
  if (detector) {
    try {
      const result = detector.detect(buffer)
      if (result.encoding) {
        const enc = result.encoding.toUpperCase()
        if (['GB2312', 'GBK', 'GB18030'].includes(enc)) encoding = 'GBK'
        else if (enc === 'BIG5') encoding = 'Big5'
        else if (enc === 'UTF-8') encoding = 'utf-8'
      }
    } catch {}
  }
  return encoding
}

function decodeBuffer(buffer, encoding) {
  if (encoding === 'utf-8' || !encoding) {
    return buffer.toString('utf-8')
  }
  const iconvLib = getIconv()
  if (iconvLib) {
    try { return iconvLib.decode(buffer, encoding) } catch {}
  }
  return buffer.toString('utf-8')
}

// ===== TXT 文件缓存（避免每章都重新读全文） =====
const txtFileCache = new Map()
const TXT_CACHE_MAX = 5

function getCachedText(filePath) {
  if (txtFileCache.has(filePath)) {
    // LRU: 移到末尾
    const entry = txtFileCache.get(filePath)
    txtFileCache.delete(filePath)
    txtFileCache.set(filePath, entry)
    return entry
  }
  return null
}

async function loadAndCacheText(filePath) {
  const cached = getCachedText(filePath)
  if (cached) return cached

  const buffer = await fsPromises.readFile(filePath)
  const encoding = detectEncoding(buffer)
  const text = decodeBuffer(buffer, encoding)

  // LRU 淘汰
  if (txtFileCache.size >= TXT_CACHE_MAX) {
    const oldestKey = txtFileCache.keys().next().value
    txtFileCache.delete(oldestKey)
  }
  txtFileCache.set(filePath, { text, encoding })
  return { text, encoding }
}

// ===== IPC: 图片管理 =====
ipcMain.handle('save-image', (event, base64Data, ext) => {
  try {
    ensureDir(IMAGES_DIR)
    const filename = `img_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext || 'png'}`
    const filePath = path.join(IMAGES_DIR, filename)
    const buffer = Buffer.from(base64Data, 'base64')
    fs.writeFileSync(filePath, buffer)
    return { success: true, filename }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('read-image', (event, filename) => {
  try {
    const filePath = path.join(IMAGES_DIR, filename)
    if (fs.existsSync(filePath)) {
      const buffer = fs.readFileSync(filePath)
      const ext = path.extname(filename).substring(1)
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : 'image/png'
      return { success: true, data: `data:${mime};base64,${buffer.toString('base64')}` }
    }
    return { success: false, error: 'File not found' }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('save-image-compressed', async (event, base64Data, ext, options = {}) => {
  try {
    ensureDir(IMAGES_DIR)
    const { maxWidth = 1920, quality = 0.85 } = options
    let outputBuffer
    let outExt = ext || 'png'
    const rawBuffer = Buffer.from(base64Data, 'base64')
    const sharpLib = getSharp()
    if (maxWidth > 0 && sharpLib) {
      try {
        let pipeline = sharpLib(rawBuffer).resize({ width: maxWidth, withoutEnlargement: true })
        if (ext === 'jpg' || ext === 'jpeg') { pipeline = pipeline.jpeg({ quality: Math.round(quality * 100) }); outExt = 'jpg' }
        else if (ext === 'webp') pipeline = pipeline.webp({ quality: Math.round(quality * 100) })
        else pipeline = pipeline.png({ compressionLevel: 9 })
        outputBuffer = await pipeline.toBuffer()
      } catch {
        outputBuffer = rawBuffer
      }
    } else {
      outputBuffer = rawBuffer
    }
    const filename = `img_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${outExt}`
    const filePath = path.join(IMAGES_DIR, filename)
    fs.writeFileSync(filePath, outputBuffer)
    return { success: true, filename }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// ===== IPC: 文件对话框（统一入口） =====
ipcMain.handle('select-files', (event, options = {}) => {
  const result = dialog.showOpenDialogSync({
    title: options.title || '选择书籍文件',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '书籍文件', extensions: ['txt', 'epub', 'mobi'] },
      { name: 'TXT 文件', extensions: ['txt'] },
      { name: 'EPUB 文件', extensions: ['epub'] },
      { name: 'MOBI 文件', extensions: ['mobi'] },
      { name: '所有文件', extensions: ['*'] },
    ],
    ...options,
  })
  if (!result) return { success: false, canceled: true }
  const files = result.map(fp => {
    try {
      const ext = path.extname(fp).substring(1).toLowerCase()
      const content = fs.readFileSync(fp, ext === 'txt' ? 'utf-8' : null)
      return {
        success: true,
        path: fp,
        name: path.basename(fp, path.extname(fp)),
        ext,
        size: fs.statSync(fp).size,
        content: ext === 'txt' ? content : content ? content.toString('base64') : null,
      }
    } catch (err) {
      return { success: false, path: fp, error: err.message }
    }
  })
  return { success: true, canceled: false, files }
})

// ===== IPC: 数据存储 =====
ipcMain.handle('export-file', (event, filename, content) => {
  try {
    ensureDir(DATA_DIR)
    const filePath = path.join(DATA_DIR, filename)
    fs.writeFileSync(filePath, content, 'utf-8')
    return { success: true, path: filePath }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('store-read', (event, key) => {
  try {
    ensureDir(DATA_DIR)
    const filePath = path.join(DATA_DIR, key + '.json')
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8')
      return { success: true, data: JSON.parse(content) }
    }
    return { success: true, data: null }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('store-write', (event, key, data) => {
  try {
    ensureDir(DATA_DIR)
    const filePath = path.join(DATA_DIR, key + '.json')
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8')
    return { success: true }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('store-delete', (event, key) => {
  try {
    const filePath = path.join(DATA_DIR, key + '.json')
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath)
    }
    return { success: true }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('store-get-path', () => DATA_DIR)

// ===== IPC: 应用信息 =====
ipcMain.handle('get-app-version', () => app.getVersion())

// ===== 阅读器专用 IPC =====

// 文件选择（返回路径数组）
ipcMain.handle('novel-select-files', (event, extensions) => {
  return dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Books', extensions: extensions.map(e => e.slice(1)) }]
  }).then(result => result.filePaths)
})

// 读取文件内容（带编码检测）
ipcMain.handle('novel-read-file', async (event, filePath) => {
  try {
    const buffer = await fsPromises.readFile(filePath)
    const encoding = detectEncoding(buffer)
    const content = decodeBuffer(buffer, encoding)
    return { success: true, content }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// 获取文件统计信息
ipcMain.handle('novel-get-file-stats', async (event, filePath) => {
  try {
    const stats = await fsPromises.stat(filePath)
    return { success: true, size: stats.size, mtime: stats.mtime }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// 显示错误对话框
ipcMain.on('novel-show-error', (event, message) => {
  dialog.showErrorBox('错误', message)
})

// 复制章节内容（同时写入纯文本与 HTML，粘贴后保留段落和缩进排版）
ipcMain.handle('novel-copy-chapter', (event, payload = {}) => {
  try {
    const text = typeof payload.text === 'string' ? payload.text : ''
    const html = typeof payload.html === 'string' ? payload.html : ''
    if (!text && !html) return { success: false, error: '没有可复制的内容' }
    clipboard.write({ text, html })
    return { success: true }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// 导出划线/批注到用户选择的文件（另存为对话框）
ipcMain.handle('novel-export-text', async (event, payload = {}) => {
  try {
    const content = typeof payload.content === 'string' ? payload.content : ''
    const defaultName = typeof payload.defaultName === 'string' && payload.defaultName
      ? payload.defaultName
      : 'NexusNotes-笔记.txt'
    const isMarkdown = /\.md$/i.test(defaultName)
    const result = await dialog.showSaveDialog({
      title: '导出阅读笔记',
      defaultPath: defaultName,
      filters: isMarkdown
        ? [{ name: 'Markdown', extensions: ['md'] }, { name: '文本文件', extensions: ['txt'] }]
        : [{ name: '文本文件', extensions: ['txt'] }, { name: 'Markdown', extensions: ['md'] }],
    })
    if (result.canceled || !result.filePath) return { success: false, canceled: true }
    await fsPromises.writeFile(result.filePath, content, 'utf-8')
    return { success: true, path: result.filePath }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// ===== 阅读时防息屏 =====
// 引用计数式管理，避免切换章节/重新渲染时误关；只阻止屏幕休眠，不阻止系统睡眠
let powerSaveBlockerId = null

ipcMain.handle('power-save-start', () => {
  try {
    if (powerSaveBlockerId !== null && powerSaveBlocker.isStarted(powerSaveBlockerId)) {
      return { success: true, active: true }
    }
    powerSaveBlockerId = powerSaveBlocker.start('prevent-display-sleep')
    return { success: true, active: true }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('power-save-stop', () => {
  try {
    if (powerSaveBlockerId !== null && powerSaveBlocker.isStarted(powerSaveBlockerId)) {
      powerSaveBlocker.stop(powerSaveBlockerId)
    }
    powerSaveBlockerId = null
    return { success: true, active: false }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('power-save-status', () => ({
  active: powerSaveBlockerId !== null && powerSaveBlocker.isStarted(powerSaveBlockerId),
}))

// 构建 TXT 章节索引（使用缓存）
ipcMain.handle('novel-build-index', async (event, filePath) => {
  try {
    const { text, encoding } = await loadAndCacheText(filePath)

    // 章节正则
    const CHAPTER_PATTERN = /^第[零一二三四五六七八九十百千万\d]+[章节回幕卷].*$/gm
    const TITLE_PATTERN = /^(《.*》|【.*】|「.*」)/
    const AUTHOR_PATTERN = /^[作著]者[\s：:]*(.+)/

    // 提取书名和作者
    const lines = text.split(/\r?\n/)
    let bookTitle = ''
    let bookAuthor = ''
    const previewLines = lines.slice(0, 30)
    for (const line of previewLines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      if (!bookTitle) {
        const m = trimmed.match(TITLE_PATTERN)
        if (m) { bookTitle = m[1].replace(/[《》【】「」]/g, ''); continue }
      }
      if (!bookAuthor) {
        const m = trimmed.match(AUTHOR_PATTERN)
        if (m) { bookAuthor = m[1].trim(); continue }
      }
      if (bookTitle && bookAuthor) break
    }

    // 构建字符偏移索引
    const chapters = []
    let match
    let lastIndex = 0
    let lastTitle = null
    const textLength = text.length

    CHAPTER_PATTERN.lastIndex = 0
    while ((match = CHAPTER_PATTERN.exec(text)) !== null) {
      const title = match[0].trim()
      const offset = match.index

      if (lastTitle !== null) {
        chapters.push({ title: lastTitle, start: lastIndex, end: offset })
      }
      lastTitle = title
      lastIndex = offset
    }

    if (lastTitle !== null) {
      chapters.push({ title: lastTitle, start: lastIndex, end: textLength })
    }

    if (chapters.length === 0) {
      chapters.push({ title: '全文', start: 0, end: textLength })
    }

    return {
      success: true,
      encoding,
      bookTitle: bookTitle || '',
      bookAuthor: bookAuthor || '',
      totalLength: textLength,
      chapters,
    }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// 按字符区间读取单章内容（使用缓存）
ipcMain.handle('novel-read-chapter', async (event, filePath, start, end, encoding) => {
  try {
    const cached = getCachedText(filePath)
    let text
    if (cached && (!encoding || cached.encoding === encoding)) {
      text = cached.text
    } else {
      const result = await loadAndCacheText(filePath)
      text = result.text
    }
    return { success: true, content: text.substring(start, end) }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// ===== 网页阅读（独立窗口 + 独立会话分区） =====
// 只打开站点官方网页版，由用户自行登录阅读；不注入脚本、不抓取、不下载内容。
// 使用独立 BrowserWindow 而非 webview/BrowserView，避免被站点的
// X-Frame-Options / CSP frame-ancestors 拦截，同时与主应用登录态隔离。
let webReaderWin = null
let webReaderHomeUrl = null

function closeWebReader() {
  if (webReaderWin && !webReaderWin.isDestroyed()) {
    webReaderWin.close()
  }
  webReaderWin = null
  webReaderHomeUrl = null
}

// 同一窗口内导航（兼容 Electron 30+ 的 navigationHistory 与旧 API）
function goBackInWebReader(win) {
  if (!win || win.isDestroyed()) return
  const wc = win.webContents
  if (wc.navigationHistory && typeof wc.navigationHistory.canGoBack === 'function' && wc.navigationHistory.canGoBack()) {
    wc.navigationHistory.goBack()
  } else if (typeof wc.canGoBack === 'function' && wc.canGoBack()) {
    wc.goBack()
  }
}

function goForwardInWebReader(win) {
  if (!win || win.isDestroyed()) return
  const wc = win.webContents
  if (wc.navigationHistory && typeof wc.navigationHistory.canGoForward === 'function' && wc.navigationHistory.canGoForward()) {
    wc.navigationHistory.goForward()
  } else if (typeof wc.canGoForward === 'function' && wc.canGoForward()) {
    wc.goForward()
  }
}

function bindWebReaderWindow(win) {
  // 新窗口拦截：站内链接（window.open / target=_blank）留在当前窗口，
  // 跨站链接才交给系统浏览器，避免点开书籍/章节时弹出浏览器。
  win.webContents.setWindowOpenHandler(({ url }) => {
    const action = resolveNewWindowAction(win.webContents.getURL(), url)
    if (action === 'navigate') {
      setImmediate(() => {
        if (webReaderWin && !webReaderWin.isDestroyed()) {
          webReaderWin.loadURL(url).catch(() => {})
        }
      })
    } else if (action === 'external') {
      shell.openExternal(url).catch(() => {})
    }
    return { action: 'deny' }
  })

  // 去掉 UA 中的 Electron 标识，避免站点按“非标准浏览器”直接拒绝页面
  const ua = win.webContents.getUserAgent().replace(/Electron\/[^\s]+ /, '')
  win.webContents.setUserAgent(ua)

  const menu = Menu.buildFromTemplate([
    {
      label: '导航',
      submenu: [
        { label: '返回上一页', accelerator: 'Alt+Left', click: () => goBackInWebReader(win) },
        { label: '前进', accelerator: 'Alt+Right', click: () => goForwardInWebReader(win) },
        { type: 'separator' },
        { label: '刷新页面', accelerator: 'Ctrl+R', click: () => { if (!win.isDestroyed()) win.reload() } },
        {
          label: '返回入口页',
          click: () => {
            if (webReaderHomeUrl && !win.isDestroyed()) win.loadURL(webReaderHomeUrl).catch(() => {})
          },
        },
      ],
    },
    {
      label: '返回应用',
      submenu: [
        { label: '关闭网页阅读窗口', accelerator: 'Ctrl+W', click: () => closeWebReader() },
      ],
    },
    {
      label: '说明',
      submenu: [
        {
          label: '关于网页阅读',
          click: () => dialog.showMessageBox({
            type: 'info',
            title: '网页阅读',
            message: '网页阅读在独立窗口中打开官方网页版',
            detail: '登录、阅读由你在站点内自行完成。同站链接（书籍、章节等）会在本窗口内打开，可用菜单“返回上一页”退回列表；跨站外链才交给系统浏览器。本功能不抓取、不破解、不下载受版权保护的内容；会话与主应用隔离，关闭窗口即返回 NexusNotes。登录态保存在本窗口的独立持久化会话中。',
            buttons: ['知道了'],
          }),
        },
      ],
    },
  ])
  win.setMenu(menu)
  win.setMenuBarVisibility(true)

  win.on('closed', () => {
    if (webReaderWin === win) {
      webReaderWin = null
      webReaderHomeUrl = null
    }
  })
}

function openWebReader(url) {
  let target
  try {
    target = new URL(url)
  } catch {
    return { success: false, error: '地址格式无效' }
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return { success: false, error: '只支持 http/https 地址' }
  }

  if (webReaderWin && !webReaderWin.isDestroyed()) {
    webReaderHomeUrl = target.toString()
    webReaderWin.loadURL(target.toString())
    webReaderWin.show()
    webReaderWin.focus()
    return { success: true, reused: true }
  }

  webReaderWin = new BrowserWindow({
    width: 1180,
    height: 880,
    minWidth: 900,
    minHeight: 640,
    title: '网页阅读（独立会话）',
    backgroundColor: '#ffffff',
    autoHideMenuBar: false,
    webPreferences: {
      // 独立持久化分区：与主应用 localStorage / cookie 完全隔离
      partition: 'persist:nexus-web-reader',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  webReaderHomeUrl = target.toString()
  bindWebReaderWindow(webReaderWin)
  webReaderWin.loadURL(target.toString())
  return { success: true, reused: false }
}

ipcMain.handle('web-reader-open', (event, url) => {
  try {
    return openWebReader(url)
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('web-reader-close', () => {
  closeWebReader()
  return { success: true }
})

ipcMain.handle('web-reader-status', () => ({
  open: !!(webReaderWin && !webReaderWin.isDestroyed()),
}))

// ===== 窗口创建 =====
function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'NexusNotes',
    backgroundColor: '#0a0e17',
    titleBarStyle: 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      experimentalFeatures: true,
      backgroundThrottling: false,
    },
  })

  if (isDev) {
    win.loadURL('http://localhost:5173')
    win.webContents.openDevTools()
  } else {
    win.loadFile(path.join(__dirname, '../../dist/index.html'))
  }
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
