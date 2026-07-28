import React, { useState, useMemo, useRef, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import useNoteStore from '../store/noteStore'
import VirtualList from '../components/VirtualList.jsx'

const FILTER_TABS = ['全部', '技术', '科学', '设计', '生活']

export default function Knowledge() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const initialQuery = searchParams.get('q') || ''
  const { notes, getCategories, trashNote, toggleStar, favorites, reorderNotes } = useNoteStore()

  const [search, setSearch] = useState(initialQuery)
  const [debouncedSearch, setDebouncedSearch] = useState(initialQuery)
  const [activeFilter, setActiveFilter] = useState('全部')
  const [viewMode, setViewMode] = useState('grid') // 'grid' | 'list'
  const categories = getCategories()

  // ===== 搜索防抖 =====
  const debounceTimer = useRef(null)
  const handleSearchChange = useCallback((e) => {
    const val = e.target.value
    setSearch(val)
    if (debounceTimer.current) clearTimeout(debounceTimer.current)
    debounceTimer.current = setTimeout(() => {
      setDebouncedSearch(val)
    }, 300)
  }, [])

  const filteredNotes = useMemo(() => {
    let result = [...notes]
    if (debouncedSearch.trim()) {
      const q = debouncedSearch.toLowerCase()
      result = result.filter(n =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some(t => t.toLowerCase().includes(q))
      )
    }
    if (activeFilter !== '全部') {
      const filterMap = {
        '技术': ['前端开发'],
        '科学': ['量子物理', '人工智能'],
        '设计': [],
        '生活': ['生活随笔'],
      }
      const cats = filterMap[activeFilter] || []
      if (cats.length > 0) {
        result = result.filter(n => cats.includes(n.category))
      }
    }
    return result.sort((a, b) => b.updatedAt - a.updatedAt)
  }, [notes, debouncedSearch, activeFilter])

  // ===== 拖拽排序（列表模式） =====
  const dragItemRef = useRef(null)
  const dragOverItemRef = useRef(null)
  const [dragIndex, setDragIndex] = useState(null)

  const handleDragStart = useCallback((index) => {
    dragItemRef.current = index
    setDragIndex(index)
  }, [])

  const handleDragEnter = useCallback((index) => {
    dragOverItemRef.current = index
  }, [])

  const handleDragEnd = useCallback(() => {
    if (dragItemRef.current !== null && dragOverItemRef.current !== null && dragItemRef.current !== dragOverItemRef.current) {
      const fromIdx = dragItemRef.current
      const toIdx = dragOverItemRef.current
      // 在 filteredNotes 中重新排序，映射回 notes
      const fromId = filteredNotes[fromIdx].id
      const toId = filteredNotes[toIdx].id
      reorderNotes(fromId, toId)
    }
    dragItemRef.current = null
    dragOverItemRef.current = null
    setDragIndex(null)
  }, [filteredNotes, reorderNotes])

  // ===== 虚拟滚动列表模式 =====
  const listContainerStyle = useMemo(() => ({
    flex: 1,
    minHeight: 0,
  }), [])

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 24, minHeight: '100vh', height: '100vh' }}>
      {/* 搜索和筛选栏 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 250, position: 'relative' }}>
          <input
            className="input nexus-search-input"
            placeholder="搜索知识库... (Ctrl+P)"
            value={search}
            onChange={handleSearchChange}
          />
          {search !== debouncedSearch && (
            <span style={{
              position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)',
              fontSize: 11, color: 'var(--primary)', opacity: 0.6,
            }} className="mono">...</span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {FILTER_TABS.map(tab => (
            <button
              key={tab}
              className="btn"
              style={{
                padding: '6px 16px',
                fontSize: 13,
                background: activeFilter === tab ? 'var(--primary)' : 'var(--card)',
                color: activeFilter === tab ? 'var(--primary-fg)' : 'var(--muted-fg)',
                borderColor: activeFilter === tab ? 'var(--primary)' : 'var(--border)',
              }}
              onClick={() => setActiveFilter(tab)}
            >
              {tab}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            className="btn"
            style={{ padding: '6px 10px', background: viewMode === 'grid' ? 'var(--primary)' : 'var(--card)', color: viewMode === 'grid' ? 'var(--primary-fg)' : 'var(--muted-fg)', borderColor: viewMode === 'grid' ? 'var(--primary)' : 'var(--border)' }}
            onClick={() => setViewMode('grid')}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
              <rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>
            </svg>
          </button>
          <button
            className="btn"
            style={{ padding: '6px 10px', background: viewMode === 'list' ? 'var(--primary)' : 'var(--card)', color: viewMode === 'list' ? 'var(--primary-fg)' : 'var(--muted-fg)', borderColor: viewMode === 'list' ? 'var(--primary)' : 'var(--border)' }}
            onClick={() => setViewMode('list')}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/>
              <line x1="3" y1="18" x2="21" y2="18"/>
            </svg>
          </button>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => {
            const note = useNoteStore.getState().addNote({ title: '新笔记', category: '未分类' })
            navigate(`/editor/${note.id}`)
          }}
        >
          + 新建知识库
        </button>
      </div>

      {/* 分类概览 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
        {categories.map(cat => (
          <div
            key={cat.name}
            className="glass-panel"
            style={{ padding: 20, cursor: 'pointer', position: 'relative', overflow: 'hidden' }}
            onClick={() => setActiveFilter('全部')}
          >
            <div style={{
              position: 'absolute', bottom: 0, left: 0, right: 0, height: 2,
              background: 'linear-gradient(90deg, transparent, var(--primary), transparent)',
              opacity: 0.5,
            }} />
            <h3 className="heading" style={{ fontSize: 15, color: 'var(--fg)', marginBottom: 8 }}>{cat.name}</h3>
            <div className="heading" style={{ fontSize: 28, color: 'var(--primary)' }}>{cat.count}</div>
            <div style={{ fontSize: 12, color: 'var(--muted-fg)' }}>篇笔记</div>
          </div>
        ))}
      </div>

      {/* 笔记列表/网格 */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 className="heading" style={{ fontSize: 16, color: 'var(--fg)' }}>
            {debouncedSearch ? `搜索结果 (${filteredNotes.length})` : `全部笔记 (${filteredNotes.length})`}
          </h2>
        </div>

        {filteredNotes.length === 0 ? (
          <div className="glass-panel" style={{ padding: 60, textAlign: 'center' }}>
            <div style={{ fontSize: 40, marginBottom: 16, opacity: 0.3 }}>/</div>
            <div style={{ color: 'var(--muted-fg)', fontSize: 15 }}>
              {debouncedSearch ? '没有找到匹配的笔记' : '暂无笔记，点击上方按钮创建'}
            </div>
          </div>
        ) : viewMode === 'grid' ? (
          // 网格模式：笔记少时直接渲染，多时虚拟滚动
          filteredNotes.length <= 30 ? (
            <div style={{ overflow: 'auto', flex: 1 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
                {filteredNotes.map(note => (
                  <NoteCard key={note.id} note={note} onClick={() => navigate(`/editor/${note.id}`)} onDelete={() => trashNote(note.id)} isStarred={favorites.includes(note.id)} onToggleStar={() => toggleStar(note.id)} />
                ))}
              </div>
            </div>
          ) : (
            <VirtualList
              items={filteredNotes}
              itemHeight={220}
              style={listContainerStyle}
              renderItem={(note, index) => (
                <div style={{ padding: '0 4px' }}>
                  <NoteCard note={note} onClick={() => navigate(`/editor/${note.id}`)} onDelete={() => trashNote(note.id)} isStarred={favorites.includes(note.id)} onToggleStar={() => toggleStar(note.id)} />
                </div>
              )}
            />
          )
        ) : (
          // 列表模式：虚拟滚动 + 拖拽排序
          filteredNotes.length <= 50 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, overflow: 'auto', flex: 1 }}>
              {filteredNotes.map((note, i) => (
                <NoteListItem
                  key={note.id}
                  note={note}
                  index={i}
                  onClick={() => navigate(`/editor/${note.id}`)}
                  onDelete={() => trashNote(note.id)}
                  isStarred={favorites.includes(note.id)}
                  onToggleStar={() => toggleStar(note.id)}
                  onDragStart={() => handleDragStart(i)}
                  onDragEnter={() => handleDragEnter(i)}
                  onDragEnd={handleDragEnd}
                  isDragging={dragIndex === i}
                />
              ))}
            </div>
          ) : (
            <VirtualList
              items={filteredNotes}
              itemHeight={68}
              style={listContainerStyle}
              renderItem={(note, index) => (
                <NoteListItem
                  note={note}
                  index={index}
                  onClick={() => navigate(`/editor/${note.id}`)}
                  onDelete={() => trashNote(note.id)}
                  isStarred={favorites.includes(note.id)}
                  onToggleStar={() => toggleStar(note.id)}
                  onDragStart={() => handleDragStart(index)}
                  onDragEnter={() => handleDragEnter(index)}
                  onDragEnd={handleDragEnd}
                  isDragging={dragIndex === index}
                />
              )}
            />
          )
        )}
      </div>
    </div>
  )
}

