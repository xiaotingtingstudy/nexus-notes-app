import { create } from 'zustand'

const PET_KEY = 'nexus-pet'
const PET_LS_KEY = 'nexus-notes-pet'
// 显示模式单独同步持久化：避免与异步加载的宠物数据互相覆盖
const PET_DISPLAY_LS_KEY = 'nexus-notes-pet-display'

function readStoredDisplayMode() {
  try {
    const mode = localStorage.getItem(PET_DISPLAY_LS_KEY)
    if (mode === 'visible' || mode === 'hidden' || mode === 'closed') return mode
  } catch {}
  return 'visible'
}

// 持久化工具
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

async function savePet(pet) {
  if (hasElectronStore()) {
    try { await window.electronAPI.store.write(PET_KEY, pet) } catch (e) { console.warn('store-write failed:', e) }
  }
  try { localStorage.setItem(PET_LS_KEY, JSON.stringify(pet)) } catch {}
}

const PET_TYPES = ['star', 'dragon', 'tiger', 'bird', 'turtle', 'qilin', 'azure_dragon', 'white_tiger', 'vermilion_bird', 'black_tortoise']

const PET_TYPE_INFO = {
  star: { name: '小星灵', label: '星灵', mode: 'cute' },
  dragon: { name: '青小珑', label: '青小珑', mode: 'cute' },
  tiger: { name: '白小虎', label: '白小虎', mode: 'cute' },
  bird: { name: '朱小雀', label: '朱小雀', mode: 'cute' },
  turtle: { name: '玄小龟', label: '玄小龟', mode: 'cute' },
  qilin: { name: '麒麟', label: '麒麟', mode: 'divine' },
  azure_dragon: { name: '青龙', label: '青龙', mode: 'divine' },
  white_tiger: { name: '白虎', label: '白虎', mode: 'divine' },
  vermilion_bird: { name: '朱雀', label: '朱雀', mode: 'divine' },
  black_tortoise: { name: '玄武', label: '玄武', mode: 'divine' },
}

const defaultPet = {
  name: '小星灵',
  petType: 'star',
  level: 1,
  exp: 0,
  hunger: 80,
  happiness: 70,
  energy: 90,
  lastFed: Date.now(),
  lastPlayed: Date.now(),
  lastRested: Date.now(),
  mood: 'idle',
  totalFeeds: 0,
  totalPlays: 0,
  totalPets: 0,
  skin: 'cyan',
  // visible：正常显示；hidden：收起到右侧小胶囊（不销毁）；closed：彻底不渲染并停定时器
  displayMode: 'visible',
  accessories: [],
  unlockedSkins: ['cyan'],
  unlockedPets: ['star', 'dragon', 'tiger', 'bird', 'turtle', 'qilin', 'azure_dragon', 'white_tiger', 'vermilion_bird', 'black_tortoise'],
  messages: [],
}

