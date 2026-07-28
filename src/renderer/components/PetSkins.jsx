import React, { useRef, useEffect } from 'react'

// 轻国风柔和配色（匹配设计图一阶形态）
const PET_CFG = {
  dragon: {
    body: '#8cd4a0', bodyLight: '#b8ecd0', bodyDark: '#4a8a5c',
    horn: '#c8a040', hornLight: '#e8d068',
    leaf: '#60b870', leafLight: '#98e098',
    wing: '#a0d8b8',
    eye: '#1a3a2a', eyeHighlight: '#ffffff', eyeRim: '#2a5a3a',
    blush: 'rgba(255,160,180,0.45)', belly: '#d8f0e0',
    particles: ['#88ffbb', '#55dd88', '#aaffcc', '#66ffaa'],
    glowColor: 'rgba(100,220,150,', emitRate: 0.06,
  },
  tiger: {
    body: '#f0e8e0', bodyLight: '#faf5f0', bodyDark: '#a09888',
    ear: '#f0e8e0', earInner: 'rgba(255,180,185,0.6)',
    stripe: '#b0a090', eye: '#9a6830', eyeHighlight: '#ffffff', eyeRim: '#6a4820',
    blush: 'rgba(255,160,180,0.35)', belly: '#faf5f0',
    particles: ['#ffeedd', '#ffd4aa', '#ffe8c8', '#ffffff'],
    glowColor: 'rgba(220,210,200,', emitRate: 0.04,
  },
  bird: {
    body: '#f08838', bodyLight: '#f8b868', bodyDark: '#d05020',
    wing: '#e87830',
    crest: '#ff9028', crestLight: '#ffc848',
    eye: '#402010', eyeHighlight: '#ffffff', eyeRim: '#603020',
    blush: 'rgba(255,160,180,0.4)', belly: '#f8d898',
    particles: ['#ff8844', '#ffcc44', '#ff6622', '#ffee66'],
    glowColor: 'rgba(255,120,50,', emitRate: 0.08,
  },
  turtle: {
    body: '#3868b0', bodyLight: '#5888d0', bodyDark: '#1e3868',
    shell: '#4078c0', shellLight: '#6898e0', shellStar: '#b0d0ff',
    ear: '#3868b0', earInner: '#70a0e0',
    eye: '#182848', eyeHighlight: '#ffffff', eyeRim: '#284878',
    blush: 'rgba(255,160,180,0.35)', belly: '#98c0e8',
    particles: ['#66bbff', '#44aaff', '#88ccff', '#aaddff'],
    glowColor: 'rgba(80,140,240,', emitRate: 0.04,
  },
  qilin: {
    body: '#f0c840', bodyLight: '#f8e070', bodyDark: '#b08820',
    horn: '#d0a848', hornLight: '#f0d868',
    mane: '#f0d060', maneLight: '#fff8a8',
    scale: '#d8b038',
    eye: '#3a2810', eyeHighlight: '#ffffff', eyeRim: '#5a3820',
    blush: 'rgba(255,160,180,0.4)', belly: '#fff0c8',
    particles: ['#ffd700', '#ffee44', '#ffcc00', '#fff4aa'],
    glowColor: 'rgba(255,200,60,', emitRate: 0.07,
  },
}

const MOOD = {
  idle:     { bFreq: 1.6, bAmp: 0.03, fFreq: 1.0, fAmp: 4, hTilt: 0.04, pMul: 1.0, sway: 2.5 },
  eating:   { bFreq: 2.2, bAmp: 0.045, fFreq: 1.5, fAmp: 5, hTilt: 0.05, pMul: 2.5, sway: 3 },
  playing:  { bFreq: 3.0, bAmp: 0.065, fFreq: 2.2, fAmp: 8, hTilt: 0.08, pMul: 3.0, sway: 5 },
  sleeping: { bFreq: 0.6, bAmp: 0.018, fFreq: 0.4, fAmp: 2, hTilt: 0.01, pMul: 0.2, sway: 0.5 },
  happy:    { bFreq: 2.5, bAmp: 0.055, fFreq: 1.8, fAmp: 7, hTilt: 0.06, pMul: 2.8, sway: 4 },
  sad:      { bFreq: 1.0, bAmp: 0.015, fFreq: 0.6, fAmp: 1.5, hTilt: 0.01, pMul: 0.4, sway: 1 },
}

