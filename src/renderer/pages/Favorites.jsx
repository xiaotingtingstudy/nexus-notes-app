import React from 'react'
import { useNavigate } from 'react-router-dom'
import useNoteStore from '../store/noteStore'

export default function Favorites() {
  const navigate = useNavigate()
  const { getStarredNotes, toggleStar } = useNoteStore()
  const starredNotes = getStarredNotes()

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 24, minHeight: '100vh' }}>
      {/* 标题栏 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="var(--primary)" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.8">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>
          <h1 className="heading" style={{ fontSize: 20, color: 'var(--fg)' }}>收藏笔记</h1>
          <span className="mono" style={{ fontSize: 13, color: 'var(--muted-fg)', padding: '4px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
            {starredNotes.length} 篇
          </span>
        </div>
      </div>

      {/* 收藏列表 */}
      {starredNotes.length === 0 ? (
        <div className="glass-panel" style={{ padding: 80, textAlign: 'center' }}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--muted-fg)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ margin: '0 auto 20px', display: 'block', opacity: 0.3 }}>
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>
          <div style={{ color: 'var(--muted-fg)', fontSize: 15, marginBottom: 8 }}>暂无收藏笔记</div>
          <div style={{ color: 'var(--muted-fg)', fontSize: 13, opacity: 0.6 }}>在笔记编辑器中点击星标即可收藏</div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          {starredNotes.map(note => (
            <div
              key={note.id}
              className="glass-panel"
              style={{ padding: 20, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 12 }}
              onClick={() => navigate(`/editor/${note.id}`)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--fg)', lineHeight: 1.3, flex: 1 }}>
                  {note.title}
                </h3>
                <button
                  onClick={e => { e.stopPropagation(); toggleStar(note.id) }}
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer', padding: 4,
                    color: 'var(--primary)', flexShrink: 0,
                  }}
                  title="取消收藏"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="var(--primary)" stroke="var(--primary)" strokeWidth="2">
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
              </div>
              <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="mono" style={{ fontSize: 11, color: 'var(--muted-fg)' }}>{formatTime(note.updatedAt)}</span>
                <span className="tag">{note.category}</span>
              </div>
            </div>
          ))}
        </div>
      )}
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
