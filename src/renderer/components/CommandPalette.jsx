import React, { useState, useMemo, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import useNoteStore from '../store/noteStore'

/**
 * 全局命令面板 - 类似 VSCode Ctrl+Shift+P
 * 支持搜索笔记、执行命令、跳转分类
 */
export default function CommandPalette({ open, onClose }) {
  const navigate = useNavigate()
  const { notes, addNote, toggleStar, favorites, getCategories } = useNoteStore()
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  // 打开时聚焦输入框
  useEffect(() => {
    if (open) {
      setQuery('')
      setSelectedIndex(0)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [open])

  // ESC 关闭
  useEffect(() => {
    if (!open) return
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  // 构建命令列表
  const commands = useMemo(() => {
    const cmdList = [
      { type: 'command', icon: '📝', label: '新建笔记', action: () => {
        const note = addNote({ title: '新笔记', category: '未分类' })
        navigate(`/editor/${note.id}`)
      }},
      { type: 'command', icon: '⚡', label: '快捷速记', action: () => {
        // 触发快捷速记（通过自定义事件）
        window.dispatchEvent(new CustomEvent('nexus:quick-note'))
      }},
      { type: 'command', icon: '🏠', label: '前往仪表盘', action: () => navigate('/') },
      { type: 'command', icon: '📚', label: '前往知识库', action: () => navigate('/knowledge') },
      { type: 'command', icon: '✅', label: '前往待办任务', action: () => navigate('/todos') },
      { type: 'command', icon: '🍅', label: '前往番茄钟', action: () => navigate('/pomodoro') },
      { type: 'command', icon: '⭐', label: '前往收藏', action: () => navigate('/favorites') },
      { type: 'command', icon: '🗑️', label: '前往回收站', action: () => navigate('/trash') },
    ]

    // 添加分类快捷跳转
    const categories = getCategories()
    categories.forEach(cat => {
      cmdList.push({
        type: 'category', icon: '📂', label: `分类：${cat.name} (${cat.count} 篇)`,
        action: () => navigate(`/knowledge?q=`)
      })
    })

    // 添加笔记跳转
    notes.forEach(note => {
      cmdList.push({
        type: 'note', icon: favorites.includes(note.id) ? '⭐' : '📄',
        label: note.title,
        subtitle: note.category,
        action: () => navigate(`/editor/${note.id}`)
      })
    })

    return cmdList
  }, [notes, addNote, navigate, favorites, getCategories])

  // 过滤
  const filtered = useMemo(() => {
    if (!query.trim()) return commands.slice(0, 20)
    const q = query.toLowerCase()
    return commands.filter(c =>
      c.label.toLowerCase().includes(q) ||
      (c.subtitle && c.subtitle.toLowerCase().includes(q))
    ).slice(0, 30)
  }, [commands, query])

  // 选中项变化时滚动到可见
  useEffect(() => {
    if (!listRef.current) return
    const selected = listRef.current.children[selectedIndex]
    if (selected) {
      selected.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex])

  // 重置选中索引
  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(i => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(i => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const cmd = filtered[selectedIndex]
      if (cmd) {
        cmd.action()
        onClose()
      }
    }
  }

  if (!open) return null

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0, 0, 0, 0.5)',
        backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        paddingTop: '12vh',
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{
          width: '90%', maxWidth: 600,
          background: 'var(--card)',
          border: '1px solid var(--primary)',
          boxShadow: '0 0 40px rgba(0, 240, 255, 0.2)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* 搜索输入 */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '16px 20px',
          borderBottom: '1px solid var(--border)',
        }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜索笔记或命令... (↑↓ 选择, Enter 执行, Esc 关闭)"
            style={{
              flex: 1, background: 'transparent', border: 'none', outline: 'none',
              color: 'var(--fg)', fontSize: 16, fontFamily: "'Rajdhani', sans-serif",
            }}
          />
          <span className="kbd">Esc</span>
        </div>

        {/* 结果列表 */}
        <div ref={listRef} style={{ maxHeight: 380, overflowY: 'auto', padding: 4 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted-fg)', fontSize: 14 }}>
              没有匹配的结果
            </div>
          ) : (
            filtered.map((cmd, i) => (
              <div
                key={i}
                onClick={() => { cmd.action(); onClose() }}
                onMouseEnter={() => setSelectedIndex(i)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '10px 16px',
                  cursor: 'pointer',
                  borderRadius: 'var(--radius-sm)',
                  background: i === selectedIndex ? 'rgba(0, 240, 255, 0.1)' : 'transparent',
                  borderLeft: i === selectedIndex ? '2px solid var(--primary)' : '2px solid transparent',
                  transition: 'background 0.15s',
                }}
              >
                <span style={{ fontSize: 16, width: 20, textAlign: 'center' }}>{cmd.icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: 14, color: i === selectedIndex ? 'var(--primary)' : 'var(--fg)',
                    fontWeight: 500,
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  }}>
                    {cmd.label}
                  </div>
                  {cmd.subtitle && (
                    <div style={{ fontSize: 12, color: 'var(--muted-fg)' }}>{cmd.subtitle}</div>
                  )}
                </div>
                {cmd.type === 'note' && (
                  <span className="tag" style={{ fontSize: 10 }}>{cmd.type}</span>
                )}
              </div>
            ))
          )}
        </div>

        {/* 底部提示 */}
        <div style={{
          padding: '8px 20px', borderTop: '1px solid var(--border)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          fontSize: 11, color: 'var(--muted-fg)',
        }}>
          <span>{filtered.length} 个结果</span>
          <span>
            <span className="kbd">↑</span> <span className="kbd">↓</span> 选择 ·
            <span className="kbd">Enter</span> 执行 ·
            <span className="kbd">Esc</span> 关闭
          </span>
        </div>
      </div>
    </div>
  )
}
