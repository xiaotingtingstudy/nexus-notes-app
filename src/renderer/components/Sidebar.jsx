import React from 'react'
import { NavLink } from 'react-router-dom'
import usePetStore from '../store/petStore'
import QuickNote from './QuickNote.jsx'

// 宠物显示模式：显示 / 隐藏（只收起）/ 关闭（停止渲染与定时器）
const PET_MODE_OPTIONS = [
  { value: 'visible', label: '显示' },
  { value: 'hidden', label: '隐藏' },
  { value: 'closed', label: '关闭' },
]
const PET_MODE_LABELS = { visible: '显示', hidden: '隐藏', closed: '关闭' }

const navItems = [
  { path: '/', label: '仪表盘', icon: DashboardIcon },
  { path: '/editor', label: '编辑器', icon: EditorIcon },
  { path: '/knowledge', label: '知识库', icon: KnowledgeIcon },
  { path: '/novel-shelf', label: '阅读', icon: NovelIcon },
  { path: '/todos', label: '待办任务', icon: TodoIcon },
  { path: '/pomodoro', label: '番茄钟', icon: PomodoroIcon },
  { path: '/favorites', label: '收藏', icon: StarIcon },
  { path: '/trash', label: '回收站', icon: TrashIcon },
]

export default function Sidebar({ collapsed, onToggle }) {
  const [showQuickNote, setShowQuickNote] = React.useState(false)
  const petMode = usePetStore(s => s.displayMode) || 'visible'
  const setPetDisplayMode = usePetStore(s => s.setDisplayMode)
  const nextPetMode = PET_MODE_OPTIONS[(PET_MODE_OPTIONS.findIndex(o => o.value === petMode) + 1) % PET_MODE_OPTIONS.length].value
  const w = collapsed ? 56 : 220
  return (
    <React.Fragment>
    <aside style={{
      width: w,
      minWidth: w,
      height: '100vh',
      background: 'var(--card)',
      borderRight: '1px solid var(--border)',
      display: 'flex',
      flexDirection: 'column',
      padding: 0,
      userSelect: 'none',
      transition: 'width 0.25s ease, min-width 0.25s ease',
      overflow: 'hidden',
    }}>
      {/* Logo + 折叠按钮 */}
      <div style={{
        padding: collapsed ? '16px 12px' : '24px 20px 16px',
        borderBottom: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        justifyContent: collapsed ? 'center' : 'flex-start',
      }}>
        {!collapsed && (
          <React.Fragment>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
              <path d="M10 0L20 10L10 20L0 10L10 0Z" fill="var(--primary)" opacity="0.9"/>
            </svg>
            <span className="heading" style={{
              fontSize: 18,
              fontWeight: 700,
              color: 'var(--primary)',
              letterSpacing: '0.1em',
            }}>
              NEXUS
            </span>
          </React.Fragment>
        )}
        <button
          onClick={onToggle}
          title={collapsed ? '展开侧边栏' : '折叠侧边栏'}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 4,
            color: 'var(--muted-fg)',
            marginLeft: collapsed ? 0 : 'auto',
            transition: 'color 0.2s',
          }}
          onMouseEnter={e => e.currentTarget.style.color = 'var(--primary)'}
          onMouseLeave={e => e.currentTarget.style.color = 'var(--muted-fg)'}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            style={{ transition: 'transform 0.25s ease', transform: collapsed ? 'rotate(180deg)' : 'none' }}>
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>
      </div>

      {/* 导航列表 */}
      <nav style={{ flex: 1, padding: '12px 0', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {navItems.map(item => (
          <NavLink
            key={item.path}
            to={item.path}
            title={collapsed ? item.label : undefined}
            style={({ isActive }) => ({
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: collapsed ? '10px 0' : '10px 20px',
              color: isActive ? 'var(--primary)' : 'var(--muted-fg)',
              background: isActive ? 'rgba(0, 240, 255, 0.06)' : 'transparent',
              borderLeft: isActive ? '2px solid var(--primary)' : '2px solid transparent',
              textDecoration: 'none',
              fontSize: 15,
              fontWeight: 500,
              transition: 'all 0.2s ease',
              justifyContent: collapsed ? 'center' : 'flex-start',
            })}
          >
            <item.icon />
            {!collapsed && <span>{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* 快捷速记按钮 */}
      {collapsed ? (
        <div style={{ padding: '0 12px', display: 'flex', justifyContent: 'center' }}>
          <button
            className="btn"
            style={{ width: 32, height: 32, padding: 0, justifyContent: 'center', borderStyle: 'dashed', color: 'var(--primary)', fontSize: 18 }}
            onClick={() => setShowQuickNote(true)}
            title="快捷速记"
          >
            +
          </button>
        </div>
      ) : (
        <div style={{ padding: '0 20px' }}>
          <button
            className="btn"
            style={{ width: '100%', justifyContent: 'center', borderStyle: 'dashed', color: 'var(--primary)' }}
            onClick={() => setShowQuickNote(true)}
          >
            + 快捷速记
          </button>
        </div>
      )}

      {/* 宠物显示控制（隐藏/关闭后仍可从这里恢复） */}
      <div style={{
        padding: collapsed ? '8px 0' : '10px 20px',
        borderTop: '1px solid var(--border)',
        display: 'flex', flexDirection: 'column', gap: 6,
        alignItems: collapsed ? 'center' : 'stretch',
      }}>
        {collapsed ? (
          <button
            onClick={() => setPetDisplayMode(nextPetMode)}
            title={`宠物：${PET_MODE_LABELS[petMode]}（点击切换为${PET_MODE_LABELS[nextPetMode]}）`}
            style={{
              width: 32, height: 26, padding: 0, cursor: 'pointer',
              background: 'var(--muted)', color: petMode === 'visible' ? 'var(--primary)' : 'var(--muted-fg)',
              border: '1px solid var(--border)', borderRadius: 4, fontSize: 11,
              fontFamily: "'Rajdhani',sans-serif",
            }}
          >
            宠
          </button>
        ) : (
          <React.Fragment>
            <div style={{ fontSize: 11, color: 'var(--muted-fg)' }}>神兽宠物</div>
            <div style={{ display: 'flex', gap: 4 }}>
              {PET_MODE_OPTIONS.map(option => (
                <button
                  key={option.value}
                  onClick={() => setPetDisplayMode(option.value)}
                  style={{
                    flex: 1, padding: '3px 0', cursor: 'pointer', fontSize: 11,
                    fontFamily: "'Rajdhani',sans-serif",
                    background: petMode === option.value ? 'rgba(0,240,255,0.10)' : 'var(--muted)',
                    color: petMode === option.value ? 'var(--primary)' : 'var(--muted-fg)',
                    border: '1px solid ' + (petMode === option.value ? 'var(--primary)' : 'var(--border)'),
                    borderRadius: 4,
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </React.Fragment>
        )}
      </div>

      {/* 用户信息 */}
      <div style={{
        padding: collapsed ? '16px 12px' : '16px 20px',
        borderTop: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        justifyContent: collapsed ? 'center' : 'flex-start',
      }}>
        <div style={{
          width: 32,
          height: 32,
          borderRadius: '50%',
          border: '1px solid var(--primary)',
          background: 'var(--muted)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--primary)',
          fontSize: 13,
          fontWeight: 700,
          fontFamily: "'Orbitron', sans-serif",
        }}>
          E
        </div>
        {!collapsed && <span style={{ color: 'var(--fg)', fontSize: 14 }}>Explorer</span>}
      </div>
    </aside>
      {showQuickNote && <QuickNote onClose={() => setShowQuickNote(false)} />}
    </React.Fragment>
  )
}

function DashboardIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
      <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
    </svg>
  )
}

function EditorIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/>
    </svg>
  )
}

function KnowledgeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>
      <path d="M8 7h8M8 11h6"/>
    </svg>
  )
}

function StarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
    </svg>
  )
}

function TodoIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>
    </svg>
  )
}

function PomodoroIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
    </svg>
  )
}

function NovelIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
      <path d="M9 7h7"/><path d="M9 11h5"/>
    </svg>
  )
}