const usePetStore = create((set, get) => {
  // 初始默认值，异步加载后会更新
  var decayInterval = null

  function startDecay() {
    if (decayInterval) return
    decayInterval = setInterval(() => {
      var p = get().pet
      if (!get()._loaded) return
      var now = Date.now()
      var minutesSinceFeed = (now - p.lastFed) / 60000
      var minutesSincePlay = (now - p.lastPlayed) / 60000

      var hunger = Math.max(0, p.hunger - minutesSinceFeed * 0.08)
      var happiness = Math.max(0, p.happiness - minutesSincePlay * 0.06)
      var energy = Math.max(0, p.energy - 0.03)

      var mood = 'idle'
      if (p.mood === 'eating' || p.mood === 'playing' || p.mood === 'sleeping') {
        mood = p.mood
      } else if (hunger < 20 || happiness < 20) {
        mood = 'sad'
      } else if (happiness > 80) {
        mood = 'happy'
      }

      var updated = Object.assign({}, p, { hunger: hunger, happiness: happiness, energy: energy, mood: mood })
      set({ pet: updated })
      savePet(updated)
    }, 60000)
  }

  var addExp = function (amount) {
    var p = get().pet
    var exp = p.exp + amount
    var level = p.level
    var unlockedSkins = p.unlockedSkins.slice()

    var expNeeded = level * 50
    if (exp >= expNeeded) {
      exp -= expNeeded
      level++
      if (level >= 5 && unlockedSkins.indexOf('purple') === -1) unlockedSkins.push('purple')
      if (level >= 10 && unlockedSkins.indexOf('gold') === -1) unlockedSkins.push('gold')
      if (level >= 15 && unlockedSkins.indexOf('pink') === -1) unlockedSkins.push('pink')
    }

    var updated = Object.assign({}, get().pet, { exp: exp, level: level, unlockedSkins: unlockedSkins })
    set({ pet: updated })
    savePet(updated)
  }

  return {
    pet: { ...defaultPet, displayMode: readStoredDisplayMode() },
    displayMode: readStoredDisplayMode(),
    panelOpen: false,
    _loaded: false,

    // 异步初始化
    _init: async function () {
      if (get()._loaded) return
      var pet = await loadData(PET_KEY, PET_LS_KEY)
      if (!pet) {
        pet = Object.assign({}, defaultPet, { lastFed: Date.now(), lastPlayed: Date.now(), lastRested: Date.now() })
      }
      // 显示模式以独立同步存储为准；迁移旧数据时才使用 pet 里的值
      var hasStoredMode = false
      try { hasStoredMode = !!localStorage.getItem(PET_DISPLAY_LS_KEY) } catch {}
      if (hasStoredMode) {
        pet.displayMode = readStoredDisplayMode()
      } else if (['visible', 'hidden', 'closed'].indexOf(pet.displayMode) === -1) {
        pet.displayMode = 'visible'
      } else {
        try { localStorage.setItem(PET_DISPLAY_LS_KEY, pet.displayMode) } catch {}
      }
      set({ pet: pet, displayMode: pet.displayMode, _loaded: true })
      savePet(pet)
      if (pet.displayMode !== 'closed') startDecay()
    },

    // 显示 / 隐藏 / 关闭：隐藏只收起（继续保留状态），关闭停止定时器
    setDisplayMode: function (mode) {
      if (['visible', 'hidden', 'closed'].indexOf(mode) === -1) return
      try { localStorage.setItem(PET_DISPLAY_LS_KEY, mode) } catch {}
      var updated = Object.assign({}, get().pet, { displayMode: mode })
      set({ pet: updated, displayMode: mode, panelOpen: mode === 'visible' ? get().panelOpen : false })
      savePet(updated)
      if (mode === 'closed') {
        get()._cleanup()
      } else if (get()._loaded) {
        startDecay()
      }
    },

    togglePanel: function () { set(function (s) { return { panelOpen: !s.panelOpen } }) },
    setPanelOpen: function (open) { set({ panelOpen: open }) },

    feed: function (foodType) {
      if (foodType === undefined) foodType = 'normal'
      var foods = {
        normal: { hunger: 15, happiness: 3, energy: 5, exp: 10, label: '能量晶体' },
        premium: { hunger: 30, happiness: 8, energy: 10, exp: 25, label: '星际蛋糕' },
        drink: { hunger: 5, happiness: 5, energy: 20, exp: 12, label: '星云饮' },
        snack: { hunger: 8, happiness: 15, energy: 3, exp: 15, label: '光子糖' },
      }
      var food = foods[foodType] || foods.normal
      var p = get().pet

      var updated = Object.assign({}, p, {
        hunger: Math.min(100, p.hunger + food.hunger),
        happiness: Math.min(100, p.happiness + food.happiness),
        energy: Math.min(100, p.energy + food.energy),
        mood: 'eating',
        lastFed: Date.now(),
        totalFeeds: p.totalFeeds + 1,
        messages: [{ text: food.label + '+' + food.hunger + '饱食', time: Date.now(), type: 'feed' }].concat(p.messages.slice(0, 19)),
      })

      set({ pet: updated })
      savePet(updated)
      addExp(food.exp)

      setTimeout(function () {
        var current = get().pet
        if (current.mood === 'eating') {
          var m = current.happiness > 70 ? 'happy' : 'idle'
          var u = Object.assign({}, current, { mood: m })
          set({ pet: u })
          savePet(u)
        }
      }, 2000)
    },

    play: function (gameType) {
      if (gameType === undefined) gameType = 'chase'
      var games = {
        chase: { happiness: 20, energy: -10, hunger: -5, exp: 20, label: '追逐光点' },
        puzzle: { happiness: 12, energy: -5, hunger: -3, exp: 30, label: '解谜游戏' },
        music: { happiness: 18, energy: -8, hunger: -4, exp: 18, label: '音乐共舞' },
      }
      var game = games[gameType] || games.chase
      var p = get().pet

      if (p.energy < 10) {
        var updated = Object.assign({}, p, {
          messages: [{ text: '太累了，让它休息一下吧', time: Date.now(), type: 'warn' }].concat(p.messages.slice(0, 19)),
        })
        set({ pet: updated })
        savePet(updated)
        return
      }

      var updated = Object.assign({}, p, {
        happiness: Math.min(100, p.happiness + game.happiness),
        energy: Math.max(0, p.energy + game.energy),
        hunger: Math.max(0, p.hunger + game.hunger),
        mood: 'playing',
        lastPlayed: Date.now(),
        totalPlays: p.totalPlays + 1,
        messages: [{ text: game.label + '+' + game.happiness + '快乐', time: Date.now(), type: 'play' }].concat(p.messages.slice(0, 19)),
      })

      set({ pet: updated })
      savePet(updated)
      addExp(game.exp)

      setTimeout(function () {
        var current = get().pet
        if (current.mood === 'playing') {
          var u = Object.assign({}, current, { mood: 'happy' })
          set({ pet: u })
          savePet(u)
        }
      }, 3000)
    },

    stroke: function () {
      var p = get().pet
      var updated = Object.assign({}, p, {
        happiness: Math.min(100, p.happiness + 5),
        mood: 'happy',
        totalPets: p.totalPets + 1,
        messages: [{ text: '摸摸头~+5快乐', time: Date.now(), type: 'pet' }].concat(p.messages.slice(0, 19)),
      })
      set({ pet: updated })
      savePet(updated)
      addExp(5)

      setTimeout(function () {
        var current = get().pet
        if (current.mood === 'happy' && current.happiness < 70) {
          var u = Object.assign({}, current, { mood: 'idle' })
          set({ pet: u })
          savePet(u)
        }
      }, 2500)
    },

    rest: function () {
      var p = get().pet
      var updated = Object.assign({}, p, {
        energy: Math.min(100, p.energy + 30),
        hunger: Math.max(0, p.hunger - 5),
        mood: 'sleeping',
        lastRested: Date.now(),
        messages: [{ text: '休息中...能量恢复+30', time: Date.now(), type: 'rest' }].concat(p.messages.slice(0, 19)),
      })
      set({ pet: updated })
      savePet(updated)
      addExp(8)

      setTimeout(function () {
        var current = get().pet
        if (current.mood === 'sleeping') {
          var u = Object.assign({}, current, { mood: 'idle' })
          set({ pet: u })
          savePet(u)
        }
      }, 4000)
    },

    setSkin: function (skin) {
      var p = get().pet
      if (p.unlockedSkins.indexOf(skin) !== -1) {
        var updated = Object.assign({}, p, { skin: skin })
        set({ pet: updated })
        savePet(updated)
      }
    },

    switchPetType: function (petType) {
      var p = get().pet
      if (PET_TYPES.indexOf(petType) === -1) return
      var info = PET_TYPE_INFO[petType]
      var updated = Object.assign({}, p, {
        petType: petType,
        name: info.name,
        messages: [{ text: '切换为 ' + info.label, time: Date.now(), type: 'pet' }].concat(p.messages.slice(0, 19)),
      })
      set({ pet: updated })
      savePet(updated)
    },

    setName: function (name) {
      var updated = Object.assign({}, get().pet, { name: name })
      set({ pet: updated })
      savePet(updated)
    },

    clearMessages: function () {
      var updated = Object.assign({}, get().pet, { messages: [] })
      set({ pet: updated })
      savePet(updated)
    },

    _cleanup: function () {
      if (decayInterval) { clearInterval(decayInterval); decayInterval = null }
    },
  }
})

export default usePetStore
