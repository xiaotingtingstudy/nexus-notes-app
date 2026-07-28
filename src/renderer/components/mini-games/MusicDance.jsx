import React, { useState, useEffect, useRef, useCallback } from 'react'

const NOTES = ['C', 'D', 'E', 'F'] // 简化音阶
const NOTE_COLORS = ['#00f0ff', '#ff69b4', '#ffd700', '#b46eff']

// 使用 Web Audio API 生成简单音调
function playNote(freq, duration = 0.2) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.frequency.value = freq
    osc.type = 'sine'
    gain.gain.setValueAtTime(0.15, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration)
    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + duration)
    setTimeout(() => ctx.close(), duration * 1000 + 100)
  } catch {}
}

const FREQ_MAP = { C: 262, D: 294, E: 330, F: 349 }

export default function MusicDance({ petColor, onComplete, onCancel }) {
  const [sequence, setSequence] = useState([])
  const [playerInput, setPlayerInput] = useState([])
  const [activeNote, setActiveNote] = useState(-1)
  const [beatActive, setBeatActive] = useState(-1) // 当前节拍指示
  const [phase, setPhase] = useState('idle') // idle, countdown, playing, result
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [misses, setMisses] = useState(0)
  const [petDance, setPetDance] = useState('idle') // idle, dance, sad
  const [countdown, setCountdown] = useState(0)
  const [totalBeats, setTotalBeats] = useState(0)
  const maxMisses = 3

  const timerRef = useRef(null)
  const sequenceRef = useRef([])

  const generateSequence = useCallback((length) => {
    const seq = Array.from({ length }, () => Math.floor(Math.random() * 4))
    sequenceRef.current = seq
    return seq
  }, [])

  const startGame = () => {
    setPhase('countdown')
    setScore(0)
    setCombo(0)
    setMisses(0)
    setTotalBeats(0)
    setPlayerInput([])
    setCountdown(3)
  }

  // 倒计时
  useEffect(() => {
    if (phase !== 'countdown') return
    if (countdown <= 0) {
      // 开始游戏
      const seq = generateSequence(20)
      setSequence(seq)
      setPhase('playing')
      return
    }
    const timer = setTimeout(() => setCountdown(c => c - 1), 800)
    return () => clearTimeout(timer)
  }, [phase, countdown, generateSequence])

  // 播放序列
  useEffect(() => {
    if (phase !== 'playing') return

    let beatIndex = 0
    const beatInterval = 800 // 每拍间隔 ms

    timerRef.current = setInterval(() => {
      if (beatIndex >= sequence.length) {
        clearInterval(timerRef.current)
        setTimeout(() => {
          setPhase('result')
          onComplete(score)
        }, 500)
        return
      }

      const noteIndex = sequence[beatIndex]
      setBeatActive(noteIndex)
      playNote(FREQ_MAP[NOTES[noteIndex]])
      setPetDance('dance')

      // 检查超时 — 如果玩家没有输入就算 miss
      setTimeout(() => {
        setPlayerInput(prev => {
          if (prev.length <= beatIndex && phase === 'playing') {
            setMisses(m => {
              if (m + 1 >= maxMisses) {
                clearInterval(timerRef.current)
                setPhase('result')
                setPetDance('sad')
                onComplete(score)
              }
              setCombo(0)
              return m + 1
            })
          }
          return prev
        })
        setBeatActive(-1)
      }, beatInterval * 0.8)

      beatIndex++
      setTotalBeats(beatIndex)
    }, beatInterval)

    return () => clearInterval(timerRef.current)
  }, [phase])

  // 处理玩家点击
  const handleNoteClick = (noteIndex) => {
    if (phase !== 'playing') return
    e => e.stopPropagation()

    const inputIndex = playerInput.length
    const expected = sequence[inputIndex]

    if (noteIndex === expected) {
      // 正确！
      setActiveNote(noteIndex)
      setTimeout(() => setActiveNote(-1), 150)
      playNote(FREQ_MAP[NOTES[noteIndex]])

      const newCombo = combo + 1
      setCombo(newCombo)
      setScore(s => s + 10 + newCombo * 2)
      setPlayerInput(prev => [...prev, noteIndex])
      setPetDance('dance')
    } else {
      // 错误
      setCombo(0)
      setMisses(m => m + 1)
      setPetDance('sad')
      setActiveNote(noteIndex)
      setTimeout(() => setActiveNote(-1), 200)
      if (misses + 1 >= maxMisses) {
        clearInterval(timerRef.current)
        setPhase('result')
        onComplete(score)
      }
    }
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [])

  const noteBtnStyle = (index) => {
    const isActive = activeNote === index || beatActive === index
    return {
      width: 64, height: 64,
      borderRadius: '50%',
      border: `3px solid ${isActive ? '#fff' : NOTE_COLORS[index]}`,
      background: isActive
        ? `radial-gradient(circle, ${NOTE_COLORS[index]}, ${NOTE_COLORS[index]}60)`
        : `${NOTE_COLORS[index]}15`,
      boxShadow: isActive
        ? `0 0 25px ${NOTE_COLORS[index]}, 0 0 50px ${NOTE_COLORS[index]}40`
        : `0 0 8px ${NOTE_COLORS[index]}20`,
      cursor: phase === 'playing' ? 'pointer' : 'default',
      transition: 'all 0.1s',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      transform: isActive ? 'scale(1.15)' : 'scale(1)',
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '8px 0' }}>
      {/* 状态栏 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', width: 280 }}>
        <span className="mono" style={{ fontSize: 13, color: petColor }}>
          得分: {score}
        </span>
        {combo > 1 && (
          <span style={{ fontSize: 13, color: '#ffd700', fontWeight: 700 }}>
            Combo x{combo}!
          </span>
        )}
        <span className="mono" style={{ fontSize: 13, color: misses > 0 ? '#ef4444' : 'var(--muted-fg)' }}>
          失误: {misses}/{maxMisses}
        </span>
      </div>

      {/* 宠物跳舞区域 */}
      <div style={{
        width: 100, height: 80,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        borderRadius: 'var(--radius-lg)',
        background: 'var(--muted)',
        border: '1px solid var(--border)',
      }}>
        <svg width="40" height="50" viewBox="0 0 40 50"
          className={petDance === 'dance' ? 'petHappy' : petDance === 'sad' ? 'petSleep' : 'petFloat'}
          style={{ transform: petDance === 'dance' ? 'scale(1.1)' : 'scale(1)', transition: 'transform 0.2s' }}>
          <ellipse cx="20" cy="30" rx="14" ry="16" fill={`${petColor}20`} stroke={petColor} strokeWidth="1.2"/>
          <ellipse cx="15" cy="27" rx="2.5" ry="3" fill="var(--card)"/>
          <ellipse cx="25" cy="27" rx="2.5" ry="3" fill="var(--card)"/>
          <circle cx="15" cy="26.5" r="1.2" fill={petColor}/>
          <circle cx="25" cy="26.5" r="1.2" fill={petColor}/>
          {petDance === 'dance' ? (
            <path d="M16 33 Q20 37 24 33" stroke={petColor} strokeWidth="1.2" fill="none" strokeLinecap="round"/>
          ) : petDance === 'sad' ? (
            <path d="M17 36 Q20 34 23 36" stroke={petColor} strokeWidth="1" fill="none" strokeLinecap="round"/>
          ) : (
            <circle cx="20" cy="34" r="1.2" fill={petColor} opacity="0.5"/>
          )}
        </svg>
      </div>

      {/* 游戏区域 */}
      {phase === 'idle' || phase === 'result' ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: 20 }}>
          {phase === 'result' && (
            <div>
              <div className="heading" style={{ fontSize: 18, color: petColor, marginBottom: 4 }}>
                {score >= 100 ? '完美!' : score >= 50 ? '不错!' : '继续加油!'}
              </div>
              <div className="mono" style={{ fontSize: 16, color: petColor }}>
                最终得分: {score}
              </div>
            </div>
          )}
          <button className="btn" onClick={e => { e.stopPropagation(); startGame() }}>
            {phase === 'result' ? '再来一次' : '开始音乐共舞'}
          </button>
          <button className="btn" onClick={e => { e.stopPropagation(); onCancel() }}>退出</button>
        </div>
      ) : phase === 'countdown' ? (
        <div style={{ fontSize: 48, fontFamily: "'Orbitron', sans-serif", color: petColor, padding: 30,
          animation: 'petFloat 0.5s ease-in-out infinite' }}>
          {countdown}
        </div>
      ) : (
        <>
          {/* 节拍指示条 */}
          <div style={{ display: 'flex', gap: 2, width: 280, justifyContent: 'center', marginBottom: 4 }}>
            {sequence.slice(0, Math.min(totalBeats + 4, 20)).map((note, i) => (
              <div key={i} style={{
                width: 10, height: 4, borderRadius: 2,
                background: i < playerInput.length
                  ? NOTE_COLORS[playerInput[i]]
                  : i === playerInput.length
                    ? `${NOTE_COLORS[note]}60`
                    : 'var(--border)',
                transition: 'all 0.15s',
                boxShadow: i === playerInput.length ? `0 0 4px ${NOTE_COLORS[note]}60` : 'none',
              }} />
            ))}
          </div>

          {/* 音符按钮 */}
          <div style={{ display: 'flex', gap: 12 }}>
            {NOTES.map((note, i) => (
              <div key={i} style={noteBtnStyle(i)}
                onClick={e => { e.stopPropagation(); handleNoteClick(i) }}>
                <span style={{ fontSize: 18, fontWeight: 700, fontFamily: "'Orbitron', sans-serif", color: 'inherit' }}>
                  {note}
                </span>
              </div>
            ))}
          </div>

          <button className="btn" style={{ fontSize: 12, padding: '4px 14px' }}
            onClick={e => { e.stopPropagation(); onCancel() }}>退出</button>
        </>
      )}
    </div>
  )
}
