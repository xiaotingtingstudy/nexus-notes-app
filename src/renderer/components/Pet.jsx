import React, { useState, useEffect, useRef, useCallback } from 'react'
import usePetStore from '../store/petStore'
import { DragonSVG, TigerSVG, BirdSVG, TurtleSVG, QilinSVG } from './PetSkins'
import { AzureDragonSVG, WhiteTigerSVG, VermilionBirdSVG, BlackTortoiseSVG, QilinVideoSVG } from './DivineBeasts'

const SKIN_COLORS = {
  cyan: { body: '#00f0ff', glow: 'rgba(0,240,255,', dark: '#006b73' },
  purple: { body: '#b46eff', glow: 'rgba(180,110,255,', dark: '#5b2d8e' },
  gold: { body: '#ffd700', glow: 'rgba(255,215,0,', dark: '#8b6914' },
  pink: { body: '#ff69b4', glow: 'rgba(255,105,180,', dark: '#8b2252' },
}

// 宠物类型专属配色（覆盖 skin 色系）
const PET_TYPE_SKINS = {
  star: null,    // 使用用户选的 skin
  dragon: { body: '#00ff88', glow: 'rgba(0,255,136,', dark: '#005533' },   // 青小珑 — 青蓝绿
  tiger: { body: '#c8d8e8', glow: 'rgba(200,216,232,', dark: '#4a5568' },   // 白小虎 — 银白
  bird: { body: '#ff5533', glow: 'rgba(255,85,51,', dark: '#7a1a0a' },     // 朱小雀 — 火红橙
  turtle: { body: '#4488ff', glow: 'rgba(68,136,255,', dark: '#1a3366' },    // 玄小龟 — 深蓝
  qilin: { body: '#ffd700', glow: 'rgba(255,215,0,', dark: '#8b6914' },      // 麒麟 — 金色
  azure_dragon: { body: '#2dd4a0', glow: 'rgba(26,138,92,', dark: '#0a4a30' }, // 青龙 — 翠绿
  white_tiger: { body: '#d8dce8', glow: 'rgba(200,210,230,', dark: '#5a6070' },// 白虎 — 银白
  vermilion_bird: { body: '#f07030', glow: 'rgba(212,32,32,', dark: '#8a1010' },// 朱雀 — 火红
  black_tortoise: { body: '#4060a0', glow: 'rgba(26,26,46,', dark: '#0a1020' },// 玄武 — 深蓝黑
}

const PET_TYPE_LABELS = {
  star: '星灵',
  dragon: '青小珑',
  tiger: '白小虎',
  bird: '朱小雀',
  turtle: '玄小龟',
  qilin: '麒麟',
  azure_dragon: '青龙',
  white_tiger: '白虎',
  vermilion_bird: '朱雀',
  black_tortoise: '玄武',
}

const MOOD_TEXTS = {
  idle: ['在看你写字~', '哼哼~', '发呆中...', '无聊...'],
  eating: ['好好吃!', '真香~', '还要还要!', '嗯嗯~'],
  playing: ['太好玩了!', '追到了!', '嘿嘿~', '再来再来!'],
  sleeping: ['zzZ...', '呼...呼...'],
  happy: ['好开心!', '爱你~', '摸摸我~', '嘿嘿嘿'],
  sad: ['饿了...', '好无聊...', '不开心...'],
}

// 辅助：安全拼接 glow rgba 值
function glowFill(glow, alpha) { return glow + alpha + ')' }
function glowBorder(glow, alpha) { return glow + alpha + ')' }

