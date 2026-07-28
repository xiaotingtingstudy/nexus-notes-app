import React, { useState, useEffect, useRef, useCallback } from 'react'

const COLORS = ['#00f0ff', '#ff69b4', '#ffd700', '#b46eff']
const COLOR_NAMES = ['青', '粉', '金', '紫']

export default function PuzzleGame({ petColor, onComplete, onCancel }) {
  const [sequence, setSequence] = useState([])
  const [playerInput, setPlayerInput] = useState([])
  const [isShowingSequence, setIsShowingSequence] = useState(false)
  const [activePad, setActivePad] = useState(-1)
  const [level, setLevel] = useState(1)
  const [score, setScore] = useState(0)
  const [gameState, setGameState] = useState('idle') // idle, showing, input, success, fail
  const [message, setMessage] = useState('点击开始')
  const [shakeWrong, setShakeWrong] = useState(false)

  const addNewColor = useCallback(() => {
    setSequence(prev => [...prev, Math.floor(Math.random() * 4)])
  }, [])

  const showSequence = useCallback((seq) => {
    setIsShowingSequence(true)
    setMessage('记住序列...')
    setGameState('showing')

    let i = 0
    const showNext = () => {
      if (i >= seq.length) {
        setIsShowingSequence(false)
        setPlayerInput([])
        setMessage('你的回合!')
        setGameState('input')
        return
      }
      setActivePad(seq[i])
      setTimeout(() => setActivePad(-1), 400)
      i++
      setTimeout(showNext, 600)
    }
    showNext()
  }, [])

  const startRound = useCallback(() => {
    addNewColor()
    setTimeout(() => {
      setSequence(prev => {
        showSequence([...prev])
        return prev
      })
    }, 300)
  }, [addNewColor, showSequence])

  const startGame = () => {
    setLevel(1)
    setScore(0)
    setSequence([])
    setPlayerInput([])
    setMessage('准备...')
    startRound()
  }

  // 玩家点击色块
  const handlePadClick = (index) => {
    if (isShowingSequence || gameState !== 'input') return

    setActivePad(index)
    setTimeout(() => setActivePad(-1), 200)

    const newInput = [...playerInput, index]
    setPlayerInput(newInput)

    // 检查是否正确
    const seqIndex = newInput.length - 1
    if (newInput[seqIndex] !== sequence[seqIndex]) {
      // 错误！
      setGameState('fail')
      setMessage(`错误! 得分: ${score}`)
      setShakeWrong(true)
      setTimeout(() => {
        setShakeWrong(false)
        onComplete(score)
      }, 1500)
      return
    }

    if (newInput.length === sequence.length) {
      // 本轮成功
      setGameState('success')
      const levelScore = level * 5
      setScore(s => s + levelScore)
      setMessage(`正确! +${levelScore}分`)
      setLevel(l => l + 1)
      setTimeout(() => startRound(), 1200)
    }
  }

  const padStyle = (index, isActive) => ({
    width: 60, height: 60,
    borderRadius: 'var(--radius-md)',
    border: `2px solid ${isActive ? '#fff' : COLORS[index]}40`,
    background: isActive ? COLORS[index] : `${COLORS[index]}20`,
    boxShadow: isActive ? `0 0 20px ${COLORS[index]}, inset 0 0 10px ${COLORS[index]}40` : 'none',
    cursor: isShowingSequence || gameState !== 'input' ? 'default' : 'pointer',
    transition: 'all 0.15s',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 11,
    fontWeight: 600,
    fontFamily: "'Rajdhani', sans-serif",
    color: isActive ? '#fff' : COLORS[index],
  })

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '8px 0',
      animation: shakeWrong ? 'shake 0.3s ease' : 'none',
    }}>
      {/* 状态 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', width: 200 }}>
        <span className="mono" style={{ fontSize: 13, color: petColor }}>关卡 {level}</span>
        <span className="mono" style={{ fontSize: 13, color: petColor }}>得分 {score}</span>
      </div>
      <div style={{ fontSize: 13, color: 'var(--muted-fg)', minHeight: 20 }}>{message}</div>

      {/* 序列指示器 */}
      {sequence.length > 0 && (
        <div style={{ display: 'flex', gap: 4 }}>
          {sequence.map((color, i) => (
            <div key={i} style={{
              width: 8, height: 8, borderRadius: '50%',
              background: i < playerInput.length
                ? COLORS[playerInput[i]]
                : gameState === 'showing' && i === Math.max(0, playerInput.length)
                  ? COLORS[color]
                  : 'var(--border)',
              transition: 'all 0.2s',
              boxShadow: i < playerInput.length ? `0 0 4px ${COLORS[playerInput[i]]}` : 'none',
            }} />
          ))}
        </div>
      )}

      {/* 色块 2x2 */}
      <div style={{
        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8,
        padding: 12, borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border)',
        background: 'var(--muted)',
      }}>
        {[0,1,2,3].map(i => (
          <div key={i} style={padStyle(i, activePad === i)}
            onClick={e => { e.stopPropagation(); handlePadClick(i) }}>
            {COLOR_NAMES[i]}
          </div>
        ))}
      </div>

      {/* 按钮 */}
      <div style={{ display: 'flex', gap: 8 }}>
        {(gameState === 'idle' || gameState === 'fail') && (
          <button className="btn" style={{ fontSize: 12, padding: '6px 18px' }}
            onClick={e => { e.stopPropagation(); startGame() }}>
            {gameState === 'fail' ? '重新开始' : '开始游戏'}
          </button>
        )}
        <button className="btn" style={{ fontSize: 12, padding: '6px 18px' }}
          onClick={e => { e.stopPropagation(); onCancel() }}>
          退出
        </button>
      </div>
    </div>
  )
}