// ===== 粒子 =====
class Particle {
  constructor(x, y, color, burst) {
    this.x = x; this.y = y
    this.vx = (Math.random() - 0.5) * (burst ? 3 : 0.6)
    this.vy = burst ? -(1 + Math.random() * 2.5) : -(0.15 + Math.random() * 0.4)
    this.size = burst ? 2 + Math.random() * 3 : 1.5 + Math.random() * 2.5
    this.maxSize = this.size
    this.life = 1; this.decay = burst ? 0.015 : 0.007
    this.color = color
    this.wobble = Math.random() * 6.28
    this.wSpeed = 0.02 + Math.random() * 0.04
    this.trail = []
  }
  update() {
    this.trail.push({ x: this.x, y: this.y })
    if (this.trail.length > 4) this.trail.shift()
    this.wobble += this.wSpeed
    this.x += this.vx + Math.sin(this.wobble) * 0.2
    this.y += this.vy; this.vy -= 0.008
    this.life -= this.decay
    this.size = this.maxSize * Math.max(0, this.life)
    return this.life > 0
  }
  draw(ctx) {
    for (let i = 0; i < this.trail.length; i++) {
      ctx.save()
      ctx.globalAlpha = (i / this.trail.length) * this.life * 0.15
      ctx.fillStyle = this.color
      ctx.beginPath(); ctx.arc(this.trail[i].x, this.trail[i].y, this.size * 0.4, 0, 6.28); ctx.fill(); ctx.restore()
    }
    ctx.save()
    ctx.globalAlpha = this.life * 0.85
    ctx.fillStyle = this.color; ctx.shadowColor = this.color; ctx.shadowBlur = this.size * 4
    ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, 6.28); ctx.fill()
    ctx.globalAlpha = this.life * 0.5; ctx.fillStyle = '#fff'; ctx.shadowBlur = 0
    ctx.beginPath(); ctx.arc(this.x, this.y, this.size * 0.25, 0, 6.28); ctx.fill()
    ctx.restore()
  }
}

// ===== 绘制辅助 =====
function ell(ctx, x, y, rx, ry, color, opts = {}) {
  ctx.save(); ctx.fillStyle = color
  if (opts.stroke) { ctx.strokeStyle = opts.stroke; ctx.lineWidth = opts.lineWidth || 1.5 }
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), opts.angle || 0, 0, 6.28)
  if (opts.stroke) ctx.stroke()
  ctx.fill(); ctx.restore()
}
function circ(ctx, x, y, r, color, opts = {}) { ell(ctx, x, y, r, r, color, opts) }
function qFill(ctx, pts, color) {
  ctx.save(); ctx.fillStyle = color
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
  ctx.closePath(); ctx.fill(); ctx.restore()
}

// ===== 通用萌眼（占脸40%，超大高光） =====
function cuteEyes(ctx, x, y, gap, c, sleeping) {
  if (sleeping) {
    ctx.save(); ctx.strokeStyle = c.eyeRim; ctx.lineWidth = 2; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(x - gap - 3, y); ctx.bezierCurveTo(x - gap, y + 3, x - gap + 3, y + 3, x - gap + 3, y); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(x + gap - 3, y); ctx.bezierCurveTo(x + gap, y + 3, x + gap + 3, y + 3, x + gap + 3, y); ctx.stroke()
    ctx.restore()
    return
  }
  // 左眼
  ell(ctx, x - gap, y, 5, 5.5, '#ffffff')
  ell(ctx, x - gap, y + 0.5, 4, 4.5, c.eye)
  circ(ctx, x - gap - 1, y - 1.5, 2, c.eyeHighlight)
  circ(ctx, x - gap + 1.5, y + 1, 1, 'rgba(255,255,255,0.6)')
  // 右眼
  ell(ctx, x + gap, y, 5, 5.5, '#ffffff')
  ell(ctx, x + gap, y + 0.5, 4, 4.5, c.eye)
  circ(ctx, x + gap - 1, y - 1.5, 2, c.eyeHighlight)
  circ(ctx, x + gap + 1.5, y + 1, 1, 'rgba(255,255,255,0.6)')
}

