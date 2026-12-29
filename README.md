# 高交互作品集（Interactive 3D Portfolio）

1:1 源码级复刻高交互 3D 路牌作品集，并内置可一键切换的 **空白模板模式（`Shift+T`）** 与 **开场动画重播（`Shift+R`）**。

## 核心特性
- **WebGL / Three.js 4× MSAA Display-P3 渲染管线**：支持非整数 DPI（125%/150%/175%）1:1 物理像素对齐与硬件 `gl.blitFramebuffer` 零模糊输出
- **全 GPU 着色器管线**：纯 GPU 38×38 红绿灯 LED 点阵与 sRGB 辉光混合、60 FPS 连续步态 `WORK AHEAD` GPU `applyDepth` 浮雕、15 张测地 UV 展开动态贴纸
- **四大物理微交互弹窗**：`Socials` 3D 卡片叠层、`Clock & Weather` 动态日照曲线与模拟表盘、`Music` 视觉卡片、`Explore work` 磁吸光标胶囊
- **3D 公文包飞行转场 & 圆柱作品画廊**：支持滚轮/拖拽惯性与右侧目录联动
- **一键空白模板模式**：按 `Shift+T` 切换至含 `Project A` – `Project F` 共 6 项可自定义占位作品的模板，集中修改 `src/config/portfolio.ts` 即可定制为个人作品集

## 本地开发
```bash
npm install
npm run dev
```

## 构建与部署
```bash
npm run build
# GitHub Pages 子路径构建：
VITE_BASE=/interactive-portfolio/ npm run build
```
