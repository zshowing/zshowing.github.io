---
title : 北京地铁等时线
cover: bjmetro-contour-line-low
datedesc: 2026年
date: 2026-02-04
type: 工具
---

<picture><source srcset="/assets/projects/bjmetro-contour-line.webp" type="image/webp"><img fetchpriority="high" decoding="async" width="1992" height="1298" src="/assets/projects/bjmetro-contour-line.jpeg" data-full-src="/assets/projects/bjmetro-contour-line.jpeg" alt="北京地铁等时线"></picture>

这是个Vibe Coding的实验结果，使用的是Codex。

是个多年以来，我一直想做的工具：点击地铁的任意站点，可以实时显示从该站出发10分钟能到哪、20分钟能到哪、30分钟能到哪……等等。

确实没想到几乎纯跟AI唠嗑，顶多再加上点debug就能做出来这样的效果。但另一方面，只有我才知道让它往哪个方向进行修改啊。

试用地址：[https://jon.observer/BeijingMetroTravelTimeVisualization/](https://jon.observer/BeijingMetroTravelTimeVisualization/)

---

在12月借助Gemini Neon进行了一版更新：

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://img.jon.observer/archive/beijingmetrovisualization-dark-resized.gif">
  <source media="(prefers-color-scheme: light)" srcset="https://img.jon.observer/archive/beijingmetrovisualization-resized.gif">
  <img alt="功能预览图" src="https://img.jon.observer/archive/beijingmetrovisualization.gif" width="600">
</picture>

### 版本记录

|2026.3.11|V1.0 By Codex 实现基本功能|
|12.17|V1.1 By Gemini Neon 全面重构|