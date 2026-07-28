import React, { useRef, useEffect, useCallback } from 'react'

export default function Effects() {
  const starCanvasRef = useRef(null)
  const trailCanvasRef = useRef(null)
  const mouseRef = useRef({ x: -100, y: -100 })
  const particlesRef = useRef([])
  const starsRef = useRef([])
  const animFrameRef = useRef(null)

  // ===== 星空背景 =====
  useEffect(() => {
    const canvas = starCanvasRef.current
    const ctx = canvas.getContext('2d')
    let w, h

    const resize = () => {
      w = canvas.width = window.innerWidth
      h = canvas.height = window.innerHeight
      initStars()
    }

    const STAR_COUNT = 200
    const initStars = () => {
      starsRef.current = Array.from({ length: STAR_COUNT }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        size: Math.random() * 1.8 + 0.3,
        baseAlpha: Math.random() * 0.6 + 0.2,
        alpha: 0,
        twinkleSpeed: Math.random() * 0.02 + 0.005,
        twinkleOffset: Math.random() * Math.PI * 2,
        // 部分星星有微弱颜色
        hue: Math.random() > 0.85 ? (180 + Math.random() * 40) : 0,
        saturation: Math.random() > 0.85 ? 60 : 0,
      }))
    }

    // 流星
    const shootingStars = []
    const spawnShootingStar = () => {
      if (shootingStars.length < 2 && Math.random() < 0.003) {
        shootingStars.push({
          x: Math.random() * w * 0.8,
          y: Math.random() * h * 0.3,
          vx: 4 + Math.random() * 4,
          vy: 2 + Math.random() * 3,
          life: 1,
          decay: 0.015 + Math.random() * 0.01,
          length: 60 + Math.random() * 80,
        })
      }
    }

    resize()
    window.addEventListener('resize', resize)

    const drawStars = (time) => {
      ctx.clearRect(0, 0, w, h)
      const t = time * 0.001

      // 绘制星星
      for (const star of starsRef.current) {
        star.alpha = star.baseAlpha + Math.sin(t * star.twinkleSpeed * 60 + star.twinkleOffset) * 0.3
        star.alpha = Math.max(0, Math.min(1, star.alpha))

        ctx.beginPath()
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2)
        if (star.saturation > 0) {
          ctx.fillStyle = `hsla(${star.hue}, ${star.saturation}%, 75%, ${star.alpha})`
        } else {
          ctx.fillStyle = `rgba(200, 220, 255, ${star.alpha})`
        }
        ctx.fill()

        // 较亮的星星加光晕
        if (star.size > 1.2 && star.alpha > 0.5) {
          ctx.beginPath()
          ctx.arc(star.x, star.y, star.size * 3, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(0, 240, 255, ${star.alpha * 0.06})`
          ctx.fill()
        }
      }

      // 绘制流星
      spawnShootingStar()
      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const s = shootingStars[i]
        s.x += s.vx
        s.y += s.vy
        s.life -= s.decay

        if (s.life <= 0) { shootingStars.splice(i, 1); continue }

        const grad = ctx.createLinearGradient(
          s.x, s.y,
          s.x - s.vx * s.length / 5, s.y - s.vy * s.length / 5
        )
        grad.addColorStop(0, `rgba(0, 240, 255, ${s.life * 0.8})`)
        grad.addColorStop(0.3, `rgba(200, 230, 255, ${s.life * 0.4})`)
        grad.addColorStop(1, `rgba(200, 230, 255, 0)`)

        ctx.beginPath()
        ctx.moveTo(s.x, s.y)
        ctx.lineTo(s.x - s.vx * s.length / 5, s.y - s.vy * s.length / 5)
        ctx.strokeStyle = grad
        ctx.lineWidth = 1.5
        ctx.stroke()

        // 流星头部光点
        ctx.beginPath()
        ctx.arc(s.x, s.y, 2, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255, 255, 255, ${s.life * 0.9})`
        ctx.fill()
      }
    }

    const loop = (time) => {
      drawStars(time)
      animFrameRef.current = requestAnimationFrame(loop)
    }
    animFrameRef.current = requestAnimationFrame(loop)

    return () => {
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(animFrameRef.current)
    }
  }, [])

  // ===== 鼠标轨迹粒子 =====
  const handleMouseMove = useCallback((e) => {
    mouseRef.current = { x: e.clientX, y: e.clientY }

    // 生成粒子
    for (let i = 0; i < 2; i++) {
      particlesRef.current.push({
        x: e.clientX + (Math.random() - 0.5) * 6,
        y: e.clientY + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 1.5,
        vy: (Math.random() - 0.5) * 1.5,
        life: 1,
        decay: 0.015 + Math.random() * 0.02,
        size: Math.random() * 3 + 1,
        hue: 180 + Math.random() * 20,
      })
    }

    // 限制粒子数量
    if (particlesRef.current.length > 150) {
      particlesRef.current = particlesRef.current.slice(-100)
    }
  }, [])

  useEffect(() => {
    const canvas = trailCanvasRef.current
    const ctx = canvas.getContext('2d')

    const resize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }
    resize()
    window.addEventListener('resize', resize)

    const trailLoop = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const particles = particlesRef.current

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.x += p.vx
        p.y += p.vy
        p.vx *= 0.97
        p.vy *= 0.97
        p.life -= p.decay

        if (p.life <= 0) { particles.splice(i, 1); continue }

        // 光晕
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * 3, 0, Math.PI * 2)
        ctx.fillStyle = `hsla(${p.hue}, 100%, 65%, ${p.life * 0.08})`
        ctx.fill()

        // 粒子本体
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2)
        ctx.fillStyle = `hsla(${p.hue}, 100%, 70%, ${p.life * 0.7})`
        ctx.fill()
      }

      // 鼠标位置光晕
      const mx = mouseRef.current.x
      const my = mouseRef.current.y
      if (mx > 0 && my > 0) {
        const grad = ctx.createRadialGradient(mx, my, 0, mx, my, 40)
        grad.addColorStop(0, 'rgba(0, 240, 255, 0.06)')
        grad.addColorStop(1, 'rgba(0, 240, 255, 0)')
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(mx, my, 40, 0, Math.PI * 2)
        ctx.fill()
      }

      requestAnimationFrame(trailLoop)
    }
    const trailAnimId = requestAnimationFrame(trailLoop)

    window.addEventListener('mousemove', handleMouseMove)

    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('mousemove', handleMouseMove)
      cancelAnimationFrame(trailAnimId)
    }
  }, [handleMouseMove])

  return (
    <>
      {/* 星空背景层 */}
      <canvas
        ref={starCanvasRef}
        style={{
          position: 'fixed',
          top: 0, left: 0,
          width: '100%', height: '100%',
          pointerEvents: 'none',
          zIndex: 0,
          // GPU 合成层提升：canvas 在独立 GPU 层渲染
          // 每帧只上传纹理，不触发背景重绘
          transform: 'translateZ(0)',
          willChange: 'transform',
        }}
      />
      {/* 鼠标轨迹层 */}
      <canvas
        ref={trailCanvasRef}
        style={{
          position: 'fixed',
          top: 0, left: 0,
          width: '100%', height: '100%',
          pointerEvents: 'none',
          zIndex: 9999,
          transform: 'translateZ(0)',
          willChange: 'transform',
        }}
      />
    </>
  )
}
