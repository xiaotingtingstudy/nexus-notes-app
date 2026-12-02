// 系统 TTS 封装（Web Speech API）。
// 按段落排队朗读，段落之间可切换章节由调用方决定；
// 长段拆成块，避免部分平台对超长 utterance 的截断。

const MAX_CHUNK_LENGTH = 600

// 部分 Chromium 在首次调用 speak() 前不会加载语音列表，先做一次静默预热
let cachedVoices = []

export function isSpeechSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  )
}

export function getVoicesAsync(timeoutMs = 2500) {
  return new Promise(resolve => {
    const synth = window.speechSynthesis
    const read = () => (synth.getVoices ? synth.getVoices() : [])
    const current = read()
    if (cachedVoices.length > 0) {
      resolve(cachedVoices)
      return
    }
    if (current && current.length > 0) {
      cachedVoices = current
      resolve(current)
      return
    }

    let settled = false
    let timer = null
    const finish = () => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      const voices = read()
      if (voices.length > 0) cachedVoices = voices
      resolve(voices)
    }
    const onVoicesChanged = () => {
      if (read().length > 0) finish()
    }
    timer = setTimeout(finish, timeoutMs)
    try {
      synth.onvoiceschanged = onVoicesChanged
    } catch {}

    // 空 utterance 预热：让 Chromium 加载系统语音列表，不发出实际声音
    setTimeout(() => {
      if (settled || read().length > 0) return
      try {
        const warm = new window.SpeechSynthesisUtterance(' ')
        warm.volume = 0
        synth.speak(warm)
        synth.cancel()
      } catch {}
    }, 300)
  })
}

export function pickPreferredVoice(voices) {
  if (!voices || voices.length === 0) return null
  const chinese = voices.find(voice => /zh|chinese|mandarin|中文|普通话/i.test(`${voice.lang} ${voice.name}`))
  return chinese || voices[0]
}

export class SpeechReader {
  constructor(callbacks = {}) {
    this.callbacks = callbacks
    this.queue = []
    this.cursor = 0
    this.rate = 1
    this.state = 'idle'
    this.voice = null
    // 首次 onstart 是否已经触发，用于识别“调用了 speak 但引擎毫无反应”
    this.started = false
  }

  hasStarted() {
    return this.started
  }

  setState(state) {
    this.state = state
    if (this.callbacks.onStateChange) this.callbacks.onStateChange(state)
  }

  // paragraphs: 当前章节的段落数组；startParaIndex: 从哪一段开始读
  load(paragraphs, startParaIndex = 0, rate = 1) {
    this.stop()
    this.rate = Math.min(2, Math.max(0.5, Number(rate) || 1))
    this.queue = []
    for (let i = startParaIndex; i < paragraphs.length; i++) {
      const text = String(paragraphs[i] || '').trim()
      if (!text) continue
      for (let offset = 0; offset < text.length; offset += MAX_CHUNK_LENGTH) {
        this.queue.push({
          text: text.slice(offset, offset + MAX_CHUNK_LENGTH),
          paraIndex: i,
          charBase: offset,
        })
      }
    }
    this.cursor = 0
    this.started = false
    this.setState('idle')
    return this.queue.length
  }

  play() {
    if (!isSpeechSupported()) {
      this.fail('unsupported')
      return false
    }
    if (this.state === 'paused') {
      window.speechSynthesis.resume()
      this.setState('speaking')
      return true
    }
    if (this.queue.length === 0) {
      this.fail('empty')
      return false
    }
    this.speakCurrent()
    return true
  }

  speakCurrent() {
    if (this.cursor >= this.queue.length) {
      this.setState('idle')
      if (this.callbacks.onFinished) this.callbacks.onFinished()
      return
    }
    const item = this.queue[this.cursor]
    const utterance = new window.SpeechSynthesisUtterance(item.text)
    utterance.lang = 'zh-CN'
    utterance.rate = this.rate
    if (this.voice) utterance.voice = this.voice
    utterance.onstart = () => {
      this.started = true
      if (this.callbacks.onParagraphStart) this.callbacks.onParagraphStart(item.paraIndex)
    }
    utterance.onboundary = event => {
      if (this.callbacks.onBoundary) {
        this.callbacks.onBoundary({
          paraIndex: item.paraIndex,
          start: item.charBase + (event.charIndex || 0),
          end: item.charBase + (event.charIndex || 0) + (event.charLength || 0),
        })
      }
    }
    utterance.onend = () => {
      this.cursor += 1
      this.speakCurrent()
    }
    utterance.onerror = event => {
      // 用户主动取消/打断不算错误
      if (event && (event.error === 'interrupted' || event.error === 'canceled')) return
      this.fail((event && event.error) || 'speech-error')
    }
    try {
      window.speechSynthesis.speak(utterance)
      this.setState('speaking')
    } catch (err) {
      this.fail(err && err.message ? err.message : 'speech-error')
    }
  }

  pause() {
    if (this.state !== 'speaking') return false
    try {
      window.speechSynthesis.pause()
    } catch {}
    this.setState('paused')
    return true
  }

  resume() {
    return this.play()
  }

  stop() {
    try {
      if (isSpeechSupported()) window.speechSynthesis.cancel()
    } catch {}
    this.queue = []
    this.cursor = 0
    this.setState('idle')
  }

  fail(reason) {
    this.stop()
    if (this.callbacks.onError) this.callbacks.onError(reason)
  }
}
