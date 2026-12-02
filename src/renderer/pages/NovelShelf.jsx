import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import useNovelStore from '../store/novelStore'
import { formatFileSize } from '../lib/novelUtils'
import {
  WEB_READER_PRESETS,
  normalizeWebReaderUrl,
  validateEntryName,
  createEntryId,
  loadWebReaderEntries,
  saveWebReaderEntries,
  loadLastWebReaderUrl,
  saveLastWebReaderUrl,
} from '../lib/webReaderEntries'

// ===== 格式标签颜色映射 =====
const FORMAT_STYLES = {
  TXT:  { bg: 'rgba(0, 240, 255, 0.12)', color: 'var(--primary)', border: 'rgba(0, 240, 255, 0.25)' },
  EPUB: { bg: 'rgba(130, 100, 255, 0.12)', color: '#b39dff', border: 'rgba(130, 100, 255, 0.25)' },
  MOBI: { bg: 'rgba(255, 180, 50, 0.12)', color: '#ffb84d', border: 'rgba(255, 180, 50, 0.25)' },
}

// ===== 书脊渐变色映射 =====
const SPINE_COLORS = {
  TXT:  'linear-gradient(160deg, var(--primary), var(--muted) 70%)',
  EPUB: 'linear-gradient(160deg, #8264ff, var(--muted) 70%)',
  MOBI: 'linear-gradient(160deg, #ffb84d, var(--muted) 70%)',
}

// ===== SVG 图标组件 =====
function SearchIcon() {
  return (
    <svg
      style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted-fg)', pointerEvents: 'none' }}
      width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  )
}

function UploadIcon({ size = 48 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  )
}

function TrashIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  )
}

function BookOpenIcon({ size = 40 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  )
}

function BookCoverIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.6">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  )
}

// ===== 相对时间格式化 =====
function formatTime(ts) {
  if (!ts) return '未读'
  const diff = Date.now() - new Date(ts).getTime()
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  return `${Math.floor(diff / 86400000)} 天前`
}

