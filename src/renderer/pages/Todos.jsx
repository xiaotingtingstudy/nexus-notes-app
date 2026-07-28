import React, { useState, useEffect, useRef } from 'react'
import useTodoStore from '../store/todoStore'

const PRIORITY_LABELS = { high: '紧急', medium: '普通', low: '低优' }
const PRIORITY_COLORS = { high: '#ff4060', medium: '#ffb020', low: '#00f0ff' }

// 时间戳转 datetime-local 输入框值
function tsToDatetimeLocal(ts) {
  if (!ts) return ''
  var d = new Date(ts)
  var pad = function (n) { return String(n).padStart(2, '0') }
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    'T' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}

// datetime-local 输入框值转时间戳
function datetimeLocalToTs(val) {
  if (!val) return null
  return new Date(val).getTime()
}

export default function Todos() {
  const {
    todos, addTodo, updateTodo, completeTodo, restoreTodo,
    deleteTodo, clearCompleted, getStats, _init, PRIORITY_COLORS: storePC,
  } = useTodoStore()

  useEffect(() => { _init() }, [])

  const [activeTab, setActiveTab] = useState('pending')
  const [showAdd, setShowAdd] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterPriority, setFilterPriority] = useState('all')
  const addInputRef = useRef(null)

  const stats = getStats()
  const pendingTodos = todos.filter(t => !t.completed)
    .filter(t => filterPriority === 'all' || t.priority === filterPriority)
    .filter(t => !searchQuery || t.title.includes(searchQuery) || (t.description && t.description.includes(searchQuery)))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  const historyTodos = todos.filter(t => t.completed)
    .filter(t => !searchQuery || t.title.includes(searchQuery) || (t.description && t.description.includes(searchQuery)))
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0))

  // 新增任务表单
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newPriority, setNewPriority] = useState('medium')
  const [newTags, setNewTags] = useState('')
  const [newStartDate, setNewStartDate] = useState('')
  const [newDueDate, setNewDueDate] = useState('')

  // 编辑表单
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editPriority, setEditPriority] = useState('medium')
  const [editStartDate, setEditStartDate] = useState('')
  const [editDueDate, setEditDueDate] = useState('')

  useEffect(() => {
    if (showAdd && addInputRef.current) addInputRef.current.focus()
    if (showAdd) {
      // 默认开始时间=当前
      setNewStartDate(tsToDatetimeLocal(Date.now()))
    }
  }, [showAdd])

  useEffect(() => {
    if (editingId) {
      const t = todos.find(x => x.id === editingId)
      if (t) {
        setEditTitle(t.title)
        setEditDesc(t.description || '')
        setEditPriority(t.priority)
        setEditStartDate(tsToDatetimeLocal(t.startDate))
        setEditDueDate(tsToDatetimeLocal(t.dueDate))
      }
    }
  }, [editingId])

  var handleAdd = function () {
    if (!newTitle.trim()) return
    var tags = newTags.split(/[,，]/).map(s => s.trim()).filter(Boolean)
    addTodo({
      title: newTitle.trim(),
      description: newDesc.trim(),
      priority: newPriority,
      tags,
      startDate: datetimeLocalToTs(newStartDate) || Date.now(),
      dueDate: datetimeLocalToTs(newDueDate),
    })
    setNewTitle('')
    setNewDesc('')
    setNewPriority('medium')
    setNewTags('')
    setNewStartDate('')
    setNewDueDate('')
    setShowAdd(false)
  }

  var handleSaveEdit = function () {
    if (!editingId || !editTitle.trim()) return
    updateTodo(editingId, {
      title: editTitle.trim(),
      description: editDesc.trim(),
      priority: editPriority,
      startDate: datetimeLocalToTs(editStartDate) || Date.now(),
      dueDate: datetimeLocalToTs(editDueDate),
    })
    setEditingId(null)
  }

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20, minHeight: '100vh' }}>
      {/* 顶部统计 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 14 }}>
        <MiniStat label="待办中" value={stats.pending} color="#00f0ff" />
        <MiniStat label="已完成" value={stats.completed} color="#22c55e" />
        <MiniStat label="紧急任务" value={stats.highPriority} color="#ff4060" />
        <MiniStat label="今日新增" value={stats.todayNew} color="#ffb020" />
        <MiniStat label="今日完成" value={stats.todayCompleted} color="#a78bfa" />
      </div>

      {/* 工具栏 */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn btn-primary" onClick={() => setShowAdd(true)}>
          + 新建任务
        </button>
        <div style={{ display: 'flex', gap: 6 }}>
          {['all', 'high', 'medium', 'low'].map(p => (
            <button
              key={p}
              className="btn"
              style={{
                padding: '4px 14px', fontSize: 13,
                borderColor: filterPriority === p ? (PRIORITY_COLORS[p] || 'var(--primary)') : 'var(--border)',
                color: filterPriority === p ? (PRIORITY_COLORS[p] || 'var(--primary)') : 'var(--muted-fg)',
                background: filterPriority === p ? 'rgba(0,240,255,0.06)' : 'var(--card)',
              }}
              onClick={() => setFilterPriority(p)}
            >
              {p === 'all' ? '全部' : PRIORITY_LABELS[p]}
            </button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <input
          className="input"
          placeholder="搜索任务..."
          style={{ maxWidth: 240, fontSize: 14 }}
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
        />
      </div>

      {/* 标签页切换 */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--border)' }}>
        <TabBtn
          label="待办任务"
          count={stats.pending}
          active={activeTab === 'pending'}
          onClick={() => setActiveTab('pending')}
        />
        <TabBtn
          label="历史任务"
          count={stats.completed}
          active={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
        />
      </div>

      {/* 任务列表 */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {activeTab === 'pending' && pendingTodos.length === 0 && (
          <EmptyState message={searchQuery ? '没有匹配的任务' : '暂无待办任务，点击上方按钮新建'} />
        )}
        {activeTab === 'history' && historyTodos.length === 0 && (
          <EmptyState message={searchQuery ? '没有匹配的历史任务' : '暂无历史任务'} />
        )}

        {activeTab === 'pending' && pendingTodos.map(todo => (
          editingId === todo.id ? (
            <EditCard
              key={todo.id}
              title={editTitle}
              description={editDesc}
              priority={editPriority}
              startDate={editStartDate}
              dueDate={editDueDate}
              onTitleChange={setEditTitle}
              onDescChange={setEditDesc}
              onPriorityChange={setEditPriority}
              onStartDateChange={setEditStartDate}
              onDueDateChange={setEditDueDate}
              onSave={handleSaveEdit}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <TodoCard
              key={todo.id}
              todo={todo}
              onComplete={() => completeTodo(todo.id)}
              onEdit={() => setEditingId(todo.id)}
              onDelete={() => deleteTodo(todo.id)}
            />
          )
        ))}

        {activeTab === 'history' && historyTodos.map(todo => (
          <HistoryCard
            key={todo.id}
            todo={todo}
            onRestore={() => restoreTodo(todo.id)}
            onDelete={() => deleteTodo(todo.id)}
          />
        ))}

        {/* 历史任务底部操作 */}
        {activeTab === 'history' && historyTodos.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '8px 0' }}>
            <button className="btn" style={{ fontSize: 13, padding: '6px 16px', color: '#ff4060', borderColor: 'rgba(255,64,96,0.3)' }} onClick={clearCompleted}>
              清除所有已完成
            </button>
          </div>
        )}
      </div>

      {/* 新增任务弹窗 */}
      {showAdd && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(6px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }} onClick={() => setShowAdd(false)}>
          <div
            className="glass-panel"
            style={{
              width: 520, maxWidth: '90vw', padding: 28,
              border: '1px solid rgba(0,240,255,0.15)',
              boxShadow: '0 0 40px rgba(0,240,255,0.08)',
              maxHeight: '90vh', overflowY: 'auto',
            }}
            onClick={e => e.stopPropagation()}
          >
            <h2 className="heading" style={{ fontSize: 16, color: 'var(--primary)', marginBottom: 20 }}>
              新建任务
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <input
                ref={addInputRef}
                className="input"
                placeholder="任务标题"
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleAdd() }}
              />
              <textarea
                className="input"
                placeholder="任务描述（可选）"
                rows={3}
                value={newDesc}
                onChange={e => setNewDesc(e.target.value)}
                style={{ resize: 'vertical', minHeight: 60 }}
              />

              {/* 日期选择 */}
              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label style={{ fontSize: 12, color: 'var(--muted-fg)' }}>开始日期</label>
                  <input
                    type="datetime-local"
                    className="input"
                    value={newStartDate}
                    onChange={e => setNewStartDate(e.target.value)}
                    style={{ fontSize: 13, colorScheme: 'dark' }}
                  />
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label style={{ fontSize: 12, color: 'var(--muted-fg)' }}>截止日期（可选）</label>
                  <input
                    type="datetime-local"
                    className="input"
                    value={newDueDate}
                    onChange={e => setNewDueDate(e.target.value)}
                    style={{ fontSize: 13, colorScheme: 'dark' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <span style={{ fontSize: 14, color: 'var(--muted-fg)', whiteSpace: 'nowrap' }}>优先级：</span>
                {['high', 'medium', 'low'].map(p => (
                  <button
                    key={p}
                    className="btn"
                    style={{
                      padding: '4px 16px', fontSize: 13,
                      borderColor: newPriority === p ? PRIORITY_COLORS[p] : 'var(--border)',
                      color: newPriority === p ? PRIORITY_COLORS[p] : 'var(--muted-fg)',
                      background: newPriority === p ? `${PRIORITY_COLORS[p]}11` : 'var(--card)',
                    }}
                    onClick={() => setNewPriority(p)}
                  >
                    {PRIORITY_LABELS[p]}
                  </button>
                ))}
              </div>
              <input
                className="input"
                placeholder="标签（逗号分隔，可选）"
                value={newTags}
                onChange={e => setNewTags(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
              <button className="btn" onClick={() => setShowAdd(false)}>取消</button>
              <button className="btn btn-primary" onClick={handleAdd}>创建</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ===== 子组件 =====

function MiniStat({ label, value, color }) {
  return (
    <div className="glass-panel" style={{ padding: '14px 16px', textAlign: 'center' }}>
      <div className="heading" style={{ fontSize: 28, color, lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: 13, color: 'var(--muted-fg)', marginTop: 4 }}>{label}</div>
    </div>
  )
}

function TabBtn({ label, count, active, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '10px 24px',
        background: 'transparent',
        border: 'none',
        borderBottom: active ? '2px solid var(--primary)' : '2px solid transparent',
        color: active ? 'var(--primary)' : 'var(--muted-fg)',
        fontSize: 15,
        fontWeight: 600,
        cursor: 'pointer',
        fontFamily: "'Rajdhani', sans-serif",
        display: 'flex', alignItems: 'center', gap: 8,
        transition: 'all 0.2s ease',
      }}
    >
      {label}
      <span style={{
        fontSize: 12, padding: '1px 8px', borderRadius: 10,
        background: active ? 'rgba(0,240,255,0.15)' : 'var(--muted)',
        color: active ? 'var(--primary)' : 'var(--muted-fg)',
      }}>
        {count}
      </span>
    </button>
  )
}

function TodoCard({ todo, onComplete, onEdit, onDelete }) {
  var pc = PRIORITY_COLORS[todo.priority] || PRIORITY_COLORS.medium
  var isOverdue = todo.dueDate && !todo.completed && todo.dueDate < Date.now()
  return (
    <div className="glass-panel" style={{
      padding: '16px 20px', display: 'flex', alignItems: 'flex-start', gap: 14,
      borderLeft: isOverdue ? '3px solid #ff4060' : 'none',
    }}>
      {/* 完成按钮 */}
      <button
        onClick={onComplete}
        style={{
          width: 22, height: 22, minWidth: 22, marginTop: 2,
          borderRadius: '50%', border: '2px solid ' + pc,
          background: 'transparent', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          transition: 'all 0.2s ease',
        }}
        title="标记完成"
      >
      </button>

      {/* 内容 */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--fg)', lineHeight: 1.3 }}>
            {todo.title}
          </span>
          <span style={{
            fontSize: 11, padding: '1px 8px', borderRadius: 10,
            border: '1px solid ' + pc + '44',
            color: pc, background: pc + '11',
            fontWeight: 600,
          }}>
            {PRIORITY_LABELS[todo.priority]}
          </span>
          {isOverdue && (
            <span style={{
              fontSize: 11, padding: '1px 8px', borderRadius: 10,
              background: 'rgba(255,64,96,0.15)', color: '#ff4060', fontWeight: 600,
            }}>
              已逾期
            </span>
          )}
        </div>
        {todo.description && (
          <p style={{ fontSize: 13, color: 'var(--muted-fg)', lineHeight: 1.5, margin: 0 }}>
            {todo.description}
          </p>
        )}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(todo.tags || []).map(tag => (
            <span key={tag} className="tag">{tag}</span>
          ))}
        </div>
        {/* 完整日期信息 */}
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 2 }}>
          <DateInfo label="创建" ts={todo.createdAt} color="var(--muted-fg)" />
          <DateInfo label="开始" ts={todo.startDate} color="var(--primary)" />
          {todo.dueDate && (
            <DateInfo label="截止" ts={todo.dueDate} color={isOverdue ? '#ff4060' : '#ffb020'} />
          )}
        </div>
      </div>

      {/* 操作 */}
      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        <button className="btn" style={{ padding: '4px 10px', fontSize: 12 }} onClick={onEdit}>编辑</button>
        <button className="btn" style={{ padding: '4px 10px', fontSize: 12, color: '#ff4060', borderColor: 'rgba(255,64,96,0.3)' }} onClick={onDelete}>删除</button>
      </div>
    </div>
  )
}

