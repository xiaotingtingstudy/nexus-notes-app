import React, { useRef, useEffect, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import alarmVideo from '../assets/alarm_hint.mp4'

// 神兽主题配色（复用 DivineBeasts 视觉风格）
const BEAST_THEMES = {
  azure_dragon: { glow: 'rgba(26,138,92,', hex: '#2dd4a0', particles: ['#2dd4a0', '#80e0b0', '#c8a040', '#40f0a0'] },
  white_tiger: { glow: 'rgba(200,210,230,', hex: '#d0d8e8', particles: ['#d0d8e8', '#f0f2f8', '#a0a8b8', '#ffffff'] },
  vermilion_bird: { glow: 'rgba(212,32,32,', hex: '#ff6030', particles: ['#ff4020', '#ff8030', '#ffc040', '#ffd700'] },
  black_tortoise: { glow: 'rgba(26,26,46,', hex: '#6080c0', particles: ['#4060a0', '#6080c0', '#80a0e0', '#c8a040'] },
  qilin: { glow: 'rgba(255,215,0,', hex: '#ffd700', particles: ['#ffd700', '#ffec80', '#f0a030', '#ffe066'] },
}

function AlarmParticle(x, y, color, burst) {
  this.x = x; this.y = y
  this.vx = (Math.random() - 0.5) * (burst ? 5 : 1.2)
  this.vy = burst ? -(2 + Math.random() * 4) : -(0.3 + Math.random() * 0.8)
  this.size = burst ? 3 + Math.random() * 4 : 2 + Math.random() * 3
  this.maxSize = this.size
  this.life = 1
  this.decay = burst ? 0.012 : 0.005
  this.color = color
  this.wobble = Math.random() * 6.28
  this.wSpeed = 0.03 + Math.random() * 0.05
}
AlarmParticle.prototype.update = function () {
  this.wobble += this.wSpeed
  this.x += this.vx + Math.sin(this.wobble) * 0.3
  this.y += this.vy
  this.vy -= 0.006
  this.life -= this.decay
  this.size = this.maxSize * Math.max(0, this.life)
  return this.life > 0
}
AlarmParticle.prototype.draw = function (ctx) {
  ctx.save()
  ctx.globalAlpha = this.life * 0.85
  ctx.fillStyle = this.color
  ctx.shadowColor = this.color
  ctx.shadowBlur = this.size * 5
  ctx.beginPath()
  ctx.arc(this.x, this.y, this.size, 0, 6.28)
  ctx.fill()
  ctx.globalAlpha = this.life * 0.5
  ctx.fillStyle = '#fff'
  ctx.shadowBlur = 0
  ctx.beginPath()
  ctx.arc(this.x, this.y, this.size * 0.25, 0, 6.28)
  ctx.fill()
  ctx.restore()
}

/**
 * 全局闹钟弹窗
 * @param {boolean} visible - 是否显示
 * @param {string} phase - 'focus' | 'break' 阶段
 * @param {object} nextTask - 下一个任务 { title, description }
 * @param {function} onDismiss - 关闭回调
 * @param {function} onUpdateTask - 更新任务内容回调 (newTitle, newDesc) => void
 * @param {string} beastType - 神兽类型
 */
export default function AlarmOverlay({ visible, phase, nextTask, onDismiss, onUpdateTask, beastType = 'qilin' }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const containerRef = useRef(null)
  const particlesRef = useRef([])
  const frameRef = useRef(null)
  const timeRef = useRef(0)
  const [shake, setShake] = useState(true)
  const [editMode, setEditMode] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDesc, setTaskDesc] = useState('')
  const [videoEnded, setVideoEnded] = useState(false)
  const theme = BEAST_THEMES[beastType] || BEAST_THEMES.qilin

  // 同步任务内容
  useEffect(() => {
    if (visible && nextTask) {
      setTaskTitle(nextTask.title || '')
      setTaskDesc(nextTask.description || '')
      setEditMode(false)
      setVideoEnded(false)
    }
  }, [visible, nextTask])

  // 抖动定时：前 3 秒强抖动，之后周期性弱抖动
  useEffect(() => {
    if (!visible) return
    setShake(true)
    const t1 = setTimeout(() => setShake(false), 3500)
    const iv = setInterval(() => {
      setShake(true)
      setTimeout(() => setShake(false), 400)
    }, 6000)
    return () => { clearTimeout(t1); clearInterval(iv) }
  }, [visible])

  // 视频播放
  useEffect(() => {
    if (!visible) return
    const v = videoRef.current
    if (!v) return
    v.currentTime = 0
    v.play().catch(() => {})
    const onEnded = () => setVideoEnded(true)
    v.addEventListener('ended', onEnded)
    return () => v.removeEventListener('ended', onEnded)
  }, [visible])

  // 粒子动画
  useEffect(() => {
    if (!visible) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const dpr = window.devicePixelRatio || 1
    const W = 320, H = 260
    canvas.width = W * dpr
    canvas.height = H * dpr
    canvas.style.width = W + 'px'
    canvas.style.height = H + 'px'
    ctx.scale(dpr, dpr)

    // 初始爆发粒子
    const particles = particlesRef.current
    particles.length = 0
    for (let i = 0; i < 30; i++) {
      const col = theme.particles[Math.floor(Math.random() * theme.particles.length)]
      particles.push(new AlarmParticle(W / 2 + (Math.random() - 0.5) * 80, H / 2 + 20 + (Math.random() - 0.5) * 40, col, true))
    }

    let emitAcc = 0
    const animate = () => {
      timeRef.current += 1 / 60
      const t = timeRef.current
      ctx.clearRect(0, 0, W, H)

      // 背景光环呼吸
      ctx.save()
      const breath = 0.4 + Math.sin(t * 2) * 0.2
      ctx.globalAlpha = breath * 0.3
      const bgGlow = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, 120)
      bgGlow.addColorStop(0, theme.glow + '0.5)')
      bgGlow.addColorStop(0.6, theme.glow + '0.15)')
      bgGlow.addColorStop(1, theme.glow + '0)')
      ctx.fillStyle = bgGlow
      ctx.beginPath()
      ctx.arc(W / 2, H / 2, 120, 0, 6.28)
      ctx.fill()
      ctx.restore()

      // 旋转光环
      ctx.save()
      ctx.globalAlpha = 0.2 + Math.sin(t * 1.5) * 0.1
      ctx.strokeStyle = theme.hex
      ctx.lineWidth = 2
      ctx.setLineDash([8, 6])
      ctx.lineDashOffset = -t * 40
      ctx.beginPath()
      ctx.ellipse(W / 2, H / 2, 90, 100, 0, 0, 6.28)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.restore()

      // 持续发射粒子
      emitAcc += 1 / 60
      if (emitAcc > 0.08) {
        emitAcc = 0
        const col = theme.particles[Math.floor(Math.random() * theme.particles.length)]
        particles.push(new AlarmParticle(
          W / 2 + (Math.random() - 0.5) * 100,
          H - 20,
          col, false
        ))
      }

      // 更新绘制粒子
      for (let i = particles.length - 1; i >= 0; i--) {
        if (!particles[i].update()) particles.splice(i, 1)
        else particles[i].draw(ctx)
      }

      // 限制粒子数
      if (particles.length > 120) particles.splice(0, particles.length - 120)

      frameRef.current = requestAnimationFrame(animate)
    }
    frameRef.current = requestAnimationFrame(animate)

    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current)
    }
  }, [visible, theme])

  const handleSaveTask = useCallback(() => {
    if (onUpdateTask) onUpdateTask(taskTitle.trim() || '未命名任务', taskDesc.trim())
    setEditMode(false)
  }, [taskTitle, taskDesc, onUpdateTask])

  const handleDismiss = useCallback(() => {
    if (editMode) handleSaveTask()
    if (onDismiss) onDismiss()
  }, [editMode, handleSaveTask, onDismiss])

  if (!visible) return null

  const isFocusDone = phase === 'focus'

  return createPortal(
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100000,
      background: 'rgba(0,0,0,0.75)',
      backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      animation: 'alarm-fade-in 0.3s ease',
    }} onClick={handleDismiss}>
      {/* 抖动容器 */}
      <div
        ref={containerRef}
        className={shake ? 'alarm-shake' : ''}
        onClick={e => e.stopPropagation()}
        style={{
          position: 'relative',
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          gap: 0,
        }}
      >
        {/* 粒子画布层（背景） */}
        <canvas
          ref={canvasRef}
          style={{
            position: 'absolute',
            top: -20, left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'none',
            zIndex: 1,
          }}
        />

        {/* 主面板 */}
        <div className="glass-panel" style={{
          position: 'relative', zIndex: 2,
          width: 440, maxWidth: '90vw',
          padding: 0,
          overflow: 'hidden',
          border: '2px solid ' + theme.hex,
          boxShadow: '0 0 60px ' + theme.hex + '44, 0 0 120px ' + theme.hex + '22',
          borderRadius: 16,
        }}>
          {/* 闹钟提示视频 */}
          <div style={{
            position: 'relative',
            width: '100%', height: 200,
            background: '#000',
            overflow: 'hidden',
          }}>
            <video
              ref={videoRef}
              src={alarmVideo}
              muted
              autoPlay
              playsInline
              style={{
                width: '100%', height: '100%',
                objectFit: 'cover',
              }}
            />
            {/* 视频结束后的渐变遮罩 */}
            {videoEnded && (
              <div style={{
                position: 'absolute', inset: 0,
                background: 'linear-gradient(180deg, ' + theme.glow + '0.3) 0%, rgba(10,14,23,0.9) 100%)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <div style={{ textAlign: 'center' }}>
                  <div className="heading" style={{
                    fontSize: 28, color: theme.hex,
                    textShadow: '0 0 20px ' + theme.hex,
                  }}>
                    {isFocusDone ? '专注完成！' : '休息结束！'}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--muted-fg)', marginTop: 6 }}>
                    点击下方按钮继续
                  </div>
                </div>
              </div>
            )}
            {/* 顶部标签 */}
            <div style={{
              position: 'absolute', top: 10, left: 10,
              padding: '4px 12px', borderRadius: 20,
              background: theme.hex + 'dd',
              fontSize: 12, fontWeight: 700, color: '#fff',
              backdropFilter: 'blur(4px)',
              boxShadow: '0 0 12px ' + theme.hex + '88',
            }}>
              {isFocusDone ? '专注时间到' : '休息时间到'}
            </div>
          </div>

          {/* 系统时间显示 */}
          <div style={{
            padding: '12px 20px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            borderBottom: '1px solid ' + theme.hex + '22',
            background: theme.glow + '0.06)',
          }}>
            <span style={{ fontSize: 12, color: 'var(--muted-fg)' }}>当前系统时间</span>
            <SystemClock style={{ fontSize: 14, color: theme.hex, fontWeight: 600 }} />
          </div>

          {/* 下一个任务 */}
          <div style={{ padding: '16px 20px' }}>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              marginBottom: 10,
            }}>
              <span className="heading" style={{
                fontSize: 13, color: theme.hex,
                display: 'flex', alignItems: 'center', gap: 6,
                textShadow: '0 0 8px ' + theme.hex + '44',
              }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>
                </svg>
                下一个任务
              </span>
              {!editMode && (
                <button
                  className="btn"
                  style={{ padding: '2px 10px', fontSize: 11 }}
                  onClick={() => setEditMode(true)}
                >
                  编辑
                </button>
              )}
            </div>

            {!editMode ? (
              <div>
                <div style={{
                  fontSize: 16, fontWeight: 600, color: 'var(--fg)',
                  lineHeight: 1.4,
                }}>
                  {taskTitle || '暂无下一个任务'}
                </div>
                {taskDesc && (
                  <p style={{
                    fontSize: 13, color: 'var(--muted-fg)',
                    margin: '6px 0 0', lineHeight: 1.5,
                  }}>
                    {taskDesc}
                  </p>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  className="input"
                  placeholder="任务标题"
                  value={taskTitle}
                  onChange={e => setTaskTitle(e.target.value)}
                  style={{ fontSize: 14 }}
                  autoFocus
                />
                <textarea
                  className="input"
                  placeholder="任务描述（可选）"
                  rows={2}
                  value={taskDesc}
                  onChange={e => setTaskDesc(e.target.value)}
                  style={{ resize: 'vertical', fontSize: 13 }}
                />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button className="btn" style={{ padding: '4px 14px', fontSize: 12 }} onClick={() => setEditMode(false)}>取消</button>
                  <button className="btn btn-primary" style={{ padding: '4px 14px', fontSize: 12 }} onClick={handleSaveTask}>保存</button>
                </div>
              </div>
            )}
          </div>

          {/* 底部操作 */}
          <div style={{
            padding: '12px 20px',
            display: 'flex', gap: 10, justifyContent: 'center',
            borderTop: '1px solid ' + theme.hex + '33',
            background: 'linear-gradient(180deg, ' + theme.glow + '0.08) 0%, ' + theme.glow + '0.15) 100%)',
          }}>
            <button
              style={{
                padding: '10px 32px', fontSize: 14, borderRadius: 50,
                background: theme.hex, color: '#0a0e17',
                border: 'none', cursor: 'pointer', fontWeight: 700,
                fontFamily: "'Rajdhani', sans-serif",
                boxShadow: '0 0 20px ' + theme.hex + '66, 0 4px 12px rgba(0,0,0,0.4)',
                transition: 'all 0.25s ease',
              }}
              onClick={handleDismiss}
              onMouseEnter={function (e) { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.boxShadow = '0 0 30px ' + theme.hex + '88, 0 4px 16px rgba(0,0,0,0.5)' }}
              onMouseLeave={function (e) { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 0 20px ' + theme.hex + '66, 0 4px 12px rgba(0,0,0,0.4)' }}
            >
              {isFocusDone ? '开始休息' : '开始专注'}
            </button>
          </div>
        </div>
      </div>

      {/* 全局抖动样式 */}
      <style>{`
        @keyframes alarm-shake {
          0%, 100% { transform: translate(0, 0) rotate(0deg); }
          10% { transform: translate(-4px, -2px) rotate(-1deg); }
          20% { transform: translate(4px, 2px) rotate(1deg); }
          30% { transform: translate(-3px, 3px) rotate(0deg); }
          40% { transform: translate(3px, -3px) rotate(1deg); }
          50% { transform: translate(-4px, 2px) rotate(-1deg); }
          60% { transform: translate(4px, -2px) rotate(0deg); }
          70% { transform: translate(-2px, 3px) rotate(-1deg); }
          80% { transform: translate(2px, -3px) rotate(1deg); }
          90% { transform: translate(-3px, 2px) rotate(0deg); }
        }
        .alarm-shake {
          animation: alarm-shake 0.5s ease-in-out infinite;
        }
        @keyframes alarm-fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>
    </div>,
    document.body
  )
}

// 系统时钟组件
function SystemClock({ style }) {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const iv = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(iv)
  }, [])
  const pad = n => String(n).padStart(2, '0')
  return (
    <span className="mono" style={style}>
      {now.getFullYear()}/{pad(now.getMonth() + 1)}/{pad(now.getDate())} {pad(now.getHours())}:{pad(now.getMinutes())}:{pad(now.getSeconds())}
    </span>
  )
}