function NoteCard({ note, onClick, onDelete, isStarred, onToggleStar }) {
  return (
    <div
      className="glass-panel"
      style={{ padding: 20, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 12 }}
      onClick={onClick}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--fg)', lineHeight: 1.3, flex: 1 }}>
          {note.title}
        </h3>
        <button
          onClick={e => { e.stopPropagation(); onToggleStar() }}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: isStarred ? 'var(--primary)' : 'var(--muted-fg)' }}
          title={isStarred ? '取消收藏' : '收藏'}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill={isStarred ? 'var(--primary)' : 'none'} stroke="currentColor" strokeWidth="2">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>
        </button>
      </div>
      <p style={{
        fontSize: 13, color: 'var(--muted-fg)', lineHeight: 1.6,
        overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical',
      }}>
        {note.content.replace(/[#*`]/g, '').substring(0, 180)}
      </p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {note.tags.map(tag => <span key={tag} className="tag">{tag}</span>)}
        <span className="tag" style={{ marginLeft: 'auto' }}>{note.category}</span>
      </div>
      <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, color: 'var(--muted-fg)' }}>{formatTime(note.updatedAt)}</span>
        <button className="btn" style={{ padding: '4px 10px', fontSize: 12 }}
          onClick={e => { e.stopPropagation(); onDelete() }}>删除</button>
      </div>
    </div>
  )
}

