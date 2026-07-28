import React from 'react'
import useNoteStore from '../store/noteStore'

export default function Trash() {
  const { trash, restoreNote, permanentDelete, emptyTrash } = useNoteStore()

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 24, minHeight: '100vh' }}>
      {/* 标题栏 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--muted-fg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.6">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
          </svg>
          <h1 className="heading" style={{ fontSize: 20, color: 'var(--fg)' }}>回收站</h1>
          <span className="mono" style={{ fontSize: 13, color: 'var(--muted-fg)', padding: '4px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
            {trash.length} 项
          </span>
        </div>
        {trash.length > 0 && (
          <button className="btn" onClick={emptyTrash} style={{ borderColor: '#ef4444', color: '#ef4444' }}>
            清空回收站
          </button>
        )}
      </div>

      {/* 回收站列表 */}
      {trash.length === 0 ? (
        <div className="glass-panel" style={{ padding: 80, textAlign: 'center' }}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--muted-fg)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ margin: '0 auto 20px', display: 'block', opacity: 0.3 }}>
            <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
          </svg>
          <div style={{ color: 'var(--muted-fg)', fontSize: 15, marginBottom: 8 }}>回收站为空</div>
          <div style={{ color: 'var(--muted-fg)', fontSize: 13, opacity: 0.6 }}>删除的笔记会在这里保留 30 天</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {trash.map(note => (
            <div
              key={note.id}
              className="glass-panel"
              style={{
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                gap: 20,
              }}
            >
              {/* 内容区 */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--fg)', marginBottom: 4 }}>{note.title}</div>
                <div style={{
                  fontSize: 12, color: 'var(--muted-fg)', whiteSpace: 'nowrap',
                  overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {note.content.replace(/[#*`]/g, '').substring(0, 100)}
                </div>
              </div>
              {/* 标签 */}
              <div style={{ display: 'flex', gap: 6 }}>
                {note.tags.slice(0, 2).map(tag => <span key={tag} className="tag">{tag}</span>)}
              </div>
              {/* 删除时间 */}
              <span className="mono" style={{ fontSize: 11, color: 'var(--muted-fg)', whiteSpace: 'nowrap' }}>
                {note.deletedAt ? `删除于 ${formatTime(note.deletedAt)}` : ''}
              </span>
              {/* 操作按钮 */}
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" onClick={() => restoreNote(note.id)} style={{ padding: '6px 14px', fontSize: 13 }}>
                  恢复
                </button>
                <button className="btn" onClick={() => permanentDelete(note.id)}
                  style={{ padding: '6px 14px', fontSize: 13, borderColor: '#ef4444', color: '#ef4444' }}>
                  永久删除
                </button>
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
