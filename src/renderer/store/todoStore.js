import { create } from 'zustand'

const TODO_KEY = 'nexus-todos'
const TODO_LS_KEY = 'nexus-notes-todos'

// 持久化工具：优先使用 electron 文件系统，fallback 到 localStorage
function hasElectronStore() {
  return typeof window !== 'undefined' && window.electronAPI && window.electronAPI.store
}

async function loadData(key, lsKey) {
  if (hasElectronStore()) {
    try {
      const result = await window.electronAPI.store.read(key)
      if (result.success && result.data) return result.data
    } catch (e) { console.warn('store-read failed:', e) }
  }
  try {
    const d = localStorage.getItem(lsKey)
    if (d) {
      const parsed = JSON.parse(d)
      if (hasElectronStore()) {
        window.electronAPI.store.write(key, parsed).catch(() => {})
      }
      return parsed
    }
  } catch {}
  return null
}

async function saveData(key, lsKey, data) {
  if (hasElectronStore()) {
    try { await window.electronAPI.store.write(key, data) } catch (e) { console.warn('store-write failed:', e) }
  }
  try { localStorage.setItem(lsKey, JSON.stringify(data)) } catch {}
}

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

const PRIORITY_COLORS = {
  high: '#ff4060',
  medium: '#ffb020',
  low: '#00f0ff',
}

const useTodoStore = create((set, get) => ({
  todos: [],
  _loaded: false,

  _init: async function () {
    if (get()._loaded) return
    var data = await loadData(TODO_KEY, TODO_LS_KEY)
    var todos = Array.isArray(data) ? data : []
    // 数据迁移：为旧任务补充日期字段
    var migrated = false
    todos = todos.map(function (t) {
      if (t.startDate === undefined) { t.startDate = t.createdAt || Date.now(); migrated = true }
      if (t.dueDate === undefined) { t.dueDate = null; migrated = true }
      if (t.completedAt === undefined) { t.completedAt = null; migrated = true }
      return t
    })
    set({ todos: todos, _loaded: true })
    if (migrated) saveData(TODO_KEY, TODO_LS_KEY, todos)
  },

  // 添加待办
  addTodo: function (todo) {
    var now = Date.now()
    var item = {
      id: genId(),
      title: todo.title || '未命名任务',
      description: todo.description || '',
      priority: todo.priority || 'medium',
      tags: todo.tags || [],
      completed: false,
      createdAt: now,          // 任务添加日期（创建时间戳）
      startDate: todo.startDate || now,    // 实际开始日期（默认=创建时间，可手动设定）
      dueDate: todo.dueDate || null,       // 截止日期（结束日期）
      completedAt: null,       // 完成日期
    }
    var updated = [item, ...get().todos]
    set({ todos: updated })
    saveData(TODO_KEY, TODO_LS_KEY, updated)
    return item
  },

  // 编辑待办
  updateTodo: function (id, changes) {
    var updated = get().todos.map(function (t) {
      return t.id === id ? Object.assign({}, t, changes) : t
    })
    set({ todos: updated })
    saveData(TODO_KEY, TODO_LS_KEY, updated)
  },

  // 完成待办
  completeTodo: function (id) {
    var updated = get().todos.map(function (t) {
      return t.id === id ? Object.assign({}, t, { completed: true, completedAt: Date.now() }) : t
    })
    set({ todos: updated })
    saveData(TODO_KEY, TODO_LS_KEY, updated)
  },

  // 恢复待办
  restoreTodo: function (id) {
    var updated = get().todos.map(function (t) {
      return t.id === id ? Object.assign({}, t, { completed: false, completedAt: null }) : t
    })
    set({ todos: updated })
    saveData(TODO_KEY, TODO_LS_KEY, updated)
  },

  // 删除待办
  deleteTodo: function (id) {
    var updated = get().todos.filter(function (t) { return t.id !== id })
    set({ todos: updated })
    saveData(TODO_KEY, TODO_LS_KEY, updated)
  },

  // 批量删除已完成
  clearCompleted: function () {
    var updated = get().todos.filter(function (t) { return !t.completed })
    set({ todos: updated })
    saveData(TODO_KEY, TODO_LS_KEY, updated)
  },

  // 获取下一个待办任务（用于番茄钟关联）
  getNextPendingTodo: function () {
    var todos = get().todos
    var pending = todos.filter(function (t) { return !t.completed })
    if (pending.length === 0) return null
    // 按优先级排序：high > medium > low，再按创建时间
    var priorityOrder = { high: 0, medium: 1, low: 2 }
    pending.sort(function (a, b) {
      var po = priorityOrder[a.priority] - priorityOrder[b.priority]
      if (po !== 0) return po
      return a.createdAt - b.createdAt
    })
    return pending[0]
  },

  // 统计
  getStats: function () {
    var todos = get().todos
    var pending = todos.filter(function (t) { return !t.completed })
    var completed = todos.filter(function (t) { return t.completed })
    var startOfDay = new Date()
    startOfDay.setHours(0, 0, 0, 0)
    var sodTs = startOfDay.getTime()
    return {
      total: todos.length,
      pending: pending.length,
      completed: completed.length,
      highPriority: pending.filter(function (t) { return t.priority === 'high' }).length,
      todayNew: pending.filter(function (t) { return t.createdAt >= sodTs }).length,
      todayCompleted: completed.filter(function (t) { return t.completedAt && t.completedAt >= sodTs }).length,
    }
  },

  PRIORITY_COLORS: PRIORITY_COLORS,
}))

export default useTodoStore
