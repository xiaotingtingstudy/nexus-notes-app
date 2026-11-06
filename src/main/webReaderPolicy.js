// 网页阅读窗口的导航策略：同站新窗口留在应用内，跨站外链交给系统浏览器。
// 抽成纯函数便于单测，避免把判断逻辑埋在 Electron 事件里。

// 常见的二级后缀，用于近似提取可注册域名
const TWO_LEVEL_TLDS = new Set([
  'com.cn', 'gov.cn', 'org.cn', 'net.cn', 'edu.cn',
  'com.hk', 'com.tw', 'com.au', 'co.uk', 'org.uk',
  'co.jp', 'co.kr', 'com.sg', 'com.br',
])

function getRegistrableDomain(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '')
  if (!host) return ''
  // IP 或单段主机（localhost）直接整体比较
  if (host.startsWith('[') || host.indexOf('.') === -1 || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return host
  }
  const parts = host.split('.')
  if (parts.length <= 2) return host
  const last2 = parts.slice(-2).join('.')
  if (TWO_LEVEL_TLDS.has(last2)) return parts.slice(-3).join('.')
  return last2
}

// navigate：同站，留在当前网页阅读窗口
// external：跨站 http/https，交给系统浏览器
// deny：空地址或非 http/https（javascript:、file: 等）
function resolveNewWindowAction(currentUrl, targetUrl) {
  if (!targetUrl) return 'deny'
  let target
  try {
    target = new URL(targetUrl)
  } catch {
    return 'deny'
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return 'deny'

  let current
  try {
    current = new URL(currentUrl)
  } catch {
    return 'external'
  }
  if (current.protocol !== 'http:' && current.protocol !== 'https:') return 'external'

  const currentDomain = getRegistrableDomain(current.hostname)
  const targetDomain = getRegistrableDomain(target.hostname)
  return currentDomain && currentDomain === targetDomain ? 'navigate' : 'external'
}

module.exports = { getRegistrableDomain, resolveNewWindowAction }
