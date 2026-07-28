import React, { useEffect, useState, useCallback } from 'react'
import { HashRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom'
import Effects from './components/Effects.jsx'
import Pet from './components/Pet.jsx'
import Sidebar from './components/Sidebar.jsx'
import CommandPalette from './components/CommandPalette.jsx'
import AlarmOverlay from './components/AlarmOverlay.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Editor from './pages/Editor.jsx'
import Knowledge from './pages/Knowledge.jsx'
import Favorites from './pages/Favorites.jsx'
import Trash from './pages/Trash.jsx'
import Todos from './pages/Todos.jsx'
import Pomodoro from './pages/Pomodoro.jsx'
import NovelShelf from './pages/NovelShelf.jsx'
import NovelReader from './pages/NovelReader.jsx'
import useNoteStore from './store/noteStore'
import usePomodoroStore from './store/pomodoroStore'
import useTodoStore from './store/todoStore'
import useNovelStore from './store/novelStore'
import './styles/global.css'

function AppShell() {
  const navigate = useNavigate()
  const location = useLocation()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [cmdPaletteOpen, setCmdPaletteOpen] = useState(false)

  // 初始化所有 store 的持久化数据
  useEffect(() => {
    useNoteStore.getState()._init()
    usePomodoroStore.getState()._init()
    useTodoStore.getState()._init()
    useNovelStore.getState()._init()
  }, [])

  // ===== 全局键盘快捷键 =====
  const handleGlobalKeyDown = useCallback((e) => {
    const ctrl = e.ctrlKey || e.metaKey

    // Ctrl+Shift+P 命令面板（优先判断，避免与 Ctrl+P 冲突）
    if (ctrl && e.shiftKey && e.key.toLowerCase() === 'p') {
      e.preventDefault()
      setCmdPaletteOpen(prev => !prev)
      return
    }

    if (!ctrl) return

    switch (e.key.toLowerCase()) {
      case 'n': // Ctrl+N 新建笔记
        e.preventDefault()
        {
          const note = useNoteStore.getState().addNote({ title: '新笔记', category: '未分类' })
          navigate(`/editor/${note.id}`)
        }
        break
      case 'p': // Ctrl+P 聚焦搜索（跳转到知识库页）
        e.preventDefault()
        navigate('/knowledge')
        // 延迟聚焦搜索框（等页面渲染完）
        setTimeout(() => {
          const searchInput = document.querySelector('.nexus-search-input')
          if (searchInput) searchInput.focus()
        }, 100)
        break
      case 'b': // Ctrl+B 切换侧边栏
        e.preventDefault()
        setSidebarCollapsed(prev => !prev)
        break
    }
  }, [navigate])

  useEffect(() => {
    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => window.removeEventListener('keydown', handleGlobalKeyDown)
  }, [handleGlobalKeyDown])

  return (
    <React.Fragment>
      <Effects />
      <div style={{ display: 'flex', width: '100%', height: '100vh', position: 'relative', zIndex: 1 }}>
        <Sidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(prev => !prev)} />
        <main style={{ flex: 1, overflow: 'auto', background: 'transparent' }}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/editor" element={<Editor />} />
            <Route path="/editor/:id" element={<Editor />} />
            <Route path="/knowledge" element={<Knowledge />} />
            <Route path="/todos" element={<Todos />} />
            <Route path="/pomodoro" element={<Pomodoro />} />
            <Route path="/novel-shelf" element={<NovelShelf />} />
            <Route path="/novel-reader/:id" element={<NovelReader />} />
            <Route path="/favorites" element={<Favorites />} />
            <Route path="/trash" element={<Trash />} />
          </Routes>
        </main>
      </div>
      <Pet />
      <CommandPalette open={cmdPaletteOpen} onClose={() => setCmdPaletteOpen(false)} />
      <GlobalAlarm />
    </React.Fragment>
  )
}

export default function App() {
  return (
    <HashRouter>
      <AppShell />
    </HashRouter>
  )
}

// 全局闹钟弹窗：监听番茄钟 store 的 alarmActive 状态
function GlobalAlarm() {
  const { alarmActive, alarmPhase, nextTaskTitle, nextTaskDesc, beastType, dismissAlarm, updateNextTask } = usePomodoroStore()
  return (
    <AlarmOverlay
      visible={alarmActive}
      phase={alarmPhase}
      nextTask={{ title: nextTaskTitle, description: nextTaskDesc }}
      onDismiss={dismissAlarm}
      onUpdateTask={updateNextTask}
      beastType={beastType}
    />
  )
}