function DateInfo({ label, ts, color }) {
  return (
    <span className="mono" style={{ fontSize: 11, color, display: 'flex', alignItems: 'center', gap: 4 }}>
      <span style={{ opacity: 0.6 }}>{label}:</span>
      {formatDateTime(ts)}
    </span>
  )
}

function EditCard({ title, description, priority, startDate, dueDate, onTitleChange, onDescChange, onPriorityChange, onStartDateChange, onDueDateChange, onSave, onCancel }) {
  return (
    <div className="glass-panel" style={{ padding: '16px 20px', border: '1px solid rgba(0,240,255,0.25)', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <input className="input" placeholder="任务标题" value={title} onChange={e => onTitleChange(e.target.value)} />
      <textarea className="input" placeholder="任务描述（可选）" rows={2} value={description} onChange={e => onDescChange(e.target.value)} style={{ resize: 'vertical' }} />

      {/* 日期编辑 */}
      <div style={{ display: 'flex', gap: 12 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 12, color: 'var(--muted-fg)' }}>开始日期</label>
          <input
            type="datetime-local"
            className="input"
            value={startDate}
            onChange={e => onStartDateChange(e.target.value)}
            style={{ fontSize: 13, colorScheme: 'dark' }}
          />
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 12, color: 'var(--muted-fg)' }}>截止日期（可选）</label>
          <input
            type="datetime-local"
            className="input"
            value={dueDate}
            onChange={e => onDueDateChange(e.target.value)}
            style={{ fontSize: 13, colorScheme: 'dark' }}
          />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: 'var(--muted-fg)' }}>优先级：</span>
        {['high', 'medium', 'low'].map(p => (
          <button
            key={p}
            className="btn"
            style={{
              padding: '3px 12px', fontSize: 12,
              borderColor: priority === p ? PRIORITY_COLORS[p] : 'var(--border)',
              color: priority === p ? PRIORITY_COLORS[p] : 'var(--muted-fg)',
            }}
            onClick={() => onPriorityChange(p)}
          >
            {PRIORITY_LABELS[p]}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button className="btn" style={{ padding: '4px 14px', fontSize: 13 }} onClick={onCancel}>取消</button>
        <button className="btn btn-primary" style={{ padding: '4px 14px', fontSize: 13 }} onClick={onSave}>保存</button>
      </div>
    </div>
  )
}

function HistoryCard({ todo, onRestore, onDelete }) {
  return (
    <div className="glass-panel" style={{
      padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 14,
      opacity: 0.7, borderLeft: '3px solid #22c55e',
    }}>
      {/* 已完成图标 */}
      <div style={{
        width: 22, height: 22, minWidth: 22,
        borderRadius: '50%', border: '2px solid #22c55e',
        background: 'rgba(34,197,94,0.15)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
      </div>

      {/* 内容 */}
      <div style={{ flex: 1 }}>
        <span style={{
          fontSize: 15, fontWeight: 600, color: 'var(--muted-fg)',
          textDecoration: 'line-through', lineHeight: 1.3,
        }}>
          {todo.title}
        </span>
        {todo.description && (
          <p style={{ fontSize: 13, color: 'var(--muted-fg)', opacity: 0.6, margin: '4px 0 0', lineHeight: 1.4 }}>
            {todo.description}
          </p>
        )}
        {/* 完整日期信息 */}
        <div style={{ display: 'flex', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
          <DateInfo label="创建" ts={todo.createdAt} color="var(--muted-fg)" />
          <DateInfo label="开始" ts={todo.startDate} color="var(--muted-fg)" />
          {todo.dueDate && (
            <DateInfo label="截止" ts={todo.dueDate} color="var(--muted-fg)" />
          )}
          {todo.completedAt && (
            <DateInfo label="完成" ts={todo.completedAt} color="#22c55e" />
          )}
        </div>
      </div>

      {/* 操作 */}
      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        <button className="btn" style={{ padding: '4px 10px', fontSize: 12 }} onClick={onRestore}>恢复</button>
        <button className="btn" style={{ padding: '4px 10px', fontSize: 12, color: '#ff4060', borderColor: 'rgba(255,64,96,0.3)' }} onClick={onDelete}>删除</button>
      </div>
    </div>
  )
}

function EmptyState({ message }) {
  return (
    <div style={{
      flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
      flexDirection: 'column', gap: 12, padding: '60px 0',
    }}>
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--muted-fg)" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" opacity="0.4">
        <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/>
      </svg>
      <span style={{ color: 'var(--muted-fg)', fontSize: 15 }}>{message}</span>
    </div>
  )
}

// 完整日期时间格式化
function formatDateTime(ts) {
  if (!ts) return '--'
  var d = new Date(ts)
  var now = new Date()
  var diff = Date.now() - ts
  var pad = function (n) { return String(n).padStart(2, '0') }
  // 同一天只显示时间
  if (d.toDateString() === now.toDateString()) {
    return '今天 ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
  }
  // 1天内
  if (diff > 0 && diff < 86400000) {
    return '昨天 ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
  }
  // 同年
  if (d.getFullYear() === now.getFullYear()) {
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
  }
  return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate()
}
