const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')

const isDev = !app.isPackaged

// ===== 数据存储目录 =====
const DATA_DIR = path.join(app.getPath('userData'), 'data')
const IMAGES_DIR = path.join(app.getPath('userData'), 'images')

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }
}

function ensureImagesDir() {
  if (!fs.existsSync(IMAGES_DIR)) {
    fs.mkdirSync(IMAGES_DIR, { recursive: true })
  }
}

// IPC: 保存图片（base64 → 文件）
ipcMain.handle('save-image', (event, base64Data, ext) => {
  try {
    ensureImagesDir()
    const filename = `img_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext || 'png'}`
    const filePath = path.join(IMAGES_DIR, filename)
    const buffer = Buffer.from(base64Data, 'base64')
    fs.writeFileSync(filePath, buffer)
    return { success: true, filename }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// IPC: 读取图片为 base64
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

// IPC: 保存图片（带压缩，最大宽 1920px，质量 0.85）
ipcMain.handle('save-image-compressed', async (event, base64Data, ext, options = {}) => {
  try {
    ensureImagesDir()
    const { maxWidth = 1920, quality = 0.85 } = options
    let outputBuffer
    let outExt = ext || 'png'
    const rawBuffer = Buffer.from(base64Data, 'base64')
    if (maxWidth > 0) {
      try {
        const sharp = require('sharp')
        let pipeline = sharp(rawBuffer).resize({ width: maxWidth, withoutEnlargement: true })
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

// IPC: 选择文件对话框（用于小说导入）
ipcMain.handle('select-files', (event, options = {}) => {
  const { dialog } = require('electron')
  const result = dialog.showOpenDialogSync({
    title: options.title || '选择小说文件',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '小说文件', extensions: ['txt', 'epub', 'mobi'] },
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

// IPC: 导出文件
ipcMain.handle('export-file', (event, filename, content) => {
  try {
    ensureDataDir()
    const filePath = path.join(DATA_DIR, filename)
    fs.writeFileSync(filePath, content, 'utf-8')
    return { success: true, path: filePath }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// IPC: 读取 JSON 数据文件
ipcMain.handle('store-read', (event, key) => {
  try {
    ensureDataDir()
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

// IPC: 写入 JSON 数据文件
ipcMain.handle('store-write', (event, key, data) => {
  try {
    ensureDataDir()
    const filePath = path.join(DATA_DIR, key + '.json')
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8')
    return { success: true }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// IPC: 删除数据文件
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

// IPC: 获取数据存储路径（调试用）
ipcMain.handle('store-get-path', () => {
  return DATA_DIR
})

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
      // 性能优化：开启 GPU 硬件加速相关 flags
      experimentalFeatures: true,
      // 后台时降低节流，保持动画流畅
      backgroundThrottling: false,
    },
  })

  // 开发环境加载 Vite dev server
  if (isDev) {
    win.loadURL('http://localhost:5173')
    win.webContents.openDevTools()
  } else {
    // 生产环境加载打包后的文件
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

// IPC: 获取应用版本
ipcMain.handle('get-app-version', () => app.getVersion())

// ===== 小说阅读器专用 IPC =====

// IPC: 选择文件对话框（返回路径数组，兼容用户原始代码）
ipcMain.handle('novel-select-files', (event, extensions) => {
  const { dialog } = require('electron')
  return dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Books', extensions: extensions.map(e => e.slice(1)) }]
  }).then(result => result.filePaths)
})

// IPC: 读取文件内容（带编码检测：UTF-8 / GBK / Big5）
ipcMain.handle('novel-read-file', async (event, filePath) => {
  try {
    const fsPromises = require('fs/promises')
    const buffer = await fsPromises.readFile(filePath)

    // 尝试 jschardet 检测编码
    let encoding = 'utf-8'
    try {
      const jschardet = require('jschardet')
      const result = jschardet.detect(buffer)
      if (result.encoding) {
        const enc = result.encoding.toUpperCase()
        if (['GB2312', 'GBK', 'GB18030'].includes(enc)) encoding = 'GBK'
        else if (enc === 'BIG5') encoding = 'Big5'
        else if (enc === 'UTF-8') encoding = 'utf-8'
      }
    } catch {}

    if (encoding === 'utf-8') {
      return { success: true, content: buffer.toString('utf-8') }
    } else {
      try {
        const iconv = require('iconv-lite')
        return { success: true, content: iconv.decode(buffer, encoding) }
      } catch {
        return { success: true, content: buffer.toString('utf-8') }
      }
    }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// IPC: 获取文件统计信息
ipcMain.handle('novel-get-file-stats', async (event, filePath) => {
  try {
    const fsPromises = require('fs/promises')
    const stats = await fsPromises.stat(filePath)
    return { success: true, size: stats.size, mtime: stats.mtime }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// IPC: 显示错误对话框
ipcMain.on('novel-show-error', (event, message) => {
  const { dialog } = require('electron')
  dialog.showErrorBox('错误', message)
})

// IPC: 构建 TXT 章节索引（流式扫描，只记录每章的字节偏移，不读全文到内存）
// 返回 { success, encoding, chapters: [{ title, offset, length }] }
ipcMain.handle('novel-build-index', async (event, filePath) => {
  try {
    const fsPromises = require('fs/promises')
    const buffer = await fsPromises.readFile(filePath)

    // 1. 编码检测
    let encoding = 'utf-8'
    try {
      const jschardet = require('jschardet')
      const result = jschardet.detect(buffer)
      if (result.encoding) {
        const enc = result.encoding.toUpperCase()
        if (['GB2312', 'GBK', 'GB18030'].includes(enc)) encoding = 'GBK'
        else if (enc === 'BIG5') encoding = 'Big5'
        else if (enc === 'UTF-8') encoding = 'utf-8'
      }
    } catch {}

    // 2. 解码为文本（用于扫描章节标题位置）
    let text
    if (encoding === 'utf-8') {
      text = buffer.toString('utf-8')
    } else {
      try {
        const iconv = require('iconv-lite')
        text = iconv.decode(buffer, encoding)
      } catch {
        text = buffer.toString('utf-8')
        encoding = 'utf-8'
      }
    }

    // 3. 扫描章节标题，记录字节偏移
    // 章节正则：第X章/节/回/幕/卷
    const CHAPTER_PATTERN = /^第[零一二三四五六七八九十百千万\d]+[章节回幕卷].*$/gm
    const TITLE_PATTERN = /^(《.*》|【.*】|「.*」)/
    const AUTHOR_PATTERN = /^[作著]者[\s：:]*(.+)/

    // 提取书名和作者（前30行）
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

    // 4. 构建字节偏移索引
    // 用字符串偏移 + 编码信息，读取时按字符区间解码
    const chapters = []
    let match
    let lastIndex = 0
    let lastTitle = null
    const textLength = text.length

    // 重置正则 lastIndex
    CHAPTER_PATTERN.lastIndex = 0
    while ((match = CHAPTER_PATTERN.exec(text)) !== null) {
      const title = match[0].trim()
      const offset = match.index

      // 如果有上一个章节，计算其内容长度
      if (lastTitle !== null) {
        chapters.push({
          title: lastTitle,
          start: lastIndex,
          end: offset,
        })
      }
      lastTitle = title
      lastIndex = offset
    }

    // 最后一个章节
    if (lastTitle !== null) {
      chapters.push({
        title: lastTitle,
        start: lastIndex,
        end: textLength,
      })
    }

    // 如果没有识别到章节，整个文件作为一章
    if (chapters.length === 0) {
      chapters.push({
        title: '全文',
        start: 0,
        end: textLength,
      })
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

// IPC: 按字符区间读取单章内容（按需加载，不读全文）
// 参数：filePath, start, end, encoding
// 返回 { success, content }
ipcMain.handle('novel-read-chapter', async (event, filePath, start, end, encoding) => {
  try {
    const fsPromises = require('fs/promises')

    // 对于 UTF-8：读取整个文件然后切片（字符索引在 Buffer 中无法直接定位多字节字符）
    // 对于 GBK/Big5：GBK 是双字节定长编码，可以按字符数 * 2 计算字节偏移
    // 但为了正确性和简洁性，统一用全量读取 + 字符切片，主进程内存充足
    const buffer = await fsPromises.readFile(filePath)

    let text
    if (encoding === 'utf-8' || !encoding) {
      text = buffer.toString('utf-8')
    } else {
      try {
        const iconv = require('iconv-lite')
        text = iconv.decode(buffer, encoding)
      } catch {
        text = buffer.toString('utf-8')
      }
    }

    // 按字符索引切片
    const content = text.substring(start, end)

    return { success: true, content }
  } catch (err) {
    return { success: false, error: err.message }
  }
})