// ===== 青小珑（一阶：圆滚滚小绿龙） =====
function drawDragon(ctx, c, breath, headBreath, tilt, sleeping) {
  const bs = 1 + breath * 0.04, hs = 1 + headBreath * 0.05
  ctx.save(); ctx.translate(tilt * 5, 0); ctx.rotate(tilt * 0.8); ctx.scale(hs, hs)

  // 身体（圆润水滴形）
  const bodyGrad = ctx.createRadialGradient(0, 48, 4, 0, 48, 22)
  bodyGrad.addColorStop(0, c.bodyLight); bodyGrad.addColorStop(1, c.body)
  ell(ctx, 0, 48, 20 * bs, 22 * bs, bodyGrad, { stroke: c.bodyDark, lineWidth: 0.8 })
  // 肚子
  ell(ctx, 0, 52, 12, 13, c.belly)
  // 小短手
  ell(ctx, -18, 52, 5, 4, c.body, { angle: -0.4 })
  ell(ctx, 18, 52, 5, 4, c.body, { angle: 0.4 })
  // 小短脚
  ell(ctx, -8, 66, 6, 4, c.bodyDark)
  ell(ctx, 8, 66, 6, 4, c.bodyDark)
  // 尾巴（短而圆润）
  ctx.save(); ctx.strokeStyle = c.body; ctx.lineWidth = 4; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(14, 62); ctx.bezierCurveTo(22, 68, 28, 62, 26, 54); ctx.stroke()
  // 尾端小叶
  qFill(ctx, [[26, 54], [30, 48], [27, 52], [23, 56]], c.leaf)
  ctx.restore()

  // 头（特大圆，占整体40%）
  const headGrad = ctx.createRadialGradient(-2, 22, 3, 0, 24, 18)
  headGrad.addColorStop(0, c.bodyLight); headGrad.addColorStop(1, c.body)
  ell(ctx, 0, 24, 18, 16, headGrad, { stroke: c.bodyDark, lineWidth: 0.8 })

  // 鹿角（小巧分叉）
  ctx.save(); ctx.strokeStyle = c.horn; ctx.lineWidth = 2; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(-10, 14); ctx.lineTo(-14, 2); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-12, 7); ctx.lineTo(-17, 6); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-13, 4); ctx.lineTo(-10, 1); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(10, 14); ctx.lineTo(14, 2); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(12, 7); ctx.lineTo(17, 6); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(13, 4); ctx.lineTo(10, 1); ctx.stroke()
  ctx.restore()

  // 叶鬃毛（3片小叶）
  for (let i = 0; i < 3; i++) {
    ctx.save(); ctx.translate(-4 + i * 4, 16)
    ctx.rotate(-0.3 + i * 0.15 + breath * 0.12)
    qFill(ctx, [[0, 0], [-2.5, -12], [0, -8], [2.5, -2]], i === 1 ? c.leafLight : c.leaf)
    ctx.restore()
  }

  // 叶翅膀（小）
  ctx.save(); ctx.translate(-18, 38); ctx.rotate(-0.3 + breath * 0.18)
  qFill(ctx, [[0, 0], [-10, -12], [-6, -3], [0, 4]], c.wing)
  qFill(ctx, [[0, 0], [-8, -16], [-3, -9], [0, -2]], c.leaf)
  ctx.restore()
  ctx.save(); ctx.translate(18, 38); ctx.rotate(0.3 - breath * 0.18)
  qFill(ctx, [[0, 0], [10, -12], [6, -3], [0, 4]], c.wing)
  qFill(ctx, [[0, 0], [8, -16], [3, -9], [0, -2]], c.leaf)
  ctx.restore()

  // 萌眼
  cuteEyes(ctx, 0, 22, 7, c, sleeping)
  // 腮红
  ell(ctx, -14, 28, 4, 2.5, c.blush)
  ell(ctx, 14, 28, 4, 2.5, c.blush)
  // 小嘴
  ctx.save(); ctx.strokeStyle = c.bodyDark; ctx.lineWidth = 1; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.arc(0, 29, 2, 0.3, 2.84); ctx.stroke(); ctx.restore()

  ctx.restore()
}

