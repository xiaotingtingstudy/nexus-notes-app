import React, { useRef, useState, useCallback, useEffect } from 'react'

// 食物定义：每种食物有 SVG 图形、动画、颜色
const FOODS = [
  {
    type: 'normal',
    label: '能量晶体',
    color: '#00f0ff',
    glowColor: 'rgba(0,240,255,',
    effect: { hunger: 15, happiness: 3, energy: 5, exp: 10 },
    svg: (size = 40) => (
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none">
        <polygon points="20,2 25,15 38,15 28,24 32,37 20,29 8,37 12,24 2,15 15,15" fill="none" stroke="#00f0ff" strokeWidth="1.5" opacity="0.8">
          <animateTransform attributeName="transform" type="rotate" from="0 20 20" to="360 20 20" dur="8s" repeatCount="indefinite"/>
        </polygon>
        <polygon points="20,8 23,16 31,16 24,22 27,30 20,26 13,30 16,22 9,16 17,16" fill="rgba(0,240,255,0.3)" stroke="#00f0ff" strokeWidth="1">
          <animateTransform attributeName="transform" type="rotate" from="360 20 20" to="0 20 20" dur="6s" repeatCount="indefinite"/>
        </polygon>
        <circle cx="20" cy="20" r="3" fill="#00f0ff" opacity="0.6">
          <animate attributeName="r" values="2;4;2" dur="2s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0.4;1;0.4" dur="2s" repeatCount="indefinite"/>
        </circle>
      </svg>
    ),
  },
  {
    type: 'premium',
    label: '星际蛋糕',
    color: '#ff69b4',
    glowColor: 'rgba(255,105,180,',
    effect: { hunger: 30, happiness: 8, energy: 10, exp: 25 },
    svg: (size = 40) => (
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none">
        <rect x="10" y="18" width="20" height="14" rx="2" fill="rgba(255,105,180,0.2)" stroke="#ff69b4" strokeWidth="1.2"/>
        <ellipse cx="20" cy="18" rx="11" ry="5" fill="rgba(255,105,180,0.3)" stroke="#ff69b4" strokeWidth="1.2"/>
        <ellipse cx="20" cy="16" rx="8" ry="3" fill="rgba(255,200,220,0.4)" stroke="#ff69b4" strokeWidth="0.8"/>
        {/* 蜡烛 */}
        <rect x="19" y="8" width="2" height="8" fill="rgba(255,200,200,0.6)"/>
        <circle cx="20" cy="7" r="2.5" fill="#ffd700" opacity="0.8">
          <animate attributeName="r" values="2;3.5;2" dur="0.8s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0.6;1;0.6" dur="0.8s" repeatCount="indefinite"/>
        </circle>
        {/* 星星装饰 */}
        <circle cx="14" cy="14" r="1" fill="#ffd700" opacity="0.7">
          <animate attributeName="opacity" values="0.3;1;0.3" dur="1.5s" repeatCount="indefinite"/>
        </circle>
        <circle cx="26" cy="13" r="0.8" fill="#ff69b4" opacity="0.5">
          <animate attributeName="opacity" values="0.5;1;0.5" dur="1.2s" repeatCount="indefinite"/>
        </circle>
      </svg>
    ),
  },
  {
    type: 'drink',
    label: '星云饮',
    color: '#b46eff',
    glowColor: 'rgba(180,110,255,',
    effect: { hunger: 5, happiness: 5, energy: 20, exp: 12 },
    svg: (size = 40) => (
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none">
        <path d="M12 14 L14 34 Q14 36 16 36 L24 36 Q26 36 26 34 L28 14 Z" fill="rgba(180,110,255,0.15)" stroke="#b46eff" strokeWidth="1.2"/>
        {/* 液体 */}
        <path d="M13 20 Q20 18 27 20 L26 34 Q26 35 24 35 L16 35 Q14 35 14 34 Z" fill="rgba(180,110,255,0.25)">
          <animate attributeName="d" values="M13 20 Q20 18 27 20 L26 34 Q26 35 24 35 L16 35 Q14 35 14 34 Z;M13 21 Q20 19 27 21 L26 34 Q26 35 24 35 L16 35 Q14 35 14 34 Z;M13 20 Q20 18 27 20 L26 34 Q26 35 24 35 L16 35 Q14 35 14 34 Z" dur="2s" repeatCount="indefinite"/>
        </path>
        {/* 气泡 */}
        <circle cx="18" cy="26" r="1" fill="rgba(180,110,255,0.5)">
          <animate attributeName="cy" values="28;18;28" dur="2.5s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0.5;0;0.5" dur="2.5s" repeatCount="indefinite"/>
        </circle>
        <circle cx="22" cy="30" r="0.7" fill="rgba(180,110,255,0.4)">
          <animate attributeName="cy" values="32;20;32" dur="3s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0.4;0;0.4" dur="3s" repeatCount="indefinite"/>
        </circle>
        {/* 吸管 */}
        <line x1="22" y1="6" x2="20" y2="16" stroke="#b46eff" strokeWidth="1.5" strokeLinecap="round"/>
        <circle cx="22" cy="5" r="1.5" fill="#b46eff" opacity="0.4">
          <animate attributeName="r" values="1;2;1" dur="1.5s" repeatCount="indefinite"/>
        </circle>
      </svg>
    ),
  },
  {
    type: 'snack',
    label: '光子糖',
    color: '#ffd700',
    glowColor: 'rgba(255,215,0,',
    effect: { hunger: 8, happiness: 15, energy: 3, exp: 15 },
    svg: (size = 40) => (
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none">
        {/* 糖果主体 */}
        <circle cx="20" cy="22" r="10" fill="rgba(255,215,0,0.15)" stroke="#ffd700" strokeWidth="1.2"/>
        <path d="M12 20 Q20 16 28 20 Q28 28 20 30 Q12 28 12 20" fill="rgba(255,215,0,0.25)" stroke="#ffd700" strokeWidth="0.8"/>
        {/* 包装纸两端 */}
        <path d="M12 19 L6 15" stroke="#ffd700" strokeWidth="1.2" strokeLinecap="round">
          <animate attributeName="d" values="M12 19 L6 15;M12 19 L6 17;M12 19 L6 15" dur="3s" repeatCount="indefinite"/>
        </path>
        <path d="M28 19 L34 15" stroke="#ffd700" strokeWidth="1.2" strokeLinecap="round">
          <animate attributeName="d" values="M28 19 L34 15;M28 19 L34 17;M28 19 L34 15" dur="3s" repeatCount="indefinite"/>
        </path>
        {/* 闪烁 */}
        <circle cx="20" cy="22" r="2" fill="#ffd700" opacity="0.6">
          <animate attributeName="opacity" values="0.3;0.9;0.3" dur="1s" repeatCount="indefinite"/>
        </circle>
        {/* 小星星 */}
        <circle cx="16" cy="18" r="0.8" fill="#ffd700">
          <animate attributeName="opacity" values="0;1;0" dur="2s" repeatCount="indefinite"/>
        </circle>
        <circle cx="24" cy="20" r="0.6" fill="#fff">
          <animate attributeName="opacity" values="1;0;1" dur="1.5s" repeatCount="indefinite"/>
        </circle>
      </svg>
    ),
  },
]

