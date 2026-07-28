import React, { useEffect, useState, useRef } from 'react'
import usePomodoroStore from '../store/pomodoroStore'
import useTodoStore from '../store/todoStore'

function formatTime(secs) {
  var m = Math.floor(secs / 60)
  var s = secs % 60
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
}

function formatDateTime(ts) {
  if (!ts) return '--'
  var d = new Date(ts)
  var pad = function (n) { return String(n).padStart(2, '0') }
  return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' +
    pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
}

const BEAST_OPTIONS = [
  { value: 'qilin', label: '麒麟', color: '#ffd700' },
  { value: 'azure_dragon', label: '青龙', color: '#2dd4a0' },
  { value: 'white_tiger', label: '白虎', color: '#d0d8e8' },
  { value: 'vermilion_bird', label: '朱雀', color: '#ff6030' },
  { value: 'black_tortoise', label: '玄武', color: '#6080c0' },
]

export default function Pomodoro() {
  var store = usePomodoroStore()
  var {
    timeLeft, isRunning, isFocus, currentRound,
    completedToday, totalCompleted, focusDuration, breakDuration,
    start, pause, reset, skip, setFocusDuration, setBreakDuration, setTimeLeft, _init,
    nextTaskTitle, nextTaskDesc, nextTaskId, beastType,
    setNextTask, updateNextTask, setBeastType,
  } = store

  var todoStore = useTodoStore()

  var [showSettings, setShowSettings] = useState(false)
  var [showTaskPanel, setShowTaskPanel] = useState(false)
  var [focusMins, setFocusMins] = useState(Math.round(focusDuration / 60))
  var [breakMins, setBreakMins] = useState(Math.round(breakDuration / 60))
  var [sysTime, setSysTime] = useState(new Date())

  // 系统时间实时更新
  useEffect(function () {
    var iv = setInterval(function () { setSysTime(new Date()) }, 1000)
    return function () { clearInterval(iv) }
  }, [])

  // Escape 键关闭设置面板
  useEffect(function () {
    if (!showSettings) return
    var onKey = function (e) {
      if (e.key === 'Escape') setShowSettings(false)
    }
    window.addEventListener('keydown', onKey)
    return function () { window.removeEventListener('keydown', onKey) }
  }, [showSettings])

  useEffect(function () {
    _init()
    todoStore._init()
  }, [])

  // 同步设置值
  useEffect(function () {
    setFocusMins(Math.round(focusDuration / 60))
    setBreakMins(Math.round(breakDuration / 60))
  }, [focusDuration, breakDuration])

  // 进度百分比
  var total = isFocus ? focusDuration : breakDuration
  var progress = total > 0 ? 1 - timeLeft / total : 0

  // 圆环参数
  var size = 220
  var strokeWidth = 6
  var radius = (size - strokeWidth) / 2
  var circumference = radius * 2 * Math.PI
  var strokeDashoffset = circumference * (1 - progress)

  // 待办任务列表（用于选择下一个任务）
  var pendingTodos = todoStore.todos.filter(function (t) { return !t.completed })

  var handleSelectTodo = function (todo) {
    setNextTask({ id: todo.id, title: todo.title, description: todo.description || '' })
    setShowTaskPanel(false)
  }

  var handleManualSaveTask = function (title, desc) {
    updateNextTask(title, desc)
  }

  var pad = function (n) { return String(n).padStart(2, '0') }
  var sysTimeStr = sysTime.getFullYear() + '/' + pad(sysTime.getMonth() + 1) + '/' + pad(sysTime.getDate()) +
    ' ' + pad(sysTime.getHours()) + ':' + pad(sysTime.getMinutes()) + ':' + pad(sysTime.getSeconds())

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28, minHeight: '100vh' }}>
      {/* 系统时间条 */}
      <div className="glass-panel" style={{
        width: '100%', maxWidth: 500, padding: '10px 20px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        border: '1px solid rgba(0,240,255,0.12)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
          </svg>
          <span style={{ fontSize: 13, color: 'var(--muted-fg)' }}>系统时间</span>
        </div>
        <span className="mono" style={{ fontSize: 16, color: 'var(--primary)', fontWeight: 600, letterSpacing: '0.05em' }}>
          {sysTimeStr}
        </span>
      </div>

      {/* 顶部统计 */}
      <div style={{ display: 'flex', gap: 20, width: '100%', maxWidth: 500, justifyContent: 'center' }}>
        <div className="glass-panel" style={{ padding: '12px 24px', textAlign: 'center', flex: 1 }}>
          <div className="heading" style={{ fontSize: 24, color: isFocus ? '#ff4060' : '#22c55e' }}>{completedToday}</div>
          <div style={{ fontSize: 12, color: 'var(--muted-fg)' }}>今日完成</div>
        </div>
        <div className="glass-panel" style={{ padding: '12px 24px', textAlign: 'center', flex: 1 }}>
          <div className="heading" style={{ fontSize: 24, color: 'var(--primary)' }}>{totalCompleted}</div>
          <div style={{ fontSize: 12, color: 'var(--muted-fg)' }}>累计完成</div>
        </div>
        <div className="glass-panel" style={{ padding: '12px 24px', textAlign: 'center', flex: 1 }}>
          <div className="heading" style={{ fontSize: 24, color: '#ffb020' }}>{currentRound}/4</div>
          <div style={{ fontSize: 12, color: 'var(--muted-fg)' }}>当前轮次</div>
        </div>
      </div>

      {/* 计时器主体 */}
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} viewBox={'0 0 ' + size + ' ' + size} style={{ transform: 'rotate(-90deg)' }}>
          <circle
            cx={size / 2} cy={size / 2} r={radius}
            fill="none" stroke="var(--border)" strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2} cy={size / 2} r={radius}
            fill="none"
            stroke={isFocus ? '#ff4060' : '#22c55e'}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            style={{ transition: 'stroke-dashoffset 1s linear', filter: 'drop-shadow(0 0 8px ' + (isFocus ? '#ff4060' : '#22c55e') + ')' }}
          />
        </svg>
        <div style={{
          position: 'absolute', inset: 0,
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
        }}>
          <WheelTimePicker
            value={timeLeft}
            onChange={setTimeLeft}
            disabled={isRunning}
            color={isFocus ? '#ff4060' : '#22c55e'}
          />
          <span style={{
            fontSize: 14, color: 'var(--muted-fg)',
            marginTop: 8, fontWeight: 500,
          }}>
            {isFocus ? '专注中' : '休息中'}
          </span>
        </div>
      </div>

      {/* 控制按钮 */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', position: 'relative', zIndex: 50 }}>
        {!isRunning ? (
          <button className="btn btn-primary" style={{ padding: '12px 36px', fontSize: 16, borderRadius: '50px' }} onClick={start}>
            {timeLeft < (isFocus ? focusDuration : breakDuration) ? '继续' : '开始'}
          </button>
        ) : (
          <button className="btn" style={{ padding: '12px 36px', fontSize: 16, borderRadius: '50px', borderColor: '#ffb020', color: '#ffb020' }} onClick={pause}>
            暂停
          </button>
        )}
        <button className="btn" style={{ padding: '10px 20px', fontSize: 14 }} onClick={reset}>重置</button>
        <button className="btn" style={{ padding: '10px 20px', fontSize: 14 }} onClick={skip}>跳过</button>
        <button
          className="btn"
          style={{ padding: '10px 14px', fontSize: 14 }}
          onClick={function (e) { e.preventDefault(); e.stopPropagation(); setShowSettings(!showSettings) }}
          title="计时设置"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'none', display: 'block' }}>
            <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/>
          </svg>
        </button>
      </div>

      {/* 下一个任务卡片 */}
      <div className="glass-panel" style={{
        width: '100%', maxWidth: 500, padding: '16px 20px',
        border: '1px solid rgba(0,240,255,0.12)',
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          marginBottom: 10,
        }}>
          <span className="heading" style={{ fontSize: 13, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>
            </svg>
            下一个任务（闹钟提示时显示）
          </span>
          <button className="btn" style={{ padding: '3px 12px', fontSize: 12 }} onClick={() => setShowTaskPanel(!showTaskPanel)}>
            {showTaskPanel ? '收起' : '选择'}
          </button>
        </div>
        {nextTaskTitle ? (
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--fg)', lineHeight: 1.4 }}>
              {nextTaskTitle}
            </div>
            {nextTaskDesc && (
              <p style={{ fontSize: 13, color: 'var(--muted-fg)', margin: '4px 0 0', lineHeight: 1.5 }}>
                {nextTaskDesc}
              </p>
            )}
            {nextTaskId && (
              <span style={{ fontSize: 11, color: 'var(--primary)', marginTop: 4, display: 'inline-block' }}>
                已关联待办任务
              </span>
            )}
          </div>
        ) : (
          <p style={{ fontSize: 13, color: 'var(--muted-fg)', margin: 0 }}>
            未设置下一个任务，闹钟提醒时将显示"暂无下一个任务"
          </p>
        )}

        {/* 任务选择面板 */}
        {showTaskPanel && (
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            {pendingTodos.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                {pendingTodos.map(function (todo) {
                  var pc = todo.priority === 'high' ? '#ff4060' : todo.priority === 'medium' ? '#ffb020' : '#00f0ff'
                  return (
                    <button
                      key={todo.id}
                      className="btn"
                      style={{
                        padding: '8px 12px', fontSize: 13, textAlign: 'left',
                        display: 'flex', alignItems: 'center', gap: 8,
                        borderColor: nextTaskId === todo.id ? 'var(--primary)' : 'var(--border)',
                        background: nextTaskId === todo.id ? 'rgba(0,240,255,0.06)' : 'var(--card)',
                      }}
                      onClick={() => handleSelectTodo(todo)}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: pc, flexShrink: 0 }} />
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {todo.title}
                      </span>
                      {todo.dueDate && (
                        <span style={{ fontSize: 11, color: 'var(--muted-fg)' }}>
                          截止: {formatDateTime(todo.dueDate).split(' ')[0]}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ) : (
              <p style={{ fontSize: 12, color: 'var(--muted-fg)', textAlign: 'center', padding: '12px 0' }}>
                暂无待办任务，可在待办页面添加
              </p>
            )}
            {/* 手动输入任务 */}
            <ManualTaskEditor
              title={nextTaskTitle}
              desc={nextTaskDesc}
              onSave={handleManualSaveTask}
            />
          </div>
        )}
      </div>

      {/* 神兽主题选择 */}
      <div className="glass-panel" style={{
        width: '100%', maxWidth: 500, padding: '12px 20px',
        display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 13, color: 'var(--muted-fg)', whiteSpace: 'nowrap' }}>闹钟神兽主题：</span>
        {BEAST_OPTIONS.map(function (b) {
          var active = beastType === b.value
          return (
            <button
              key={b.value}
              className="btn"
              style={{
                padding: '4px 14px', fontSize: 12,
                borderColor: active ? b.color : 'var(--border)',
                color: active ? b.color : 'var(--muted-fg)',
                background: active ? b.color + '11' : 'var(--card)',
                boxShadow: active ? '0 0 12px ' + b.color + '33' : 'none',
              }}
              onClick={() => setBeastType(b.value)}
            >
              {b.label}
            </button>
          )
        })}
      </div>

      {/* 设置面板浮层 */}
      {showSettings && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 9998,
            background: 'rgba(0,0,0,0.45)',
            backdropFilter: 'blur(2px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            animation: 'alarm-fade-in 0.2s ease',
          }}
          onClick={function () { setShowSettings(false) }}
        >
          <div
            className="glass-panel"
            style={{
              padding: 20, width: 320,
              border: '1px solid rgba(0,240,255,0.3)',
              boxShadow: '0 8px 40px rgba(0,240,255,0.15)',
              borderRadius: 14,
            }}
            onClick={function (e) { e.stopPropagation() }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 className="heading" style={{ fontSize: 14, color: 'var(--primary)', margin: 0 }}>计时设置</h3>
              <button
                className="btn"
                style={{ padding: '2px 8px', fontSize: 14, lineHeight: 1 }}
                onClick={function () { setShowSettings(false) }}
                title="关闭"
              >×</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 14, color: 'var(--fg)' }}>专注时长</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button className="btn" style={{ padding: '2px 10px', fontSize: 13 }} onClick={() => { var v = Math.max(5, focusMins - 5); setFocusMins(v); setFocusDuration(v) }}>-</button>
                  <span className="mono" style={{ fontSize: 16, color: 'var(--primary)', width: 40, textAlign: 'center' }}>{focusMins}</span>
                  <button className="btn" style={{ padding: '2px 10px', fontSize: 13 }} onClick={() => { var v = Math.min(120, focusMins + 5); setFocusMins(v); setFocusDuration(v) }}>+</button>
                  <span style={{ fontSize: 12, color: 'var(--muted-fg)' }}>分钟</span>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 14, color: 'var(--fg)' }}>休息时长</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button className="btn" style={{ padding: '2px 10px', fontSize: 13 }} onClick={() => { var v = Math.max(1, breakMins - 1); setBreakMins(v); setBreakDuration(v) }}>-</button>
                  <span className="mono" style={{ fontSize: 16, color: '#22c55e', width: 40, textAlign: 'center' }}>{breakMins}</span>
                  <button className="btn" style={{ padding: '2px 10px', fontSize: 13 }} onClick={() => { var v = Math.min(30, breakMins + 1); setBreakMins(v); setBreakDuration(v) }}>+</button>
                  <span style={{ fontSize: 12, color: 'var(--muted-fg)' }}>分钟</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 提示 */}
      {!isRunning && completedToday === 0 && (
        <p style={{ color: 'var(--muted-fg)', fontSize: 13, textAlign: 'center', maxWidth: 300, lineHeight: 1.6 }}>
          点击「开始」进入 25 分钟专注模式，完成后自动进入休息。每完成 4 个番茄钟自动长休息。计时结束时将弹出全局闹钟提醒。
        </p>
      )}
    </div>
  )
}

