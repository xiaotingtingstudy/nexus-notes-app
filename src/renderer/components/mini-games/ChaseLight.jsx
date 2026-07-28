import React, { useState, useEffect, useRef, useCallback } from 'react'

export default function ChaseLight({ petColor, onComplete, onCancel }) {
  const AREA_W = 320, AREA_H = 240
  const [lightPos, setLightPos] = useState({ x: AREA_W / 2, y: AREA_H / 2 })
  const [petPos, setPetPos] = useState({ x: AREA_W / 2 - 15, y: AREA_H / 2 - 15 })
  const [score, setScore] = useState(0)
  const [timeLeft, setTimeLeft] = useState(15)
  const [catches, setCatches] = useState([])
  const [gameOver, setGameOver] = useState(false)
  const [started, setStarted] = useState(false)
  const petRef = useRef({ x: AREA_W / 2, y: AREA_H / 2 })
  const animRef = useRef(null)

  // 移动光点到随机位置
  const moveLight = useCallback(() => {
    setLightPos({
      x: 30 + Math.random() * (AREA_W - 60),
      y: 30 + Math.random() * (AREA_H - 60),
    })
  }, [])

  // 宠物追逐动画
  useEffect(() => {
    if (!started || gameOver) return
    const chase = () => {
      const light = { x: lightPos.x, y: lightPos.y }
      const pet = { ...petRef.current }
      const speed = 3.5
      const dx = light.x - pet.x
      const dy = light.y - pet.y
      const dist = Math.sqrt(dx * dx + dy * dy)
      if (dist > 5) {
        pet.x += (dx / dist) * speed
        pet.y += (dy / dist) * speed
        petRef.current = pet
        setPetPos({ x: pet.x - 15, y: pet.y - 15 })
      }
      // 检测捕获
      if (dist < 25) {
        setScore(s => {
          const newScore = s + 1
          setCatches(prev => [...prev, { x: light.x, y: light.y, id: Date.now(), life: 1 }])
          if (newScore >= 10) {
            setGameOver(true)
            onComplete(Math.max(10, newScore))
          }
          return newScore
        })
        moveLight()
      }
    }
    animRef.current = setInterval(chase, 16)
    return () => clearInterval(animRef.current)
  }, [started, gameOver, lightPos, moveLight, onComplete])

  // 计时
  useEffect(() => {
    if (!started || gameOver) return
    const timer = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) {
          setGameOver(true)
          onComplete(score)
          return 0
        }
        return t - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [started, gameOver, score, onComplete])

  // 点击光点加速
  const handleLightClick = (e) => {
    e.stopPropagation()
    if (!started || gameOver) return
    setScore(s => {
      const newScore = s + 1
      setCatches(prev => [...prev, { x: lightPos.x, y: lightPos.y, id: Date.now(), life: 1 }])
      if (newScore >= 10) {
        setGameOver(true)
        onComplete(Math.max(10, newScore))
      }
      return newScore
    })
    moveLight()
  }

  // 捕获闪光衰减
  useEffect(() => {
    if (catches.length === 0) return
    const timer = setInterval(() => {
      setCatches(prev => prev.map(c => ({ ...c, life: c.life - 0.05 })).filter(c => c.life > 0))
    }, 50)
    return () => clearInterval(timer)
  }, [catches])

  if (gameOver) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 20 }}>
        <div style={{ fontSize: 28, fontFamily: "'Orbitron', sans-serif", color: petColor }}>
          {score >= 10 ? '太厉害了!' : '时间到!'}
        </div>
        <div className="mono" style={{ fontSize: 20, color: petColor }}>
          捕获 {score} 次光点
        </div>
        <button className="btn" onClick={onCancel}>返回</button>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }} onClick={e => { if (!started) { setStarted(true); moveLight() }}}>
      {/* 状态栏 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', width: AREA_W }}>
        <span className="mono" style={{ fontSize: 13, color: petColor }}>捕获: {score}/10</span>
        <span className="mono" style={{ fontSize: 13, color: timeLeft <= 5 ? '#ef4444' : 'var(--muted-fg)' }}>
          {started ? `${timeLeft}s` : '点击开始'}
        </span>
      </div>

      {/* 游戏区域 */}
      <div style={{
        width: AREA_W, height: AREA_H,
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border)',
        background: 'var(--muted)',
        position: 'relative',
        overflow: 'hidden',
        cursor: started ? 'crosshair' : 'pointer',
      }}>
        {/* 网格背景 */}
        <div style={{ position: 'absolute', inset: 0,
          backgroundImage: `linear-gradient(rgba(0,240,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(0,240,255,0.03) 1px, transparent 1px)`,
          backgroundSize: '30px 30px',
        }} />

        {/* 光点目标 */}
        {started && (
          <div
            onClick={handleLightClick}
            style={{
              position: 'absolute',
              left: lightPos.x - 12, top: lightPos.y - 12,
              width: 24, height: 24, borderRadius: '50%',
              background: petColor,
              boxShadow: `0 0 20px ${petColor}, 0 0 40px ${petColor}60`,
              cursor: 'pointer',
              animation: 'petFloat 1s ease-in-out infinite',
            }}
          />
        )}

        {/* 宠物追逐者 */}
        {started && (
          <svg width="30" height="30" viewBox="0 0 30 30" style={{
            position: 'absolute', left: petPos.x, top: petPos.y,
            transition: 'none', filter: `drop-shadow(0 0 6px ${petColor})`,
          }}>
            <circle cx="15" cy="16" r="10" fill="rgba(0,240,255,0.15)" stroke={petColor} strokeWidth="1.2"/>
            <ellipse cx="11" cy="14" rx="2" ry="2.5" fill="var(--card)"/>
            <ellipse cx="19" cy="14" rx="2" ry="2.5" fill="var(--card)"/>
            <circle cx="11" cy="13.5" r="1" fill={petColor}/>
            <circle cx="19" cy="13.5" r="1" fill={petColor}/>
            <path d="M13 18 Q15 20 17 18" stroke={petColor} strokeWidth="1" fill="none" strokeLinecap="round"/>
            {/* 运动轨迹 */}
            <path d="M5 16 Q8 10 15 16 Q22 22 25 16" stroke={petColor} strokeWidth="0.5" fill="none" opacity="0.3" strokeDasharray="3 3">
              <animate attributeName="stroke-dashoffset" from="0" to="-12" dur="0.5s" repeatCount="indefinite"/>
            </path>
          </svg>
        )}

        {/* 捕获闪光 */}
        {catches.map(c => (
          <div key={c.id} style={{
            position: 'absolute', left: c.x - 15, top: c.y - 15,
            width: 30, height: 30, borderRadius: '50%',
            border: `2px solid ${petColor}`, opacity: c.life,
            transform: `scale(${2 - c.life})`,
            pointerEvents: 'none',
          }} />
        ))}

        {/* 未开始提示 */}
        {!started && (
          <div style={{
            position: 'absolute', inset: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 15, color: 'var(--muted-fg)', fontWeight: 500,
          }}>
            点击开始追逐光点
          </div>
        )}
      </div>

      <button className="btn" style={{ fontSize: 12, padding: '4px 14px' }} onClick={e => { e.stopPropagation(); onCancel() }}>退出</button>
    </div>
  )
}
