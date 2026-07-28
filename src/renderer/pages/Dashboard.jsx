import React, { useState, useMemo, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import useNoteStore from '../store/noteStore'

const QUOTES = [
  { text: '学而不思则罔，思而不学则殆。', author: '孔子' },
  { text: '千里之行，始于足下。', author: '老子' },
  { text: '知之者不如好之者，好之者不如乐之者。', author: '孔子' },
  { text: '不积跬步，无以至千里。', author: '荀子' },
  { text: '天行健，君子以自强不息。', author: '《周易》' },
  { text: '业精于勤，荒于嬉；行成于思，毁于随。', author: '韩愈' },
  { text: '读书破万卷，下笔如有神。', author: '杜甫' },
  { text: '路漫漫其修远兮，吾将上下而求索。', author: '屈原' },
  { text: '温故而知新，可以为师矣。', author: '孔子' },
  { text: '三人行，必有我师焉。', author: '孔子' },
  { text: '宝剑锋从磨砺出，梅花香自苦寒来。', author: '佚名' },
  { text: '书山有路勤为径，学海无涯苦作舟。', author: '韩愈' },
  { text: '一寸光阴一寸金，寸金难买寸光阴。', author: '《增广贤文》' },
  { text: '生活不是等待风暴过去，而是学会在雨中翩翩起舞。', author: '维维安·格林' },
  { text: '今天是你余生中最年轻的一天。', author: '佚名' },
  { text: '行动是治愈恐惧的良药。', author: '威廉·詹姆斯' },
  { text: '专注是智慧的源泉。', author: '爱默生' },
  { text: '简单是终极的复杂。', author: '达芬奇' },
  { text: '做你害怕做的事，恐惧就会消失。', author: '拉尔夫·沃尔多·爱默生' },
  { text: '种一棵树最好的时间是十年前，其次是现在。', author: '中国谚语' },
]

export default function Dashboard() {
  const navigate = useNavigate()
  const { notes, stats, getCategories, trashNote, toggleStar, favorites } = useNoteStore()
  const categories = getCategories()
  const recentNotes = [...notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6)
  const [searchText, setSearchText] = useState('')
  const debounceTimer = useRef(null)
  const handleDashboardSearch = useCallback((e) => {
    const val = e.target.value
    setSearchText(val)
    if (debounceTimer.current) clearTimeout(debounceTimer.current)
    debounceTimer.current = setTimeout(() => {
      if (val.trim()) navigate(`/knowledge?q=${encodeURIComponent(val)}`)
    }, 500)
  }, [navigate])

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 24, minHeight: '100vh' }}>
      {/* 系统状态栏 */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '10px 20px',
        borderBottom: '1px solid var(--border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 13 }}>
          <StatusDot label="系统在线" color="#22c55e" />
          <StatusDot label="已同步" color="var(--primary)" />
          <span className="mono" style={{ color: 'var(--muted-fg)' }}>2.4 GB / 10 GB</span>
        </div>
        <span className="mono" style={{ color: 'var(--muted-fg)', fontSize: 13 }}>
          {new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })}
        </span>
      </div>

      {/* 快速统计 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
        <StatCard label="笔记总数" value={stats.totalNotes} icon="📄" />
        <StatCard label="知识库" value={stats.totalCategories} icon="📂" />
        <StatCard label="今日编辑" value={stats.todayEdits} icon="✏️" />
        <StatCard label="本周新增" value={stats.weekNew} icon="🆕" />
      </div>

      {/* 快速操作栏 */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <button className="btn btn-primary" onClick={() => {
          const note = useNoteStore.getState().addNote({ title: '新笔记', category: '未分类' })
          navigate(`/editor/${note.id}`)
        }}>
          + 新建笔记
        </button>
        <button className="btn">导入</button>
        <div style={{ flex: 1 }} />
        <input className="input nexus-search-input" placeholder="搜索笔记... (Ctrl+P)" style={{ maxWidth: 300 }}
          value={searchText}
          onChange={handleDashboardSearch}
          onKeyDown={e => { if (e.key === 'Enter' && searchText.trim()) navigate(`/knowledge?q=${encodeURIComponent(searchText)}`) }}
        />
      </div>

      {/* 主要内容区 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 24, flex: 1 }}>
        {/* 最近笔记 */}
        <div>
          <h2 className="heading" style={{ fontSize: 16, marginBottom: 16, color: 'var(--fg)' }}>
            最近笔记
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}>
            {recentNotes.map(note => (
              <div
                key={note.id}
                className="glass-panel"
                style={{ padding: 16, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10 }}
                onClick={() => navigate(`/editor/${note.id}`)}
              >
                <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--fg)', lineHeight: 1.3 }}>
                  {note.title}
                </h3>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -4 }}>
                  <button
                    onClick={e => { e.stopPropagation(); toggleStar(note.id) }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: favorites.includes(note.id) ? 'var(--primary)' : 'var(--muted-fg)' }}
                    title={favorites.includes(note.id) ? '取消收藏' : '收藏'}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill={favorites.includes(note.id) ? 'var(--primary)' : 'none'} stroke="currentColor" strokeWidth="2">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                    </svg>
                  </button>
                </div>
                <p style={{
                  fontSize: 13,
                  color: 'var(--muted-fg)',
                  lineHeight: 1.5,
                  overflow: 'hidden',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                }}>
                  {note.content.replace(/[#*`]/g, '').substring(0, 120)}
                </p>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {note.tags.slice(0, 3).map(tag => (
                    <span key={tag} className="tag">{tag}</span>
                  ))}
                </div>
                <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--muted-fg)' }}>
                    {formatTime(note.updatedAt)}
                  </span>
                  <button
                    className="btn"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={e => { e.stopPropagation(); trashNote(note.id) }}
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 侧面板：分类 + 知识图谱 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* 分类概览 */}
          <div className="glass-panel" style={{ padding: 20 }}>
            <h3 className="heading" style={{ fontSize: 14, marginBottom: 16, color: 'var(--fg)' }}>
              知识分类
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {categories.map(cat => (
                <div
                  key={cat.name}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--muted)',
                    borderLeft: '2px solid var(--primary)',
                    cursor: 'pointer',
                  }}
                  onClick={() => navigate('/knowledge')}
                >
                  <span style={{ fontSize: 14, color: 'var(--fg)' }}>{cat.name}</span>
                  <span className="mono" style={{ fontSize: 12, color: 'var(--muted-fg)' }}>{cat.count} 篇</span>
                </div>
              ))}
            </div>
          </div>

          {/* 知识图谱（简化 CSS 版） */}
          <div className="glass-panel" style={{ padding: 20, flex: 1 }}>
            <h3 className="heading" style={{ fontSize: 14, marginBottom: 16, color: 'var(--fg)' }}>
              知识图谱
            </h3>
            <KnowledgeGraph categories={categories} />
          </div>
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value, icon }) {
  return (
    <div className="glass-panel" style={{ padding: 20, textAlign: 'center' }}>
      <div style={{ fontSize: 28, marginBottom: 4 }}>{icon}</div>
      <div className="heading" style={{ fontSize: 32, color: 'var(--primary)', lineHeight: 1.2 }}>
        {value}
      </div>
      <div style={{ fontSize: 13, color: 'var(--muted-fg)', marginTop: 4 }}>{label}</div>
    </div>
  )
}

