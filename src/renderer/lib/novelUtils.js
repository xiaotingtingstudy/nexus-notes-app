/**
 * 阅读模块工具函数集合
 * 从 Vue 阅读器项目移植，纯函数实现，无框架依赖
 */

/**
 * 生成唯一 ID
 * 基于时间戳 + 随机字符串
 * @returns {string}
 */
export function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2)
}

/**
 * 格式化文件大小
 * @param {number} bytes - 文件字节数
 * @returns {string} 格式化后的字符串，如 "1.5 MB"
 */
export function formatFileSize(bytes) {
  if (bytes == null || isNaN(bytes) || bytes < 0) return '0 B'

  if (bytes < 1024) {
    return bytes + ' B'
  }

  if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(1) + ' KB'
  }

  return (bytes / (1024 * 1024)).toFixed(2) + ' MB'
}

// ===== 阅读外观统一配置 =====
// 生效优先级（从高到低）：代码伪装 > 星空背景 > 护眼模式 > 主题/自定义背景色
// 所有模式的色值均取自 bgColors（50 色）和 textColors（10 色）预设，取值统一为 #RRGGBB
export const READER_APPEARANCE_PRIORITY = ['codeMode', 'starfield', 'eyeCare', 'base']

export const READER_APPEARANCE_PRESETS = {
  // 米黄 + 深灰（均来自默认色板）
  eyeCare: { backgroundColor: '#F5F0E6', textColor: '#333333' },
  // 深蓝黑 + Darcula 灰（均来自默认色板）
  starfield: { backgroundColor: '#1a1a2e', textColor: '#a9b7c6' },
  // Darcula 深色 + Darcula 灰（代码伪装固定配色）
  codeMode: { backgroundColor: '#242424', textColor: '#a9b7c6' },
}

// 羊皮纸属于基础层「主题」预设，不参与高优先级模式竞争
export const READER_PARCHMENT_THEME = {
  backgroundColor: '#E8D9B5',
  textColor: '#3E2C1C',
}

// 翻页动效合法值；与阅读模式正交，滚动模式下不参与
export const READER_PAGE_EFFECTS = ['book', 'slide', 'vertical', 'none']
export function normalizePageEffect(value) {
  return READER_PAGE_EFFECTS.includes(value) ? value : 'book'
}

const READER_PAGE_MODES = ['scroll', 'single', 'double']
export function normalizePageMode(value) {
  return READER_PAGE_MODES.includes(value) ? value : 'scroll'
}

/**
 * 数值兜底：非法/越界/非数字统一回落到默认值或边界
 */
export function clampReaderNumber(value, min, max, fallback) {
  if (value === null || value === undefined || value === '') return fallback
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

/**
 * 阅读设置兜底：旧版本数据缺字段或出现非法值时，保证阅读器稳定可用
 */
export function normalizeReaderSettings(settings = {}) {
  const base = { ...settings }
  base.pageMode = normalizePageMode(settings.pageMode)
  base.pageEffect = normalizePageEffect(settings.pageEffect)
  base.fontSize = clampReaderNumber(settings.fontSize, 12, 32, 18)
  base.lineHeight = clampReaderNumber(settings.lineHeight, 1.2, 3, 1.6)
  base.pageMargin = clampReaderNumber(settings.pageMargin, 0, 80, 20)
  base.paragraphSpacing = clampReaderNumber(settings.paragraphSpacing, 0, 40, 20)
  base.brightness = clampReaderNumber(settings.brightness, 30, 100, 100)
  base.autoPageInterval = clampReaderNumber(settings.autoPageInterval, 5, 120, 30)
  base.autoPageEnabled = !!settings.autoPageEnabled
  // 阅读时阻止屏幕休眠：默认开启，仅接受明确的布尔 false 才关闭
  base.preventSleep = settings.preventSleep === undefined ? true : !!settings.preventSleep
  // 语音朗读语速：0.5 - 2.0，缺省 1.0
  base.speechRate = clampReaderNumber(settings.speechRate, 0.5, 2, 1)
  if (typeof settings.themeId !== 'string' || !settings.themeId) {
    base.themeId = 'darcula'
  }
  return base
}

/**
 * 将颜色值规范化为 #RRGGBB
 * 支持 #RGB / #RRGGBB，非法值返回 fallback
 */
export function normalizeHexColor(value, fallback = '#242424') {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const body = trimmed.slice(1)
    return `#${body.split('').map(c => c + c).join('')}`.toLowerCase()
  }
  return fallback
}