// ===== 白小虎（一阶：毛茸茸小白虎崽） =====
function drawTiger(ctx, c, breath, headBreath, tilt, sleeping) {
  const bs = 1 + breath * 0.04, hs = 1 + headBreath * 0.05
  ctx.save(); ctx.translate(tilt * 5, 0); ctx.rotate(tilt * 0.8); ctx.scale(hs, hs)

  // 身体（圆润）
  ell(ctx, 0, 48, 20 * bs, 22 * bs, c.body, { stroke: c.bodyDark, lineWidth: 0.8 })
  ell(ctx, 0, 52, 12, 13, c.belly)
  // 条纹（淡）
  ctx.save(); ctx.globalAlpha = 0.2; ctx.strokeStyle = c.stripe; ctx.lineWidth = 2; ctx.lineCap = 'round'
  for (let i = 0; i < 2; i++) {
    ctx.beginPath(); ctx.moveTo(-8 + i, 38 + i * 10); ctx.lineTo(-4 + i, 44 + i * 10); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(6 - i, 40 + i * 10); ctx.lineTo(10 - i, 46 + i * 10); ctx.stroke()
  }
  ctx.restore()
  // 小短手
  ell(ctx, -18, 52, 5, 4, c.body, { angle: -0.4 })
  ell(ctx, 18, 52, 5, 4, c.body, { angle: 0.4 })
  // 小短脚
  ell(ctx, -8, 66, 6, 4, c.bodyDark)
  ell(ctx, 8, 66, 6, 4, c.bodyDark)
  // 蓬松尾巴（短卷）
  ctx.save(); ctx.strokeStyle = c.body; ctx.lineWidth = 5; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(14, 62); ctx.bezierCurveTo(24, 68, 30, 60, 26, 52); ctx.stroke()
  ctx.strokeStyle = c.stripe; ctx.lineWidth = 2.5
  ctx.beginPath(); ctx.moveTo(22, 62); ctx.bezierCurveTo(28, 58, 28, 54, 26, 52); ctx.stroke()
  ctx.restore()

  // 三角耳朵
  qFill(ctx, [[-10, 12], [-14, -2], [-4, 8]], c.ear)
  qFill(ctx, [[10, 12], [14, -2], [4, 8]], c.ear)
  ell(ctx, -10, 5, 3, 4, c.earInner)
  ell(ctx, 10, 5, 3, 4, c.earInner)

  // 头
  ell(ctx, 0, 20, 19, 17, c.bodyLight, { stroke: c.bodyDark, lineWidth: 0.8 })
  // 额头王纹
  ctx.save(); ctx.strokeStyle = c.bodyDark; ctx.lineWidth = 1; ctx.lineCap = 'round'; ctx.globalAlpha = 0.4
  ctx.beginPath(); ctx.moveTo(-5, 12); ctx.lineTo(-3, 9); ctx.lineTo(-1, 12); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(0, 9); ctx.lineTo(0, 15); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(1, 12); ctx.lineTo(3, 9); ctx.lineTo(5, 12); ctx.stroke()
  ctx.restore()

  cuteEyes(ctx, 0, 18, 7, c, sleeping)
  // 鼻子
  ell(ctx, 0, 24, 2, 1.5, c.bodyDark)
  // 嘴
  ctx.save(); ctx.strokeStyle = c.bodyDark; ctx.lineWidth = 0.8; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(-2, 26); ctx.quadraticCurveTo(0, 28, 2, 26); ctx.stroke()
  ctx.restore()
  ell(ctx, -13, 24, 3.5, 2, c.blush)
  ell(ctx, 13, 24, 3.5, 2, c.blush)
  ctx.restore()
}

