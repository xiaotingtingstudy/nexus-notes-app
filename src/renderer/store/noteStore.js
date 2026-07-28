import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'

const STORAGE_KEY = 'nexus-notes-data'
const TRASH_KEY = 'nexus-notes-trash'
const FAVORITES_KEY = 'nexus-notes-favorites'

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
  try { localStorage.setItem(lsKey, JSON.stringify(data)) } catch (e) { console.error(e) }
}

const makeNote = (data) => ({
  id: uuidv4(),
  title: data.title || '无标题笔记',
  content: data.content || '',
  tags: data.tags || [],
  category: data.category || '未分类',
  starred: false,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  ...data,
})

// 默认示例数据
const defaultNotes = [
  makeNote({ title: '量子计算入门笔记', content: '# 量子计算入门笔记\n\n量子计算是一种利用量子力学原理进行计算的新型计算方式。与传统计算机使用比特（0或1）不同，量子计算机使用量子比特（qubit），它可以同时处于0和1的叠加态。\n\n## 核心概念\n\n- **量子叠加**：量子比特可以同时处于多个状态\n- **量子纠缠**：两个量子比特可以产生关联，无论距离多远\n- **量子干涉**：利用量子波的干涉来增强正确答案的概率\n\n## 应用前景\n\n量子计算在密码学、药物研发、金融建模等领域有巨大潜力。', tags: ['量子计算', '物理', '笔记'], category: '量子物理', createdAt: Date.now() - 86400000 * 3, updatedAt: Date.now() - 3600000 }),
  makeNote({ title: '深度学习基础', content: '# 深度学习基础\n\n深度学习是机器学习的一个分支，基于人工神经网络的多层结构来学习数据的层次化表示。\n\n## 神经网络架构\n\n- 前馈神经网络（FNN）\n- 卷积神经网络（CNN）\n- 循环神经网络（RNN）\n- Transformer 架构\n\n## 训练技巧\n\n1. 学习率调度\n2. 正则化（Dropout、L2）\n3. 批归一化\n4. 数据增强', tags: ['AI', '深度学习', '机器学习'], category: '人工智能', createdAt: Date.now() - 86400000 * 5, updatedAt: Date.now() - 86400000 }),
  makeNote({ title: 'React Hooks 详解', content: '# React Hooks 详解\n\nHooks 是 React 16.8 引入的特性，让函数组件也能使用状态和副作用。\n\n## 常用 Hooks\n\n- `useState`：状态管理\n- `useEffect`：副作用处理\n- `useContext`：上下文消费\n- `useRef`：DOM 引用\n- `useMemo`：计算缓存\n- `useCallback`：函数缓存', tags: ['前端', 'React', 'Hooks'], category: '前端开发', createdAt: Date.now() - 86400000 * 2, updatedAt: Date.now() - 7200000 }),
  makeNote({ title: '相对论笔记', content: '# 相对论笔记\n\n爱因斯坦的相对论分为狭义相对论和广义相对论。\n\n## 狭义相对论\n\n- 光速不变原理\n- 时间膨胀\n- 长度收缩\n- 质能等价 E=mc²\n\n## 广义相对论\n\n- 引力是时空弯曲的表现\n- 黑洞与事件视界\n- 引力波', tags: ['物理', '相对论'], category: '量子物理', createdAt: Date.now() - 86400000 * 7, updatedAt: Date.now() - 86400000 * 2 }),
  makeNote({ title: 'CSS Grid 布局技巧', content: '# CSS Grid 布局技巧\n\nCSS Grid 是强大的二维布局系统，适合构建复杂的页面结构。\n\n## 核心属性\n\n```css\n.container {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));\n  gap: 24px;\n}\n```\n\n## 实用技巧\n\n1. 使用 `auto-fit` 和 `minmax` 实现响应式\n2. `grid-area` 命名区域布局\n3. `place-items` 快速居中', tags: ['前端', 'CSS', '布局'], category: '前端开发', createdAt: Date.now() - 86400000, updatedAt: Date.now() - 43200000 }),
  makeNote({ title: '读书笔记：三体', content: '# 三体 读书笔记\n\n刘慈欣的科幻巨著，展现了宏大的宇宙观和深邃的哲学思考。\n\n## 核心思想\n\n- 黑暗森林法则\n- 技术爆炸\n- 降维打击\n- 宇宙社会学\n\n## 个人感悟\n\n这部作品让我重新思考了人类在宇宙中的位置，以及文明存续的脆弱性。', tags: ['读书', '科幻', '随笔'], category: '生活随笔', createdAt: Date.now() - 86400000 * 10, updatedAt: Date.now() - 86400000 * 4 }),
]

