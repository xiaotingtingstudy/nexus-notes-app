/**
 * 小说模块工具函数集合
 * 从 Vue 小说阅读器项目移植，纯函数实现，无框架依赖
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
