# Vercel 部署检查

检查日期：2026 年 12 月 1 日。

2026 年 12 月 3 日增量复核：新增现场复盘、碰撞接触点和三档道路宽度后，64 项单元测试通过；本轮未新增依赖、环境变量或 Vercel 配置。详细证据见[验收记录](VERIFICATION.md)。

2026 年 12 月 2 日增量复核：手动确认评分、碰撞终局及邻车切换加入后，41 项单元测试、类型检查与生产构建通过；依赖和 Vercel 配置未变化。新交互验收见[验收记录](VERIFICATION.md)，下表保留 12 月 1 日部署专项检查的原始证据。

结论：源码与静态生产包已具备部署条件。已只读检查 Vercel 账号，当前未找到关联 `wenkangzhou/parking-practice` 的项目；首次导入、GitHub 仓库授权和云端构建由项目所有者在 Vercel 完成。本次没有创建项目或执行在线部署。

## 导入设置

在 Vercel 选择 **Add New → Project → Import Git Repository**，导入 [GitHub 仓库](https://github.com/wenkangzhou/parking-practice)。如果仓库不在列表中，需要给 Vercel 的 GitHub 集成授权访问该仓库。

| 设置 | 值 |
| --- | --- |
| Production Branch | `main` |
| Root Directory | **`web`**，需在导入页面手动选择 |
| Framework Preset | `Vite` |
| Install Command | `npm ci --include=dev` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js Version | `22.x` |
| Environment Variables | 无 |

`web/vercel.json` 已固定框架、安装、构建及输出目录。`Root Directory` 是 Vercel 项目设置，不能写入该文件；以上命令均从 `web` 执行。`web/package.json` 与锁文件均固定 `engines.node: "22.x"`，避免开放版本范围选中其他大版本。[Vercel 构建设置](https://vercel.com/docs/builds/configure-a-build)、[Node.js 版本规则](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)。

## 已验证的条件

| 边界 | 结果与证据 |
| --- | --- |
| 干净安装 | 在独立临时目录从锁文件执行 `npm ci --include=dev` 成功，未复用项目的 `node_modules`；审计 0 项已知漏洞 |
| 核心逻辑 | 30 项单元测试通过，包含两种车型的四条停车路线、5 米预测和提示音调度 |
| 类型与构建 | `tsc --noEmit && vite build` 成功，生成独立 `dist` |
| Node | 本地验证版本 22.22.0；项目固定 22.x，Vite 要求 22.12 或以上 |
| 依赖可移植性 | 锁文件含 Linux x64 的 esbuild、Rollup 可选包；已记录的下载地址均为 npm 官方源 |
| 浏览器入口 → 状态 → 渲染 | 只在 Codex 内置浏览器复用已有标签页，分别打开开发版和生产包；两种场景、车型切换、双视角正常 |
| 静态资源 | 生产版从 `/assets/index-*.js` 加载，页头 Logo 与 `/logo.svg` favicon 正常，无远程字体、模型或音频依赖 |
| 声音 | 生产版点击开始后 AudioContext 为 `running`，实际行驶触发两声；开发版另验收静音与两声试听 |
| 浏览器日志 | 生产包检查时无 error / warn 日志 |
| API / 数据库 / 账号 | 均不需要；练习数据仅在页面内存中 |
| 路由 | 当前只使用 `/`，练习页通过内存状态切换，无需 SPA rewrites |
| 提交内容 | 依赖、构建产物、本地环境文件均被 gitignore 排除；提交源码、锁文件及构建配置 |

当前主 JS 包约 582 kB、gzip 约 159 kB，Vite 给出超过 500 kB 的体积提醒，构建成功；它不阻止静态发布。首次访问需要加载 Three.js。

## 首次发布后核对

1. 云端日志完成安装与 `npm run build`，输出目录为 `dist`。
2. 打开 Vercel 给出的 HTTPS 地址，确认默认 SUV、两个练习入口和 Logo 正常。
3. 开始练习，按住踏板行驶，验证声音；也可在操作指南中试听。声音需要用户点击解锁，并受设备静音与音量设置影响。
4. 确认刷新 `/` 可正常打开。

这些云端步骤尚未执行，因此不将本地验证表述为已通过 Vercel 云端构建或已上线。当前本地验证环境是 macOS，未在独立 Linux 容器内构建；Linux 的最终安装结果以首次 Vercel 日志为准。[Vercel 的 Vite 部署说明](https://vercel.com/docs/frameworks/frontend/vite)。