// 手动任务编辑器（不关联 todo store，仅设置番茄钟的下一个任务）
function ManualTaskEditor({ title, desc, onSave }) {
  var [editing, setEditing] = useState(false)
  var [t, setT] = useState(title || '')
  var [d, setD] = useState(desc || '')

  useEffect(function () {
    setT(title || '')
    setD(desc || '')
  }, [title, desc])

  if (!editing) {
    return (
      <button
        className="btn"
        style={{ width: '100%', padding: '8px', fontSize: 12, marginTop: 8, color: 'var(--muted-fg)' }}
        onClick={() => setEditing(true)}
      >
        + 手动输入任务（不关联待办）
      </button>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
      <input
        className="input"
        placeholder="任务标题"
        value={t}
        onChange={function (e) { setT(e.target.value) }}
        style={{ fontSize: 13 }}
      />
      <textarea
        className="input"
        placeholder="任务描述（可选）"
        rows={2}
        value={d}
        onChange={function (e) { setD(e.target.value) }}
        style={{ resize: 'vertical', fontSize: 12 }}
      />
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn" style={{ padding: '4px 12px', fontSize: 12 }} onClick={() => setEditing(false)}>取消</button>
        <button className="btn btn-primary" style={{ padding: '4px 12px', fontSize: 12 }} onClick={() => { onSave(t.trim() || '未命名任务', d.trim()); setEditing(false) }}>保存</button>
      </div>
    </div>
  )
}

// ===== 滚轮转盘时间选择器 =====
// 三列：小时 / 分钟 / 秒，支持滚轮滚动、鼠标拖动、点击输入
function WheelTimePicker({ value, onChange, disabled, color }) {
  var totalSec = value
  var hh = Math.floor(totalSec / 3600)
  var mm = Math.floor((totalSec % 3600) / 60)
  var ss = totalSec % 60

  // 设置某一位的值
  var setPart = function (part, val) {
    if (disabled) return
    var newHh = hh, newMm = mm, newSs = ss
    if (part === 'hh') newHh = Math.max(0, Math.min(99, val))
    else if (part === 'mm') newMm = Math.max(0, Math.min(59, val))
    else if (part === 'ss') newSs = Math.max(0, Math.min(59, val))
    onChange(newHh * 3600 + newMm * 60 + newSs)
  }

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 2,
      cursor: disabled ? 'default' : 'pointer',
      userSelect: 'none',
    }}>
      <WheelColumn
        value={hh} min={0} max={99} disabled={disabled}
        color={color} onChange={function (v) { setPart('hh', v) }}
        label="时"
      />
      <Colon color={color} />
      <WheelColumn
        value={mm} min={0} max={59} disabled={disabled}
        color={color} onChange={function (v) { setPart('mm', v) }}
        label="分"
      />
      <Colon color={color} />
      <WheelColumn
        value={ss} min={0} max={59} disabled={disabled}
        color={color} onChange={function (v) { setPart('ss', v) }}
        label="秒"
      />
    </div>
  )
}