export default function Pet() {
  const {
    pet, panelOpen, togglePanel, setPanelOpen,
    stroke, feed, play, rest, setSkin, setName, clearMessages, switchPetType, _init, setDisplayMode,
  } = usePetStore()

  // 初始化宠物持久化数据
  useEffect(() => { _init() }, [])

  const petType = pet.petType || 'star'
  const typeSkin = PET_TYPE_SKINS[petType]
  const skin = typeSkin || SKIN_COLORS[pet.skin] || SKIN_COLORS.cyan
  const displayMode = pet.displayMode || 'visible'
  const [bubbleText, setBubbleText] = useState('')
  const [bounceAnim, setBounceAnim] = useState(false)
  const [sparkles, setSparkles] = useState([])
  const [eyeTarget, setEyeTarget] = useState({ x: 0, y: 0 })
  const [activeTab, setActiveTab] = useState('feed')
  const [playingGame, setPlayingGame] = useState(null)
  const [draggingPet, setDraggingPet] = useState(false)
  const [petPos, setPetPos] = useState({ x: window.innerWidth - 130, y: window.innerHeight - 160 })
  const [feedAnim, setFeedAnim] = useState(null)
  const [feedSparkles, setFeedSparkles] = useState([])
  // 食物拖拽状态（提升到顶层，确保全屏浮动不被面板 overflow 裁剪）
  const [dragFood, setDragFood] = useState(null)
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 })
  const petDragOffset = useRef({ x: 0, y: 0 })
  const foodDragOffset = useRef({ x: 0, y: 0 })
  const petRef = useRef(null)
  const sparklesRef = useRef([])

  // 随机对话（隐藏/关闭时不跑定时器）
  useEffect(() => {
    if (displayMode !== 'visible') { setBubbleText(''); return }
    if (pet.mood === 'sleeping') { setBubbleText(MOOD_TEXTS.sleeping[0]); return }
    const texts = MOOD_TEXTS[pet.mood] || MOOD_TEXTS.idle
    setBubbleText(texts[Math.floor(Math.random() * texts.length)])
    const i = setInterval(() => {
      const t = MOOD_TEXTS[pet.mood] || MOOD_TEXTS.idle
      setBubbleText(t[Math.floor(Math.random() * t.length)])
    }, 6000)
    return () => clearInterval(i)
  }, [pet.mood, displayMode])

  // 眼睛跟随（隐藏/关闭时不监听鼠标）
  useEffect(() => {
    if (displayMode !== 'visible') return
    const h = e => {
      if (!petRef.current) return
      const r = petRef.current.getBoundingClientRect()
      setEyeTarget({
        x: Math.max(-3, Math.min(3, (e.clientX - r.left - r.width / 2) / 40)),
        y: Math.max(-2, Math.min(2, (e.clientY - r.top - r.height / 2) / 40)),
      })
    }
    window.addEventListener('mousemove', h)
    return () => window.removeEventListener('mousemove', h)
  }, [displayMode])

  // 闪光
  const addSparkles = (count = 8) => {
    const ns = Array.from({ length: count }, (_, i) => ({
      id: Date.now() + i, x: 20 + Math.random() * 20, y: 10 + Math.random() * 30,
      size: 2 + Math.random() * 4, life: 1,
    }))
    sparklesRef.current = [...sparklesRef.current, ...ns].slice(-20)
    setSparkles([...sparklesRef.current])
    const t = setInterval(() => {
      sparklesRef.current = sparklesRef.current.map(s => ({ ...s, life: s.life - 0.05, y: s.y - 0.8 })).filter(s => s.life > 0)
      setSparkles([...sparklesRef.current])
    }, 50)
    setTimeout(() => clearInterval(t), 1000)
  }

  // ===== 宠物全屏拖动 =====
  const handlePetDragStart = (e) => {
    // 不要阻止默认事件在按钮上
    if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return
    e.preventDefault()
    const cx = e.touches ? e.touches[0].clientX : e.clientX
    const cy = e.touches ? e.touches[0].clientY : e.clientY
    petDragOffset.current = { x: cx - petPos.x, y: cy - petPos.y }
    setDraggingPet(true)
  }
  const handlePetDragMove = useCallback((e) => {
    if (!draggingPet) return
    e.preventDefault()
    const cx = e.touches ? e.touches[0].clientX : e.clientX
    const cy = e.touches ? e.touches[0].clientY : e.clientY
    setPetPos({ x: cx - petDragOffset.current.x, y: cy - petDragOffset.current.y })
  }, [draggingPet])
  const handlePetDragEnd = useCallback(() => setDraggingPet(false), [])
  useEffect(() => {
    if (displayMode !== 'visible') return
    window.addEventListener('mousemove', handlePetDragMove)
    window.addEventListener('mouseup', handlePetDragEnd)
    window.addEventListener('touchmove', handlePetDragMove, { passive: false })
    window.addEventListener('touchend', handlePetDragEnd)
    return () => {
      window.removeEventListener('mousemove', handlePetDragMove)
      window.removeEventListener('mouseup', handlePetDragEnd)
      window.removeEventListener('touchmove', handlePetDragMove)
      window.removeEventListener('touchend', handlePetDragEnd)
    }
  }, [handlePetDragMove, handlePetDragEnd, displayMode])

  // ===== 接收食物喂食 =====
  const handleDropOnPet = (foodType, foodColor) => {
    feed(foodType)
    setFeedAnim({ color: foodColor })
    const ns = Array.from({ length: 12 }, (_, i) => ({
      id: Date.now() + i, angle: (i / 12) * Math.PI * 2, dist: 0,
      maxDist: 30 + Math.random() * 20, speed: 2 + Math.random() * 3,
      size: 2 + Math.random() * 3, life: 1, color: foodColor,
    }))
    setFeedSparkles(ns)
    const st = Date.now()
    const t = setInterval(() => {
      const el = (Date.now() - st) / 1000
      setFeedSparkles(p => p.map(s => ({
        ...s, dist: Math.min(s.maxDist, s.dist + s.speed),
        life: Math.max(0, 1 - el * 1.5),
      })).filter(s => s.life > 0))
      if (el > 0.8) clearInterval(t)
    }, 30)
    setTimeout(() => setFeedAnim(null), 1500)
  }

  // ===== 食物拖拽（全屏浮动） =====
  const startFoodDrag = useCallback((e, food) => {
    e.preventDefault()
    e.stopPropagation()
    const cx = e.touches ? e.touches[0].clientX : e.clientX
    const cy = e.touches ? e.touches[0].clientY : e.clientY
    const r = e.currentTarget.getBoundingClientRect()
    foodDragOffset.current = { x: cx - r.left, y: cy - r.top }
    setDragFood(food)
    setDragPos({ x: cx - foodDragOffset.current.x, y: cy - foodDragOffset.current.y })
  }, [])

  const moveFoodDrag = useCallback((e) => {
    if (!dragFood) return
    e.preventDefault()
    const cx = e.touches ? e.touches[0].clientX : e.clientX
    const cy = e.touches ? e.touches[0].clientY : e.clientY
    setDragPos({ x: cx - foodDragOffset.current.x, y: cy - foodDragOffset.current.y })
  }, [dragFood])

  const endFoodDrag = useCallback((e) => {
    if (!dragFood) return
    const cx = e.changedTouches ? e.changedTouches[0].clientX : e.clientX
    const cy = e.changedTouches ? e.changedTouches[0].clientY : e.clientY
    // 宠物区域：根据类型调整尺寸
    const petW = isDivine ? 160 : petType === 'star' ? 90 : 100
    const petH = isDivine ? 170 : petType === 'star' ? 100 : 110
    const petLeft = petPos.x
    const petTop = petPos.y
    const petRight = petPos.x + petW
    const petBottom = petPos.y + petH
    const margin = 40
    if (cx >= petLeft - margin && cx <= petRight + margin && cy >= petTop - margin && cy <= petBottom + margin) {
      handleDropOnPet(dragFood.type, dragFood.color)
    }
    setDragFood(null)
  }, [dragFood, petPos])

  useEffect(() => {
    if (displayMode !== 'visible') return
    window.addEventListener('mousemove', moveFoodDrag)
    window.addEventListener('mouseup', endFoodDrag)
    window.addEventListener('touchmove', moveFoodDrag, { passive: false })
    window.addEventListener('touchend', endFoodDrag)
    return () => {
      window.removeEventListener('mousemove', moveFoodDrag)
      window.removeEventListener('mouseup', endFoodDrag)
      window.removeEventListener('touchmove', moveFoodDrag)
      window.removeEventListener('touchend', endFoodDrag)
    }
  }, [moveFoodDrag, endFoodDrag, displayMode])

  const isDivine = petType === 'azure_dragon' || petType === 'white_tiger' || petType === 'vermilion_bird' || petType === 'black_tortoise' || petType === 'qilin'
  const floatAnim = pet.mood === 'sleeping' ? 'petSleep' : pet.mood === 'happy' ? 'petHappy' : 'petFloat'

  // 关闭：彻底不渲染（定时器/监听已在上方 effect 中停掉，store 衰减也已停止）
  if (displayMode === 'closed') return null

  // 隐藏：只收起成右侧小胶囊，保留状态与数据，点击即可展开
  if (displayMode === 'hidden') {
    return (
      <button
        data-pet-launcher="true"
        onClick={() => setDisplayMode('visible')}
        title="展开神兽宠物"
        style={{
          position: 'fixed', right: 0, top: '40%', zIndex: 9999,
          width: 30, height: 56, padding: 0, cursor: 'pointer',
          writingMode: 'vertical-rl', letterSpacing: 2,
          background: 'rgba(10,14,23,0.72)', color: skin.body,
          border: '1px solid ' + skin.body, borderRight: 'none',
          borderRadius: '10px 0 0 10px', fontSize: 12,
          fontFamily: "'Rajdhani',sans-serif",
          boxShadow: '0 0 14px ' + glowFill(skin.glow, 0.2),
        }}
      >
        宠物
      </button>
    )
  }

  return (
    <>
      {/* ===== 可拖动宠物（全屏范围） ===== */}
      <div
        ref={petRef}
        data-pet-container="true"
        style={{
          position: 'fixed', left: petPos.x, top: petPos.y,
          zIndex: 10000, cursor: draggingPet ? 'grabbing' : 'grab',
          userSelect: 'none',
        }}
        onMouseDown={handlePetDragStart}
        onTouchStart={handlePetDragStart}
      >
        {/* 气泡 */}
        <div style={{
          position: 'absolute', bottom: isDivine ? 150 : 110, right: -4,
          background: 'rgba(10,14,23,0.92)', backdropFilter: 'blur(12px)',
          border: '1px solid ' + skin.body, borderRadius: 14,
          padding: '10px 18px', fontSize: 14, color: skin.body,
          fontFamily: "'Rajdhani',sans-serif", fontWeight: 500, whiteSpace: 'nowrap',
          opacity: bubbleText ? 1 : 0, transition: 'opacity 0.3s', pointerEvents: 'none',
          boxShadow: '0 0 20px ' + glowFill(skin.glow, 0.15),
        }}>
          {bubbleText}
          <div style={{
            position: 'absolute', bottom: -6, right: 22, width: 12, height: 12,
            background: 'rgba(10,14,23,0.92)',
            borderTop: 'none', borderRight: '1px solid ' + skin.body,
            borderBottom: '1px solid ' + skin.body, borderLeft: 'none',
            transform: 'rotate(45deg)',
          }} />
        </div>

        {/* 宠物（根据类型切换） */}
        <div className={floatAnim} style={{ transform: bounceAnim ? 'scale(1.2)' : 'scale(1)', transition: 'transform 0.15s' }}>
          {petType === 'azure_dragon' ? <AzureDragonSVG mood={pet.mood} eyeTarget={eyeTarget} skin={skin} onPetClick={() => { setBounceAnim(true); stroke(); addSparkles(12); setTimeout(() => setBounceAnim(false), 500) }} />
          : petType === 'white_tiger' ? <WhiteTigerSVG mood={pet.mood} eyeTarget={eyeTarget} skin={skin} onPetClick={() => { setBounceAnim(true); stroke(); addSparkles(12); setTimeout(() => setBounceAnim(false), 500) }} />
          : petType === 'vermilion_bird' ? <VermilionBirdSVG mood={pet.mood} eyeTarget={eyeTarget} skin={skin} onPetClick={() => { setBounceAnim(true); stroke(); addSparkles(12); setTimeout(() => setBounceAnim(false), 500) }} />
          : petType === 'black_tortoise' ? <BlackTortoiseSVG mood={pet.mood} eyeTarget={eyeTarget} skin={skin} onPetClick={() => { setBounceAnim(true); stroke(); addSparkles(12); setTimeout(() => setBounceAnim(false), 500) }} />
          : petType === 'dragon' ? <DragonSVG mood={pet.mood} eyeTarget={eyeTarget} skin={skin} />
          : petType === 'tiger' ? <TigerSVG mood={pet.mood} eyeTarget={eyeTarget} skin={skin} />
          : petType === 'bird' ? <BirdSVG mood={pet.mood} eyeTarget={eyeTarget} skin={skin} />
          : petType === 'turtle' ? <TurtleSVG mood={pet.mood} eyeTarget={eyeTarget} skin={skin} />
          : petType === 'qilin' ? <QilinVideoSVG mood={pet.mood} eyeTarget={eyeTarget} skin={skin} onPetClick={() => { setBounceAnim(true); stroke(); addSparkles(12); setTimeout(() => setBounceAnim(false), 500) }} />
          : (
            <svg width="90" height="100" viewBox="0 0 60 70" fill="none">
              <ellipse cx="30" cy="50" rx="28" ry="10" fill={glowFill(skin.glow, 0.08)} />
              <ellipse cx="30" cy="40" rx="22" ry="24" fill={glowFill(skin.glow, 0.15)} stroke={skin.body} strokeWidth="1.5" opacity="0.8" />
              <ellipse cx="30" cy="40" rx="18" ry="20" fill={glowFill(skin.glow, 0.25)} />
              <path d="M18 22 Q15 5 22 12" stroke={skin.body} strokeWidth="1.5" fill="none" strokeLinecap="round" />
              <path d="M42 22 Q45 5 38 12" stroke={skin.body} strokeWidth="1.5" fill="none" strokeLinecap="round" />
              <circle cx="21" cy="10" r="3" fill={skin.body} opacity="0.6" />
              <circle cx="39" cy="10" r="3" fill={skin.body} opacity="0.6" />
              {pet.mood === 'sleeping' ? (
                <React.Fragment>
                  <path d="M22 34 Q26 37 30 34" stroke={skin.body} strokeWidth="1.5" fill="none" strokeLinecap="round" />
                  <path d="M30 34 Q34 37 38 34" stroke={skin.body} strokeWidth="1.5" fill="none" strokeLinecap="round" />
                </React.Fragment>
              ) : (
                <React.Fragment>
                  <ellipse cx="25" cy="35" rx="3.5" ry="4" fill={skin.dark} />
                  <ellipse cx="35" cy="35" rx="3.5" ry="4" fill={skin.dark} />
                  <circle cx={25 + eyeTarget.x} cy={35 + eyeTarget.y} r="1.5" fill="white" />
                  <circle cx={35 + eyeTarget.x} cy={35 + eyeTarget.y} r="1.5" fill="white" />
                </React.Fragment>
              )}
              {pet.mood === 'happy' || pet.mood === 'eating' ? (
                <path d="M25 43 Q30 48 35 43" stroke={skin.body} strokeWidth="1.2" fill="none" strokeLinecap="round" />
              ) : pet.mood === 'sad' ? (
                <path d="M26 46 Q30 43 34 46" stroke={skin.body} strokeWidth="1.2" fill="none" strokeLinecap="round" />
              ) : (
                <circle cx="30" cy="44" r="1.5" fill={skin.body} opacity="0.6" />
              )}
              <ellipse cx="18" cy="40" rx="4" ry="2.5" fill={glowFill(skin.glow, 0.2)} />
              <ellipse cx="42" cy="40" rx="4" ry="2.5" fill={glowFill(skin.glow, 0.2)} />
            </svg>
          )
        }
        </div>

        {/* 喂食动画 */}
        {feedAnim && (
          <div style={{ position: 'absolute', top: 20, left: 15, animation: 'petHappy 0.5s ease infinite' }}>
            <div style={{ fontSize: 13, color: feedAnim.color, fontWeight: 700, textAlign: 'center', fontFamily: "'Rajdhani',sans-serif" }}>好吃!</div>
          </div>
        )}

        {/* 喂食闪光 */}
        {feedSparkles.map(s => (
          <div key={s.id} style={{
            position: 'absolute', top: '50%', left: '50%',
            width: s.size, height: s.size, borderRadius: '50%',
            background: s.color, opacity: s.life, pointerEvents: 'none',
            transform: 'translate(' + (Math.cos(s.angle) * s.dist) + 'px,' + (Math.sin(s.angle) * s.dist) + 'px)',
            boxShadow: '0 0 ' + (s.size * 2) + 'px ' + s.color,
          }} />
        ))}

        {/* 闪光粒子 */}
        {sparkles.map(s => (
          <div key={s.id} style={{
            position: 'absolute', bottom: 60 + s.y, left: 20 + s.x,
            width: s.size, height: s.size, borderRadius: '50%',
            background: skin.body, opacity: s.life, pointerEvents: 'none', zIndex: 10001,
            boxShadow: '0 0 ' + (s.size * 2) + 'px ' + skin.body,
          }} />
        ))}

        {/* 名字 */}
        <div style={{
          textAlign: 'center', fontSize: 13, fontWeight: 600, color: skin.body,
          marginTop: -2, fontFamily: "'Rajdhani',sans-serif",
          textShadow: '0 0 10px ' + glowFill(skin.glow, 0.5),
        }}>
          {pet.name} Lv.{pet.level}
        </div>

        {/* 面板开关 + 快捷隐藏 */}
        <div style={{ textAlign: 'center', display: 'flex', justifyContent: 'center', gap: 6 }}>
          <button
            onClick={e => { e.stopPropagation(); togglePanel() }}
            style={{
              background: 'rgba(10,14,23,0.8)', border: '1px solid ' + skin.body,
              borderRadius: 8, padding: '3px 12px', cursor: 'pointer',
              color: skin.body, fontSize: 11, fontFamily: "'Rajdhani',sans-serif", fontWeight: 500,
            }}
          >
            {panelOpen ? '收起' : '互动'}
          </button>
          <button
            onClick={e => { e.stopPropagation(); setDisplayMode('hidden') }}
            title="只收起宠物，状态保留；可在左侧边栏或右侧小胶囊恢复"
            style={{
              background: 'rgba(10,14,23,0.8)', border: '1px solid var(--border)',
              borderRadius: 8, padding: '3px 10px', cursor: 'pointer',
              color: 'var(--muted-fg)', fontSize: 11, fontFamily: "'Rajdhani',sans-serif",
            }}
          >
            隐藏
          </button>
        </div>
      </div>

      {/* ===== 互动面板（半透明，可看底层页面） ===== */}
      {panelOpen && (
        <div
          style={{
            position: 'fixed', bottom: 20, left: 20,
            width: 420, maxHeight: 'calc(100vh - 40px)',
            background: 'rgba(10,14,23,0.75)',
            backdropFilter: 'blur(16px)',
            border: '1px solid ' + skin.body,
            borderRadius: 'var(--radius-lg)',
            overflow: 'auto', zIndex: 10002,
            boxShadow: '0 0 60px ' + glowFill(skin.glow, 0.12),
          }}
        >
          {/* 面板头 */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid ' + skin.body }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 20 }}>{pet.mood === 'sleeping' ? '💤' : pet.mood === 'happy' ? '✨' : pet.mood === 'sad' ? '😢' : '🌟'}</span>
              <input value={pet.name} onChange={e => setName(e.target.value)}
                onClick={e => e.stopPropagation()}
                style={{ background: 'transparent', border: 'none', color: skin.body, fontSize: 16, fontWeight: 600, fontFamily: "'Orbitron',sans-serif", width: 120, outline: 'none' }} />
              <span className="mono" style={{ fontSize: 11, color: 'var(--muted-fg)' }}>Lv.{pet.level}</span>
            </div>
            <button onClick={e => { e.stopPropagation(); setPanelOpen(false) }}
              style={{ background: 'none', border: 'none', color: 'var(--muted-fg)', cursor: 'pointer', fontSize: 18, padding: 4 }}>×</button>
          </div>

          {/* 显示控制：隐藏只收起，关闭彻底停止渲染 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 18px', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: 11, color: 'var(--muted-fg)', marginRight: 2 }}>宠物显示</span>
            {[
              { value: 'visible', label: '显示' },
              { value: 'hidden', label: '隐藏' },
              { value: 'closed', label: '关闭' },
            ].map(item => (
              <button
                key={item.value}
                onClick={e => { e.stopPropagation(); setDisplayMode(item.value) }}
                title={item.value === 'hidden' ? '收起到右侧小胶囊，状态保留' : item.value === 'closed' ? '停止动画与定时器，完全不渲染' : '正常显示'}
                style={{
                  padding: '3px 10px', borderRadius: 'var(--radius-sm)', cursor: 'pointer',
                  fontSize: 11, fontFamily: "'Rajdhani',sans-serif",
                  background: displayMode === item.value ? skin.body + '22' : 'var(--muted)',
                  border: '1px solid ' + (displayMode === item.value ? skin.body : 'var(--border)'),
                  color: displayMode === item.value ? skin.body : 'var(--muted-fg)',
                  fontWeight: displayMode === item.value ? 700 : 400,
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* EXP */}
          <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 11, color: 'var(--muted-fg)' }}>EXP</span>
              <span className="mono" style={{ fontSize: 11, color: skin.body }}>{pet.exp}/{pet.level * 50}</span>
            </div>
            <div style={{ height: 4, background: 'var(--muted)', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: (pet.exp / (pet.level * 50)) * 100 + '%', background: skin.body, borderRadius: 2, transition: 'width 0.3s' }} />
            </div>
          </div>

          {/* 属性 */}
          <div style={{ padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <StatBar label="饱食" value={pet.hunger} color={getBarColor(pet.hunger)} sub={getBarLabel(pet.hunger)} />
            <StatBar label="快乐" value={pet.happiness} color={getBarColor(pet.happiness)} sub={getBarLabel(pet.happiness)} />
            <StatBar label="能量" value={pet.energy} color={getBarColor(pet.energy)} sub={getBarLabel(pet.energy)} />
          </div>

          {/* 标签 + 内容区 */}
          <PanelContent
            skin={skin}
            activeTab={activeTab}
            setActiveTab={t => { setActiveTab(t); setPlayingGame(null) }}
            playingGame={playingGame}
            setPlayingGame={setPlayingGame}
            pet={pet}
            dragFood={dragFood}
            onStroke={() => { setBounceAnim(true); stroke(); addSparkles(10); setTimeout(() => setBounceAnim(false), 500) }}
            onRest={() => { rest(); addSparkles(5) }}
            onDropOnPet={handleDropOnPet}
            onFeed={feed}
            onPlay={play}
            onStartFoodDrag={startFoodDrag}
          />

          {/* 宠物切换 */}
          <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg)' }}>切换宠物</div>
              <div style={{ display: 'flex', gap: 4 }}>
                <button onClick={e => { e.stopPropagation(); if (isDivine) switchPetType('star') }}
                  style={{
                    padding: '2px 10px', borderRadius: 'var(--radius-sm)',
                    background: !isDivine ? skin.body + '20' : 'var(--muted)',
                    border: '1px solid ' + (!isDivine ? skin.body : 'var(--border)'),
                    color: !isDivine ? skin.body : 'var(--muted-fg)',
                    cursor: 'pointer', fontSize: 11, fontWeight: !isDivine ? 700 : 400,
                    fontFamily: "'Rajdhani',sans-serif", transition: 'all 0.2s',
                  }}>
                  萌宠
                </button>
                <button onClick={e => { e.stopPropagation(); if (!isDivine) switchPetType('azure_dragon') }}
                  style={{
                    padding: '2px 10px', borderRadius: 'var(--radius-sm)',
                    background: isDivine ? skin.body + '20' : 'var(--muted)',
                    border: '1px solid ' + (isDivine ? skin.body : 'var(--border)'),
                    color: isDivine ? skin.body : 'var(--muted-fg)',
                    cursor: 'pointer', fontSize: 11, fontWeight: isDivine ? 700 : 400,
                    fontFamily: "'Rajdhani',sans-serif", transition: 'all 0.2s',
                    boxShadow: isDivine ? '0 0 12px ' + glowFill(skin.glow, 0.2) : 'none',
                  }}>
                  神兽
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(isDivine
                ? ['azure_dragon', 'white_tiger', 'vermilion_bird', 'black_tortoise', 'qilin']
                : ['star', 'dragon', 'tiger', 'bird', 'turtle']
              ).map(t => (
                <button key={t} onClick={e => { e.stopPropagation(); switchPetType(t) }}
                  style={{
                    padding: '4px 10px', borderRadius: 'var(--radius-sm)',
                    background: petType === t ? skin.body + '20' : 'var(--muted)',
                    border: '1px solid ' + (petType === t ? skin.body : 'var(--border)'),
                    color: petType === t ? skin.body : 'var(--muted-fg)',
                    cursor: 'pointer', fontSize: 12, fontWeight: petType === t ? 700 : 400,
                    fontFamily: "'Rajdhani',sans-serif", transition: 'all 0.2s',
                    boxShadow: petType === t ? '0 0 12px ' + glowFill(skin.glow, 0.2) : 'none',
                  }}>
                  {PET_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          {/* 皮肤 */}
          {pet.unlockedSkins.length > 1 && (
            <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg)', marginBottom: 8 }}>皮肤</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {pet.unlockedSkins.map(s => (
                  <button key={s} onClick={e => { e.stopPropagation(); setSkin(s) }}
                    style={{
                      width: 28, height: 28, borderRadius: '50%',
                      background: pet.skin === s ? SKIN_COLORS[s].body : 'var(--muted)',
                      border: '2px solid ' + (pet.skin === s ? SKIN_COLORS[s].body : 'var(--border)'),
                      cursor: 'pointer',
                      boxShadow: pet.skin === s ? '0 0 12px ' + glowFill(SKIN_COLORS[s].glow, 0.5) : 'none',
                    }} />
                ))}
              </div>
            </div>
          )}

          {/* 统计 */}
          <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 12 }}>
            {[['喂食', pet.totalFeeds], ['玩耍', pet.totalPlays], ['抚摸', pet.totalPets]].map(([l, v]) => (
              <div key={l} style={{ flex: 1, textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: 18, color: skin.body }}>{v}</div>
                <div style={{ fontSize: 11, color: 'var(--muted-fg)' }}>{l}</div>
              </div>
            ))}
          </div>

          {/* 日志 */}
          {pet.messages.length > 0 && (
            <div style={{ padding: '12px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg)' }}>日志</span>
                <button onClick={e => { e.stopPropagation(); clearMessages() }} style={{ background: 'none', border: 'none', color: 'var(--muted-fg)', fontSize: 11, cursor: 'pointer' }}>清除</button>
              </div>
              <div style={{ maxHeight: 100, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {pet.messages.map((m, i) => (
                  <div key={i} style={{ fontSize: 12, color: 'var(--muted-fg)', padding: '2px 0' }}>
                    <span style={{ color: m.type === 'warn' ? '#ef4444' : skin.body }}>{m.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 拖拽中的食物（全屏浮动，渲染在顶层确保不被面板裁剪） */}
      {dragFood && (
        <div style={{
          position: 'fixed', left: dragPos.x, top: dragPos.y, zIndex: 99999, pointerEvents: 'none',
          opacity: 0.9, filter: 'drop-shadow(0 0 16px ' + dragFood.color + ')', transform: 'scale(1.4)',
        }}>
          {dragFood.svg(60)}
          <div style={{
            textAlign: 'center', fontSize: 10, color: dragFood.color,
            fontWeight: 600, fontFamily: "'Rajdhani',sans-serif", marginTop: 2,
            textShadow: '0 0 8px ' + dragFood.color,
          }}>
            拖到宠物身上!
          </div>
        </div>
      )}
    </>
  )
}

// ===== 面板内容区 =====
function PanelContent({ skin, activeTab, setActiveTab, playingGame, setPlayingGame, pet, dragFood, onStroke, onRest, onFeed, onPlay, onStartFoodDrag }) {
  return (
    <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)' }}>
      {/* 标签 */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
        {[
          { key: 'feed', label: '🍽 喂食' },
          { key: 'chase', label: '◉ 追逐' },
          { key: 'puzzle', label: '◈ 解谜' },
          { key: 'music', label: '◎ 共舞' },
        ].map(tab => (
          <button key={tab.key} className="btn"
            style={{
              flex: 1, padding: '6px 8px', fontSize: 11,
              background: activeTab === tab.key ? skin.body : 'var(--card)',
              color: activeTab === tab.key ? skin.dark : 'var(--muted-fg)',
              borderColor: activeTab === tab.key ? skin.body : 'var(--border)',
              fontWeight: activeTab === tab.key ? 700 : 500,
            }}
            onClick={e => { e.stopPropagation(); setActiveTab(tab.key); setPlayingGame(null) }}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* 抚摸 + 休息 */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        <button className="btn" style={{ flex: 1, fontSize: 12, padding: '6px 8px' }}
          onClick={e => { e.stopPropagation(); onStroke() }}>🤚 抚摸</button>
        <button className="btn" style={{ flex: 1, fontSize: 12, padding: '6px 8px' }}
          onClick={e => { e.stopPropagation(); onRest() }}>💤 休息</button>
      </div>

      {/* 内容区 */}
      <div onClick={e => e.stopPropagation()}>
        {playingGame === 'chase' ? (
          <ChaseLight petColor={skin.body} onComplete={() => { onPlay('chase'); setPlayingGame(null) }} onCancel={() => setPlayingGame(null)} />
        ) : playingGame === 'puzzle' ? (
          <PuzzleGame petColor={skin.body} onComplete={() => { onPlay('puzzle'); setPlayingGame(null) }} onCancel={() => setPlayingGame(null)} />
        ) : playingGame === 'music' ? (
          <MusicDance petColor={skin.body} onComplete={() => { onPlay('music'); setPlayingGame(null) }} onCancel={() => setPlayingGame(null)} />
        ) : activeTab === 'feed' ? (
          <FeedArea skin={skin} dragFood={dragFood} onStartFoodDrag={onStartFoodDrag} />
        ) : activeTab === 'chase' ? (
          <GamePreview icon="◉" title="追逐光点" desc="点击光点引导小精灵追逐\n15秒内捕获10次光点获胜" cost="10 能量"
            onStart={() => setPlayingGame('chase')} skin={skin} />
        ) : activeTab === 'puzzle' ? (
          <GamePreview icon="◈" title="解谜游戏" desc="记住颜色闪烁的顺序\n按正确顺序点击色块" cost="5 能量"
            onStart={() => setPlayingGame('puzzle')} skin={skin}
            preview={
              <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                {['#00f0ff', '#ff69b4', '#ffd700', '#b46eff'].map((c, i) => (
                  <div key={i} style={{ width: 28, height: 28, borderRadius: 8, background: c + '30', border: '1px solid ' + c }} />
                ))}
              </div>
            } />
        ) : activeTab === 'music' ? (
          <GamePreview icon="◎" title="音乐共舞" desc="跟随节奏点击对应音符\nCombo 连击获得更高分数" cost="8 能量"
            onStart={() => setPlayingGame('music')} skin={skin} />
        ) : null}
      </div>
    </div>
  )
}

// ===== 拖拽喂食区 =====
const FOODS_DATA = [
  { type: 'normal', label: '能量晶体', color: '#00f0ff', glow: 'rgba(0,240,255,' },
  { type: 'premium', label: '星际蛋糕', color: '#ff69b4', glow: 'rgba(255,105,180,' },
  { type: 'drink', label: '星云饮', color: '#b46eff', glow: 'rgba(180,110,255,' },
  { type: 'snack', label: '光子糖', color: '#ffd700', glow: 'rgba(255,215,0,' },
]

function FeedArea({ skin, dragFood, onStartFoodDrag }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--muted-fg)', marginBottom: 8, textAlign: 'center' }}>
        拖拽食物到宠物身上喂食
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {FOODS_DATA.map(f => (
          <div key={f.type}
            onMouseDown={e => onStartFoodDrag(e, { ...f, svg: makeFoodSVG(f.type, f.color, f.glow) })}
            onTouchStart={e => onStartFoodDrag(e, { ...f, svg: makeFoodSVG(f.type, f.color, f.glow) })}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
              padding: '10px 8px', borderRadius: 'var(--radius-md)',
              border: '1px solid ' + (dragFood && dragFood.type === f.type ? f.color : 'var(--border)'),
              background: dragFood && dragFood.type === f.type ? f.color + '10' : 'var(--muted)',
              cursor: 'grab', transition: 'all 0.2s', userSelect: 'none',
            }}
          >
            {makeFoodSVG(f.type, f.color, f.glow)()}
            <span style={{ fontSize: 11, color: f.color, fontWeight: 500, fontFamily: "'Rajdhani',sans-serif" }}>{f.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ===== 食物 SVG（使用函数拼接避免模板字符串嵌套问题） =====
function makeFoodSVG(type, color, glow) {
  const size = 36
  if (type === 'normal') return (s) => {
    s = s || size
    return (
      <svg width={s} height={s} viewBox="0 0 40 40" fill="none">
        <polygon points="20,2 25,15 38,15 28,24 32,37 20,29 8,37 12,24 2,15 15,15" fill="none" stroke={color} strokeWidth="1.5" opacity="0.8">
          <animateTransform attributeName="transform" type="rotate" from="0 20 20" to="360 20 20" dur="8s" repeatCount="indefinite"/>
        </polygon>
        <circle cx="20" cy="20" r="3" fill={color} opacity="0.6">
          <animate attributeName="r" values="2;4;2" dur="2s" repeatCount="indefinite"/>
        </circle>
      </svg>
    )
  }
  if (type === 'premium') return (s) => {
    s = s || size
    return (
      <svg width={s} height={s} viewBox="0 0 40 40" fill="none">
        <rect x="10" y="18" width="20" height="14" rx="2" fill={glowFill(glow, 0.2)} stroke={color} strokeWidth="1.2"/>
        <ellipse cx="20" cy="18" rx="11" ry="5" fill={glowFill(glow, 0.3)} stroke={color} strokeWidth="1.2"/>
        <rect x="19" y="8" width="2" height="8" fill="rgba(255,200,200,0.6)"/>
        <circle cx="20" cy="7" r="2.5" fill="#ffd700" opacity="0.8">
          <animate attributeName="r" values="2;3.5;2" dur="0.8s" repeatCount="indefinite"/>
        </circle>
      </svg>
    )
  }
  if (type === 'drink') return (s) => {
    s = s || size
    return (
      <svg width={s} height={s} viewBox="0 0 40 40" fill="none">
        <path d="M12 14 L14 34 Q14 36 16 36 L24 36 Q26 36 26 34 L28 14 Z" fill={glowFill(glow, 0.15)} stroke={color} strokeWidth="1.2"/>
        <circle cx="18" cy="26" r="1" fill={glowFill(glow, 0.5)}>
          <animate attributeName="cy" values="28;18;28" dur="2.5s" repeatCount="indefinite"/>
        </circle>
        <line x1="22" y1="6" x2="20" y2="16" stroke={color} strokeWidth="1.5" strokeLinecap="round"/>
      </svg>
    )
  }
  // snack
  return (s) => {
    s = s || size
    return (
      <svg width={s} height={s} viewBox="0 0 40 40" fill="none">
        <circle cx="20" cy="22" r="10" fill={glowFill(glow, 0.15)} stroke={color} strokeWidth="1.2"/>
        <path d="M12 20 Q20 16 28 20 Q28 28 20 30 Q12 28 12 20" fill={glowFill(glow, 0.25)} stroke={color} strokeWidth="0.8"/>
        <path d="M12 19 L6 15" stroke={color} strokeWidth="1.2" strokeLinecap="round">
          <animate attributeName="d" values="M12 19 L6 15;M12 19 L6 17;M12 19 L6 15" dur="3s" repeatCount="indefinite"/>
        </path>
        <path d="M28 19 L34 15" stroke={color} strokeWidth="1.2" strokeLinecap="round">
          <animate attributeName="d" values="M28 19 L34 15;M28 19 L34 17;M28 19 L34 15" dur="3s" repeatCount="indefinite"/>
        </path>
        <circle cx="20" cy="22" r="2" fill={color} opacity="0.6">
          <animate attributeName="opacity" values="0.3;0.9;0.3" dur="1s" repeatCount="indefinite"/>
        </circle>
      </svg>
    )
  }
}

// ===== 游戏预览 =====
function GamePreview({ icon, title, desc, cost, onStart, skin, preview }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '16px 0' }}>
      <div style={{ fontSize: 50, opacity: 0.25 }}>{icon}</div>
      {preview}
      <div style={{ fontSize: 14, color: 'var(--fg)', fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 12, color: 'var(--muted-fg)', textAlign: 'center', whiteSpace: 'pre-line' }}>{desc}</div>
      <div style={{ fontSize: 11, color: '#f59e0b' }}>{cost}</div>
      <button className="btn" style={{ fontSize: 13, marginTop: 4, background: skin.body, color: skin.dark, borderColor: skin.body }}
        onClick={e => { e.stopPropagation(); onStart() }}>
        开始游戏
      </button>
    </div>
  )
}

// ===== 辅助 =====
function StatBar({ label, value, color, sub }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
        <span style={{ fontSize: 12, color: 'var(--muted-fg)' }}>{label}</span>
        <span style={{ fontSize: 11, color: color || 'var(--fg)' }}>{Math.round(value)}% {sub}</span>
      </div>
      <div style={{ height: 6, background: 'var(--muted)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{
          height: '100%', width: value + '%',
          background: color || 'var(--primary)', borderRadius: 3,
          transition: 'width 0.5s',
          boxShadow: '0 0 8px ' + (color || 'var(--primary)') + '40',
        }} />
      </div>
    </div>
  )
}

function getBarColor(v) { return v > 60 ? undefined : v > 30 ? '#f59e0b' : '#ef4444' }
function getBarLabel(v) { return v > 80 ? '非常好' : v > 60 ? '良好' : v > 40 ? '一般' : v > 20 ? '偏低' : '危险!' }

// ===== 迷你游戏：追逐光点（放大尺寸） =====
function ChaseLight({ petColor, onComplete, onCancel }) {
  const W = 380, H = 300
  const [lightPos, setLightPos] = useState({ x: W / 2, y: H / 2 })
  const [petPos2, setPetPos2] = useState({ x: W / 2, y: H / 2 })
  const [score, setScore] = useState(0)
  const [timeLeft, setTimeLeft] = useState(15)
  const [catches, setCatches] = useState([])
  const [gameOver, setGameOver] = useState(false)
  const [started, setStarted] = useState(false)
  const petR = useRef({ x: W / 2, y: H / 2 })

  const moveLight = () => setLightPos({ x: 30 + Math.random() * (W - 60), y: 30 + Math.random() * (H - 60) })

  useEffect(() => {
    if (!started || gameOver) return
    const id = setInterval(() => {
      const p = { ...petR.current }
      const dx = lightPos.x - p.x, dy = lightPos.y - p.y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d > 5) {
        p.x += (dx / d) * 3.5
        p.y += (dy / d) * 3.5
        petR.current = p
        setPetPos2({ x: p.x - 15, y: p.y - 15 })
      }
      if (d < 25) {
        setScore(s => {
          const n = s + 1
          setCatches(c => [...c, { x: lightPos.x, y: lightPos.y, id: Date.now(), life: 1 }])
          if (n >= 10) { setGameOver(true) }
          return n
        })
        moveLight()
      }
    }, 16)
    return () => clearInterval(id)
  }, [started, gameOver, lightPos])

  useEffect(() => {
    if (!started || gameOver) return
    const t = setInterval(() => {
      setTimeLeft(v => {
        if (v <= 1) { setGameOver(true); return 0 }
        return v - 1
      })
    }, 1000)
    return () => clearInterval(t)
  }, [started, gameOver])

  useEffect(() => {
    if (catches.length === 0) return
    const t = setInterval(() => {
      setCatches(p => p.map(c => ({ ...c, life: c.life - 0.06 })).filter(c => c.life > 0))
    }, 50)
    return () => clearInterval(t)
  }, [catches])

  useEffect(() => {
    if (gameOver) { onComplete(score) }
  }, [gameOver])

  if (gameOver) return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 20 }}>
      <div style={{ fontSize: 24, fontFamily: "'Orbitron',sans-serif", color: petColor }}>
        {score >= 10 ? '太厉害了!' : '时间到!'}
      </div>
      <div className="mono" style={{ fontSize: 20, color: petColor }}>捕获 {score} 次</div>
      <button className="btn" onClick={e => { e.stopPropagation(); onCancel() }}>返回</button>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}
      onClick={() => { if (!started) { setStarted(true); moveLight() } }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', width: W }}>
        <span className="mono" style={{ fontSize: 14, color: petColor }}>捕获: {score}/10</span>
        <span className="mono" style={{ fontSize: 14, color: timeLeft <= 5 ? '#ef4444' : 'var(--muted-fg)' }}>
          {started ? timeLeft + 's' : '点击开始'}
        </span>
      </div>
      <div style={{
        width: W, height: H, borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border)', background: 'rgba(26,34,53,0.7)',
        position: 'relative', overflow: 'hidden',
        cursor: started ? 'crosshair' : 'pointer',
      }}>
        {started && (
          <div onClick={e => { e.stopPropagation(); moveLight() }}
            style={{
              position: 'absolute', left: lightPos.x - 12, top: lightPos.y - 12,
              width: 24, height: 24, borderRadius: '50%', background: petColor,
              boxShadow: '0 0 20px ' + petColor + ', 0 0 40px ' + petColor + '60',
              cursor: 'pointer', animation: 'petFloat 1s ease-in-out infinite',
            }}
          />
        )}
        {started && (
          <svg width="30" height="30" viewBox="0 0 30 30"
            style={{ position: 'absolute', left: petPos2.x, top: petPos2.y, filter: 'drop-shadow(0 0 6px ' + petColor + ')' }}>
            <circle cx="15" cy="16" r="10" fill="rgba(0,240,255,0.15)" stroke={petColor} strokeWidth="1.2"/>
            <ellipse cx="11" cy="14" rx="2" ry="2.5" fill="var(--card)"/>
            <ellipse cx="19" cy="14" rx="2" ry="2.5" fill="var(--card)"/>
            <circle cx="11" cy="13.5" r="1" fill={petColor}/>
            <circle cx="19" cy="13.5" r="1" fill={petColor}/>
          </svg>
        )}
        {catches.map(c => (
          <div key={c.id} style={{
            position: 'absolute', left: c.x - 15, top: c.y - 15,
            width: 30, height: 30, borderRadius: '50%',
            border: '2px solid ' + petColor, opacity: c.life,
            transform: 'scale(' + (2 - c.life) + ')', pointerEvents: 'none',
          }} />
        ))}
        {!started && (
          <div style={{
            position: 'absolute', inset: 0, display: 'flex',
            alignItems: 'center', justifyContent: 'center',
            fontSize: 15, color: 'var(--muted-fg)',
          }}>
            点击开始追逐光点
          </div>
        )}
      </div>
      <button className="btn" style={{ fontSize: 12 }} onClick={e => { e.stopPropagation(); onCancel() }}>退出</button>
    </div>
  )
}

// ===== 迷你游戏：解谜（放大按钮） =====
function PuzzleGame({ petColor, onComplete, onCancel }) {
  const [seq, setSeq] = useState([])
  const [input, setInput] = useState([])
  const [activePad, setActivePad] = useState(-1)
  const [level, setLevel] = useState(1)
  const [score, setScore] = useState(0)
  const [state, setState] = useState('idle')
  const [msg, setMsg] = useState('点击开始')

  const COLORS = ['#00f0ff', '#ff69b4', '#ffd700', '#b46eff']
  const NAMES = ['青', '粉', '金', '紫']

  const startRound = () => {
    const n = [...seq, Math.floor(Math.random() * 4)]
    setSeq(n)
    setState('showing')
    setMsg('记住序列...')
    let i = 0
    const go = () => {
      if (i >= n.length) { setState('input'); setInput([]); setMsg('你的回合!'); return }
      setActivePad(n[i])
      setTimeout(() => setActivePad(-1), 400)
      i++
      setTimeout(go, 600)
    }
    setTimeout(go, 300)
  }
  const startGame = () => { setLevel(1); setScore(0); setSeq([]); startRound() }
  const handleClick = (idx) => {
    if (state !== 'input') return
    setActivePad(idx)
    setTimeout(() => setActivePad(-1), 200)
    const ni = [...input, idx]
    setInput(ni)
    if (ni[ni.length - 1] !== seq[ni.length - 1]) {
      setState('fail')
      setMsg('错误! 得分: ' + score)
      setTimeout(() => onComplete(score), 1500)
      return
    }
    if (ni.length === seq.length) {
      setState('success')
      const ls = level * 5
      setScore(s => s + ls)
      setMsg('正确! +' + ls)
      setLevel(l => l + 1)
      setTimeout(() => startRound(), 1200)
    }
  }

  const ps = (i) => ({
    width: 72, height: 72, borderRadius: '50%',
    border: '3px solid ' + (activePad === i ? '#fff' : COLORS[i] + '40'),
    background: activePad === i ? COLORS[i] : COLORS[i] + '20',
    boxShadow: activePad === i ? '0 0 25px ' + COLORS[i] : 'none',
    cursor: state === 'input' ? 'pointer' : 'default',
    transition: 'all 0.15s',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 16, fontWeight: 700, fontFamily: "'Orbitron',sans-serif",
    color: activePad === i ? '#fff' : COLORS[i],
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '8px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', width: 220 }}>
        <span className="mono" style={{ fontSize: 14, color: petColor }}>关卡 {level}</span>
        <span className="mono" style={{ fontSize: 14, color: petColor }}>得分 {score}</span>
      </div>
      <div style={{ fontSize: 14, color: 'var(--muted-fg)', minHeight: 20 }}>{msg}</div>
      {seq.length > 0 && (
        <div style={{ display: 'flex', gap: 4 }}>
          {seq.map((c, i) => (
            <div key={i} style={{
              width: 8, height: 8, borderRadius: '50%',
              background: i < input.length ? COLORS[input[i]] : state === 'showing' && i === input.length ? COLORS[c] + '60' : 'var(--border)',
              transition: 'all 0.2s',
            }} />
          ))}
        </div>
      )}
      <div style={{
        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, padding: 16,
        borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)',
        background: 'rgba(26,34,53,0.5)',
      }}>
        {[0, 1, 2, 3].map(i => (
          <div key={i} style={ps(i)} onClick={e => { e.stopPropagation(); handleClick(i) }}>{NAMES[i]}</div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {(state === 'idle' || state === 'fail') && (
          <button className="btn" style={{ fontSize: 13 }} onClick={e => { e.stopPropagation(); startGame() }}>
            {state === 'fail' ? '重新开始' : '开始'}
          </button>
        )}
        <button className="btn" style={{ fontSize: 13 }} onClick={e => { e.stopPropagation(); onCancel() }}>退出</button>
      </div>
    </div>
  )
}

// ===== 迷你游戏：音乐共舞（放大按钮） =====
function MusicDance({ petColor, onComplete, onCancel }) {
  const [seq, setSeq] = useState([])
  const [input2, setInput2] = useState([])
  const [activeN, setActiveN] = useState(-1)
  const [beatN, setBeatN] = useState(-1)
  const [phase, setPhase] = useState('idle')
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [misses, setMisses] = useState(0)
  const [dance, setDance] = useState('idle')
  const [cd, setCd] = useState(0)
  const maxM = 3
  const timer = useRef(null)
  const FREQ = { C: 262, D: 294, E: 330, F: 349 }
  const NC = ['C', 'D', 'E', 'F']
  const NCOL = ['#00f0ff', '#ff69b4', '#ffd700', '#b46eff']

  const gen = () => Array.from({ length: 20 }, () => Math.floor(Math.random() * 4))
  const start = () => { setPhase('countdown'); setScore(0); setCombo(0); setMisses(0); setCd(3) }

  useEffect(() => {
    if (phase !== 'countdown') return
    if (cd <= 0) { const s = gen(); setSeq(s); setPhase('playing'); return }
    const t = setTimeout(() => setCd(c => c - 1), 800)
    return () => clearTimeout(t)
  }, [phase, cd])

  useEffect(() => {
    if (phase !== 'playing') return
    let bi = 0
    timer.current = setInterval(() => {
      if (bi >= seq.length) {
        clearInterval(timer.current)
        setTimeout(() => { setPhase('result'); onComplete(score) }, 500)
        return
      }
      const n = seq[bi]
      setBeatN(n)
      playNote(FREQ[NC[n]])
      setDance('dance')
      setTimeout(() => {
        setBeatN(-1)
        setInput2(prev => {
          if (prev.length <= bi && phase === 'playing') {
            setMisses(m => {
              if (m + 1 >= maxM) {
                clearInterval(timer.current)
                setPhase('result')
                onComplete(score)
              }
              setCombo(0)
              return m + 1
            })
          }
          return prev
        })
      }, 640)
      bi++
    }, 800)
    return () => clearInterval(timer.current)
  }, [phase])

  const click = (i) => {
    if (phase !== 'playing') return
    setActiveN(i)
    setTimeout(() => setActiveN(-1), 150)
    playNote(FREQ[NC[i]])
    const idx = input2.length
    if (i === seq[idx]) {
      const nc = combo + 1
      setCombo(nc)
      setScore(s => s + 10 + nc * 2)
      setInput2(p => [...p, i])
      setDance('dance')
    } else {
      setCombo(0)
      setMisses(m => m + 1)
      setDance('sad')
      setActiveN(i)
      setTimeout(() => setActiveN(-1), 200)
      if (misses + 1 >= maxM) {
        clearInterval(timer.current)
        setPhase('result')
        onComplete(score)
      }
    }
  }

  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  const ns = (i) => ({
    width: 72, height: 72, borderRadius: '50%',
    border: '3px solid ' + (activeN === i || beatN === i ? '#fff' : NCOL[i]),
    background: activeN === i || beatN === i
      ? 'radial-gradient(circle, ' + NCOL[i] + ', ' + NCOL[i] + '60)'
      : NCOL[i] + '15',
    boxShadow: activeN === i || beatN === i ? '0 0 25px ' + NCOL[i] : 'none',
    cursor: phase === 'playing' ? 'pointer' : 'default',
    transition: 'all 0.1s',
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
    transform: activeN === i || beatN === i ? 'scale(1.15)' : 'scale(1)',
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '8px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', width: 320 }}>
        <span className="mono" style={{ fontSize: 14, color: petColor }}>得分: {score}</span>
        {combo > 1 && <span style={{ fontSize: 14, color: '#ffd700', fontWeight: 700 }}>Combo x{combo}!</span>}
        <span className="mono" style={{ fontSize: 14, color: misses > 0 ? '#ef4444' : 'var(--muted-fg)' }}>失误: {misses}/{maxM}</span>
      </div>
      <div style={{
        width: 120, height: 90, display: 'flex', alignItems: 'center', justifyContent: 'center',
        borderRadius: 'var(--radius-lg)', background: 'rgba(26,34,53,0.5)', border: '1px solid var(--border)',
      }}>
        <svg width="50" height="60" viewBox="0 0 40 50"
          className={dance === 'dance' ? 'petHappy' : dance === 'sad' ? 'petSleep' : 'petFloat'}
          style={{ transform: dance === 'dance' ? 'scale(1.1)' : 'scale(1)', transition: 'transform 0.2s' }}>
          <ellipse cx="20" cy="30" rx="14" ry="16" fill={petColor + '20'} stroke={petColor} strokeWidth="1.2"/>
          <circle cx="15" cy="27" r="1.2" fill={petColor}/>
          <circle cx="25" cy="27" r="1.2" fill={petColor}/>
          {dance === 'dance' ? (
            <path d="M16 33 Q20 37 24 33" stroke={petColor} strokeWidth="1.2" fill="none"/>
          ) : dance === 'sad' ? (
            <path d="M17 36 Q20 34 23 36" stroke={petColor} strokeWidth="1" fill="none"/>
          ) : (
            <circle cx="20" cy="34" r="1.2" fill={petColor} opacity="0.5"/>
          )}
        </svg>
      </div>

      {phase === 'idle' || phase === 'result' ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: 20 }}>
          {phase === 'result' && (
            <div>
              <div style={{ fontSize: 18, fontFamily: "'Orbitron',sans-serif", color: petColor, marginBottom: 4 }}>
                {score >= 100 ? '完美!' : score >= 50 ? '不错!' : '加油!'}
              </div>
              <div className="mono" style={{ fontSize: 16, color: petColor }}>得分: {score}</div>
            </div>
          )}
          <button className="btn" onClick={e => { e.stopPropagation(); start() }}>
            {phase === 'result' ? '再来' : '开始'}
          </button>
          <button className="btn" onClick={e => { e.stopPropagation(); onCancel() }}>退出</button>
        </div>
      ) : phase === 'countdown' ? (
        <div style={{
          fontSize: 48, fontFamily: "'Orbitron',sans-serif", color: petColor,
          padding: 30, animation: 'petFloat 0.5s ease-in-out infinite',
        }}>
          {cd}
        </div>
      ) : (
        <React.Fragment>
          <div style={{ display: 'flex', gap: 2, width: 320, justifyContent: 'center', marginBottom: 4 }}>
            {seq.slice(0, Math.min(input2.length + 4, 20)).map((n, i) => (
              <div key={i} style={{
                width: 10, height: 4, borderRadius: 2,
                background: i < input2.length ? NCOL[input2[i]] : i === input2.length ? NCOL[n] + '60' : 'var(--border)',
                transition: 'all 0.15s',
              }} />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 16 }}>
            {NC.map((n, i) => (
              <div key={i} style={ns(i)} onClick={e => { e.stopPropagation(); click(i) }}>
                <span style={{ fontSize: 20, fontWeight: 700, fontFamily: "'Orbitron',sans-serif", color: 'inherit' }}>{n}</span>
              </div>
            ))}
          </div>
          <button className="btn" style={{ fontSize: 12 }} onClick={e => { e.stopPropagation(); onCancel() }}>退出</button>
        </React.Fragment>
      )}
    </div>
  )
}

// 播放音符
function playNote(freq, dur) {
  dur = dur || 0.2
  try {
    const c = new (window.AudioContext || window.webkitAudioContext)()
    const o = c.createOscillator()
    const g = c.createGain()
    o.connect(g)
    g.connect(c.destination)
    o.frequency.value = freq
    o.type = 'sine'
    g.gain.setValueAtTime(0.15, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur)
    o.start(c.currentTime)
    o.stop(c.currentTime + dur)
    setTimeout(() => c.close(), dur * 1000 + 100)
  } catch (e) { /* ignore */ }
}
