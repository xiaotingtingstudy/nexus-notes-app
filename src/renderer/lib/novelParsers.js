/**
 * 小说解析器集合
 * 从 Vue 小说阅读器项目移植，适配 React + Electron 渲染进程环境
 *
 * 包含：TXT / EPUB / MOBI 三种格式的解析
 * 所有函数返回统一格式: { title, author, chapters: [{ title, content }] }
 */

// ===== TXT 解析器 =====

const CHAPTER_PATTERN = /^第[零一二三四五六七八九十百千万\d]+[章节回幕卷]/
const TITLE_PATTERN = /^(《.*》|【.*】|「.*」)/
const AUTHOR_PATTERN = /^[作著]者[\s：:]*(.+)/

/**
 * 解析 TXT 格式小说
 * @param {string} content - 文件文本内容
 * @returns {Promise<{ title: string, author: string, chapters: Array<{ title: string, content: string }> }>}
 */
export async function parseTxt(content) {
  if (!content || typeof content !== 'string') {
    return { title: '未知书名', author: '未知作者', chapters: [] }
  }

  const lines = content.split(/\r?\n/)

  // 从前30行提取书名和作者
  let title = '未知书名'
  let author = '未知作者'

  const previewLines = lines.slice(0, 30)
  for (const line of previewLines) {
    const trimmed = line.trim()
    if (!trimmed) continue

    if (title === '未知书名') {
      const titleMatch = trimmed.match(TITLE_PATTERN)
      if (titleMatch) {
        title = titleMatch[1].replace(/[《》【】「」]/g, '')
        continue
      }
    }

    if (author === '未知作者') {
      const authorMatch = trimmed.match(AUTHOR_PATTERN)
      if (authorMatch) {
        author = authorMatch[1].trim()
        continue
      }
    }

    if (title !== '未知书名' && author !== '未知作者') break
  }

  // 按章节模式分割
  const chapters = []
  let currentChapter = null

  for (const line of lines) {
    const trimmed = line.trim()

    if (CHAPTER_PATTERN.test(trimmed)) {
      // 遇到新章节标题，保存上一个章节
      if (currentChapter) {
        const text = currentChapter.content.trim()
        if (text.length > 0) {
          currentChapter.content = text
          chapters.push(currentChapter)
        }
      }
      currentChapter = { title: trimmed, content: '' }
    } else if (currentChapter) {
      if (trimmed) {
        currentChapter.content += trimmed + '\n'
      } else {
        currentChapter.content += '\n'
      }
    }
  }

  // 保存最后一个章节
  if (currentChapter) {
    const text = currentChapter.content.trim()
    if (text.length > 0) {
      currentChapter.content = text
      chapters.push(currentChapter)
    }
  }

  // 如果没有识别到任何章节，将全文作为唯一章节
  if (chapters.length === 0) {
    const fullText = content.trim()
    if (fullText.length > 0) {
      chapters.push({ title: '全文', content: fullText })
    }
  }

  return { title, author, chapters }
}

// ===== EPUB 解析器 =====

/**
 * 解析 EPUB 格式小说
 * 依赖 epubjs 库: npm install epubjs
 * 通过 file:// 协议加载本地 EPUB 文件
 * @param {string} filePath - 本地文件的绝对路径
 * @returns {Promise<{ title: string, author: string, chapters: Array<{ title: string, content: string }> }>}
 */
export async function parseEpub(filePath) {
  // 动态导入 epubjs，避免未安装时影响其他解析器
  const EpubModule = await import('epubjs')
  const Epub = EpubModule.default || EpubModule

  const book = Epub('file://' + filePath)

  // 加载元数据
  const metadata = await book.loaded.metadata

  const title = metadata.title || '未知书名'
  const author = metadata.creator || metadata.author || '未知作者'

  // 遍历 spine 获取章节内容
  const chapters = []
  const spine = await book.loaded.spine

  for (const item of spine.items) {
    try {
      const doc = await book.load(item.href)
      const section = doc.ownerDocument || doc

      // 提取纯文本，去除 HTML 标签
      const text = extractTextFromDocument(section)

      // 过滤掉长度小于10的空章节
      if (text.trim().length >= 10) {
        const chapterTitle = getSectionTitle(item, section) || `章节 ${chapters.length + 1}`
        chapters.push({
          title: chapterTitle,
          content: text.trim()
        })
      }
    } catch (err) {
      // 跳过无法加载的章节
      console.warn(`[EPUB] 无法加载章节 ${item.href}:`, err.message)
    }
  }

  // 如果 spine 解析失败或为空，尝试用 navigation 解析
  if (chapters.length === 0) {
    try {
      const navigation = await book.loaded.navigation
      if (navigation && navigation.toc) {
        for (const tocItem of navigation.toc) {
          try {
            const doc = await book.load(tocItem.href)
            const section = doc.ownerDocument || doc
            const text = extractTextFromDocument(section)

            if (text.trim().length >= 10) {
              chapters.push({
                title: tocItem.label?.trim() || `章节 ${chapters.length + 1}`,
                content: text.trim()
              })
            }
          } catch (err) {
            console.warn(`[EPUB] 无法加载 TOC 章节 ${tocItem.href}:`, err.message)
          }
        }
      }
    } catch (err) {
      console.warn('[EPUB] navigation 解析失败:', err.message)
    }
  }

  book.destroy()

  return { title, author, chapters }
}

/**
 * 从 DOM 文档中提取纯文本
 * @param {Document|HTMLElement} doc
 * @returns {string}
 */
