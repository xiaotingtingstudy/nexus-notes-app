# NexusNotes

科幻风格笔记与知识库桌面应用，集成阅读器、番茄钟、宠物养成等模块。基于 Electron + React + Vite 构建。

## 功能模块

- **笔记与知识库**：Markdown 编辑、分类管理、全文搜索、收藏、回收站
- **阅读器**：支持 TXT / EPUB / MOBI，按需分章加载、书签、阅读进度、主题切换、代码伪装模式
- **番茄钟**：专注计时、任务管理、闹钟提醒、神兽主题
- **宠物养成**：四大神兽皮肤、互动小游戏、喂食、舞蹈
- **视觉特效**：星空背景、鼠标轨迹粒子

## 技术栈

- Electron 31 + Vite 5 + React 18
- Zustand 状态管理
- jschardet + iconv-lite 编码检测（UTF-8 / GBK / Big5）
- epubjs 电子书解析
- marked + turndown Markdown 处理

## 快速开始

```bash
# 安装依赖
npm install

# 开发模式（Vite + Electron 并行）
npm run electron:dev

# 仅启动前端
npm run dev

# 打包桌面应用
npm run electron:build
```

## 目录结构

```
src/
  main/           # Electron 主进程
    main.js       # 主进程入口、IPC 处理
    preload.js    # 预加载脚本、上下文桥
  renderer/       # 渲染进程（React）
    assets/       # 静态资源（图片、视频）
    components/   # 通用组件
    pages/        # 页面
    store/        # Zustand 状态管理
    lib/          # 工具库（书籍解析等）
    styles/       # 全局样式
```

## License

MIT
