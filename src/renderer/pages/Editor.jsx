import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { marked } from 'marked'
import TurndownService from 'turndown'
import useNoteStore from '../store/noteStore'

// 配置 marked
marked.setOptions({
  breaks: true,
  gfm: true,
})

// 配置 turndown（HTML → Markdown）
const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
})

const TOOLBAR_ITEMS = [
  { label: 'B', action: 'bold', style: { fontWeight: 700 } },
  { label: 'I', action: 'italic', style: { fontStyle: 'italic' } },
  { label: 'H2', action: 'heading' },
  { label: 'H3', action: 'heading3' },
  { label: 'UL', action: 'list' },
  { label: 'OL', action: 'orderedList' },
  { label: '</>', action: 'code', style: { fontFamily: 'monospace', fontSize: 12 } },
  { label: '>', action: 'quote', style: { fontWeight: 700 } },
  { label: '---', action: 'hr' },
  { label: 'Link', action: 'link' },
  { label: 'Img', action: 'image' },
  { label: 'Table', action: 'table' },
]

export default function Editor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { notes, getNoteById, addNote, updateNote, toggleStar, favorites, getOutboundLinks, getBacklinks } = useNoteStore()

  const note = id ? getNoteById(id) : null
  const [title, setTitle] = useState(note?.title || '')
  const [content, setContent] = useState(note?.content || '')
  const [tags, setTags] = useState(note?.tags || [])
  const [category, setCategory] = useState(note?.category || '未分类')
  const [tagInput, setTagInput] = useState('')
  const [saved, setSaved] = useState(true)
  const [viewMode, setViewMode] = useState('split') // 'edit' | 'preview' | 'split'
  const previewRef = useRef(null)
  const initializedRef = useRef(false)
  const skipPreviewSyncRef = useRef(false)

  // 新笔记立即创建，避免首次保存时 navigate 导致光标重置
  useEffect(() => {
    if (!id && !initializedRef.current) {
      initializedRef.current = true
      const newNote = addNote({ title: '', content: '', tags: [], category: '未分类' })
      navigate(`/editor/${newNote.id}`, { replace: true })
    }
    // 有 id 但笔记不存在，显示空白编辑器
    if (id && !note) {
      setTitle('')
      setContent('')
      setTags([])
      setCategory('未分类')
    }
  }, [id])

  // 已有笔记时从 store 同步状态（避免 id 变化后不同步）
  useEffect(() => {
    if (id && note && !initializedRef.current) {
      setTitle(note.title)
      setContent(note.content)
      setTags(note.tags)
      setCategory(note.category)
      initializedRef.current = true
    }
  }, [id, note])

  // 同步 previewRef 的 innerHTML（从 Markdown → HTML）
  // 仅在源码编辑触发 content 变化时更新渲染区，渲染区自身编辑时不覆盖
  useEffect(() => {
    if (skipPreviewSyncRef.current) {
      skipPreviewSyncRef.current = false
      return
    }
    if (previewRef.current && viewMode !== 'edit') {
      // 先将 [[笔记名]] 转换为占位符，避免 marked 干扰，再替换为链接
      let processed = content || ''
      const wikiLinks = []
      processed = processed.replace(/\[\[([^\]]+)\]\]/g, (match, name) => {
        const idx = wikiLinks.length
        wikiLinks.push(name.trim())
        return `\u0000WIKILINK${idx}\u0000`
      })
      let html = marked.parse(processed) || ''
      // 替换占位符为可点击的 wiki 链接
      wikiLinks.forEach((name, idx) => {
        const targetNote = useNoteStore.getState().findNoteByTitle(name)
        const exists = targetNote ? 'data-exists="1"' : 'data-exists="0"'
        const noteId = targetNote ? targetNote.id : ''
        html = html.split(`\u0000WIKILINK${idx}\u0000`).join(
          `<a class="wiki-link" data-wiki="1" data-note-id="${noteId}" data-note-name="${name.replace(/"/g, '&quot;')}" ${exists} href="javascript:void(0)">${name}</a>`
        )
      })
      if (previewRef.current.innerHTML !== html) {
        previewRef.current.innerHTML = html
        // 图片懒加载：渲染后给所有 img 添加 loading="lazy"
        previewRef.current.querySelectorAll('img').forEach(img => {
          if (!img.loading) img.loading = 'lazy'
        })
      }
    }
  }, [content, viewMode])

  const handleSave = useCallback(() => {
    if (!id) return
    updateNote(id, { title: title || '无标题笔记', content, tags, category })
    setSaved(true)
  }, [id, title, content, tags, category])

  // 自动保存（防抖）——仅在有 id 时触发
  useEffect(() => {
    if (!id) return
    setSaved(false)
    const timer = setTimeout(handleSave, 1500)
    return () => clearTimeout(timer)
  }, [title, content, tags, category])

  // 从渲染模式切走时，把 contentEditable 的 HTML 转回 Markdown
  const syncFromPreview = useCallback(() => {
    if (!previewRef.current) return
    const html = previewRef.current.innerHTML
    try {
      const md = turndown.turndown(html)
      if (md !== content) {
        skipPreviewSyncRef.current = true
        setContent(md)
        setSaved(false)
      }
    } catch (e) {
      console.warn('turndown sync failed:', e)
    }
  }, [content])

  // 切换视图模式
  const handleViewModeChange = useCallback((mode) => {
    if (viewMode !== 'edit' && (mode === 'edit' || mode === 'split')) {
      // 从渲染区切走，同步内容
      syncFromPreview()
    }
    setViewMode(mode)
  }, [viewMode, syncFromPreview])

  const handleToolbar = (action) => {
    if (viewMode === 'preview') {
      // 渲染模式下，工具栏操作先切回编辑模式
      handleViewModeChange('edit')
      // 等切完再做工具栏操作（通过 setTimeout 让状态先更新）
      setTimeout(() => handleToolbar(action), 0)
      return
    }
    const textarea = document.getElementById('editor-content')
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = content.substring(start, end)
    let newContent = content

    switch (action) {
      case 'bold':
        newContent = content.substring(0, start) + `**${selected || '粗体文本'}**` + content.substring(end)
        break
      case 'italic':
        newContent = content.substring(0, start) + `*${selected || '斜体文本'}*` + content.substring(end)
        break
      case 'heading':
        newContent = content.substring(0, start) + `\n## ${selected || '标题'}\n` + content.substring(end)
        break
      case 'heading3':
        newContent = content.substring(0, start) + `\n### ${selected || '子标题'}\n` + content.substring(end)
        break
      case 'list':
        newContent = content.substring(0, start) + `\n- ${selected || '列表项'}\n` + content.substring(end)
        break
      case 'orderedList':
        newContent = content.substring(0, start) + `\n1. ${selected || '列表项'}\n` + content.substring(end)
        break
      case 'code':
        newContent = content.substring(0, start) + `\n\`\`\`\n${selected || '代码'}\n\`\`\`\n` + content.substring(end)
        break
      case 'quote':
        newContent = content.substring(0, start) + `\n> ${selected || '引用文本'}\n` + content.substring(end)
        break
      case 'hr':
        newContent = content.substring(0, start) + `\n---\n` + content.substring(end)
        break
      case 'link':
        newContent = content.substring(0, start) + `[${selected || '链接文本'}](url)` + content.substring(end)
        break
      case 'image':
        newContent = content.substring(0, start) + `![${selected || '图片描述'}](url)` + content.substring(end)
        break
      case 'table':
        newContent = content.substring(0, start) + `\n| 列1 | 列2 | 列3 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |\n` + content.substring(end)
        break
    }
    setContent(newContent)
    setSaved(false)
  }

  const addTag = () => {
    const t = tagInput.trim()
    if (t && !tags.includes(t)) {
      setTags([...tags, t])
      setTagInput('')
    }
  }

  // 快捷键处理
  const handleKeyDown = useCallback((e) => {
    const textarea = e.target
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = content.substring(start, end)
    const lineStart = content.lastIndexOf('\n', start - 1) + 1

    // Tab 缩进
    if (e.key === 'Tab') {
      e.preventDefault()
      const newContent = content.substring(0, start) + '  ' + content.substring(start)
      setContent(newContent)
      setSaved(false)
      // 恢复光标位置
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = start + 2
      })
      return
    }

    // Shift+Tab 反缩进
    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault()
      const line = content.substring(lineStart, start)
      if (line.startsWith('  ')) {
        const newContent = content.substring(0, lineStart) + content.substring(lineStart + 2)
        setContent(newContent)
        setSaved(false)
        requestAnimationFrame(() => {
          textarea.selectionStart = textarea.selectionEnd = Math.max(lineStart, start - 2)
        })
      }
      return
    }

    // 需要组合键的快捷操作
    if (!e.ctrlKey && !e.metaKey) return

    let newContent = content
    let cursorOffset = 0

    switch (e.key) {
      case 'b': // Ctrl+B 加粗
        e.preventDefault()
        if (selected) {
          // 选中内容：检查是否已有 ** 包裹
          if (content.substring(start - 2, start) === '**' && content.substring(end, end + 2) === '**') {
            newContent = content.substring(0, start - 2) + selected + content.substring(end + 2)
            cursorOffset = -2
          } else {
            newContent = content.substring(0, start) + `**${selected}**` + content.substring(end)
            cursorOffset = 2
          }
        } else {
          newContent = content.substring(0, start) + '****' + content.substring(start)
          cursorOffset = -2
        }
        break

      case 'i': // Ctrl+I 斜体
        e.preventDefault()
        if (selected) {
          if (content.substring(start - 1, start) === '*' && content.substring(end, end + 1) === '*') {
            newContent = content.substring(0, start - 1) + selected + content.substring(end + 1)
            cursorOffset = -1
          } else {
            newContent = content.substring(0, start) + `*${selected}*` + content.substring(end)
            cursorOffset = 1
          }
        } else {
          newContent = content.substring(0, start) + '**' + content.substring(start)
          cursorOffset = -1
        }
        break

      case 'k': // Ctrl+K 链接
        e.preventDefault()
        if (selected) {
          newContent = content.substring(0, start) + `[${selected}](url)` + content.substring(end)
          cursorOffset = selected.length + 6
        } else {
          newContent = content.substring(0, start) + '[链接文本](url)' + content.substring(start)
          cursorOffset = 5
        }
        break

      case 'd': // Ctrl+D 删除当前行
        e.preventDefault()
        const lineEnd = content.indexOf('\n', start)
        const actualEnd = lineEnd === -1 ? content.length : lineEnd
        newContent = content.substring(0, lineStart) + content.substring(actualEnd + (lineEnd === -1 ? 0 : 1))
        cursorOffset = 0
        break

      case 'e': // Ctrl+E 切换渲染模式
        e.preventDefault()
        handleViewModeChange(viewMode === 'preview' ? 'edit' : 'preview')
        return

      case 'g': // Ctrl+G 代码块
        e.preventDefault()
        if (selected) {
          newContent = content.substring(0, start) + `\n\`\`\`\n${selected}\n\`\`\`\n` + content.substring(end)
          cursorOffset = 5
        } else {
          newContent = content.substring(0, start) + '\n```\n代码\n```\n' + content.substring(start)
          cursorOffset = -3
        }
        break

      case 'h': // Ctrl+H 标题
        e.preventDefault()
        {
          const currentLine = content.substring(lineStart, content.indexOf('\n', start) === -1 ? content.length : content.indexOf('\n', start))
          const headingMatch = currentLine.match(/^(#{1,6})\s/)
          if (headingMatch) {
            // 已有标题，增加一级
            const level = Math.min(headingMatch[1].length + 1, 6)
            newContent = content.substring(0, lineStart) + '#'.repeat(level) + ' ' + currentLine.replace(/^#{1,6}\s/, '') + content.substring(content.indexOf('\n', start) === -1 ? content.length : content.indexOf('\n', start))
          } else {
            newContent = content.substring(0, lineStart) + '## ' + currentLine + content.substring(content.indexOf('\n', start) === -1 ? content.length : content.indexOf('\n', start))
          }
          cursorOffset = 0
        }
        break

      case 'q': // Ctrl+Q 引用
        e.preventDefault()
        if (selected) {
          newContent = content.substring(0, start) + `> ${selected}` + content.substring(end)
          cursorOffset = 2
        } else {
          const qLineEnd = content.indexOf('\n', start)
          const qActualEnd = qLineEnd === -1 ? content.length : qLineEnd
          const qLine = content.substring(lineStart, qActualEnd)
          if (qLine.startsWith('> ')) {
            newContent = content.substring(0, lineStart) + qLine.substring(2) + content.substring(qActualEnd)
          } else {
            newContent = content.substring(0, lineStart) + '> ' + qLine + content.substring(qActualEnd)
          }
          cursorOffset = 0
        }
        break

      case 'u': // Ctrl+U 有序列表
        e.preventDefault()
        if (selected) {
          newContent = content.substring(0, start) + `1. ${selected}` + content.substring(end)
          cursorOffset = 3
        } else {
          newContent = content.substring(0, start) + '- ' + content.substring(start)
          cursorOffset = -1
        }
        break

      case 'Shift': // Ctrl+Shift+K 删除到行尾
        // 不处理，避免冲突
        break

      default:
        return
    }

    if (newContent !== content) {
      setContent(newContent)
      setSaved(false)
      const newPos = cursorOffset >= 0 ? end + cursorOffset : start + cursorOffset
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = Math.max(0, Math.min(newPos, newContent.length))
      })
    }
  }, [content, viewMode, handleViewModeChange])

  // 渲染模式下编辑时同步到 Markdown（防抖）
  const previewInputTimer = useRef(null)
  const handlePreviewInput = useCallback(() => {
    if (previewInputTimer.current) clearTimeout(previewInputTimer.current)
    previewInputTimer.current = setTimeout(() => {
      syncFromPreview()
    }, 800)
  }, [syncFromPreview])

  // ===== 图片粘贴支持 =====
  const handlePaste = useCallback(async (e) => {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault()
        const file = item.getAsFile()
        if (!file) continue
        const reader = new FileReader()
        reader.onload = async () => {
          const base64 = reader.result.split(',')[1]
          const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/gif' ? 'gif' : file.type === 'image/webp' ? 'webp' : 'png'
          // 尝试保存到文件系统（带压缩）
          if (window.electronAPI?.image) {
            try {
              const result = await window.electronAPI.image.saveCompressed(base64, ext, { maxWidth: 1920, quality: 0.85 })
              if (result.success) {
                const imgMarkdown = `\n![${file.name || '图片'}](nexus-images://${result.filename})\n`
                insertAtCursor(imgMarkdown)
                return
              }
            } catch {}
            // fallback: 无压缩保存
            try {
              const result = await window.electronAPI.image.save(base64, ext)
              if (result.success) {
                const imgMarkdown = `\n![${file.name || '图片'}](nexus-images://${result.filename})\n`
                insertAtCursor(imgMarkdown)
                return
              }
            } catch {}
          }
          // fallback: 内嵌 base64
          const imgMarkdown = `\n![${file.name || '图片'}](${reader.result})\n`
          insertAtCursor(imgMarkdown)
        }
        reader.readAsDataURL(file)
        return
      }
    }
  }, [])

  // 在光标位置插入文本（源码模式下）
  const insertAtCursor = useCallback((text) => {
    const textarea = document.getElementById('editor-content')
    if (!textarea) {
      // 如果找不到 textarea（渲染模式），直接追加
      setContent(prev => prev + text)
      setSaved(false)
      return
    }
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const newContent = content.substring(0, start) + text + content.substring(end)
    setContent(newContent)
    setSaved(false)
    requestAnimationFrame(() => {
      textarea.focus()
      const pos = start + text.length
      textarea.selectionStart = textarea.selectionEnd = pos
    })
  }, [content])

  // ===== 字数统计 / 阅读时间 =====
  const wordStats = useMemo(() => {
    const text = content.replace(/[#*`>\-\[\]!\(\)|]/g, '').trim()
    const chars = text.replace(/\s/g, '').length
    const words = text.split(/\s+/).filter(Boolean).length
    const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length
    const minutes = Math.max(1, Math.ceil((words + cjk) / 300))
    return { chars, words, cjk, minutes }
  }, [content])

  // ===== 导出功能 =====
  const handleExport = useCallback(async (format) => {
    const noteTitle = title || '无标题笔记'
    if (format === 'html') {
      const htmlContent = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>${noteTitle}</title>
<style>
body { font-family: -apple-system, 'Segoe UI', sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; line-height: 1.8; color: #333; }
h1 { border-bottom: 2px solid #eee; padding-bottom: 8px; }
h2 { border-bottom: 1px solid #eee; padding-bottom: 6px; }
code { background: #f4f4f4; padding: 2px 6px; border-radius: 3px; font-size: 0.9em; }
pre { background: #f4f4f4; padding: 16px; border-radius: 8px; overflow-x: auto; }
pre code { background: transparent; padding: 0; }
blockquote { border-left: 4px solid #ddd; padding-left: 16px; color: #666; margin: 12px 0; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #ddd; padding: 8px 12px; }
th { background: #f8f8f8; }
img { max-width: 100%; }
</style>
</head>
<body>
<h1>${noteTitle}</h1>
${marked.parse(content || '')}
</body>
</html>`
      if (window.electronAPI?.exportFile) {
        const result = await window.electronAPI.exportFile(`${noteTitle}.html`, htmlContent)
        if (result.success) alert('导出成功：' + result.path)
      }
    } else if (format === 'md') {
      if (window.electronAPI?.exportFile) {
        const result = await window.electronAPI.exportFile(`${noteTitle}.md`, `# ${noteTitle}\n\n${content}`)
        if (result.success) alert('导出成功：' + result.path)
      }
    }
  }, [title, content])

  // ===== 笔记模板 =====
  const NOTE_TEMPLATES = [
    {
      name: '会议纪要',
      content: `# 会议纪要\n\n## 基本信息\n- **日期**：${new Date().toLocaleDateString('zh-CN')}\n- **参与者**：\n- **地点**：\n\n## 议题\n1. \n2. \n3. \n\n## 讨论内容\n\n### 议题一\n- \n\n### 议题二\n- \n\n## 决议\n1. \n2. \n\n## 待办事项\n- [ ] \n- [ ] \n- [ ] \n\n## 下次会议\n- **时间**：\n- **议题**：`,
    },
    {
      name: '读书笔记',
      content: `# 读书笔记\n\n## 书籍信息\n- **书名**：\n- **作者**：\n- **出版年份**：\n- **分类**：\n\n## 摘要\n\n> \n\n## 核心观点\n\n1. \n2. \n3. \n\n## 精彩摘录\n\n> \n\n> \n\n## 个人感悟\n\n\n## 行动计划\n\n- [ ] \n- [ ] \n\n## 推荐指数\n**/5`,
    },
    {
      name: '技术文档',
      content: `# 技术文档\n\n## 概述\n\n简要描述本文档的内容和目的。\n\n## 背景与问题\n\n### 问题描述\n\n### 现有方案\n\n## 解决方案\n\n### 方案概述\n\n### 技术细节\n\n\`\`\`\n// 代码示例\n\`\`\`\n\n### 流程图\n\n1. Step 1\n2. Step 2\n3. Step 3\n\n## 实现步骤\n\n### Step 1: \n\n### Step 2: \n\n## 测试\n\n- [ ] 单元测试\n- [ ] 集成测试\n\n## 参考资料\n\n- [文档1](url)\n- [文档2](url)\n\n## 附录`,
    },
    {
      name: '项目周报',
      content: `# 项目周报\n\n## 基本信息\n- **周期**：${new Date().toLocaleDateString('zh-CN')} ~ ${new Date(Date.now() + 6 * 86400000).toLocaleDateString('zh-CN')}\n- **项目**：\n- **汇报人**：\n\n## 本周完成\n\n| 任务 | 状态 | 备注 |\n| --- | --- | --- |\n|  | 完成 |  |\n|  | 进行中 |  |\n|  | 待开始 |  |\n\n## 遇到的问题\n\n1. \n\n## 解决方案\n\n\n## 下周计划\n\n| 任务 | 优先级 | 预计完成 |\n| --- | --- | --- |\n|  | P0 |  |\n|  | P1 |  |\n\n## 风险与需要支持\n\n\n## 数据指标\n\n`,
    },
    {
      name: '学习笔记',
      content: `# 学习笔记\n\n## 学习主题\n\n## 知识框架\n\n### 1. 基础概念\n\n### 2. 核心原理\n\n### 3. 实际应用\n\n## 重要知识点\n\n### 概念一\n\n**定义**：\n\n**示例**：\n\`\`\`\n\`\`\`\n\n### 概念二\n\n**定义**：\n\n## 关键公式/代码\n\n\n## 个人理解\n\n## 常见误区\n\n1. \n2. \n\n## 练习与实战\n\n- [ ] \n- [ ] \n\n## 延伸阅读\n\n- \n- \n\n## 总结\n\n`,
    },
  ]

  const [showTemplates, setShowTemplates] = useState(false)
  const applyTemplate = useCallback((tpl) => {
    setContent(tpl.content)
    if (!title) setTitle(tpl.name)
    setShowTemplates(false)
    setSaved(false)
  }, [title])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      {/* 编辑器工具栏 */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '8px 20px',
        borderBottom: '1px solid var(--border)',
        background: 'var(--card)',
        gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {TOOLBAR_ITEMS.map(item => (
            <button
              key={item.action}
              className="btn"
              style={{ padding: '6px 12px', fontSize: 13, ...item.style }}
              onClick={() => handleToolbar(item.action)}
            >
              {item.label}
            </button>
          ))}
          <div style={{ width: 1, height: 24, background: 'var(--border)', margin: '0 4px' }} />
          {/* 标签 */}
          {tags.map(tag => (
            <span key={tag} className="tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {tag}
              <span style={{ cursor: 'pointer', opacity: 0.6 }} onClick={() => setTags(tags.filter(t => t !== tag))}>x</span>
            </span>
          ))}
          <input
            className="input"
            placeholder="添加标签..."
            value={tagInput}
            onChange={e => setTagInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addTag())}
            style={{ maxWidth: 120, padding: '4px 10px', fontSize: 12 }}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {/* 视图切换 */}
          <div style={{ display: 'flex', gap: 2 }}>
            {[
              { mode: 'edit', label: '源码', icon: (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>) },
              { mode: 'split', label: '分栏', icon: (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/></svg>) },
              { mode: 'preview', label: '渲染', icon: (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>) },
            ].map(v => (
              <button
                key={v.mode}
                className="btn"
                title={v.label}
                style={{
                  padding: '6px 10px',
                  background: viewMode === v.mode ? 'var(--primary)' : 'var(--card)',
                  color: viewMode === v.mode ? 'var(--primary-fg)' : 'var(--muted-fg)',
                  borderColor: viewMode === v.mode ? 'var(--primary)' : 'var(--border)',
                }}
                onClick={() => handleViewModeChange(v.mode)}
              >
                {v.icon}
              </button>
            ))}
          </div>
          <div style={{ width: 1, height: 24, background: 'var(--border)' }} />
          <button
            onClick={() => id && toggleStar(id)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: id && favorites.includes(id) ? 'var(--primary)' : 'var(--muted-fg)' }}
            title={id && favorites.includes(id) ? '取消收藏' : '收藏'}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill={id && favorites.includes(id) ? 'var(--primary)' : 'none'} stroke="currentColor" strokeWidth="2">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
            </svg>
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{
              width: 8, height: 8, borderRadius: '50%',
              background: saved ? '#22c55e' : '#f59e0b',
              boxShadow: `0 0 6px ${saved ? '#22c55e' : '#f59e0b'}`,
            }} />
            <span style={{ fontSize: 13, color: 'var(--muted-fg)' }}>{saved ? '已保存' : '保存中...'}</span>
          </div>
          <select
            className="input"
            value={category}
            onChange={e => setCategory(e.target.value)}
            style={{ maxWidth: 140, padding: '4px 10px', fontSize: 12, cursor: 'pointer' }}
          >
            {['未分类', '量子物理', '人工智能', '前端开发', '生活随笔'].map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {/* 编辑器主体 */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* 源码编辑区 */}
        {(viewMode === 'edit' || viewMode === 'split') && (
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            borderRight: viewMode === 'split' ? '1px solid var(--border)' : 'none',
          }}>
            <input
              className="input"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="笔记标题..."
              style={{
                border: 'none', borderBottom: '1px solid var(--border)',
                borderRadius: 0, fontSize: 22, fontWeight: 600, padding: '20px 24px',
                background: 'transparent', fontFamily: "'Rajdhani', sans-serif",
              }}
            />
            <textarea
              id="editor-content"
              value={content}
              onChange={e => setContent(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder="Markdown 源码... (支持直接粘贴图片)"
              style={{
                flex: 1,
                padding: 24,
                border: 'none',
                background: 'transparent',
                color: 'var(--fg)',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 14,
                lineHeight: 1.8,
                resize: 'none',
                outline: 'none',
                tabSize: 2,
              }}
            />
          </div>
        )}

        {/* 渲染区（可编辑 contentEditable） */}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div style={{
            flex: 1,
            overflow: 'auto',
            display: 'flex',
            flexDirection: 'column',
          }}>
            {viewMode === 'preview' && (
              <input
                className="input"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="笔记标题..."
                style={{
                  border: 'none', borderBottom: '1px solid var(--border)',
                  borderRadius: 0, fontSize: 22, fontWeight: 600, padding: '20px 32px',
                  background: 'transparent', fontFamily: "'Rajdhani', sans-serif",
                }}
              />
            )}
            <div
              ref={previewRef}
              className="md-preview md-editable"
              contentEditable
              suppressContentEditableWarning
              onInput={handlePreviewInput}
              onClick={(e) => {
                const wikiEl = e.target.closest('[data-wiki="1"]')
                if (wikiEl) {
                  e.preventDefault()
                  const noteId = wikiEl.getAttribute('data-note-id')
                  if (noteId) {
                    navigate(`/editor/${noteId}`)
                  } else {
                    // 笔记不存在：创建新笔记并跳转
                    const name = wikiEl.getAttribute('data-note-name')
                    const newNote = addNote({ title: name, content: '', category: '未分类' })
                    navigate(`/editor/${newNote.id}`)
                  }
                }
              }}
              style={{
                flex: 1,
                padding: viewMode === 'preview' ? '24px 32px' : 24,
                outline: 'none',
                minHeight: 200,
              }}
            />
          </div>
        )}

        {/* AI 助手侧边栏 */}
        <div style={{ width: 260, padding: 20, display: 'flex', flexDirection: 'column', gap: 20, overflow: 'auto', borderLeft: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{
              width: 8, height: 8, borderRadius: '50%', background: 'var(--primary)',
              animation: 'pulse 2s infinite',
            }} />
            <h3 className="heading" style={{ fontSize: 14, color: 'var(--primary)' }}>AI 助手</h3>
          </div>

          {/* AI 建议 */}
          {[
            { title: '扩展当前段落', desc: '为选中内容生成续写和建议' },
            { title: '生成摘要', desc: '自动生成本篇笔记的摘要' },
            { title: '关联推荐', desc: '基于内容推荐相关笔记' },
          ].map((s, i) => (
            <div key={i} className="glass-panel" style={{ padding: 14, cursor: 'pointer' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--fg)', marginBottom: 4 }}>{s.title}</div>
              <div style={{ fontSize: 12, color: 'var(--muted-fg)' }}>{s.desc}</div>
            </div>
          ))}

          {/* 大纲 */}
          <div>
            <h4 className="heading" style={{ fontSize: 13, marginBottom: 12, color: 'var(--fg)' }}>大纲</h4>
            <OutlineView content={content} />
          </div>

          {/* 相关笔记 */}
          <div>
            <h4 className="heading" style={{ fontSize: 13, marginBottom: 12, color: 'var(--fg)' }}>相关笔记</h4>
            {notes
              .filter(n => n.id !== id)
              .filter(n => n.tags.some(t => tags.includes(t)))
              .slice(0, 4)
              .map(n => (
                <div
                  key={n.id}
                  style={{
                    padding: '8px 12px',
                    borderBottom: '1px solid var(--border)',
                    cursor: 'pointer',
                    fontSize: 13,
                    color: 'var(--primary)',
                    transition: 'color 0.2s',
                  }}
                  onClick={() => navigate(`/editor/${n.id}`)}
                  onMouseEnter={e => e.target.style.color = '#33f5ff'}
                  onMouseLeave={e => e.target.style.color = 'var(--primary)'}
                >
                  {n.title}
                </div>
              ))
            }
          </div>

          {/* 双向链接 - 出链 */}
          {id && (() => {
            const outLinks = getOutboundLinks(id)
            return (
              <div>
                <h4 className="heading" style={{ fontSize: 13, marginBottom: 12, color: 'var(--fg)' }}>
                  链接引用 <span className="mono" style={{ color: 'var(--muted-fg)', fontSize: 11 }}>({outLinks.length})</span>
                </h4>
                {outLinks.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--muted-fg)', padding: '8px 0' }}>
                    输入 <code style={{ color: 'var(--primary)' }}>[[笔记名]]</code> 创建链接
                  </div>
                ) : outLinks.map(name => {
                  const target = useNoteStore.getState().findNoteByTitle(name)
                  return (
                    <div
                      key={name}
                      style={{
                        padding: '8px 12px',
                        borderBottom: '1px solid var(--border)',
                        cursor: target ? 'pointer' : 'default',
                        fontSize: 13,
                        color: target ? 'var(--primary)' : 'var(--muted-fg)',
                        transition: 'color 0.2s',
                        display: 'flex', alignItems: 'center', gap: 6,
                      }}
                      onClick={() => {
                        if (target) {
                          navigate(`/editor/${target.id}`)
                        } else {
                          const newNote = addNote({ title: name, content: '', category: '未分类' })
                          navigate(`/editor/${newNote.id}`)
                        }
                      }}
                      onMouseEnter={e => e.target.style.opacity = '0.8'}
                      onMouseLeave={e => e.target.style.opacity = '1'}
                    >
                      {target ? '🔗' : '➕'} {name}
                    </div>
                  )
                })}
              </div>
            )
          })()}

          {/* 双向链接 - 反向引用 */}
          {id && note && (() => {
            const backlinks = getBacklinks(note.title)
            return (
              <div>
                <h4 className="heading" style={{ fontSize: 13, marginBottom: 12, color: 'var(--fg)' }}>
                  反向引用 <span className="mono" style={{ color: 'var(--muted-fg)', fontSize: 11 }}>({backlinks.length})</span>
                </h4>
                {backlinks.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--muted-fg)', padding: '8px 0' }}>暂无其他笔记引用本篇</div>
                ) : backlinks.map(n => (
                  <div
                    key={n.id}
                    style={{
                      padding: '8px 12px',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                      fontSize: 13,
                      color: 'var(--primary)',
                      transition: 'color 0.2s',
                    }}
                    onClick={() => navigate(`/editor/${n.id}`)}
                    onMouseEnter={e => e.target.style.color = '#33f5ff'}
                    onMouseLeave={e => e.target.style.color = 'var(--primary)'}
                  >
                    ← {n.title}
                  </div>
                ))}
              </div>
            )
          })()}
        </div>
      </div>

      {/* 底部状态栏 */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '4px 20px',
        borderTop: '1px solid var(--border)',
        background: 'var(--card)',
        fontSize: 12,
        color: 'var(--muted-fg)',
        gap: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span className="mono">{wordStats.chars} 字符</span>
          <span className="mono">{wordStats.words} 词</span>
          <span className="mono">{wordStats.cjk} 汉字</span>
          <span className="mono">约 {wordStats.minutes} 分钟阅读</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* 模板按钮 */}
          <div style={{ position: 'relative' }}>
            <button className="btn" style={{ padding: '3px 10px', fontSize: 12 }} onClick={() => setShowTemplates(!showTemplates)}>
              模板
            </button>
            {showTemplates && (
              <div style={{
                position: 'absolute', bottom: '100%', right: 0, marginBottom: 4,
                background: 'var(--card)', border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)', padding: 4, minWidth: 140,
                boxShadow: '0 8px 24px rgba(0,0,0,0.3)', zIndex: 100,
              }}>
                {NOTE_TEMPLATES.map((tpl, i) => (
                  <button key={i}
                    style={{
                      display: 'block', width: '100%', padding: '8px 12px',
                      background: 'transparent', border: 'none', color: 'var(--fg)',
                      textAlign: 'left', fontSize: 13, cursor: 'pointer',
                      borderRadius: 'var(--radius-sm)',
                      fontFamily: "'Rajdhani', sans-serif",
                    }}
                    onClick={() => applyTemplate(tpl)}
                    onMouseEnter={e => e.target.style.background = 'var(--muted)'}
                    onMouseLeave={e => e.target.style.background = 'transparent'}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {/* 导出按钮 */}
          <button className="btn" style={{ padding: '3px 10px', fontSize: 12 }} onClick={() => handleExport('html')}>
            导出 HTML
          </button>
          <button className="btn" style={{ padding: '3px 10px', fontSize: 12 }} onClick={() => handleExport('md')}>
            导出 MD
          </button>
        </div>
      </div>
    </div>
  )
}

function OutlineView({ content }) {
  const lines = content.split('\n')
  const headings = lines
    .filter(l => /^#{1,3}\s/.test(l))
    .map(l => ({
      level: l.match(/^(#{1,3})/)[1].length,
      text: l.replace(/^#{1,3}\s/, ''),
    }))

  if (headings.length === 0) {
    return <div style={{ fontSize: 13, color: 'var(--muted-fg)', padding: '8px 0' }}>暂无大纲</div>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {headings.map((h, i) => (
        <div
          key={i}
          style={{
            paddingLeft: (h.level - 1) * 16,
            fontSize: h.level === 1 ? 14 : 13,
            color: h.level === 1 ? 'var(--fg)' : 'var(--muted-fg)',
            padding: '4px 8px',
            borderRadius: 'var(--radius-sm)',
            background: h.level === 1 ? 'var(--muted)' : 'transparent',
          }}
        >
          {h.text}
        </div>
      ))}
    </div>
  )
}