// 冒号分隔
function Colon({ color }) {
  return <span className="heading" style={{ fontSize: 48, color, lineHeight: 1, padding: '0 2px' }}>:</span>
}

// 单列滚轮
function WheelColumn({ value, min, max, disabled, color, onChange, label }) {
  var scrollRef = useRef(null)
  var itemHeight = 56
  var visibleCount = 5  // 显示 5 项（上2 + 当前 + 下2）
  var pad = function (n) { return String(n).padStart(2, '0') }

  // 拖动状态
  var dragStateRef = useRef({ dragging: false, startY: 0, startValue: 0, moved: false })
  var [editing, setEditing] = useState(false)
  var [editVal, setEditVal] = useState('')
  var inputRef = useRef(null)

  // 用 native 事件监听滚轮，避免 React onWheel 的 passive 问题
  useEffect(function () {
    var el = scrollRef.current
    if (!el) return
    var wheelHandler = function (e) {
      if (disabled || editing) return
      e.preventDefault()
      var delta = e.deltaY > 0 ? -1 : 1
      // 快速滚动时加大步长
      if (Math.abs(e.deltaY) > 50) delta = delta * 3
      var newVal = value + delta
      if (newVal < min) newVal = max
      if (newVal > max) newVal = min
      onChange(newVal)
    }
    el.addEventListener('wheel', wheelHandler, { passive: false })
    return function () { el.removeEventListener('wheel', wheelHandler) }
  }, [value, min, max, disabled, editing, onChange])

  // 进入编辑模式
  var startEdit = function (e) {
    if (disabled) return
    e.stopPropagation()
    setEditVal(String(value))
    setEditing(true)
    setTimeout(function () {
      if (inputRef.current) {
        inputRef.current.focus()
        inputRef.current.select()
      }
    }, 10)
  }

  var commitEdit = function () {
    var v = parseInt(editVal, 10)
    if (isNaN(v)) v = value
    if (v < min) v = min
    if (v > max) v = max
    onChange(v)
    setEditing(false)
  }

  var cancelEdit = function () { setEditing(false) }

  // 拖动处理
  var handleMouseDown = function (e) {
    if (disabled || editing) return
    e.preventDefault()
    dragStateRef.current = {
      dragging: true, startY: e.clientY, startValue: value, moved: false,
    }
    var onMove = function (ev) {
      if (!dragStateRef.current.dragging) return
      var dy = ev.clientY - dragStateRef.current.startY
      if (Math.abs(dy) > 4) dragStateRef.current.moved = true
      // 每拖动 itemHeight 像素变化 1
      var steps = Math.round(dy / itemHeight)
      var newVal = dragStateRef.current.startValue - steps
      // 循环
      while (newVal < min) newVal += (max - min + 1)
      while (newVal > max) newVal -= (max - min + 1)
      onChange(newVal)
    }
    var onUp = function () {
      dragStateRef.current.dragging = false
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  // 触摸拖动
  var handleTouchStart = function (e) {
    if (disabled || editing) return
    var touch = e.touches[0]
    dragStateRef.current = {
      dragging: true, startY: touch.clientY, startValue: value, moved: false,
    }
    var onMove = function (ev) {
      if (!dragStateRef.current.dragging) return
      var t = ev.touches[0]
      var dy = t.clientY - dragStateRef.current.startY
      if (Math.abs(dy) > 4) dragStateRef.current.moved = true
      var steps = Math.round(dy / itemHeight)
      var newVal = dragStateRef.current.startValue - steps
      while (newVal < min) newVal += (max - min + 1)
      while (newVal > max) newVal -= (max - min + 1)
      onChange(newVal)
    }
    var onEnd = function () {
      dragStateRef.current.dragging = false
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
    }
    document.addEventListener('touchmove', onMove, { passive: false })
    document.addEventListener('touchend', onEnd)
  }

  if (editing) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <input
          ref={inputRef}
          type="number"
          min={min}
          max={max}
          value={editVal}
          onChange={function (e) { setEditVal(e.target.value) }}
          onKeyDown={function (e) {
            if (e.key === 'Enter') { e.preventDefault(); commitEdit() }
            else if (e.key === 'Escape') { e.preventDefault(); cancelEdit() }
          }}
          onBlur={commitEdit}
          className="heading"
          style={{
            width: 72, fontSize: 48, lineHeight: 1, color,
            background: 'transparent', border: '1px solid ' + color,
            borderRadius: 6, textAlign: 'center', outline: 'none',
            fontFamily: "'Orbitron', sans-serif", letterSpacing: '0.05em',
            margin: 0, padding: '2px 4px',
          }}
        />
        <span style={{ fontSize: 10, color: 'var(--muted-fg)', marginTop: 2 }}>{label}</span>
      </div>
    )
  }

  // 构建显示的数字列表（当前值上下各 2 个）
  var nums = []
  for (var i = -2; i <= 2; i++) {
    var n = value + i
    while (n < min) n += (max - min + 1)
    while (n > max) n -= (max - min + 1)
    nums.push(n)
  }

  return (
    <div
      ref={scrollRef}
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onDoubleClick={startEdit}
      style={{
        position: 'relative',
        width: 72, height: itemHeight * visibleCount,
        overflow: 'hidden', cursor: disabled ? 'default' : 'ns-resize',
        borderRadius: 8,
      }}
      title={disabled ? '计时中无法调整' : '滚轮/拖动调整，双击输入'}
    >
      {/* 顶部/底部渐变遮罩 */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: itemHeight * 1.5,
        background: 'linear-gradient(180deg, rgba(10,14,23,0.95) 0%, rgba(10,14,23,0.3) 100%)',
        pointerEvents: 'none', zIndex: 3,
      }} />
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, height: itemHeight * 1.5,
        background: 'linear-gradient(0deg, rgba(10,14,23,0.95) 0%, rgba(10,14,23,0.3) 100%)',
        pointerEvents: 'none', zIndex: 3,
      }} />

      {/* 中间选中高亮条 */}
      <div style={{
        position: 'absolute', top: '50%', left: 0, right: 0,
        height: itemHeight, transform: 'translateY(-50%)',
        background: color + '12', borderTop: '1px solid ' + color + '33',
        borderBottom: '1px solid ' + color + '33',
        pointerEvents: 'none', zIndex: 2,
      }} />

      {/* 数字列表 */}
      <div style={{
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        height: '100%', paddingTop: 0,
      }}>
        {nums.map(function (n, idx) {
          var isCenter = idx === 2
          return (
            <div
              key={idx}
              className="heading"
              style={{
                height: itemHeight, lineHeight: itemHeight + 'px',
                fontSize: isCenter ? 48 : 32,
                color: isCenter ? color : 'var(--muted-fg)',
                opacity: isCenter ? 1 : 0.35,
                fontWeight: isCenter ? 700 : 400,
                fontFamily: "'Orbitron', sans-serif", letterSpacing: '0.05em',
                transition: 'all 0.15s ease',
              }}
            >
              {pad(n)}
            </div>
          )
        })}
      </div>

      {/* 标签 */}
      <span style={{
        position: 'absolute', bottom: -18, left: 0, right: 0,
        textAlign: 'center', fontSize: 10, color: 'var(--muted-fg)',
        pointerEvents: 'none',
      }}>
        {label}
      </span>
    </div>
  )
}