function NoteListItem({ note, index, onClick, onDelete, isStarred, onToggleStar, onDragStart, onDragEnter, onDragEnd, isDragging }) {
  return (
    <div
      className="glass-panel"
      draggable
      onDragStart={onDragStart}
      onDragEnter={onDragEnter}
      onDragEnd={onDragEnd}
      onDragOver={e => e.preventDefault()}
      style={{
        padding: '14px 20px',
        cursor: isDragging ? 'grabbing' : 'grab',
        display: 'flex',
        alignItems: 'center',
        gap: 20,
        opacity: isDragging ? 0.5 : 1,
        borderLeft: isDragging ? '2px solid var(--primary)' : undefined,
        transition: 'opacity 0.2s, border-color 0.2s',
      }}
      onClick={onClick}
    >
      {/* 拖拽手柄 */}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--muted-fg)" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0, cursor: 'grab', opacity: 0.4 }}>
        <circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/>
        <circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>
      </svg>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--fg)', marginBottom: 4 }}>{note.title}</div>
        <div style={{
          fontSize: 12, color: 'var(--muted-fg)', whiteSpace: 'nowrap',
          overflow: 'hidden', textOverflow: 'ellipsis',
        }}>
          {note.content.replace(/[#*`]/g, '').substring(0, 100)}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        {note.tags.slice(0, 2).map(tag => <span key={tag} className="tag">{tag}</span>)}
      </div>
      <span className="mono" style={{ fontSize: 11, color: 'var(--muted-fg)', whiteSpace: 'nowrap' }}>
        {formatTime(note.updatedAt)}
      </span>
      <button
        onClick={e => { e.stopPropagation(); onToggleStar() }}
        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: isStarred ? 'var(--primary)' : 'var(--muted-fg)' }}
        title={isStarred ? '取消收藏' : '收藏'}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill={isStarred ? 'var(--primary)' : 'none'} stroke="currentColor" strokeWidth="2">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      </button>
      <button className="btn" style={{ padding: '4px 10px', fontSize: 12 }}
        onClick={e => { e.stopPropagation(); onDelete() }}>删除</button>
    </div>
  )
}

function formatTime(ts) {
  const diff = Date.now() - ts
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  return `${Math.floor(diff / 86400000)} 天前`
}
