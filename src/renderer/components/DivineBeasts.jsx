import React, { useRef, useEffect, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import azureDragonImg from '../assets/pets/azure_dragon.jpg'
import whiteTigerImg from '../assets/pets/white_tiger.jpg'
import vermilionBirdImg from '../assets/pets/vermilion_bird.jpg'
import blackTortoiseImg from '../assets/pets/black_tortoise.jpg'
import qilinImg from '../assets/pets/qilin.jpg'
import azureDragonVideo from '../assets/pets/azure_dragon_video.mp4'
import whiteTigerVideo from '../assets/pets/white_tiger_video.mp4'
import vermilionBirdVideo from '../assets/pets/vermilion_bird_video.mp4'
import blackTortoiseVideo from '../assets/pets/black_tortoise_video.mp4'
import qilinVideo from '../assets/pets/qilin_video.mp4'

var BEAST_IMAGES = {
  azure_dragon: azureDragonImg,
  white_tiger: whiteTigerImg,
  vermilion_bird: vermilionBirdImg,
  black_tortoise: blackTortoiseImg,
  qilin: qilinImg,
}

// ===== 神兽/萌宠专属视频 =====
var BEAST_VIDEOS = {
  azure_dragon: azureDragonVideo,
  white_tiger: whiteTigerVideo,
  vermilion_bird: vermilionBirdVideo,
  black_tortoise: blackTortoiseVideo,
  qilin: qilinVideo,
}

var BEAST_CFG = {
  azure_dragon: {
    glowColor: 'rgba(26,138,92,',
    particles: ['#2dd4a0', '#80e0b0', '#c8a040', '#40f0a0', '#f0d868'],
    emitRate: 0.05,
    glowHex: '#2dd4a0',
    shockwave: '#40f0a0',
  },
  white_tiger: {
    glowColor: 'rgba(200,210,230,',
    particles: ['#d0d8e8', '#f0f2f8', '#a0a8b8', '#ffffff', '#c8d0e0'],
    emitRate: 0.04,
    glowHex: '#d0d8e8',
    shockwave: '#f0f2f8',
  },
  vermilion_bird: {
    glowColor: 'rgba(212,32,32,',
    particles: ['#ff4020', '#ff8030', '#ffc040', '#ffd700', '#ff6030'],
    emitRate: 0.07,
    glowHex: '#ff6030',
    shockwave: '#ffd700',
  },
  black_tortoise: {
    glowColor: 'rgba(26,26,46,',
    particles: ['#4060a0', '#6080c0', '#80a0e0', '#c8a040', '#d0c060'],
    emitRate: 0.04,
    glowHex: '#6080c0',
    shockwave: '#c8a040',
  },
  qilin: {
    glowColor: 'rgba(255,215,0,',
    particles: ['#ffd700', '#ffec80', '#f0a030', '#ffe066', '#ffcc00'],
    emitRate: 0.06,
    glowHex: '#ffd700',
    shockwave: '#ffec80',
  },
}

var MOOD = {
  idle:     { bFreq: 1.2, bAmp: 0.025, fFreq: 0.8, fAmp: 3,  pMul: 1.0 },
  eating:   { bFreq: 1.8, bAmp: 0.035, fFreq: 1.2, fAmp: 4,  pMul: 2.0 },
  playing:  { bFreq: 2.5, bAmp: 0.05,  fFreq: 1.8, fAmp: 6,  pMul: 2.5 },
  sleeping: { bFreq: 0.5, bAmp: 0.012, fFreq: 0.3, fAmp: 1.5, pMul: 0.15 },
  happy:    { bFreq: 2.0, bAmp: 0.04,  fFreq: 1.5, fAmp: 5,  pMul: 2.2 },
  sad:      { bFreq: 0.8, bAmp: 0.01,  fFreq: 0.5, fAmp: 1,  pMul: 0.3 },
}

function DivineParticle(x, y, color, burst) {
  this.x = x
  this.y = y
  this.vx = (Math.random() - 0.5) * (burst ? 4 : 0.7)
  this.vy = burst ? -(1.5 + Math.random() * 3) : -(0.18 + Math.random() * 0.45)
  this.size = burst ? 2.5 + Math.random() * 3.5 : 1.8 + Math.random() * 2.8
  this.maxSize = this.size
  this.life = 1
  this.decay = burst ? 0.013 : 0.006
  this.color = color
  this.wobble = Math.random() * 6.28
  this.wSpeed = 0.02 + Math.random() * 0.04
  this.trail = []
}
DivineParticle.prototype.update = function () {
  this.trail.push({ x: this.x, y: this.y })
  if (this.trail.length > 5) this.trail.shift()
  this.wobble += this.wSpeed
  this.x += this.vx + Math.sin(this.wobble) * 0.25
  this.y += this.vy
  this.vy -= 0.007
  this.life -= this.decay
  this.size = this.maxSize * Math.max(0, this.life)
  return this.life > 0
}
DivineParticle.prototype.draw = function (ctx) {
  for (var i = 0; i < this.trail.length; i++) {
    ctx.save()
    ctx.globalAlpha = (i / this.trail.length) * this.life * 0.12
    ctx.fillStyle = this.color
    ctx.beginPath()
    ctx.arc(this.trail[i].x, this.trail[i].y, this.size * 0.35, 0, 6.28)
    ctx.fill()
    ctx.restore()
  }
  ctx.save()
  ctx.globalAlpha = this.life * 0.8
  ctx.fillStyle = this.color
  ctx.shadowColor = this.color
  ctx.shadowBlur = this.size * 5
  ctx.beginPath()
  ctx.arc(this.x, this.y, this.size, 0, 6.28)
  ctx.fill()
  ctx.globalAlpha = this.life * 0.45
  ctx.fillStyle = '#fff'
  ctx.shadowBlur = 0
  ctx.beginPath()
  ctx.arc(this.x, this.y, this.size * 0.22, 0, 6.28)
  ctx.fill()
  ctx.restore()
}

function ShockwaveParticle(x, y, color, angle) {
  this.x = x
  this.y = y
  var speed = 3 + Math.random() * 4
  this.vx = Math.cos(angle) * speed
  this.vy = Math.sin(angle) * speed
  this.size = 2 + Math.random() * 3
  this.life = 1
  this.decay = 0.02
  this.color = color
}
ShockwaveParticle.prototype.update = function () {
  this.x += this.vx
  this.y += this.vy
  this.vx *= 0.96
  this.vy *= 0.96
  this.life -= this.decay
  this.size *= 0.98
  return this.life > 0
}
ShockwaveParticle.prototype.draw = function (ctx) {
  ctx.save()
  ctx.globalAlpha = this.life * 0.7
  ctx.fillStyle = this.color
  ctx.shadowColor = this.color
  ctx.shadowBlur = 6
  ctx.beginPath()
  ctx.arc(this.x, this.y, this.size, 0, 6.28)
  ctx.fill()
  ctx.restore()
}

function FloatingText(x, y, text, color) {
  this.x = x
  this.y = y
  this.text = text
  this.color = color
  this.life = 1
  this.vy = -1.2
}
FloatingText.prototype.update = function () {
  this.y += this.vy
  this.vy *= 0.97
  this.life -= 0.012
  return this.life > 0
}
FloatingText.prototype.draw = function (ctx) {
  ctx.save()
  ctx.globalAlpha = this.life
  ctx.font = 'bold 11px Rajdhani, sans-serif'
  ctx.fillStyle = this.color
  ctx.shadowColor = this.color
  ctx.shadowBlur = 4
  ctx.textAlign = 'center'
  ctx.fillText(this.text, this.x, this.y)
  ctx.restore()
}

function drawStar(ctx, x, y, ir, or) {
  ctx.beginPath()
  for (var i = 0; i < 4; i++) {
    var a = (i / 4) * 6.28 - 1.57
    var na = ((i + 0.5) / 4) * 6.28 - 1.57
    ctx.lineTo(x + Math.cos(a) * or, y + Math.sin(a) * or)
    ctx.lineTo(x + Math.cos(na) * ir, y + Math.sin(na) * ir)
  }
  ctx.closePath()
  ctx.fill()
}

// ===== 主渲染组件（含视频长按系统） =====
function CanvasPet(props) {
  var beastType = props.beastType
  var mood = props.mood || 'idle'
  var skin = props.skin || {}
  var eyeTarget = props.eyeTarget || { x: 0, y: 0 }
  var onPetClick = props.onPetClick || function () {}

  var containerRef = useRef(null)
  var canvasRef = useRef(null)
  var videoRef = useRef(null)
  var particlesRef = useRef([])
  var shockRef = useRef([])
  var textRef = useRef([])
  var frameRef = useRef(null)
  var timeRef = useRef(0)
  var imgRef = useRef(null)
  var mouseRef = useRef({ x: 80, y: 85 })
  var clickPulseRef = useRef(0)
  var blinkTimerRef = useRef(0)
  var blinkStateRef = useRef(false)
  var idleActionRef = useRef(0)
  var feedFlashRef = useRef(0)

  // ===== 长按视频状态 =====
  var pressingRef = useRef(false)
  var pressTimerRef = useRef(null)
  var videoPhaseRef = useRef('idle')
  var videoRafRef = useRef(null)
  var videoOpacityRef = useRef(0.85)  // 视频实时透明度

  // 全屏视频显示状态（用 state 驱动 React 重新渲染）
  var _sv = useState(false)
  var showVideo = _sv[0]
  var setShowVideo = _sv[1]
  var _vo = useState(0.85)
  var videoOpacity = _vo[0]
  var setVideoOpacity = _vo[1]

  var hasVideo = BEAST_VIDEOS[beastType] !== null && BEAST_VIDEOS[beastType] !== undefined

  // 视频预加载：组件挂载时预加载视频 metadata 和首帧
  // 避免长按触发时才开始解码导致的卡顿
  useEffect(function () {
    if (!hasVideo) return
    var preloader = document.createElement('video')
    preloader.preload = 'auto'
    preloader.muted = true
    preloader.src = BEAST_VIDEOS[beastType]
    // 触发浏览器预加载 metadata + 首帧
    preloader.load()
    return function () {
      preloader.src = ''
      preloader = null
    }
  }, [beastType, hasVideo])

  // 长按开始
  var handlePressStart = useCallback(function (e) {
    pressingRef.current = true
    // 不在此处 stopPropagation，让短按时事件可以冒泡到外层拖动逻辑
    // 长按确认后（600ms）再阻止冒泡

    // 如果正在播放视频，先停止
    if (videoPhaseRef.current !== 'idle' && videoRef.current) {
      videoRef.current.pause()
      videoRef.current.currentTime = 0
      videoPhaseRef.current = 'idle'
      if (videoRafRef.current) cancelAnimationFrame(videoRafRef.current)
    }

    pressTimerRef.current = setTimeout(function () {
      if (!pressingRef.current) return
      // 0.6秒长按触发视频，此时阻止后续冒泡
      pressingRef.current = 'long'
      triggerVideoPlay()
    }, 600)
  }, [beastType])

  // 长按释放（<0.6秒视为点击）
  var handlePressEnd = useCallback(function (e) {
    var wasLongPress = pressingRef.current === 'long'
    // 只有长按才阻止冒泡，短按让事件冒泡给外层拖动
    if (wasLongPress && e) { e.preventDefault(); e.stopPropagation() }
    if (pressingRef.current && videoPhaseRef.current === 'idle') {
      // 短按 = 点击抚摸
      clickPulseRef.current = 1.0
      if (onPetClick) onPetClick()
      var cfg = BEAST_CFG[beastType] || BEAST_CFG.azure_dragon
      var cx = 80, cy = 85
      for (var i = 0; i < 20; i++) {
        var angle = (i / 20) * 6.28
        shockRef.current.push(new ShockwaveParticle(cx, cy, cfg.glowHex, angle))
      }
      var texts = { idle: ['哼~', '嗯?'], eating: ['好吃!', '真香~'], playing: ['冲!', '嘿嘿'], sleeping: ['zz...', '嗯...'], happy: ['爱你~', '开心!'], sad: ['呜...', '摸摸~'] }
      var moods = texts[mood] || texts.idle
      var txt = moods[Math.floor(Math.random() * moods.length)]
      textRef.current.push(new FloatingText(cx + (Math.random() - 0.5) * 30, 40, txt, cfg.glowHex))
    }
    pressingRef.current = false
    if (pressTimerRef.current) { clearTimeout(pressTimerRef.current); pressTimerRef.current = null }
  }, [beastType, mood, onPetClick])

  // 触发视频播放（全屏展开）
  var triggerVideoPlay = function () {
    if (!hasVideo) return
    videoPhaseRef.current = 'fadeIn'
    videoOpacityRef.current = 0.85
    setVideoOpacity(0.85)
    setShowVideo(true)
    // 等视频元素挂载后播放
    setTimeout(function () {
      if (videoPhaseRef.current !== 'idle' && videoRef.current) {
        videoRef.current.currentTime = 0
        videoRef.current.play().catch(function () {})
      }
    }, 50)
    // 启动透明度衰减循环（视频后半段开始淡出）
    startOpacityLoop()
  }

  // 透明度衰减循环：播放到 70% 后开始渐变到 0
  var startOpacityLoop = function () {
    if (videoRafRef.current) cancelAnimationFrame(videoRafRef.current)
    var initialOpacity = 0.85
    var fadeStart = 0.7  // 播放到 70% 时开始淡出

    function tick() {
      if (videoPhaseRef.current === 'idle' || !videoRef.current) {
        videoRafRef.current = null
        return
      }
      var video = videoRef.current
      var progress = video.duration > 0 ? video.currentTime / video.duration : 0

      if (progress >= fadeStart) {
        // 从 fadeStart 到 1.0 线性衰减到 0
        var fadeProgress = (progress - fadeStart) / (1 - fadeStart)
        var newOpacity = initialOpacity * (1 - fadeProgress)
        newOpacity = Math.max(0, newOpacity)
        videoOpacityRef.current = newOpacity
        setVideoOpacity(newOpacity)

        // 当完全透明时自动结束
        if (newOpacity <= 0.01) {
          videoPhaseRef.current = 'fadeOut'
          setShowVideo(false)
          videoPhaseRef.current = 'idle'
          if (videoRef.current) {
            videoRef.current.pause()
            videoRef.current.currentTime = 0
          }
          videoRafRef.current = null
          return
        }
      }

      videoRafRef.current = requestAnimationFrame(tick)
    }
    videoRafRef.current = requestAnimationFrame(tick)
  }

  // 视频播放结束 → 清理
  var handleVideoEnded = useCallback(function () {
    if (videoPhaseRef.current === 'idle') return
    videoPhaseRef.current = 'fadeOut'
    if (videoRafRef.current) { cancelAnimationFrame(videoRafRef.current); videoRafRef.current = null }
    setVideoOpacity(0)
    setTimeout(function () {
      setShowVideo(false)
      videoPhaseRef.current = 'idle'
      if (videoRef.current) {
        videoRef.current.pause()
        videoRef.current.currentTime = 0
      }
    }, 400)
  }, [])

  // 手动关闭视频
  var handleVideoDismiss = useCallback(function (e) {
    e.stopPropagation()
    videoPhaseRef.current = 'fadeOut'
    if (videoRafRef.current) { cancelAnimationFrame(videoRafRef.current); videoRafRef.current = null }
    setVideoOpacity(0)
    setTimeout(function () {
      setShowVideo(false)
      videoPhaseRef.current = 'idle'
      if (videoRef.current) {
        videoRef.current.pause()
        videoRef.current.currentTime = 0
      }
    }, 300)
  }, [])

  // 清理长按计时
  var handlePressLeave = useCallback(function () {
    pressingRef.current = false
    if (pressTimerRef.current) { clearTimeout(pressTimerRef.current); pressTimerRef.current = null }
  }, [])

  // 鼠标追踪
  var handleMouseMove = function (e) {
    if (canvasRef.current) {
      var rect = canvasRef.current.getBoundingClientRect()
      mouseRef.current.x = e.clientX - rect.left
      mouseRef.current.y = e.clientY - rect.top
    }
  }

  // ===== Canvas 渲染 =====
  useEffect(function () {
    var canvas = canvasRef.current
    if (!canvas) return
    var ctx = canvas.getContext('2d')
    var dpr = window.devicePixelRatio || 1
    var W = 160, H = 170
    canvas.width = W * dpr
    canvas.height = H * dpr
    canvas.style.width = W + 'px'
    canvas.style.height = H + 'px'
    ctx.scale(dpr, dpr)

    var cfg = BEAST_CFG[beastType] || BEAST_CFG.azure_dragon
    var m = MOOD[mood] || MOOD.idle
    var particles = particlesRef.current
    var shocks = shockRef.current
    var texts = textRef.current
    particles.length = 0
    shocks.length = 0
    texts.length = 0
    var sleeping = mood === 'sleeping'
    var processedCanvas = null

    var container = containerRef.current
    if (container) {
      container.addEventListener('mousemove', handleMouseMove)
    }

    var img = new Image()
    img.crossOrigin = 'anonymous'
    imgRef.current = img

    img.onload = function () {
      var offC = document.createElement('canvas')
      offC.width = img.naturalWidth
      offC.height = img.naturalHeight
      var offCtx = offC.getContext('2d')
      offCtx.drawImage(img, 0, 0)
      var imgData = offCtx.getImageData(0, 0, offC.width, offC.height)
      var d = imgData.data

      // 根据背景类型选择去底策略
      var isWhiteBg = beastType === 'qilin'
      var imgW = offC.width

      if (isWhiteBg) {
        // 麒麟去白底：两步法
        // 第一步：标记所有"接近纯白"的像素（brightness > 730）
        // 第二步：邻域扩展 —— 只有当一个白色像素的邻居也都被标记为白色时，
        //   才判定为背景。角/眼睛的白色像素旁边有深色像素，不会被误删。
        var whiteFlags = new Uint8Array(imgW * offC.height)
        var WHITE_THRESH = 730  // R+G+B > 730 算"接近白"

        // 标记接近白色的像素
        for (var idx = 0; idx < imgW * offC.height; idx++) {
          var px = idx * 4
          var brightness = d[px] + d[px + 1] + d[px + 2]
          if (brightness > WHITE_THRESH) {
            whiteFlags[idx] = 1
          }
        }

        // 从图像四边向内做 flood fill，只填充纯白连续区域
        var visited = new Uint8Array(imgW * offC.height)
        var queue = []

        // 把四边的纯白像素加入队列
        for (var x = 0; x < imgW; x++) {
          var topIdx = x
          var botIdx = (offC.height - 1) * imgW + x
          if (whiteFlags[topIdx] && !visited[topIdx]) { queue.push(topIdx); visited[topIdx] = 1 }
          if (whiteFlags[botIdx] && !visited[botIdx]) { queue.push(botIdx); visited[botIdx] = 1 }
        }
        for (var y = 0; y < offC.height; y++) {
          var leftIdx = y * imgW
          var rightIdx = y * imgW + imgW - 1
          if (whiteFlags[leftIdx] && !visited[leftIdx]) { queue.push(leftIdx); visited[leftIdx] = 1 }
          if (whiteFlags[rightIdx] && !visited[rightIdx]) { queue.push(rightIdx); visited[rightIdx] = 1 }
        }

        // BFS：只扩展到相连的白色像素
        while (queue.length > 0) {
          var cur = queue.shift()
          var cx = cur % imgW
          var cy = (cur - cx) / imgW
          // 四邻域
          var neighbors = [
            cy > 0 ? cur - imgW : -1,
            cy < offC.height - 1 ? cur + imgW : -1,
            cx > 0 ? cur - 1 : -1,
            cx < imgW - 1 ? cur + 1 : -1,
          ]
          for (var ni = 0; ni < 4; ni++) {
            var nIdx = neighbors[ni]
            if (nIdx >= 0 && whiteFlags[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1
              queue.push(nIdx)
            }
          }
        }

        // 只有从边缘可达的纯白像素才设为透明（背景）
        // 其余白色像素（角、眼睛、浅毛）保留原样
        for (var idx = 0; idx < imgW * offC.height; idx++) {
          if (visited[idx]) {
            d[idx * 4 + 3] = 0
          }
        }
      } else {
        // 去黑底（原逻辑）
        for (var px = 0; px < d.length; px += 4) {
          var r = d[px], g = d[px + 1], b = d[px + 2]
          var brightness = r + g + b
          var maxCh = Math.max(r, g, b)

          if (brightness < 35 && maxCh < 25) {
            d[px + 3] = 0
          } else if (brightness < 60 && maxCh < 40) {
            var ratio = (brightness - 35) / 25
            if (ratio < 0) ratio = 0
            d[px + 3] = Math.round(ratio * 255)
          }
        }
      }
      offCtx.putImageData(imgData, 0, 0)
      processedCanvas = offC

      for (var i = 0; i < 16; i++) {
        var col = cfg.particles[Math.floor(Math.random() * cfg.particles.length)]
        particles.push(new DivineParticle(W / 2 + (Math.random() - 0.5) * 40, 60 + Math.random() * 24, col, true))
      }
    }
    img.onerror = function () {
      processedCanvas = null
      for (var i = 0; i < 16; i++) {
        var col = cfg.particles[Math.floor(Math.random() * cfg.particles.length)]
        particles.push(new DivineParticle(W / 2 + (Math.random() - 0.5) * 40, 60 + Math.random() * 24, col, true))
      }
    }
    img.src = BEAST_IMAGES[beastType]

    var animate = function () {
      timeRef.current += 1 / 60
      var t = timeRef.current
      ctx.clearRect(0, 0, W, H)

      var breathCycle = Math.sin(t * m.bFreq * Math.PI)
      var floatY = Math.sin(t * m.fFreq * Math.PI) * m.fAmp
      var floatX = Math.sin(t * m.fFreq * 0.7 * Math.PI) * 2

      // 视频播放中：降低 canvas 绘制强度（半透明），视频层在上层
      var isVideoPlaying = videoPhaseRef.current === 'fadeIn' || videoPhaseRef.current === 'play' || videoPhaseRef.current === 'fadeOut'

      // 鼠标追踪光效
      var mx = mouseRef.current.x
      var my = mouseRef.current.y
      ctx.save()
      ctx.globalAlpha = 0.12 + Math.sin(t * 3) * 0.05
      var mouseGlow = ctx.createRadialGradient(mx, my, 2, mx, my, 20)
      mouseGlow.addColorStop(0, cfg.glowColor + '0.5)')
      mouseGlow.addColorStop(1, cfg.glowColor + '0)')
      ctx.fillStyle = mouseGlow
      ctx.beginPath()
      ctx.arc(mx, my, 20, 0, 6.28)
      ctx.fill()
      if (mx > 10 && mx < W - 10 && my > 10 && my < H - 10 && !sleeping) {
        ctx.globalAlpha = 0.06
        ctx.strokeStyle = cfg.glowHex
        ctx.lineWidth = 1
        ctx.setLineDash([3, 5])
        ctx.lineDashOffset = -t * 30
        ctx.beginPath()
        ctx.moveTo(W / 2 + floatX, 85 + floatY)
        ctx.lineTo(mx, my)
        ctx.stroke()
        ctx.setLineDash([])
      }
      ctx.restore()

      // 底部光晕
      ctx.save()
      ctx.globalAlpha = 0.6 + Math.sin(t * 1.5) * 0.25
      var glow = ctx.createRadialGradient(W / 2, 150, 3, W / 2, 150, 38)
      glow.addColorStop(0, cfg.glowColor + '0.4)')
      glow.addColorStop(0.6, cfg.glowColor + '0.12)')
      glow.addColorStop(1, cfg.glowColor + '0)')
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.ellipse(W / 2, 150, 32 + breathCycle * 3, 8, 0, 0, 6.28)
      ctx.fill()
      ctx.restore()

      // 环绕光环
      ctx.save()
      ctx.globalAlpha = 0.1 + Math.sin(t * 1.2) * 0.06
      ctx.strokeStyle = cfg.glowColor + '0.35)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.ellipse(W / 2, 70 + floatY, 48, 60, floatX * 0.005, 0, 6.28)
      ctx.stroke()
      ctx.restore()

      // 眼睛光点
      if (!sleeping && processedCanvas) {
        var eyeOffX = eyeTarget.x * 0.5
        var eyeOffY = eyeTarget.y * 0.3
        ctx.save()
        ctx.globalAlpha = 0.5 + Math.sin(t * 4) * 0.2
        var eyeGlow = ctx.createRadialGradient(W / 2 + eyeOffX + floatX - 12, 45 + eyeOffY + floatY, 1, W / 2 + eyeOffX + floatX - 12, 45 + eyeOffY + floatY, 6)
        eyeGlow.addColorStop(0, cfg.glowColor + '0.6)')
        eyeGlow.addColorStop(1, cfg.glowColor + '0)')
        ctx.fillStyle = eyeGlow
        ctx.beginPath()
        ctx.arc(W / 2 + eyeOffX + floatX - 12, 45 + eyeOffY + floatY, 6, 0, 6.28)
        ctx.fill()
        var eyeGlow2 = ctx.createRadialGradient(W / 2 + eyeOffX + floatX + 12, 45 + eyeOffY + floatY, 1, W / 2 + eyeOffX + floatX + 12, 45 + eyeOffY + floatY, 6)
        eyeGlow2.addColorStop(0, cfg.glowColor + '0.6)')
        eyeGlow2.addColorStop(1, cfg.glowColor + '0)')
        ctx.fillStyle = eyeGlow2
        ctx.beginPath()
        ctx.arc(W / 2 + eyeOffX + floatX + 12, 45 + eyeOffY + floatY, 6, 0, 6.28)
        ctx.fill()
        ctx.restore()
      }

      // 图片主体
      if (processedCanvas) {
        var breathScale = 1 + breathCycle * 0.02
        ctx.save()
        ctx.translate(W / 2 + floatX, 85 + floatY)
        ctx.scale(breathScale, breathScale)

        // 视频播放时图片半透明
        if (isVideoPlaying) {
          ctx.globalAlpha = 0.35
        } else {
          ctx.globalAlpha = 1.0
        }

        var blink = false
        if (!sleeping && !isVideoPlaying) {
          blinkTimerRef.current += 1 / 60
          if (blinkTimerRef.current > 3 + Math.random() * 2) {
            if (!blinkStateRef.current) {
              blinkStateRef.current = true
              blinkTimerRef.current = 0
            }
          }
          if (blinkStateRef.current && blinkTimerRef.current > 0.15) {
            blinkStateRef.current = false
            blinkTimerRef.current = 0
          }
          blink = blinkStateRef.current
        }
        ctx.drawImage(processedCanvas, -W / 2, -80, W, 150)

        if (blink) {
          ctx.globalAlpha = 0.7
          ctx.fillStyle = '#000000'
          ctx.fillRect(-W / 2, -80, W, 12)
        }
        if (sleeping) {
          ctx.globalAlpha = 0.15 + Math.sin(t * 2.5) * 0.05 + 0.05
          ctx.fillStyle = '#0a0e17'
          ctx.fillRect(-W / 2, -80, W, 150)
        }
        if (mood === 'eating') {
          feedFlashRef.current += 1 / 60
          if (feedFlashRef.current < 0.5) {
            ctx.globalAlpha = 0.3 * (1 - feedFlashRef.current * 2)
            ctx.fillStyle = cfg.glowHex
            ctx.fillRect(-W / 2, -80, W, 150)
          }
        } else {
          feedFlashRef.current = 0
        }
        ctx.restore()
      }

      // 点击脉冲环
      if (clickPulseRef.current > 0) {
        ctx.save()
        var pulseR = (1 - clickPulseRef.current) * 60
        ctx.globalAlpha = clickPulseRef.current * 0.5
        ctx.strokeStyle = cfg.shockwave
        ctx.lineWidth = 2 * clickPulseRef.current
        ctx.beginPath()
        ctx.arc(W / 2 + floatX, 85 + floatY, pulseR, 0, 6.28)
        ctx.stroke()
        ctx.globalAlpha = clickPulseRef.current * 0.3
        ctx.beginPath()
        ctx.arc(W / 2 + floatX, 85 + floatY, pulseR * 0.6, 0, 6.28)
        ctx.stroke()
        ctx.restore()
        clickPulseRef.current -= 0.02
        if (clickPulseRef.current < 0) clickPulseRef.current = 0
      }

      // 冲击波粒子
      for (var si = shocks.length - 1; si >= 0; si--) {
        if (!shocks[si].update()) { shocks.splice(si, 1) }
        else { shocks[si].draw(ctx) }
      }

      // Zzz
      if (sleeping) {
        ctx.save()
        for (var zi = 0; zi < 3; zi++) {
          ctx.globalAlpha = Math.max(0, (0.5 - zi * 0.12) * (0.5 + Math.sin(t * 2 + zi) * 0.3))
          ctx.font = 'bold ' + (16 - zi * 2.5) + 'px Rajdhani, sans-serif'
          ctx.fillStyle = cfg.particles[0]
          ctx.shadowColor = cfg.particles[0]
          ctx.shadowBlur = 8
          ctx.fillText('Z', W / 2 + 36 + zi * 5 + floatX, 22 - zi * 9 + Math.sin(t * 1.2 + zi) * 3 + floatY)
        }
        ctx.restore()
      }

      // 开心星星
      if (mood === 'happy' || mood === 'eating') {
        ctx.save()
        for (var si2 = 0; si2 < 4; si2++) {
          var sAngle = t * 2.2 + si2 * 1.57
          var sDist = 38 + Math.sin(t + si2) * 8
          ctx.globalAlpha = 0.55 + Math.sin(t * 3 + si2 * 2) * 0.25
          ctx.fillStyle = '#ffd700'
          ctx.shadowColor = '#ffd700'
          ctx.shadowBlur = 5
          drawStar(ctx, W / 2 + Math.cos(sAngle) * sDist + floatX, 52 + Math.sin(sAngle * 0.6) * 18 + floatY, 1.5, 4)
        }
        ctx.restore()
      }

      // 玩耍旋转光环
      if (mood === 'playing') {
        ctx.save()
        ctx.globalAlpha = 0.15
        ctx.strokeStyle = cfg.shockwave
        ctx.lineWidth = 1.5
        for (var pi2 = 0; pi2 < 3; pi2++) {
          var rAngle = t * 3 + pi2 * 2.09
          var rDist = 50 + pi2 * 8
          ctx.beginPath()
          ctx.arc(W / 2 + floatX, 85 + floatY, rDist, rAngle, rAngle + 1.2)
          ctx.stroke()
        }
        ctx.restore()
      }

      // idle 随机波纹
      if (mood === 'idle') {
        idleActionRef.current += 1 / 60
        if (idleActionRef.current > 4 + Math.random() * 3) {
          idleActionRef.current = 0
          var wx = W / 2 + (Math.random() - 0.5) * 30 + floatX
          var wy = 75 + Math.random() * 20 + floatY
          for (var wi = 0; wi < 6; wi++) {
            shocks.push(new ShockwaveParticle(wx, wy, cfg.particles[Math.floor(Math.random() * cfg.particles.length)], (wi / 6) * 6.28))
          }
        }
      }

      // 情绪文字
      for (var ti = texts.length - 1; ti >= 0; ti--) {
        if (!texts[ti].update()) { texts.splice(ti, 1) }
        else { texts[ti].draw(ctx) }
      }

      // 粒子
      var er = cfg.emitRate * m.pMul
      if (Math.random() < er) {
        var pCol = cfg.particles[Math.floor(Math.random() * cfg.particles.length)]
        particles.push(new DivineParticle(W / 2 + (Math.random() - 0.5) * 60 + floatX, 120 + Math.random() * 18 + floatY, pCol, false))
      }
      if (Math.random() < er * 0.3) {
        var pCol2 = cfg.particles[Math.floor(Math.random() * cfg.particles.length)]
        var p2 = new DivineParticle(W / 2 + (Math.random() - 0.5) * 40 + floatX, 40 + Math.random() * 40 + floatY, pCol2, false)
        p2.vy = -(0.2 + Math.random() * 0.3)
        p2.decay = 0.005
        particles.push(p2)
      }
      for (var pi = particles.length - 1; pi >= 0; pi--) {
        if (!particles[pi].update()) { particles.splice(pi, 1) }
        else { particles[pi].draw(ctx) }
      }
      if (particles.length > 60) particles.splice(0, particles.length - 60)

      frameRef.current = requestAnimationFrame(animate)
    }

    frameRef.current = requestAnimationFrame(animate)
    return function () {
      if (frameRef.current) cancelAnimationFrame(frameRef.current)
      if (container) container.removeEventListener('mousemove', handleMouseMove)
      if (pressTimerRef.current) clearTimeout(pressTimerRef.current)
      if (videoRafRef.current) cancelAnimationFrame(videoRafRef.current)
      videoRafRef.current = null
      videoPhaseRef.current = 'idle'
      if (videoRef.current) {
        videoRef.current.pause()
        videoRef.current.currentTime = 0
      }
      setShowVideo(false)
      setVideoOpacity(0)
    }
  }, [beastType, mood, skin])

  // ===== 渲染 JSX（复合结构：container + 全屏视频 overlay） =====
  var W = 160, H = 170

  // 构建 children 数组
  var children = []

  // 1. Canvas 层（底层：图片+粒子+光效）
  children.push(React.createElement('canvas', {
    key: 'beast-canvas',
    ref: canvasRef,
    style: {
      position: 'absolute', top: 0, left: 0,
      width: W, height: H, pointerEvents: 'none',
      // GPU 合成层提升
      transform: 'translateZ(0)',
    }
  }))

  // 2. 充能进度环
  children.push(React.createElement('canvas', {
    key: 'charge-ring',
    ref: function (el) {
      if (!el) return
      var chargeCtx = el.getContext('2d')
      var dpr = window.devicePixelRatio || 1
      el.width = W * dpr
      el.height = H * dpr
      el.style.width = W + 'px'
      el.style.height = H + 'px'
      chargeCtx.scale(dpr, dpr)

      var chargeAnimId = null
      var chargeStart = null
      var CHARGE_DURATION = 600

      function drawChargeRing(timestamp) {
        if (!pressingRef.current || videoPhaseRef.current !== 'idle') {
          chargeCtx.clearRect(0, 0, W, H)
          chargeAnimId = null
          return
        }
        if (!chargeStart) chargeStart = timestamp
        var progress = Math.min(1, (timestamp - chargeStart) / CHARGE_DURATION)
        chargeCtx.clearRect(0, 0, W, H)

        chargeCtx.save()
        chargeCtx.strokeStyle = (BEAST_CFG[beastType] || BEAST_CFG.azure_dragon).glowHex
        chargeCtx.lineWidth = 3
        chargeCtx.shadowColor = (BEAST_CFG[beastType] || BEAST_CFG.azure_dragon).glowHex
        chargeCtx.shadowBlur = 10
        chargeCtx.globalAlpha = 0.4 + progress * 0.6
        chargeCtx.beginPath()
        chargeCtx.arc(W / 2, H / 2 - 5, 55, -1.57, -1.57 + progress * 6.28)
        chargeCtx.stroke()
        chargeCtx.restore()

        var px = W / 2 + Math.cos(-1.57 + progress * 6.28) * 55
        var py = (H / 2 - 5) + Math.sin(-1.57 + progress * 6.28) * 55
        chargeCtx.save()
        chargeCtx.globalAlpha = 0.8
        chargeCtx.fillStyle = (BEAST_CFG[beastType] || BEAST_CFG.azure_dragon).glowHex
        chargeCtx.shadowColor = (BEAST_CFG[beastType] || BEAST_CFG.azure_dragon).glowHex
        chargeCtx.shadowBlur = 12
        chargeCtx.beginPath()
        chargeCtx.arc(px, py, 4, 0, 6.28)
        chargeCtx.fill()
        chargeCtx.restore()

        chargeCtx.save()
        chargeCtx.globalAlpha = 0.7
        chargeCtx.font = 'bold 12px Rajdhani, sans-serif'
        chargeCtx.fillStyle = (BEAST_CFG[beastType] || BEAST_CFG.azure_dragon).glowHex
        chargeCtx.textAlign = 'center'
        chargeCtx.fillText(Math.floor(progress * 100) + '%', W / 2, H / 2 - 1)
        chargeCtx.restore()

        chargeAnimId = requestAnimationFrame(drawChargeRing)
      }

      el._startCharge = function () {
        chargeStart = null
        if (chargeAnimId) cancelAnimationFrame(chargeAnimId)
        chargeAnimId = requestAnimationFrame(drawChargeRing)
      }
      el._stopCharge = function () {
        if (chargeAnimId) { cancelAnimationFrame(chargeAnimId); chargeAnimId = null }
        chargeCtx.clearRect(0, 0, W, H)
        chargeStart = null
      }
    },
    style: {
      position: 'absolute', top: 0, left: 0,
      width: W, height: H, pointerEvents: 'none',
    }
  }))

  // 构建主元素和全屏视频 overlay
  var containerEl = React.createElement('div', {
    ref: containerRef,
    style: { position: 'relative', width: W, height: H, cursor: 'pointer', userSelect: 'none' },
    onMouseDown: function (e) {
      handlePressStart(e)
      var cc = containerRef.current && containerRef.current.querySelectorAll('canvas')
      if (cc && cc.length > 1 && cc[1] && cc[1]._startCharge) cc[1]._startCharge()
    },
    onMouseUp: function (e) {
      handlePressEnd(e)
      var cc = containerRef.current && containerRef.current.querySelectorAll('canvas')
      if (cc && cc.length > 1 && cc[1] && cc[1]._stopCharge) cc[1]._stopCharge()
    },
    onMouseLeave: function () {
      handlePressLeave()
      var cc = containerRef.current && containerRef.current.querySelectorAll('canvas')
      if (cc && cc.length > 1 && cc[1] && cc[1]._stopCharge) cc[1]._stopCharge()
    },
    onTouchStart: function (e) {
      handlePressStart(e)
      var cc = containerRef.current && containerRef.current.querySelectorAll('canvas')
      if (cc && cc.length > 1 && cc[1] && cc[1]._startCharge) cc[1]._startCharge()
    },
    onTouchEnd: function (e) {
      handlePressEnd(e)
      var cc = containerRef.current && containerRef.current.querySelectorAll('canvas')
      if (cc && cc.length > 1 && cc[1] && cc[1]._stopCharge) cc[1]._stopCharge()
    },
    onTouchCancel: function () {
      handlePressLeave()
      var cc = containerRef.current && containerRef.current.querySelectorAll('canvas')
      if (cc && cc.length > 1 && cc[1] && cc[1]._stopCharge) cc[1]._stopCharge()
    },
  }, children)

  // 3. 全屏视频 overlay（长按触发，通过 Portal 渲染到 body 避免 fixed 被父级 transform 破坏）
  var overlayEl = null
  if (hasVideo && showVideo) {
    var cfg2 = BEAST_CFG[beastType] || BEAST_CFG.azure_dragon
    var isFadingOut = videoPhaseRef.current === 'fadeOut'

    // 全屏视频 + 底层页面透出
    // 策略：视频用 mix-blend-mode: lighten（保留亮色部分），底层不做暗化
    // 这样视频中的龙/光效显示，黑色区域完全透明，底层页面清晰可见
    var overlayContent = React.createElement('div', {
      key: 'video-overlay',
      onClick: handleVideoDismiss,
      style: {
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        zIndex: 99999,
        background: 'transparent',
        cursor: 'pointer',
        transition: 'opacity 0.5s ease-in-out',
        opacity: isFadingOut ? 0 : 1,
        overflow: 'hidden',
      },
    },
      // 关闭提示（底部居中，2.5 秒后自动淡出）
      React.createElement('div', {
        key: 'dismiss-hint',
        style: {
          position: 'absolute', bottom: 40,
          left: '50%', transform: 'translateX(-50%)',
          color: 'rgba(255,255,255,0.5)',
          fontSize: 12,
          fontFamily: "'Rajdhani', sans-serif",
          fontWeight: 400,
          letterSpacing: 2,
          textTransform: 'uppercase',
          pointerEvents: 'none',
          opacity: isFadingOut ? 0 : undefined,
          transition: 'opacity 0.3s ease',
          animation: isFadingOut ? undefined : 'beastHintFade 4s ease forwards',
        }
      }, 'click anywhere to close'),
      // 全屏视频 — mix-blend-mode: lighten 让黑色完全透明
      React.createElement('video', {
        ref: videoRef,
        src: BEAST_VIDEOS[beastType],
        style: {
          width: '100vw',
          height: '100vh',
          objectFit: 'cover',
          display: 'block',
          mixBlendMode: 'lighten',
          opacity: videoOpacity,
          transition: 'opacity 0.1s linear',
          // GPU 合成层提升：让视频在独立 GPU 层渲染
          // mix-blend-mode 的混合操作在 GPU 完成，避免 CPU 逐像素合成
          transform: 'translateZ(0)',
          backfaceVisibility: 'hidden',
        },
        muted: true,
        playsInline: true,
        autoPlay: true,
        onEnded: handleVideoEnded,
      })
    )

    overlayEl = createPortal(overlayContent, document.body)
  }

  // 返回 fragment：宠物容器 + 全屏 overlay（Portal 挂在 body 上）
  return React.createElement(React.Fragment, null,
    containerEl,
    overlayEl
  )
}

export function AzureDragonSVG(props) {
  return React.createElement(CanvasPet, { beastType: 'azure_dragon', mood: props.mood, eyeTarget: props.eyeTarget, skin: props.skin, onPetClick: props.onPetClick })
}
export function WhiteTigerSVG(props) {
  return React.createElement(CanvasPet, { beastType: 'white_tiger', mood: props.mood, eyeTarget: props.eyeTarget, skin: props.skin, onPetClick: props.onPetClick })
}
export function VermilionBirdSVG(props) {
  return React.createElement(CanvasPet, { beastType: 'vermilion_bird', mood: props.mood, eyeTarget: props.eyeTarget, skin: props.skin, onPetClick: props.onPetClick })
}
export function BlackTortoiseSVG(props) {
  return React.createElement(CanvasPet, { beastType: 'black_tortoise', mood: props.mood, eyeTarget: props.eyeTarget, skin: props.skin, onPetClick: props.onPetClick })
}
export function QilinVideoSVG(props) {
  return React.createElement(CanvasPet, { beastType: 'qilin', mood: props.mood, eyeTarget: props.eyeTarget, skin: props.skin, onPetClick: props.onPetClick })
}
