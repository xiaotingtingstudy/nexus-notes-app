const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),

  // 文件系统持久化存储
  store: {
    read: (key) => ipcRenderer.invoke('store-read', key),
    write: (key, data) => ipcRenderer.invoke('store-write', key, data),
    delete: (key) => ipcRenderer.invoke('store-delete', key),
    getPath: () => ipcRenderer.invoke('store-get-path'),
  },

  // 图片管理
  image: {
    save: (base64Data, ext) => ipcRenderer.invoke('save-image', base64Data, ext),
    saveCompressed: (base64Data, ext, options) => ipcRenderer.invoke('save-image-compressed', base64Data, ext, options),
    read: (filename) => ipcRenderer.invoke('read-image', filename),
  },

  // 文件导出
  exportFile: (filename, content) => ipcRenderer.invoke('export-file', filename, content),

  // 文件选择对话框（用于书籍导入）
  file: {
    selectFiles: (options) => ipcRenderer.invoke('select-files', options),
  },

  // ===== 阅读器专用 API（兼容用户原始 Vue 项目） =====
  novel: {
    selectFiles: (extensions) => ipcRenderer.invoke('novel-select-files', extensions),
    readFile: (filePath) => ipcRenderer.invoke('novel-read-file', filePath),
    getFileStats: (filePath) => ipcRenderer.invoke('novel-get-file-stats', filePath),
    showError: (message) => ipcRenderer.send('novel-show-error', message),
    // 按需分章加载 API
    buildIndex: (filePath) => ipcRenderer.invoke('novel-build-index', filePath),
    readChapter: (filePath, start, end, encoding) => ipcRenderer.invoke('novel-read-chapter', filePath, start, end, encoding),
    // 复制整章（保留 HTML 排版）
    copyChapter: (payload) => ipcRenderer.invoke('novel-copy-chapter', payload),
    // 导出文本/Markdown 到用户选择的路径
    exportText: (payload) => ipcRenderer.invoke('novel-export-text', payload),
  },

  // 阅读时防息屏（powerSaveBlocker，按开关启停）
  powerSave: {
    start: () => ipcRenderer.invoke('power-save-start'),
    stop: () => ipcRenderer.invoke('power-save-stop'),
    status: () => ipcRenderer.invoke('power-save-status'),
  },

  // 网页阅读：独立窗口 + 独立会话，仅打开官方网页版（不抓取/不下载）
  webReader: {
    open: (url) => ipcRenderer.invoke('web-reader-open', url),
    close: () => ipcRenderer.invoke('web-reader-close'),
    status: () => ipcRenderer.invoke('web-reader-status'),
  },
})