// ===== 朱小雀（一阶：圆滚滚小火鸟崽） =====
function drawBird(ctx, c, breath, headBreath, tilt, sleeping) {
  const bs = 1 + breath * 0.04, hs = 1 + headBreath * 0.05
  ctx.save(); ctx.translate(tilt * 5, 0); ctx.rotate(tilt * 0.8); ctx.scale(hs, hs)

  // 身体
  const bodyGrad = ctx.createRadialGradient(0, 48, 3, 0, 48, 20)
  bodyGrad.addColorStop(0, c.bodyLight); bodyGrad.addColorStop(1, c.body)
  ell(ctx, 0, 48, 18 * bs, 20 * bs, bodyGrad, { stroke: c.bodyDark, lineWidth: 0.8 })
  ell(ctx, 0, 52, 10, 11, c.belly)
  // 小翅膀
  ctx.save(); ctx.translate(-16, 44); ctx.rotate(-0.25 + breath * 0.22)
  ell(ctx, 0, 0, 8, 5, c.wing, { angle: -0.4 })
  ctx.restore()
  ctx.save(); ctx.translate(16, 44); ctx.rotate(0.25 - breath * 0.22)
  ell(ctx, 0, 0, 8, 5, c.wing, { angle: 0.4 })
  ctx.restore()
  // 小脚
  ell(ctx, -6, 64, 5, 3.5, c.bodyDark, { angle: -0.15 })
  ell(ctx, 6, 64, 5, 3.5, c.bodyDark, { angle: 0.15 })
  // 火焰尾羽（2根短）
  for (let i = 0; i < 2; i++) {
    ctx.save(); ctx.translate(4 - i * 8, 62); ctx.rotate(breath * 0.15 + i * 0.1)
    qFill(ctx, [[0, 0], [-3, -14 - i * 3], [0, -10 - i * 2], [3, 0]], i === 0 ? c.crestLight : c.crest)
    ctx.restore()
  }

  // 火焰冠羽（2根）
  for (let i = 0; i < 2; i++) {
    ctx.save(); ctx.translate(-3 + i * 6, 16)
    ctx.rotate(-0.1 + i * 0.1 + breath * 0.1)
    qFill(ctx, [[0, 0], [-2.5, -14 - i], [0, -10], [2.5, 0]], i === 0 ? c.crestLight : c.crest)
    ctx.restore()
  }

  // 头
  ell(ctx, 0, 22, 16, 15, c.bodyLight, { stroke: c.bodyDark, lineWidth: 0.8 })
  cuteEyes(ctx, 0, 20, 6, c, sleeping)
  // 喙
  qFill(ctx, [[-2.5, 26], [0, 31], [2.5, 26]], '#e89030')
  ell(ctx, -12, 24, 3, 2, c.blush)
  ell(ctx, 12, 24, 3, 2, c.blush)
  ctx.restore()
}