// ===== 主组件 =====
export default function NovelShelf() {
  const navigate = useNavigate()
  const { books, selectedBookId, addBook, removeBook, selectBook, isLoading, error } = useNovelStore()

  const [search, setSearch] = useState('')
  // 书架排序：最近阅读 / 导入时间 / 书名，非法值回落到最近阅读
  const [sortBy, setSortBy] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus-notes-shelf-sort')
      return ['recent', 'added', 'title'].includes(saved) ? saved : 'recent'
    } catch {
      return 'recent'
    }
  })
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState(null)
  const [dragOver, setDragOver] = useState(false)
  const [hoveredBookId, setHoveredBookId] = useState(null)
  const [webReaderPanelOpen, setWebReaderPanelOpen] = useState(false)
  // 记住上次使用的入口地址，充当可配置书签
  const [webReaderUrl, setWebReaderUrl] = useState(loadLastWebReaderUrl)
  const [webReaderMsg, setWebReaderMsg] = useState('')
  // 用户自建入口（localStorage 持久化，重启后仍在）
  const [webReaderEntries, setWebReaderEntries] = useState(loadWebReaderEntries)
  const [entryFormOpen, setEntryFormOpen] = useState(false)
  const [entryEditingId, setEntryEditingId] = useState(null)
  const [entryName, setEntryName] = useState('')
  const [entryUrl, setEntryUrl] = useState('')
  const [entryError, setEntryError] = useState('')
  const dropRef = useRef(null)
  const importResultTimer = useRef(null)

  // 清理定时器
  useEffect(() => {
    return () => {
      if (importResultTimer.current) clearTimeout(importResultTimer.current)
    }
  }, [])

  // 搜索过滤 + 排序（最近阅读 / 导入时间 / 书名）
  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = q
      ? books.filter(
          b => String(b.title || '').toLowerCase().includes(q) || String(b.author || '').toLowerCase().includes(q)
        )
      : [...books]
    return list.sort((a, b) => {
      if (sortBy === 'title') {
        return String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN')
      }
      if (sortBy === 'added') {
        return new Date(b.addedAt || 0) - new Date(a.addedAt || 0)
      }
      const ta = a.lastReadAt ? new Date(a.lastReadAt).getTime() : 0
      const tb = b.lastReadAt ? new Date(b.lastReadAt).getTime() : 0
      if (ta !== tb) return tb - ta
      return new Date(b.addedAt || 0) - new Date(a.addedAt || 0)
    })
  }, [books, search, sortBy])

  const handleSortChange = useCallback((value) => {
    const normalized = ['recent', 'added', 'title'].includes(value) ? value : 'recent'
    setSortBy(normalized)
    try { localStorage.setItem('nexus-notes-shelf-sort', normalized) } catch {}
  }, [])

  // 显示导入结果提示
  const showImportResult = useCallback((result) => {
    setImportResult(result)
    if (importResultTimer.current) clearTimeout(importResultTimer.current)
    importResultTimer.current = setTimeout(() => setImportResult(null), 3000)
  }, [])

  // ===== 导入书籍 =====
  const handleImport = useCallback(async () => {
    if (importing) return
    setImporting(true)
    try {
      if (window.electronAPI && window.electronAPI.novel && window.electronAPI.novel.selectFiles) {
        // Electron 环境：通过 IPC 选择文件，返回文件路径数组
        const paths = await window.electronAPI.novel.selectFiles(['.txt', '.epub', '.mobi'])
        if (!paths || paths.length === 0) {
          setImporting(false)
          return
        }
        let count = 0
        for (const path of paths) {
          await addBook(path)
          count++
        }
        showImportResult({ success: true, count })
      } else {
        // 浏览器环境：通过 File API 读取文件
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = '.txt,.epub,.mobi'
        input.multiple = true
        input.onchange = async (e) => {
          const files = Array.from(e.target.files)
          let count = 0
          for (const file of files) {
            // 传 File 对象给 addBook，让它通过 File API 读取内容
            await addBook(file)
            count++
          }
          if (count > 0) showImportResult({ success: true, count })
          setImporting(false)
        }
        input.click()
        // 不在这里设置 importing=false，由 onchange 回调处理
        return
      }
    } catch (err) {
      console.error('导入失败:', err)
      showImportResult({ success: false, error: err.message })
    }
    setImporting(false)
  }, [addBook, importing, showImportResult])

  // ===== 拖拽导入 =====
  const handleDragOver = useCallback((e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e) => {
    e.preventDefault()
    e.stopPropagation()
    // 确保是真正离开容器，而非进入子元素
    if (dropRef.current && !dropRef.current.contains(e.relatedTarget)) {
      setDragOver(false)
    }
  }, [])

  const handleDrop = useCallback(async (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(false)
    const files = Array.from(e.dataTransfer.files).filter(f => {
      const ext = f.name.split('.').pop().toLowerCase()
      return ['txt', 'epub', 'mobi'].includes(ext)
    })
    if (files.length === 0) return
    setImporting(true)
    try {
      let count = 0
      for (const file of files) {
        // 拖拽导入传 File 对象
        await addBook(file)
        count++
      }
      if (count > 0) showImportResult({ success: true, count })
    } catch (err) {
      showImportResult({ success: false, error: err.message })
    }
    setImporting(false)
  }, [addBook, showImportResult])

  // ===== 点击书籍 =====
  const handleBookClick = useCallback((bookId) => {
    selectBook(bookId)
    navigate(`/novel-reader/${bookId}`)
  }, [selectBook, navigate])

  // ===== 删除书籍 =====
  const handleDelete = useCallback((e, bookId) => {
    e.stopPropagation()
    removeBook(bookId)
  }, [removeBook])

  // ===== 网页阅读（独立窗口，独立会话，不抓取内容） =====
  const handleOpenWebReader = useCallback(async (rawUrl) => {
    const normalized = normalizeWebReaderUrl(rawUrl)
    if (!normalized.ok) {
      setWebReaderMsg(normalized.error)
      return
    }
    const api = window.electronAPI && window.electronAPI.webReader
    if (!api) {
      setWebReaderMsg('网页阅读需要桌面版；当前环境请复制地址到系统浏览器打开。')
      return
    }
    const result = await api.open(normalized.url)
    if (!result || !result.success) {
      setWebReaderMsg((result && result.error) || '打开失败，请检查地址')
      return
    }
    saveLastWebReaderUrl(normalized.url)
    setWebReaderUrl(normalized.url)
    setWebReaderPanelOpen(false)
    setWebReaderMsg('')
  }, [])

  const handleCloseWebReader = useCallback(async () => {
    const api = window.electronAPI && window.electronAPI.webReader
    if (!api) return
    await api.close()
    setWebReaderMsg('网页阅读窗口已关闭，已返回主应用。')
  }, [])

  // ===== 自建入口的增 / 改 / 删 =====
  const resetEntryForm = useCallback(() => {
    setEntryFormOpen(false)
    setEntryEditingId(null)
    setEntryName('')
    setEntryUrl('')
    setEntryError('')
  }, [])

  const handleStartAddEntry = useCallback(() => {
    setEntryEditingId(null)
    setEntryName('')
    setEntryUrl('')
    setEntryError('')
    setEntryFormOpen(true)
  }, [])

  const handleStartEditEntry = useCallback((entry) => {
    setEntryEditingId(entry.id)
    setEntryName(entry.name)
    setEntryUrl(entry.url)
    setEntryError('')
    setEntryFormOpen(true)
    setWebReaderMsg('')
  }, [])

  const handleSaveEntry = useCallback(() => {
    const nameResult = validateEntryName(entryName, webReaderEntries, entryEditingId)
    if (!nameResult.ok) {
      setEntryError(nameResult.error)
      return
    }
    const urlResult = normalizeWebReaderUrl(entryUrl)
    if (!urlResult.ok) {
      setEntryError(urlResult.error)
      return
    }
    const next = entryEditingId
      ? webReaderEntries.map(item => (
          item.id === entryEditingId
            ? { ...item, name: nameResult.name, url: urlResult.url }
            : item
        ))
      : [...webReaderEntries, { id: createEntryId(), name: nameResult.name, url: urlResult.url }]
    const isEditing = Boolean(entryEditingId)
    setWebReaderEntries(next)
    const persisted = saveWebReaderEntries(next)
    resetEntryForm()
    setWebReaderMsg(
      persisted
        ? (isEditing ? `入口「${nameResult.name}」已更新` : `入口「${nameResult.name}」已添加`)
        : '入口已更新，但本地存储写入失败，重启后可能丢失'
    )
  }, [entryName, entryUrl, entryEditingId, webReaderEntries, resetEntryForm])

  const handleDeleteEntry = useCallback((entry) => {
    const confirmed = window.confirm(`删除自建入口「${entry.name}」？删除后需要重新添加。`)
    if (!confirmed) return
    const next = webReaderEntries.filter(item => item.id !== entry.id)
    setWebReaderEntries(next)
    saveWebReaderEntries(next)
    if (entryEditingId === entry.id) resetEntryForm()
    setWebReaderMsg(`已删除入口「${entry.name}」`)
  }, [webReaderEntries, entryEditingId, resetEntryForm])

  // 入口行与徽标样式在各处复用
  const entryRowStyle = {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '8px 10px', border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)', background: 'var(--card)',
  }
  const entryBadgeStyle = {
    fontSize: 10, padding: '1px 6px', borderRadius: 3,
    border: '1px solid var(--edge)', color: 'var(--muted-fg)',
    background: 'var(--muted)', flexShrink: 0,
  }
  const entryBadgeBuiltinStyle = {
    ...entryBadgeStyle, color: 'var(--primary)',
    borderColor: 'rgba(0, 240, 255, 0.3)',
    background: 'rgba(0, 240, 255, 0.1)',
  }

  return (
    <div
      ref={dropRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{
        padding: 24,
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
        height: '100vh',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* ===== 拖拽覆盖层 ===== */}
      {dragOver && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 200,
          background: 'rgba(0, 240, 255, 0.06)',
          border: '2px dashed var(--primary)',
          borderRadius: 'var(--radius-lg)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backdropFilter: 'blur(4px)',
        }}>
          <div style={{ textAlign: 'center' }}>
            <UploadIcon size={48} />
            <div className="heading" style={{ fontSize: 18, color: 'var(--primary)', marginBottom: 8 }}>拖放文件至此处导入</div>
            <div style={{ fontSize: 13, color: 'var(--muted-fg)' }}>支持 TXT、EPUB、MOBI 格式</div>
          </div>
        </div>
      )}

      {/* ===== 标题栏 ===== */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h1 className="heading" style={{ fontSize: 22, color: 'var(--fg)', letterSpacing: '0.14em', margin: 0 }}>
            阅读书架
          </h1>
          <p style={{ fontSize: 13, color: 'var(--muted-fg)', marginTop: 4 }}>
            科幻阅读 · 知识库延伸
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{
            width: 8, height: 8, borderRadius: '50%', display: 'inline-block',
            background: 'var(--primary)', boxShadow: '0 0 8px var(--primary)',
          }} />
          <span style={{ fontSize: 13, color: 'var(--primary)', fontWeight: 500 }}>系统在线</span>
        </div>
      </div>

      {/* ===== 搜索栏 ===== */}
      <div className="glass-panel" style={{
        padding: '14px 16px',
        display: 'flex', alignItems: 'center', gap: 14,
      }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <SearchIcon />
          <input
            className="input"
            placeholder="搜索书名或作者..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ paddingLeft: 36 }}
          />
        </div>
        <select
          className="input"
          value={sortBy}
          onChange={e => handleSortChange(e.target.value)}
          title="排序方式"
          style={{ width: 'auto', flexShrink: 0, cursor: 'pointer', paddingRight: 28 }}
        >
          <option value="recent">最近阅读</option>
          <option value="added">导入时间</option>
          <option value="title">书名排序</option>
        </select>
        <button
          className="btn"
          style={{ padding: '8px 16px', fontSize: 14, whiteSpace: 'nowrap' }}
          onClick={() => { setWebReaderMsg(''); setWebReaderPanelOpen(true) }}
          title="在独立窗口打开官方网页版，自行登录阅读"
        >
          网页阅读
        </button>
        <button
          className="btn btn-primary"
          style={{ padding: '8px 18px', fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' }}
          onClick={handleImport}
          disabled={importing}
        >
          <PlusIcon />
          {importing ? '导入中...' : '导入书籍'}
        </button>
      </div>

      {/* ===== 网页阅读提示 ===== */}
      {webReaderMsg && (
        <div className="glass-panel" style={{
          padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10,
          borderColor: 'var(--border)', fontSize: 13, color: 'var(--muted-fg)',
        }}>
          {webReaderMsg}
        </div>
      )}

      {/* ===== 网页阅读入口 ===== */}
      {webReaderPanelOpen && (
        <div
          onClick={() => setWebReaderPanelOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 300,
            background: 'rgba(5, 8, 14, 0.72)', backdropFilter: 'blur(6px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <div
            className="glass-panel"
            onClick={e => e.stopPropagation()}
            style={{
              width: 540, maxWidth: '92vw', maxHeight: '86vh', overflow: 'auto',
              padding: 22, background: 'var(--card)', display: 'flex', flexDirection: 'column', gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <h2 className="heading" style={{ fontSize: 17, margin: 0, color: 'var(--fg)' }}>网页阅读</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  className="btn"
                  style={{ padding: '4px 10px', fontSize: 12, gap: 4 }}
                  onClick={handleStartAddEntry}
                  title="添加自己的网页入口"
                >
                  <PlusIcon />
                  添加
                </button>
                <button
                  onClick={() => setWebReaderPanelOpen(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--muted-fg)', fontSize: 18, cursor: 'pointer' }}
                >×</button>
              </div>
            </div>

            <p style={{ fontSize: 12, color: 'var(--muted-fg)', lineHeight: 1.7, margin: 0 }}>
              在独立窗口打开站点官方网页版，由你自己登录阅读。站内的书籍/章节链接会留在本窗口，
              可用窗口菜单「返回上一页」退回列表；跨站外链才交给系统浏览器。登录一次后，独立会话会保留
              该站点登录态，无需重复输入账号密码；本功能不注入脚本、不抓取、不破解、不下载受版权内容。
              关闭窗口或按 Ctrl+W 即返回主应用。
            </p>

            {/* ===== 入口列表：内置入口固定不可改，自建入口可编辑/删除 ===== */}
            <div>
              <div style={{ fontSize: 11, color: 'var(--muted-fg)', marginBottom: 6 }}>
                入口列表 · 内置 {WEB_READER_PRESETS.length} 个 · 自建 {webReaderEntries.length} 个
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 230, overflowY: 'auto', paddingRight: 2 }}>
                {WEB_READER_PRESETS.map(preset => (
                  <div key={preset.url} style={entryRowStyle}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 13, color: 'var(--fg)' }}>{preset.name}</span>
                        <span style={entryBadgeBuiltinStyle}>内置</span>
                      </div>
                      <div className="mono" style={{
                        fontSize: 10, color: 'var(--muted-fg)', marginTop: 2,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        {preset.url}
                      </div>
                    </div>
                    <button
                      className="btn"
                      style={{ padding: '4px 10px', fontSize: 12, flexShrink: 0 }}
                      onClick={() => handleOpenWebReader(preset.url)}
                    >
                      打开
                    </button>
                  </div>
                ))}

                {webReaderEntries.map(entry => (
                  <div key={entry.id} style={entryRowStyle}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 13, color: 'var(--fg)' }}>{entry.name}</span>
                        <span style={entryBadgeStyle}>自建</span>
                      </div>
                      <div className="mono" style={{
                        fontSize: 10, color: 'var(--muted-fg)', marginTop: 2,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        {entry.url}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <button
                        className="btn"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        onClick={() => handleOpenWebReader(entry.url)}
                      >
                        打开
                      </button>
                      <button
                        className="btn"
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        onClick={() => handleStartEditEntry(entry)}
                        title="编辑名称或地址"
                      >
                        编辑
                      </button>
                      <button
                        className="btn"
                        style={{
                          padding: '4px 8px', fontSize: 12,
                          color: '#ff6b6b', borderColor: 'rgba(255, 107, 107, 0.25)',
                        }}
                        onClick={() => handleDeleteEntry(entry)}
                        title="删除自建入口"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {webReaderEntries.length === 0 && (
                <div style={{ fontSize: 11, color: 'var(--muted-fg)', marginTop: 6 }}>
                  还没有自建入口，点右上角「添加」可新增自己的网页。
                </div>
              )}
            </div>

            {/* ===== 添加 / 编辑自建入口 ===== */}
            {entryFormOpen && (
              <div style={{
                padding: 12, display: 'flex', flexDirection: 'column', gap: 8,
                border: '1px solid rgba(0, 240, 255, 0.3)',
                borderRadius: 'var(--radius-sm)', background: 'var(--muted)',
              }}>
                <div style={{ fontSize: 12, color: 'var(--fg)' }}>
                  {entryEditingId ? '编辑自建入口' : '添加自建入口'}
                </div>
                <input
                  className="input"
                  value={entryName}
                  onChange={e => { setEntryName(e.target.value); setEntryError('') }}
                  placeholder="名称，例如 我的读书站点"
                  maxLength={40}
                  spellCheck={false}
                  autoFocus
                />
                <input
                  className="input"
                  value={entryUrl}
                  onChange={e => { setEntryUrl(e.target.value); setEntryError('') }}
                  placeholder="地址，例如 example.com（可省略 https://）"
                  spellCheck={false}
                  onKeyDown={e => { if (e.key === 'Enter') handleSaveEntry() }}
                />
                {entryError && (
                  <div style={{ fontSize: 12, color: '#ff6b6b' }}>{entryError}</div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button className="btn" style={{ fontSize: 12 }} onClick={resetEntryForm}>取消</button>
                  <button
                    className="btn btn-primary"
                    style={{ fontSize: 12, fontWeight: 600 }}
                    onClick={handleSaveEntry}
                  >
                    {entryEditingId ? '保存修改' : '保存入口'}
                  </button>
                </div>
              </div>
            )}

            {/* ===== 快速打开：临时地址，不写入入口列表 ===== */}
            <div>
              <div style={{ fontSize: 11, color: 'var(--muted-fg)', marginBottom: 6 }}>快速打开（仅本次，不保存）</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={webReaderUrl}
                  onChange={e => setWebReaderUrl(e.target.value)}
                  placeholder="https://..."
                  spellCheck={false}
                  onKeyDown={e => { if (e.key === 'Enter' && webReaderUrl.trim()) handleOpenWebReader(webReaderUrl) }}
                />
                <button
                  className="btn"
                  style={{ fontSize: 13, flexShrink: 0 }}
                  onClick={() => handleOpenWebReader(webReaderUrl)}
                  disabled={!webReaderUrl.trim()}
                >
                  打开
                </button>
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted-fg)', marginTop: 6 }}>
                地址可省略 https://，会自动补全；只接受 http/https 地址。
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button className="btn" style={{ fontSize: 13 }} onClick={handleCloseWebReader}>
                关闭已打开的网页阅读窗口
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== 导入结果提示 ===== */}
      {importResult && (
        <div className="glass-panel" style={{
          padding: '10px 16px',
          display: 'flex', alignItems: 'center', gap: 10,
          borderColor: importResult.success ? 'var(--primary)' : '#ff6b6b',
          boxShadow: importResult.success ? '0 0 16px var(--glow)' : '0 0 16px rgba(255,107,107,0.2)',
          animation: 'beastHintFade 3s forwards',
        }}>
          <span style={{ color: importResult.success ? 'var(--primary)' : '#ff6b6b', fontSize: 13 }}>
            {importResult.success
              ? `成功导入 ${importResult.count} 本书`
              : `导入失败：${importResult.error}`}
          </span>
        </div>
      )}

      {/* ===== 错误提示 ===== */}
      {error && (
        <div className="glass-panel" style={{
          padding: '10px 16px',
          borderColor: '#ff6b6b',
          boxShadow: '0 0 16px rgba(255,107,107,0.2)',
        }}>
          <span style={{ color: '#ff6b6b', fontSize: 13 }}>{error}</span>
        </div>
      )}

      {/* ===== 统计栏 ===== */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <MiniStat label="藏书" value={books.length} />
        <MiniStat label="已读" value={books.filter(b => b.progress >= 100).length} />
        <MiniStat label="阅读中" value={books.filter(b => b.progress > 0 && b.progress < 100).length} />
        <MiniStat label="未读" value={books.filter(b => !b.progress || b.progress === 0).length} />
      </div>

      {/* ===== 书籍网格 / 空状态 ===== */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {filteredBooks.length === 0 ? (
          /* ---- 空状态 ---- */
          <div className="glass-panel" style={{
            padding: 60, textAlign: 'center', borderStyle: 'dashed',
          }}>
            <div style={{
              width: 64, height: 64, borderRadius: 'var(--radius-md)',
              background: 'var(--glow)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 16px', color: 'var(--primary)',
            }}>
              <BookOpenIcon size={32} />
            </div>
            <div className="heading" style={{ fontSize: 16, color: 'var(--fg)', marginBottom: 8 }}>
              {search.trim() ? `未找到「${search.trim()}」` : '暂无书籍'}
            </div>
            <div style={{ color: 'var(--muted-fg)', fontSize: 13, marginBottom: 20, maxWidth: 400, margin: '0 auto 20px' }}>
              {search.trim()
                ? '没有匹配的书名或作者，试试更短的关键词，或清空搜索查看全部书籍。'
                : '支持 TXT、EPUB、MOBI 格式，拖拽文件至此或点击下方按钮开始导入。'}
            </div>
            {search.trim() ? (
              <button className="btn" style={{ padding: '8px 20px' }} onClick={() => setSearch('')}>
                清空搜索
              </button>
            ) : (
              <button className="btn btn-primary" style={{ padding: '8px 20px', fontWeight: 600 }} onClick={handleImport}>
                <UploadIcon size={16} />
                选择文件
              </button>
            )}
          </div>
        ) : (
          /* ---- 书籍网格 ---- */
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: 16,
          }}>
            {filteredBooks.map(book => (
              <BookCard
                key={book.id}
                book={book}
                isSelected={book.id === selectedBookId}
                isHovered={book.id === hoveredBookId}
                onClick={() => handleBookClick(book.id)}
                onDelete={(e) => handleDelete(e, book.id)}
                onMouseEnter={() => setHoveredBookId(book.id)}
                onMouseLeave={() => setHoveredBookId(null)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ===== 迷你统计 =====
function MiniStat({ label, value }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8,
      padding: '6px 14px',
      background: 'var(--muted)', borderRadius: 'var(--radius-sm)',
      border: '1px solid var(--border)',
    }}>
      <span className="mono" style={{ fontSize: 18, fontWeight: 600, color: 'var(--primary)' }}>{value}</span>
      <span style={{ fontSize: 12, color: 'var(--muted-fg)' }}>{label}</span>
    </div>
  )
}

// ===== 书籍卡片 =====
function BookCard({ book, isSelected, isHovered, onClick, onDelete, onMouseEnter, onMouseLeave }) {
  const progress = book.progress || 0
  const formatStyle = FORMAT_STYLES[book.format] || FORMAT_STYLES.TXT
  const spineBg = SPINE_COLORS[book.format] || SPINE_COLORS.TXT

  return (
    <div
      className="glass-panel"
      onClick={onClick}
      onMouseEnter={(e) => {
        onMouseEnter()
        if (!isSelected) {
          e.currentTarget.style.borderColor = 'rgba(0, 240, 255, 0.3)'
          e.currentTarget.style.transform = 'translateY(-2px)'
          e.currentTarget.style.boxShadow = '0 4px 20px rgba(0, 240, 255, 0.08)'
        }
      }}
      onMouseLeave={(e) => {
        onMouseLeave()
        if (!isSelected) {
          e.currentTarget.style.borderColor = ''
          e.currentTarget.style.transform = ''
          e.currentTarget.style.boxShadow = ''
        }
      }}
      style={{
        padding: 18,
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        position: 'relative',
        minHeight: 220,
        borderColor: isSelected ? 'var(--primary)' : undefined,
        boxShadow: isSelected ? '0 0 16px var(--glow)' : undefined,
        transition: 'all 0.2s ease',
      }}
    >
      {/* 删除按钮 - 悬停显示 */}
      {isHovered && (
        <button
          onClick={onDelete}
          title="删除书籍"
          style={{
            position: 'absolute', top: 10, right: 10,
            background: 'rgba(255, 107, 107, 0.1)',
            border: '1px solid rgba(255, 107, 107, 0.25)',
            borderRadius: 'var(--radius-sm)',
            padding: '4px 8px',
            cursor: 'pointer',
            color: '#ff6b6b',
            display: 'flex', alignItems: 'center', gap: 4,
            fontSize: 12,
            zIndex: 2,
            transition: 'background 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255, 107, 107, 0.2)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255, 107, 107, 0.1)' }}
        >
          <TrashIcon size={12} />
          删除
        </button>
      )}

      {/* 选中指示器 */}
      {isSelected && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 2,
          background: 'var(--primary)', borderRadius: 'var(--radius-md) var(--radius-md) 0 0',
        }} />
      )}

      {/* 书脊 + 标题行 */}
      <div style={{ display: 'flex', gap: 14 }}>
        {/* 书脊封面占位 */}
        <div style={{
          width: 50, height: 70,
          borderRadius: 'var(--radius-sm)',
          background: spineBg,
          display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
          paddingBottom: 6, flexShrink: 0,
          boxShadow: 'inset 0 0 0 1px var(--edge)',
        }}>
          <span className="mono" style={{
            fontSize: 9, fontWeight: 500, letterSpacing: '0.04em',
            color: 'var(--primary-fg)', background: 'rgba(10, 14, 23, 0.55)',
            padding: '1px 4px', borderRadius: 2,
          }}>
            {book.format}
          </span>
        </div>

        {/* 书名 + 作者 */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 className="heading" style={{
            fontSize: 16, fontWeight: 600,
            color: 'var(--fg)', lineHeight: 1.3, margin: 0,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {book.title}
          </h3>
          <p style={{ fontSize: 12, color: 'var(--muted-fg)', margin: '4px 0 0 0' }}>
            {book.author}
          </p>
        </div>
      </div>

      {/* 格式标签 + 文件大小 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{
          padding: '2px 10px', borderRadius: 'var(--radius-sm)',
          background: formatStyle.bg, color: formatStyle.color,
          border: `1px solid ${formatStyle.border}`,
          fontSize: 12, fontWeight: 500,
        }}>
          {book.format}
        </span>
        {book.size && book.size > 0 && (
          <span className="mono" style={{ fontSize: 11, color: 'var(--muted-fg)' }}>
            {formatFileSize(book.size)}
          </span>
        )}
        {book.lastReadAt && (
          <span className="mono" style={{ fontSize: 11, color: 'var(--muted-fg)', marginLeft: 'auto' }}>
            {formatTime(book.lastReadAt)}
          </span>
        )}
      </div>

      {/* 进度条 */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
          <span className="mono" style={{ fontSize: 10, color: 'var(--muted-fg)' }}>阅读进度</span>
          <span className="mono" style={{
            fontSize: 10,
            color: progress > 0 ? 'var(--primary)' : 'var(--muted-fg)',
          }}>
            {progress}%
          </span>
        </div>
        <div style={{
          height: 4, background: 'var(--muted)',
          borderRadius: 2, overflow: 'hidden',
        }}>
          <div style={{
            width: `${Math.min(progress, 100)}%`, height: '100%',
            background: 'var(--primary)',
            transition: 'width 0.3s ease',
            boxShadow: progress > 0 ? '0 0 6px var(--glow)' : 'none',
          }} />
        </div>
      </div>

      {/* 底部状态 */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        paddingTop: 4, borderTop: '1px solid var(--border)', marginTop: 'auto',
      }}>
        <span className="mono" style={{ fontSize: 10, color: 'var(--muted-fg)' }}>
          {progress >= 100 ? '已读完' : progress > 0 ? '阅读中' : '尚未阅读'}
        </span>
        <span style={{
          fontSize: 13, fontWeight: 600, color: 'var(--primary)',
          display: 'flex', alignItems: 'center', gap: 4,
        }}>
          {progress >= 100 ? '重新阅读' : progress > 0 ? '继续阅读' : '开始阅读'}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </span>
      </div>
    </div>
  )
}