export function hexToRgb(hex) {
  const normalized = normalizeHexColor(hex, '#242424')
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  }
}

export function getLuminance(r, g, b) {
  const channels = [r, g, b].map(v => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

export function isDarkColor(hex) {
  const rgb = hexToRgb(hex)
  return getLuminance(rgb.r, rgb.g, rgb.b) < 0.5
}

/**
 * 按统一优先级解析阅读区最终生效的背景色与文字色
 * 高优先级模式会完全覆盖低优先级模式，不再出现半覆盖或互相打架
 * @param {object} settings - readerSettings
 * @returns {{ mode: string, backgroundColor: string, textColor: string, isDark: boolean }}
 */
export function resolveReaderAppearance(settings = {}) {
  const baseBackground = normalizeHexColor(settings.backgroundColor, '#242424')
  const baseText = normalizeHexColor(
    settings.textColor,
    isDarkColor(baseBackground) ? '#a9b7c6' : '#333333'
  )

  let mode = 'base'
  let backgroundColor = baseBackground
  let textColor = baseText
  const themeId = typeof settings.themeId === 'string' ? settings.themeId : ''

  if (settings.eyeCareMode) {
    mode = 'eyeCare'
    backgroundColor = READER_APPEARANCE_PRESETS.eyeCare.backgroundColor
    textColor = READER_APPEARANCE_PRESETS.eyeCare.textColor
  }

  if (settings.starfieldMode) {
    mode = 'starfield'
    backgroundColor = READER_APPEARANCE_PRESETS.starfield.backgroundColor
    textColor = READER_APPEARANCE_PRESETS.starfield.textColor
  }

  if (settings.codeMode) {
    mode = 'codeMode'
    backgroundColor = READER_APPEARANCE_PRESETS.codeMode.backgroundColor
    textColor = READER_APPEARANCE_PRESETS.codeMode.textColor
  }

  return { mode, themeId, backgroundColor, textColor, isDark: isDarkColor(backgroundColor) }
}

/**
 * 获取文件扩展名
 * @param {string} path - 文件路径
 * @returns {string} 小写的扩展名，无扩展名时返回空字符串
 */
export function getFileExtension(path) {
  if (!path || typeof path !== 'string') return ''
  const parts = path.split('.')
  return parts.length > 1 ? parts.pop().toLowerCase() : ''
}

/**
 * 防抖函数
 * 在最后一次调用后的 wait 毫秒后执行
 * @param {Function} func - 需要防抖的函数
 * @param {number} wait - 等待时间（毫秒）
 * @returns {Function} 防抖后的函数
 */
export function debounce(func, wait) {
  let timeoutId = null

  const debounced = function (...args) {
    if (timeoutId !== null) {
      clearTimeout(timeoutId)
    }

    timeoutId = setTimeout(() => {
      func.apply(this, args)
      timeoutId = null
    }, wait)
  }

  // 支持取消
  debounced.cancel = function () {
    if (timeoutId !== null) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
  }

  return debounced
}

/**
 * 节流函数
 * 在 limit 毫秒内最多执行一次
 * @param {Function} func - 需要节流的函数
 * @param {number} limit - 时间间隔（毫秒）
 * @returns {Function} 节流后的函数
 */
export function throttle(func, limit) {
  let lastExecTime = 0
  let timeoutId = null

  const throttled = function (...args) {
    const now = Date.now()
    const elapsed = now - lastExecTime

    // 超过时间间隔，立即执行
    if (elapsed >= limit) {
      lastExecTime = now
      func.apply(this, args)
    } else {
      // 未超过间隔，延迟到间隔结束时执行最后一次调用
      if (timeoutId !== null) {
        clearTimeout(timeoutId)
      }
      timeoutId = setTimeout(() => {
        lastExecTime = Date.now()
        func.apply(this, args)
        timeoutId = null
      }, limit - elapsed)
    }
  }

  // 支持取消
  throttled.cancel = function () {
    if (timeoutId !== null) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
  }

  return throttled
}