// ===== 玄小龟（一阶：圆壳小龟崽） =====
function drawTurtle(ctx, c, breath, headBreath, tilt, sleeping) {
  const bs = 1 + breath * 0.04, hs = 1 + headBreath * 0.05
  ctx.save(); ctx.translate(tilt * 5, 0); ctx.rotate(tilt * 0.8); ctx.scale(hs, hs)

  // 壳（圆壳占身体大部分）
  const shellGrad = ctx.createRadialGradient(0, 48, 3, 0, 48, 24)
  shellGrad.addColorStop(0, c.shellLight); shellGrad.addColorStop(1, c.shell)
  ell(ctx, 0, 46, 24 * bs, 22 * bs, shellGrad, { stroke: c.bodyDark, lineWidth: 1.2 })
  // 壳纹（简约六角）
  ctx.save(); ctx.strokeStyle = c.shellStar; ctx.lineWidth = 0.6; ctx.globalAlpha = 0.35
  ctx.beginPath(); ctx.moveTo(0, 28); ctx.lineTo(0, 66); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-20, 46); ctx.lineTo(20, 46); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-13, 32); ctx.lineTo(13, 62); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(13, 32); ctx.lineTo(-13, 62); ctx.stroke()
  ctx.restore()
  // 中央星
  circ(ctx, 0, 46, 4, c.shellStar)
  ctx.save(); ctx.fillStyle = c.shellStar; ctx.globalAlpha = 0.4
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28 - 1.57
    ctx.beginPath(); ctx.arc(Math.cos(a) * 12, Math.sin(a) * 10 + 46, 1.8, 0, 6.28); ctx.fill()
  }
  ctx.restore()

  // 小头
  ell(ctx, 0, 20, 13, 12, c.bodyLight, { stroke: c.bodyDark, lineWidth: 0.8 })
  // 猫耳
  qFill(ctx, [[-10, 14], [-14, 2], [-5, 10]], c.ear)
  qFill(ctx, [[10, 14], [14, 2], [5, 10]], c.ear)
  ell(ctx, -10, 8, 3, 3.5, c.earInner)
  ell(ctx, 10, 8, 3, 3.5, c.earInner)

  cuteEyes(ctx, 0, 18, 5, c, sleeping)
  ctx.save(); ctx.strokeStyle = c.bodyDark; ctx.lineWidth = 0.8; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.arc(0, 25, 1.8, 0.3, 2.84); ctx.stroke(); ctx.restore()
  ell(ctx, -11, 22, 3, 2, c.blush)
  ell(ctx, 11, 22, 3, 2, c.blush)

  // 短四肢
  ell(ctx, -22, 50, 6, 4, c.body, { angle: -0.3 })
  ell(ctx, 22, 50, 6, 4, c.body, { angle: 0.3 })
  ell(ctx, -12, 64, 5, 3.5, c.bodyDark)
  ell(ctx, 12, 64, 5, 3.5, c.bodyDark)
  // 小尾巴
  ctx.save(); ctx.strokeStyle = c.bodyDark; ctx.lineWidth = 2.5; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(0, 66); ctx.bezierCurveTo(3, 70, 2, 72, 0, 70); ctx.stroke(); ctx.restore()

  ctx.restore()
}

// ===== 麒麟（一阶：金色小麒麟崽） =====
function drawQilin(ctx, c, breath, headBreath, tilt, sleeping) {
  const bs = 1 + breath * 0.04, hs = 1 + headBreath * 0.05
  ctx.save(); ctx.translate(tilt * 5, 0); ctx.rotate(tilt * 0.8); ctx.scale(hs, hs)

  // 身体
  const bodyGrad = ctx.createRadialGradient(0, 48, 3, 0, 48, 20)
  bodyGrad.addColorStop(0, c.bodyLight); bodyGrad.addColorStop(1, c.body)
  ell(ctx, 0, 48, 20 * bs, 22 * bs, bodyGrad, { stroke: c.bodyDark, lineWidth: 0.8 })
  ell(ctx, 0, 52, 12, 13, c.belly)
  // 鳞片暗示
  ctx.save(); ctx.globalAlpha = 0.15; ctx.strokeStyle = c.scale; ctx.lineWidth = 0.6
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 40 + i * 10, 12, -0.7, 0.7); ctx.stroke() }
  ctx.restore()
  // 小短手
  ell(ctx, -18, 52, 5, 4, c.body, { angle: -0.4 })
  ell(ctx, 18, 52, 5, 4, c.body, { angle: 0.4 })
  // 小短脚
  ell(ctx, -8, 66, 6, 4, c.bodyDark)
  ell(ctx, 8, 66, 6, 4, c.bodyDark)
  // 火焰尾
  for (let i = 0; i < 2; i++) {
    ctx.save(); ctx.translate(5 - i * 10, 64); ctx.rotate(breath * 0.12 + i * 0.1)
    qFill(ctx, [[0, 0], [-3, -14 - i * 2], [0, -10 - i], [3, 0]], i === 0 ? c.maneLight : c.bodyLight)
    ctx.restore()
  }
  // 鬃毛（3片）
  for (let i = 0; i < 3; i++) {
    ctx.save(); ctx.translate(-5 + i * 5, 22)
    ctx.rotate(-0.2 + i * 0.12 + breath * 0.1)
    qFill(ctx, [[0, 0], [-2, -10 - i], [0, -7 - i], [2, 0]], i % 2 === 0 ? c.mane : c.maneLight)
    ctx.restore()
  }
  // 鹿角
  ctx.save(); ctx.strokeStyle = c.horn; ctx.lineWidth = 2; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(-10, 14); ctx.lineTo(-12, 2); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-11, 7); ctx.lineTo(-16, 6); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-12, 4); ctx.lineTo(-8, 1); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(10, 14); ctx.lineTo(12, 2); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(11, 7); ctx.lineTo(16, 6); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(12, 4); ctx.lineTo(8, 1); ctx.stroke()
  ctx.restore()

  // 头
  ell(ctx, 0, 20, 17, 15, c.bodyLight, { stroke: c.bodyDark, lineWidth: 0.8 })
  cuteEyes(ctx, 0, 18, 6, c, sleeping)
  ctx.save(); ctx.strokeStyle = c.bodyDark; ctx.lineWidth = 1; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.arc(0, 25, 2, 0.3, 2.84); ctx.stroke(); ctx.restore()
  ell(ctx, -13, 23, 3.5, 2, c.blush)
  ell(ctx, 13, 23, 3.5, 2, c.blush)
  ctx.restore()
}