const useNoteStore = create((set, get) => ({
  notes: [],
  trash: [],
  favorites: [],
  _loaded: false,

  // 异步初始化
  _init: async function () {
    if (get()._loaded) return
    var notes = await loadData(STORAGE_KEY, STORAGE_KEY)
    if (!notes) { notes = defaultNotes }
    var trash = await loadData(TRASH_KEY, TRASH_KEY) || []
    var favorites = await loadData(FAVORITES_KEY, FAVORITES_KEY) || []
    set({ notes, trash, favorites, _loaded: true })
    // 如果使用了默认数据，保存一下
    if (notes === defaultNotes) {
      saveData(STORAGE_KEY, STORAGE_KEY, notes)
      saveData(TRASH_KEY, TRASH_KEY, trash)
      saveData(FAVORITES_KEY, FAVORITES_KEY, favorites)
    }
  },

  getNoteById: (id) => get().notes.find(n => n.id === id),

  searchNotes: (query) => {
    const q = query.toLowerCase()
    return get().notes.filter(n =>
      n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q) ||
      n.tags.some(t => t.toLowerCase().includes(q))
    )
  },

  getCategories: () => {
    const cats = {}
    get().notes.forEach(n => { cats[n.category] = (cats[n.category] || 0) + 1 })
    return Object.entries(cats).map(([name, count]) => ({ name, count }))
  },

  getStarredNotes: () => {
    const favIds = new Set(get().favorites)
    return get().notes.filter(n => favIds.has(n.id))
  },

  addNote: (data) => {
    const note = makeNote(data)
    set(state => {
      const notes = [note, ...state.notes]
      saveData(STORAGE_KEY, STORAGE_KEY, notes)
      return { notes }
    })
    return note
  },

  updateNote: (id, updates) => {
    set(state => {
      const notes = state.notes.map(n => n.id === id ? { ...n, ...updates, updatedAt: Date.now() } : n)
      saveData(STORAGE_KEY, STORAGE_KEY, notes)
      return { notes }
    })
  },

  trashNote: (id) => {
    const note = get().notes.find(n => n.id === id)
    if (!note) return
    const deletedAt = Date.now()
    set(state => {
      const notes = state.notes.filter(n => n.id !== id)
      const trash = [{ ...note, deletedAt }, ...state.trash]
      const favorites = state.favorites.filter(fid => fid !== id)
      saveData(STORAGE_KEY, STORAGE_KEY, notes)
      saveData(TRASH_KEY, TRASH_KEY, trash)
      saveData(FAVORITES_KEY, FAVORITES_KEY, favorites)
      return { notes, trash, favorites }
    })
  },

  restoreNote: (id) => {
    const trashed = get().trash.find(n => n.id === id)
    if (!trashed) return
    const { deletedAt, ...restored } = trashed
    set(state => {
      const trash = state.trash.filter(n => n.id !== id)
      const notes = [{ ...restored, updatedAt: Date.now() }, ...state.notes]
      saveData(TRASH_KEY, TRASH_KEY, trash)
      saveData(STORAGE_KEY, STORAGE_KEY, notes)
      return { notes, trash }
    })
  },

  permanentDelete: (id) => {
    set(state => {
      const trash = state.trash.filter(n => n.id !== id)
      const favorites = state.favorites.filter(fid => fid !== id)
      saveData(TRASH_KEY, TRASH_KEY, trash)
      saveData(FAVORITES_KEY, FAVORITES_KEY, favorites)
      return { trash, favorites }
    })
  },

  emptyTrash: () => {
    set({ trash: [] })
    saveData(TRASH_KEY, TRASH_KEY, [])
  },

  toggleStar: (id) => {
    set(state => {
      const favorites = state.favorites.includes(id)
        ? state.favorites.filter(fid => fid !== id)
        : [...state.favorites, id]
      saveData(FAVORITES_KEY, FAVORITES_KEY, favorites)
      return { favorites }
    })
  },

  // 拖拽排序：将 fromId 的笔记移动到 toId 的位置
  reorderNotes: (fromId, toId) => {
    set(state => {
      const fromIdx = state.notes.findIndex(n => n.id === fromId)
      const toIdx = state.notes.findIndex(n => n.id === toId)
      if (fromIdx === -1 || toIdx === -1) return state
      const notes = [...state.notes]
      const [moved] = notes.splice(fromIdx, 1)
      notes.splice(toIdx, 0, moved)
      saveData(STORAGE_KEY, STORAGE_KEY, notes)
      return { notes }
    })
  },

  isStarred: (id) => get().favorites.includes(id),

  // ===== 双向链接 =====
  // 解析笔记内容中所有 [[笔记名]] 引用，返回笔记名数组（去重）
  getOutboundLinks: (noteId) => {
    const note = get().notes.find(n => n.id === noteId)
    if (!note) return []
    const matches = (note.content.match(/\[\[([^\]]+)\]\]/g) || [])
      .map(m => m.slice(2, -2).trim())
    return [...new Set(matches)]
  },

  // 反向引用：查询哪些笔记引用了指定笔记名/标题
  getBacklinks: (noteName) => {
    const target = noteName.toLowerCase()
    return get().notes.filter(n => {
      const matches = n.content.match(/\[\[([^\]]+)\]\]/g) || []
      return matches.some(m => m.slice(2, -2).trim().toLowerCase() === target)
    })
  },

  // 通过标题查找笔记（模糊匹配，用于 [[笔记名]] 跳转）
  findNoteByTitle: (title) => {
    const t = title.toLowerCase()
    // 精确匹配优先
    let note = get().notes.find(n => n.title.toLowerCase() === t)
    if (note) return note
    // 包含匹配
    note = get().notes.find(n => n.title.toLowerCase().includes(t))
    return note || null
  },

  stats: {
    get totalNotes() { return get().notes.length },
    get totalCategories() { return get().getCategories().length },
    get todayEdits() { return get().notes.filter(n => n.updatedAt >= new Date().setHours(0, 0, 0, 0)).length },
    get weekNew() { return get().notes.filter(n => n.createdAt >= Date.now() - 7 * 86400000).length },
    get starredCount() { return get().favorites.length },
    get trashCount() { return get().trash.length },
  },
}))

export default useNoteStore