function StatusDot({ label, color }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{
        width: 8, height: 8, borderRadius: '50%', background: color,
        boxShadow: `0 0 8px ${color}`,
      }} />
      <span style={{ color: 'var(--muted-fg)' }}>{label}</span>
    </div>
  )
}

function KnowledgeGraph({ categories }) {
  const nodes = categories.slice(0, 8)
  const cx = 130, cy = 110, r = 80

  return (
    <svg width="260" height="220" viewBox="0 0 260 220" style={{ display: 'block', margin: '0 auto' }}>
      {/* 中心节点 */}
      <circle cx={cx} cy={cy} r="22" fill="none" stroke="var(--primary)" strokeWidth="1.5" opacity="0.6" />
      <text x={cx} y={cy + 4} textAnchor="middle" fill="var(--primary)" fontSize="9" fontFamily="Orbitron" fontWeight="600">
        NEXUS
      </text>
      {/* 连线和节点 */}
      {nodes.map((node, i) => {
        const angle = (i / nodes.length) * Math.PI * 2 - Math.PI / 2
        const x = cx + r * Math.cos(angle)
        const y = cy + r * Math.sin(angle)
        return (
          <g key={node.name}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="var(--edge)" strokeWidth="1" />
            <circle cx={x} cy={y} r="16" fill="var(--muted)" stroke="var(--border)" strokeWidth="1" />
            <text x={x} y={y + 4} textAnchor="middle" fill="var(--card-fg)" fontSize="8" fontFamily="Rajdhani" fontWeight="500">
              {node.name.length > 4 ? node.name.slice(0, 4) : node.name}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function formatTime(ts) {
  const diff = Date.now() - ts
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  return `${Math.floor(diff / 86400000)} 天前`
}