const DRAW_FN = { dragon: drawDragon, tiger: drawTiger, bird: drawBird, turtle: drawTurtle, qilin: drawQilin }

// ===== 主渲染组件 =====
function CanvasPet({ petType, mood, skin }) {
  const canvasRef = useRef(null)
  const particlesRef = useRef([])
  const frameRef = useRef(null)
  const timeRef = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const dpr = window.devicePixelRatio || 1
    const W = 120, H = 130
    canvas.width = W * dpr; canvas.height = H * dpr
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px'
    ctx.scale(dpr, dpr)

    const cfg = PET_CFG[petType] || PET_CFG.dragon
    const m = MOOD[mood] || MOOD.idle
    const particles = particlesRef.current
    particles.length = 0
    for (let i = 0; i < 12; i++) {
      const col = cfg.particles[Math.floor(Math.random() * cfg.particles.length)]
      particles.push(new Particle(W / 2 + (Math.random() - 0.5) * 28, 50 + Math.random() * 18, col, true))
    }
    const drawFn = DRAW_FN[petType]
    if (!drawFn) return
    const sleeping = mood === 'sleeping'

    const animate = () => {
      timeRef.current += 1 / 60
      const t = timeRef.current
      ctx.clearRect(0, 0, W, H)
      const breathCycle = Math.sin(t * m.bFreq * Math.PI)
      const headCycle = Math.sin((t * m.bFreq + 0.35) * Math.PI)
      const floatY = Math.sin(t * m.fFreq * Math.PI) * m.fAmp
      const floatX = Math.sin(t * m.fFreq * 0.7 * Math.PI) * 1.5
      const sway = Math.sin(t * 0.6 * Math.PI) * m.sway
      const hTilt = Math.sin(t * 0.7) * m.hTilt

      // 底部光晕
      ctx.save()
      ctx.globalAlpha = 0.65 + Math.sin(t * 1.5) * 0.3
      const glow = ctx.createRadialGradient(W / 2, 108, 2, W / 2, 108, 30)
      glow.addColorStop(0, cfg.glowColor + '0.45)')
      glow.addColorStop(0.6, cfg.glowColor + '0.15)')
      glow.addColorStop(1, cfg.glowColor + '0)')
      ctx.fillStyle = glow
      ctx.beginPath(); ctx.ellipse(W / 2, 108, 26 + breathCycle * 2, 6, 0, 0, 6.28); ctx.fill()
      ctx.restore()

      // 环绕光
      ctx.save(); ctx.globalAlpha = 0.1 + Math.sin(t * 1.2) * 0.06
      ctx.strokeStyle = cfg.glowColor + '0.35)'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.ellipse(W / 2, 55 + floatY, 36, 46, sway * 0.01, 0, 6.28); ctx.stroke()
      ctx.restore()

      // 宠物主体
      ctx.save()
      ctx.translate(W / 2 + floatX + sway, 15 + floatY)
      // 脚下阴影
      ctx.save(); ctx.globalAlpha = 0.12
      const shadowColor = cfg.glowColor + '0.25)'
      ctx.fillStyle = shadowColor
      ctx.beginPath(); ctx.ellipse(0, 72, 16, 4, 0, 0, 6.28); ctx.fill(); ctx.restore()
      // 绘制
      drawFn(ctx, cfg, breathCycle, headCycle, hTilt, sleeping)
      // 睡眠遮罩
      if (sleeping) {
        ctx.save(); ctx.globalAlpha = 0.1 + Math.sin(t * 2.5) * 0.04 + 0.06
        ctx.fillStyle = '#0a0e17'
        ctx.beginPath(); ctx.rect(-45, -25, 90, 100); ctx.fill(); ctx.restore()
      }
      ctx.restore()

      // Zzz
      if (sleeping) {
        ctx.save()
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = Math.max(0, (0.45 - i * 0.12) * (0.5 + Math.sin(t * 2 + i) * 0.3))
          ctx.font = `bold ${14 - i * 2.5}px Rajdhani, sans-serif`
          ctx.fillStyle = skin.body; ctx.shadowColor = skin.body; ctx.shadowBlur = 6
          ctx.fillText('Z', W / 2 + 30 + i * 4 + floatX, 18 - i * 8 + Math.sin(t * 1.2 + i) * 3 + floatY)
        }
        ctx.restore()
      }
      // 开心星星
      if (mood === 'happy' || mood === 'eating') {
        ctx.save()
        for (let i = 0; i < 3; i++) {
          const a = t * 2.5 + i * 2.09, d = 32 + Math.sin(t + i) * 6
          ctx.globalAlpha = 0.55 + Math.sin(t * 3 + i * 2) * 0.25
          ctx.fillStyle = '#ffd700'; ctx.shadowColor = '#ffd700'; ctx.shadowBlur = 4
          drawStar(ctx, W / 2 + Math.cos(a) * d + floatX, 42 + Math.sin(a * 0.6) * 14 + floatY, 1.2, 3.5)
        }
        ctx.restore()
      }

      // 粒子
      const er = cfg.emitRate * m.pMul
      if (Math.random() < er) {
        const col = cfg.particles[Math.floor(Math.random() * cfg.particles.length)]
        particles.push(new Particle(W / 2 + (Math.random() - 0.5) * 50 + floatX, 85 + Math.random() * 15 + floatY, col, false))
      }
      if (Math.random() < er * 0.25) {
        const col = cfg.particles[Math.floor(Math.random() * cfg.particles.length)]
        const p = new Particle(W / 2 + (Math.random() - 0.5) * 28 + floatX, 35 + Math.random() * 30 + floatY, col, false)
        p.vy = -(0.2 + Math.random() * 0.25); p.decay = 0.005
        particles.push(p)
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        if (!particles[i].update()) particles.splice(i, 1)
        else particles[i].draw(ctx)
      }
      if (particles.length > 45) particles.splice(0, particles.length - 45)

      frameRef.current = requestAnimationFrame(animate)
    }
    frameRef.current = requestAnimationFrame(animate)
    return () => { if (frameRef.current) cancelAnimationFrame(frameRef.current) }
  }, [petType, mood, skin])

  return <canvas ref={canvasRef} style={{ display: 'block', pointerEvents: 'none' }} />
}

function drawStar(ctx, x, y, ir, or) {
  ctx.beginPath()
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.28 - 1.57, na = ((i + 0.5) / 4) * 6.28 - 1.57
    ctx.lineTo(x + Math.cos(a) * or, y + Math.sin(a) * or)
    ctx.lineTo(x + Math.cos(na) * ir, y + Math.sin(na) * ir)
  }
  ctx.closePath(); ctx.fill()
}

export function DragonSVG({ mood, eyeTarget, skin }) {
  return <CanvasPet petType="dragon" mood={mood} skin={skin} />
}
export function TigerSVG({ mood, eyeTarget, skin }) {
  return <CanvasPet petType="tiger" mood={mood} skin={skin} />
}
export function BirdSVG({ mood, eyeTarget, skin }) {
  return <CanvasPet petType="bird" mood={mood} skin={skin} />
}
export function TurtleSVG({ mood, eyeTarget, skin }) {
  return <CanvasPet petType="turtle" mood={mood} skin={skin} />
}
export function QilinSVG({ mood, eyeTarget, skin }) {
  return <CanvasPet petType="qilin" mood={mood} skin={skin} />
}
