import { create } from 'zustand'

const POMO_KEY = 'nexus-pomodoro'
const POMO_LS_KEY = 'nexus-notes-pomodoro'

function hasElectronStore() {
  return typeof window !== 'undefined' && window.electronAPI && window.electronAPI.store
}

async function loadData(key, lsKey) {
  if (hasElectronStore()) {
    try {
      const result = await window.electronAPI.store.read(key)
      if (result.success && result.data) return result.data
    } catch (e) {}
  }
  try {
    const d = localStorage.getItem(lsKey)
    if (d) {
      const parsed = JSON.parse(d)
      if (hasElectronStore()) window.electronAPI.store.write(key, parsed).catch(() => {})
      return parsed
    }
  } catch {}
  return null
}

async function saveData(key, lsKey, data) {
  if (hasElectronStore()) {
    try { await window.electronAPI.store.write(key, data) } catch (e) {}
  }
  try { localStorage.setItem(lsKey, JSON.stringify(data)) } catch {}
}

const usePomodoroStore = create((set, get) => ({
  // 配置
  focusDuration: 25 * 60,   // 25分钟
  breakDuration: 5 * 60,    // 5分钟
  longBreakDuration: 15 * 60, // 15分钟长休息
  longBreakAfter: 4,         // 每4个番茄长休息

  // 运行时状态
  timeLeft: 25 * 60,
  isRunning: false,
  isFocus: true,              // true=专注 false=休息
  currentRound: 1,
  completedToday: 0,
  totalCompleted: 0,
  _loaded: false,
  _interval: null,
  _lastDate: null,

  // ===== 闹钟 & 任务关联 =====
  alarmActive: false,         // 闹钟弹窗是否显示
  alarmPhase: null,           // 'focus' | 'break' 本次闹钟对应哪个阶段完成
  nextTaskId: null,           // 当前绑定的下一个任务 ID
  nextTaskTitle: '',          // 下一个任务标题（可独立编辑，不依赖 todo store）
  nextTaskDesc: '',           // 下一个任务描述
  beastType: 'qilin',         // 闹钟使用的神兽主题

  // 系统时间同步：记录本阶段开始的系统时间戳，用于校准
  phaseStartSysTime: null,    // 阶段开始时的 Date.now()

  _init: async function () {
    if (get()._loaded) return
    var data = await loadData(POMO_KEY, POMO_LS_KEY)
    var today = new Date().toDateString()
    if (data) {
      var completedToday = data._lastDate === today ? (data.completedToday || 0) : 0
      set({
        focusDuration: data.focusDuration || 25 * 60,
        breakDuration: data.breakDuration || 5 * 60,
        longBreakDuration: data.longBreakDuration || 15 * 60,
        longBreakAfter: data.longBreakAfter || 4,
        completedToday: completedToday,
        totalCompleted: data.totalCompleted || 0,
        _lastDate: today,
        _loaded: true,
        timeLeft: data.focusDuration || 25 * 60,
        isRunning: false,
        isFocus: true,
        currentRound: 1,
        nextTaskTitle: data.nextTaskTitle || '',
        nextTaskDesc: data.nextTaskDesc || '',
        nextTaskId: data.nextTaskId || null,
        beastType: data.beastType || 'qilin',
      })
    } else {
      set({ _loaded: true })
    }
  },

  _saveState: function () {
    var s = get()
    saveData(POMO_KEY, POMO_LS_KEY, {
      focusDuration: s.focusDuration,
      breakDuration: s.breakDuration,
      longBreakDuration: s.longBreakDuration,
      longBreakAfter: s.longBreakAfter,
      completedToday: s.completedToday,
      totalCompleted: s.totalCompleted,
      _lastDate: s._lastDate,
      nextTaskTitle: s.nextTaskTitle,
      nextTaskDesc: s.nextTaskDesc,
      nextTaskId: s.nextTaskId,
      beastType: s.beastType,
    })
  },

  // 设置下一个任务（可来自 todo store 或手动输入）
  setNextTask: function (task) {
    set({
      nextTaskId: task.id || null,
      nextTaskTitle: task.title || '',
      nextTaskDesc: task.description || '',
    })
    get()._saveState()
  },

  // 更新下一个任务内容（闹钟弹窗内编辑）
  updateNextTask: function (title, desc) {
    set({ nextTaskTitle: title, nextTaskDesc: desc })
    get()._saveState()
  },

  // 设置神兽主题
  setBeastType: function (type) {
    set({ beastType: type })
    get()._saveState()
  },

  // 关闭闹钟：重置下一阶段时间但不自动开始，等用户点开始
  dismissAlarm: function () {
    var s = get()
    // 根据当前阶段重置时间（_onPhaseComplete 已切换 isFocus，这里用切换后的值）
    var nextTime = s.isFocus ? s.focusDuration : s.breakDuration
    set({
      alarmActive: false,
      alarmPhase: null,
      timeLeft: nextTime,
      isRunning: false,
      phaseStartSysTime: null,
    })
  },

  start: function () {
    if (get()._interval) return
    var s = get()
    // 时间已归零：不再自动重置为默认时长，由用户手动设置或 dismissAlarm 后自动重置
    if (s.timeLeft <= 0) {
      // 归零状态下点开始 = 触发阶段完成（进入下一阶段闹钟）
      get()._onPhaseComplete()
      return
    }
    // 记录阶段开始系统时间
    set({ isRunning: true, phaseStartSysTime: Date.now() })
    var phaseStartTime = s.timeLeft  // 记录开始时剩余时间，用于校准
    var iv = setInterval(function () {
      var curr = get()
      if (!curr.isRunning) { clearInterval(iv); return }

      // 系统时间校准：每 10 秒用系统时间修正计时偏差
      if (curr.phaseStartSysTime && curr.timeLeft % 10 === 0) {
        var elapsed = Math.floor((Date.now() - curr.phaseStartSysTime) / 1000)
        var expected = phaseStartTime - elapsed
        if (expected > 0 && Math.abs(expected - curr.timeLeft) > 2) {
          set({ timeLeft: expected })
          curr = get()
        }
      }

      if (curr.timeLeft <= 0) {
        clearInterval(iv)
        set({ _interval: null, isRunning: false, timeLeft: 0 })
        get()._onPhaseComplete()
        return
      }
      set({ timeLeft: curr.timeLeft - 1 })
    }, 1000)
    set({ _interval: iv })
  },

  pause: function () {
    var iv = get()._interval
    if (iv) { clearInterval(iv); set({ _interval: null, isRunning: false }) }
  },

  reset: function () {
    var iv = get()._interval
    if (iv) { clearInterval(iv); set({ _interval: null }) }
    var s = get()
    set({
      timeLeft: s.isFocus ? s.focusDuration : s.breakDuration,
      isRunning: false,
      phaseStartSysTime: null,
    })
  },

  skip: function () {
    var iv = get()._interval
    if (iv) { clearInterval(iv); set({ _interval: null, isRunning: false }) }
    get()._onPhaseComplete()
  },

  _onPhaseComplete: function () {
    var s = get()
    var completedPhase = s.isFocus ? 'focus' : 'break'
    if (s.isFocus) {
      var newCompletedToday = s.completedToday + 1
      var newTotal = s.totalCompleted + 1
      var newRound = s.currentRound
      var isLongBreak = newRound >= s.longBreakAfter
      if (isLongBreak) { newRound = 1 } else { newRound++ }
      set({
        isFocus: false,
        completedToday: newCompletedToday,
        totalCompleted: newTotal,
        currentRound: newRound,
        _lastDate: new Date().toDateString(),
        timeLeft: isLongBreak ? s.longBreakDuration : s.breakDuration,
        phaseStartSysTime: null,
        // 触发闹钟
        alarmActive: true,
        alarmPhase: completedPhase,
      })
    } else {
      set({
        isFocus: true,
        timeLeft: s.focusDuration,
        phaseStartSysTime: null,
        // 触发闹钟
        alarmActive: true,
        alarmPhase: completedPhase,
      })
    }
    get()._saveState()
  },

  setFocusDuration: function (mins) {
    var d = Math.max(1, Math.min(120, mins)) * 60
    set({ focusDuration: d, timeLeft: get().isFocus ? d : get().timeLeft })
    get()._saveState()
  },

  setBreakDuration: function (mins) {
    var d = Math.max(1, Math.min(30, mins)) * 60
    set({ breakDuration: d })
    get()._saveState()
  },

  // 直接设置剩余时间（秒），用于滚轮/输入调整
  setTimeLeft: function (secs) {
    var s = get()
    // 运行中不允许调整，避免与计时逻辑冲突
    if (s.isRunning) return
    // 上限 99h59m59s，不限制在 focusDuration/breakDuration 内
    var maxSecs = 99 * 3600 + 59 * 60 + 59
    var v = Math.max(0, Math.min(maxSecs, Math.floor(secs)))
    set({ timeLeft: v })
  },
}))

export default usePomodoroStore
