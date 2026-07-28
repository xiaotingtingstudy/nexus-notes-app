import React, { useState, useRef, useEffect } from 'react'
import useNoteStore from '../store/noteStore'

export default function QuickNote({ onClose }) {
  var addNote = useNoteStore(function (s) { return s.addNote })
  var inputRef = useRef(null)
  var textareaRef = useRef(null)
  var [title, setTitle] = useState('')
  var [content, setContent] = useState('')
  var [saved, setSaved] = useState(false)

  useEffect(function () {
    if (textareaRef.current) textareaRef.current.focus()
  }, [])

  var handleSave = function () {
    if (!content.trim() && !title.trim()) {
      if (onClose) onClose()
      return
    }
    addNote({
      title: title.trim() || '速记 ' + new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
      content: content.trim(),
      category: '速记',
      tags: ['速记'],
    })
    setSaved(true)
    setTimeout(function () {
      if (onClose) onClose()
    }, 600)
  }

  var handleKeyDown = function (e) {
    if (e.key === 'Escape') {
      if (onClose) onClose()
    }
    // Ctrl+Enter 保存
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      handleSave()
    }
  }

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 9998,
        background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={function (e) { if (e.target === e.currentTarget && onClose) onClose() }}
      onKeyDown={handleKeyDown}
    >
      <div
        className="glass-panel"
        style={{
          width: 440, maxWidth: '90vw',
          padding: 24,
          border: '1px solid rgba(0,240,255,0.15)',
          boxShadow: '0 0 40px rgba(0,240,255,0.06)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 className="heading" style={{ fontSize: 15, color: 'var(--primary)' }}>
            {saved ? '已保存' : '快捷速记'}
          </h3>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span className="mono" style={{ fontSize: 11, color: 'var(--muted-fg)' }}>Ctrl+Enter 保存</span>
            <button
              style={{ background: 'none', border: 'none', color: 'var(--muted-fg)', cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: 4 }}
              onClick={onClose}
            >
              x
            </button>
          </div>
        </div>

        {saved ? (
          <div style={{ textAlign: 'center', padding: '20px 0', color: '#22c55e', fontSize: 15 }}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ margin: '0 auto 8px', display: 'block' }}>
              <polyline points="20 6 9 17 4 12"/>
            </svg>
            速记已保存到知识库
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              ref={inputRef}
              className="input"
              placeholder="标题（可选）"
              value={title}
              onChange={function (e) { setTitle(e.target.value) }}
            />
            <textarea
              ref={textareaRef}
              className="input"
              placeholder="记录点什么..."
              rows={6}
              value={content}
              onChange={function (e) { setContent(e.target.value) }}
              style={{ resize: 'vertical', minHeight: 100 }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" onClick={onClose}>取消</button>
              <button className="btn btn-primary" onClick={handleSave}>保存</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
