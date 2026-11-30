# 停车练习网站

第一版提供侧方停车和倒车入库两种练习，使用简化 3D 场景，支持俯视与车外视角。用户可以手动控制车辆，观察转向和倒车时的空间关系，并在停车完成后反复练习。

第一版应用已实现，源码位于 [web](web/)。提供屏幕方向盘、挡位按钮与行驶和刹车踏板，以及双视角、碰撞与越线反馈、停车完成判定、暂停和重练。

## 本地运行

需要 Node.js 22.12 或更高版本。

```sh
cd web
npm ci
npm run dev
```

打开终端显示的本地地址，默认是 `http://127.0.0.1:5173/`。如果本机配置了不可用的私有 npm 源，可使用 `npm ci --registry=https://registry.npmjs.org` 安装。

```sh
npm test          # 核心运动、几何和停车规则
npm run test:e2e  # 使用本机 Chrome 验证真实键盘流程
npm run build    # 类型检查及生产构建，产物位于 web/dist
```

浏览器测试默认使用已安装的 Google Chrome，不会下载额外浏览器；先启动开发服务器时会复用，否则自动启动。端到端测试的参考路线位于 [reference-routes.ts](web/tests/reference-routes.ts)，仅用于开发验收。

## 操作

| 按键 | 操作 |
| --- | --- |
| W 或 ↑ | 按住行驶，D 挡前进、R 挡倒车，松开后减速 |
| A / D 或 ← / → | 按住转向，松开保留当前角度 |
| C | 方向回正 |
| 空格 | 刹车 |
| 1 / 2 | 停稳后切换 D / R 挡，重新按住行驶键才移动 |
| V | 切换俯视和车外视角 |
| Esc | 暂停或继续 |
| T | 重练 |

练习页底部常驻实体风格控制台：用鼠标或手指拖动方向盘，也可按住“左转”“右转”，点击“回正”将方向转回中间；点击 D/R 换挡，按住行驶踏板移动，按住刹车踏板制动。触屏支持双指同时转向和行驶，松开踏板后减速，取消触摸或切出页面会清除持续输入。按 Tab 聚焦屏幕按钮后，也可以按住空格或 Enter 操作。

车身完整进入目标车位、与指定方向相差不超过 5°、停稳 1 秒后完成；允许前进调整，过程中发生碰撞或越线仍可修正后完成。浏览器失焦或切出页面时自动暂停。

## 源码结构

| 文件 | 职责 |
| --- | --- |
| [simulation.ts](web/src/simulation.ts) | 车辆运动、碰撞、越线、距离和停车判定 |
| [scenarios.ts](web/src/scenarios.ts) | 两个场景的起点、车位、障碍与步骤说明 |
| [renderer.ts](web/src/renderer.ts) | 轻量车模、停车场、相机、资源释放和按需绘制 |
| [main.ts](web/src/main.ts) | 页面、驾驶输入、暂停和结果界面 |
| [style.css](web/src/style.css) | 桌面及窄窗口布局 |

## 已确定的方向

| 项目 | 第一版方案 |
| --- | --- |
| 练习内容 | 右侧侧方停车、右倒库，各一个固定场景 |
| 画面 | 简化 3D，俯视与车外斜俯视切换，默认俯视 |
| 车辆 | 一种自动挡轿车，低速操作 |
| 核心闭环 | 选项目 → 操控 → 查看反馈 → 停车完成 → 再练一次 |
| 使用方式 | 免登录，屏幕方向盘和踏板，支持鼠标、触屏与键盘 |
| 技术方向 | TypeScript、Vite、Three.js，纯前端静态部署 |

简化 3D 和两种视角已由用户确认。电脑优先、单车型、单方向、单难度及技术栈是本版用于控制范围的默认方案。

## 构建与部署

`web/dist` 是独立静态站点。运行时没有 API、数据库、账号或外部资源请求。源码维护在 [GitHub](https://github.com/wenkangzhou/parking-practice)，由项目所有者自行在 Vercel 导入发布。

在 Vercel 中导入该仓库时使用以下设置：

| 设置 | 值 |
| --- | --- |
| Production Branch | `main` |
| Root Directory | `web` |
| Framework Preset | `Vite` |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js Version | `22.x` |
| Environment Variables | 无需配置 |

`Root Directory` 必须设为 `web`，其余构建路径相对于该目录。仓库不提交 `node_modules`、`dist`、测试临时文件或本地环境文件。

## 文档入口

- [产品需求](docs/PRD.md)：第一版做什么、交互方式、场景和完成条件。
- [技术方案](docs/TECH_DESIGN.md)：车辆运动、碰撞、视角、状态与实现边界。
- [开发与验收清单](docs/IMPLEMENTATION_PLAN.md)：开发顺序、阶段交付物和验收用例。
- [验收记录](docs/VERIFICATION.md)：实际通过的检查、浏览器环境及待补充的专项验证。

建议先看产品需求中的功能范围，再按开发清单推进。车辆与车位的产品参数统一定义在产品需求中；技术方案引用这些参数，避免多处维护。

## 第一版暂缓的功能

车内驾驶舱、后视镜、倒车影像、手柄、车型选择、难度选择、考试模式、自动教练、预测轨迹、回放、账号、排行榜和付费功能。

## 参考

交互参考来自 [Parking Practice](https://parkingpractice.com/zh/) 和用户提供的四张截图。保留停车练习的核心思路，界面、文案和模型独立设计。