function extractTextFromDocument(doc) {
  // 优先使用 body 或直接从文档获取文本
  const body = doc.body || doc.documentElement
  if (!body) return ''

  // 递归提取文本节点
  return extractTextNodes(body)
}

/**
 * 递归提取 DOM 节点中的文本内容
 * @param {Node} node
 * @returns {string}
 */
function extractTextNodes(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent || ''
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return ''

  // 跳过 script/style 等标签
  const tagName = node.tagName?.toLowerCase()
  if (tagName && ['script', 'style', 'link', 'meta'].includes(tagName)) {
    return ''
  }

  let text = ''
  // 块级元素后添加换行
  const blockTags = ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'li', 'tr', 'blockquote']
  const isBlock = tagName && blockTags.includes(tagName)

  for (const child of node.childNodes) {
    text += extractTextNodes(child)
  }

  if (isBlock && text) {
    text += '\n'
  }

  return text
}

/**
 * 获取章节标题
 * @param {Object} spineItem - spine 项
 * @param {Document} section - 章节文档
 * @returns {string}
 */
function getSectionTitle(spineItem, section) {
  // 优先取文档中的 h1~h3 标题
  const heading = section.querySelector('h1, h2, h3')
  if (heading && heading.textContent.trim()) {
    return heading.textContent.trim()
  }

  // 回退使用 spine item 的 id 或 href 作为标题标识
  if (spineItem.id) {
    return spineItem.id.replace(/[_-]/g, ' ')
  }

  return null
}

// ===== MOBI 解析器 =====

/**
 * 解析 MOBI 格式小说
 * 通过 Electron IPC 读取文件内容
 * @param {string} filePath - 本地文件的绝对路径
 * @returns {Promise<{ title: string, author: string, chapters: Array<{ title: string, content: string }> }>}
 */
export async function parseMobi(filePath) {
  // 通过 Electron IPC 读取文件
  let content
  try {
    const result = await window.electronAPI.novel.readFile(filePath)
    if (result && result.success) {
      // IPC 返回 { success: true, content: string }，兼容 data 字段
      content = result.content || result.data || ''
    }
  } catch (err) {
    console.error('[MOBI] 无法读取文件:', err)
    return { title: '未知书名', author: '未知作者', chapters: [] }
  }

  if (!content || typeof content !== 'string') {
    return { title: '未知书名', author: '未知作者', chapters: [] }
  }

  return parseMobiFromContent(content)
}

/**
 * 从文本内容解析 MOBI 格式（浏览器环境，已通过 File API 读取内容）
 * @param {string} content - 文件文本内容
 * @returns {{ title: string, author: string, chapters: Array<{ title: string, content: string }> }}
 */
export function parseMobiFromContent(content) {
  if (!content || typeof content !== 'string') {
    return { title: '未知书名', author: '未知作者', chapters: [] }
  }

  // 提取元数据
  const title = extractMobiMetadata(content, 'Title') || '未知书名'
  const author = extractMobiMetadata(content, 'Author') || '未知作者'

  // 清理控制字符和 HTML 标签
  const cleaned = cleanMobiContent(content)

  // 按章节模式分章
  const chapters = splitMobiChapters(cleaned)

  return { title, author, chapters }
}

/**
 * 从 MOBI 内容中提取指定元数据字段
 * @param {string} content
 * @param {string} field - 元数据字段名 (Title, Author 等)
 * @returns {string|null}
 */
function extractMobiMetadata(content, field) {
  // MOBI 元数据通常以 "Title: xxx" 格式存在
  const pattern = new RegExp(`${field}\\s*[:：]\\s*(.+)`, 'i')
  const match = content.match(pattern)
  return match ? match[1].trim() : null
}

/**
 * 清理 MOBI 内容中的控制字符和 HTML 标签
 * @param {string} content
 * @returns {string}
 */
function cleanMobiContent(content) {
  let cleaned = content

  // 移除 HTML 标签
  cleaned = cleaned.replace(/<[^>]+>/g, '')

  // 移除控制字符（保留换行和空格）
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')

  // 统一换行符
  cleaned = cleaned.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  // 合并连续空行为单个空行
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n')

  return cleaned.trim()
}

/**
 * 将 MOBI 内容按章节模式分章
 * @param {string} content
 * @returns {Array<{ title: string, content: string }>}
 */
function splitMobiChapters(content) {
  const lines = content.split(/\r?\n/)
  const chapters = []
  let currentChapter = null

  for (const line of lines) {
    const trimmed = line.trim()

    // 使用与 TXT 相同的章节匹配模式
    if (CHAPTER_PATTERN.test(trimmed)) {
      if (currentChapter) {
        const text = currentChapter.content.trim()
        if (text.length > 0) {
          currentChapter.content = text
          chapters.push(currentChapter)
        }
      }
      currentChapter = { title: trimmed, content: '' }
    } else if (currentChapter) {
      if (trimmed) {
        currentChapter.content += trimmed + '\n'
      } else {
        currentChapter.content += '\n'
      }
    }
  }

  // 保存最后一个章节
  if (currentChapter) {
    const text = currentChapter.content.trim()
    if (text.length > 0) {
      currentChapter.content = text
      chapters.push(currentChapter)
    }
  }

  // 如果没有识别到章节，将全文作为唯一章节
  if (chapters.length === 0) {
    const fullText = content.trim()
    if (fullText.length > 0) {
      chapters.push({ title: '全文', content: fullText })
    }
  }

  return chapters
}