export default function DragFeed({ petColor, onFeed }) {
  const petZoneRef = useRef(null)
  const [dragging, setDragging] = useState(null)
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 })
  const [dropZoneHover, setDropZoneHover] = useState(false)
  const [feedAnim, setFeedAnim] = useState(null) // { type, color }
  const [sparkles, setSparkles] = useState([])
  const dragOffset = useRef({ x: 0, y: 0 })

  const handleDragStart = (e, food) => {
    e.preventDefault()
    e.stopPropagation()
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const clientY = e.touches ? e.touches[0].clientY : e.clientY
    const rect = e.currentTarget.getBoundingClientRect()
    dragOffset.current = { x: clientX - rect.left, y: clientY - rect.top }
    setDragging(food)
    setDragPos({ x: clientX - dragOffset.current.x, y: clientY - dragOffset.current.y })
  }

  const handleDragMove = useCallback((e) => {
    if (!dragging) return
    e.preventDefault()
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const clientY = e.touches ? e.touches[0].clientY : e.clientY
    setDragPos({ x: clientX - dragOffset.current.x, y: clientY - dragOffset.current.y })

    // 检测是否在宠物区域上方
    if (petZoneRef.current) {
      const rect = petZoneRef.current.getBoundingClientRect()
      const cx = clientX - dragOffset.current.x + 20
      const cy = clientY - dragOffset.current.y + 20
      const over = cx > rect.left && cx < rect.right && cy > rect.top && cy < rect.bottom
      setDropZoneHover(over)
    }
  }, [dragging])

  const handleDragEnd = useCallback(() => {
    if (!dragging) return
    if (dropZoneHover) {
      // 喂食成功！
      onFeed(dragging.type)
      setFeedAnim({ type: dragging.type, color: dragging.color, glowColor: dragging.glowColor })
      // 生成闪光
      const newSparkles = Array.from({ length: 12 }, (_, i) => ({
        id: Date.now() + i,
        angle: (i / 12) * Math.PI * 2,
        dist: 0,
        maxDist: 30 + Math.random() * 20,
        speed: 2 + Math.random() * 3,
        size: 2 + Math.random() * 3,
        life: 1,
        color: dragging.color,
      }))
      setSparkles(newSparkles)
      const startTime = Date.now()
      const sparkleAnim = setInterval(() => {
        const elapsed = (Date.now() - startTime) / 1000
        setSparkles(prev => prev.map(s => ({
          ...s,
          dist: Math.min(s.maxDist, s.dist + s.speed),
          life: Math.max(0, 1 - elapsed * 1.5),
        })).filter(s => s.life > 0))
        if (elapsed > 0.8) clearInterval(sparkleAnim)
      }, 30)
      setTimeout(() => setFeedAnim(null), 1500)
    }
    setDragging(null)
    setDropZoneHover(false)
  }, [dragging, dropZoneHover, onFeed])

  useEffect(() => {
    window.addEventListener('mousemove', handleDragMove)
    window.addEventListener('mouseup', handleDragEnd)
    window.addEventListener('touchmove', handleDragMove)
    window.addEventListener('touchend', handleDragEnd)
    return () => {
      window.removeEventListener('mousemove', handleDragMove)
      window.removeEventListener('mouseup', handleDragEnd)
      window.removeEventListener('touchmove', handleDragMove)
      window.removeEventListener('touchend', handleDragEnd)
    }
  }, [handleDragMove, handleDragEnd])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
      {/* 宠物接收区域 */}
      <div
        ref={petZoneRef}
        style={{
          width: 120, height: 100,
          borderRadius: 'var(--radius-lg)',
          border: `2px dashed ${dropZoneHover ? petColor : 'var(--border)'}`,
          background: dropZoneHover ? `${petColor}15` : 'var(--muted)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          transition: 'all 0.3s',
          boxShadow: dropZoneHover ? `0 0 30px ${petColor}30` : 'none',
          position: 'relative',
        }}
      >
        {feedAnim ? (
          <div style={{ fontSize: 24, animation: 'petHappy 0.5s ease infinite' }}>
            {feedAnim.type === 'premium' ? '🍰' : feedAnim.type === 'drink' ? '🥤' : feedAnim.type === 'snack' ? '🍬' : '💎'}
            <div style={{ fontSize: 12, color: feedAnim.color, marginTop: 4, fontFamily: "'Rajdhani', sans-serif", fontWeight: 600 }}>
              好好吃!
            </div>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 22, opacity: dropZoneHover ? 1 : 0.3, transition: 'opacity 0.3s' }}>
              {dropZoneHover ? '😋' : '🍽️'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted-fg)', textAlign: 'center' }}>
              {dropZoneHover ? '松开喂食!' : '拖食物到这里'}
            </div>
          </>
        )}
        {/* 闪光粒子 */}
        {sparkles.map(s => (
          <div key={s.id} style={{
            position: 'absolute', top: '50%', left: '50%',
            width: s.size, height: s.size, borderRadius: '50%',
            background: s.color, opacity: s.life,
            transform: `translate(${Math.cos(s.angle) * s.dist}px, ${Math.sin(s.angle) * s.dist}px)`,
            pointerEvents: 'none',
            boxShadow: `0 0 ${s.size * 2}px ${s.color}`,
          }} />
        ))}
      </div>

      {/* 食物选择区 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, width: '100%' }}>
        {FOODS.map(food => (
          <div
            key={food.type}
            onMouseDown={e => handleDragStart(e, food)}
            onTouchStart={e => handleDragStart(e, food)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              padding: '10px 8px',
              borderRadius: 'var(--radius-md)',
              border: `1px solid ${dragging?.type === food.type ? food.color : 'var(--border)'}`,
              background: dragging?.type === food.type ? `${food.color}10` : 'var(--muted)',
              cursor: 'grab',
              transition: 'all 0.2s',
              userSelect: 'none',
            }}
          >
            {food.svg(36)}
            <span style={{ fontSize: 11, color: food.color, fontWeight: 500, fontFamily: "'Rajdhani', sans-serif" }}>
              {food.label}
            </span>
          </div>
        ))}
      </div>

      {/* 拖拽中的食物 */}
      {dragging && (
        <div style={{
          position: 'fixed',
          left: dragPos.x,
          top: dragPos.y,
          zIndex: 99999,
          pointerEvents: 'none',
          opacity: 0.9,
          filter: 'drop-shadow(0 0 12px ' + dragging.color + ')',
          transform: 'scale(1.2)',
        }}>
          {dragging.svg(50)}
        </div>
      )}
    </div>
  )
}
