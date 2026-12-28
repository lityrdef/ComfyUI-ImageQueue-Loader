<div align="center">

![Image Queue Loader](docs/images/banner.png)

### 面向 ComfyUI 的专业串行图像队列节点套件

**拖入一组图片，只按一次 Run。每张图都是一个独立 prompt，按你指定的顺序完成整条下游工作流。**

[![CI](https://github.com/lityrdef/ComfyUI-ImageQueue-Loader/actions/workflows/ci.yml/badge.svg)](https://github.com/lityrdef/ComfyUI-ImageQueue-Loader/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-3da639.svg)](LICENSE)
[![Release v1.1.0](https://img.shields.io/badge/release-v1.1.0-f59e0b.svg)](https://github.com/lityrdef/ComfyUI-ImageQueue-Loader/releases)
[![ComfyUI 0.50.0 tested](https://img.shields.io/badge/ComfyUI-0.50.0%20tested-4f8cff.svg)](https://github.com/comfyanonymous/ComfyUI)

[English](README.md) · [简体中文](README.zh-CN.md) · [架构说明](docs/ARCHITECTURE.md) · [验证报告](docs/VERIFICATION.md) · [更新日志](CHANGELOG.md)

</div>

---

## 为什么做这个项目

ComfyUI 原生 **Load Image** 一次只加载一张图；批量加载又常常把多张图压进一个张量，或一口气把所有任务排进后台，顺序、失败处理和输出都变得不直观。

**Image Queue Loader** 把每张图当成队列里的独立任务：

- **一张图 = 一个 prompt = 一整条下游工作流。**
- 前一个 prompt 到达 `execution_success` 后，才创建并提交下一个。
- 某张执行报错或被中断，后续队列立即停止。
- 选择、拖动排序、执行策略、重复轮次和实时进度全部显示在节点上。
- 后端只是 ComfyUI 原生解码器的薄封装，不绑定模型、采样器或具体工作流。
- 输出仍是标准 `IMAGE / MASK`，透明通道、EXIF、格式与动画帧行为跟原生 Load Image 一致。

## 四个专业版本

四个版本共用同一套原生输出契约；安装一次全部可用，每个工作流使用一个队列节点。

| 版本 | ComfyUI 中显示的节点名 | 适合场景 | 核心能力 |
|---|---|---|---|
| **Core** | `Image Queue Loader` | 简单的有序多图加载 | 选择/拖入、缩略图、单项 ×、整条工作流完成门控 |
| **Select** | `Image Queue Loader · Select` | 执行前整理、筛选队列 | Core＋资源管理器式多选、全选/取消、删除选中、清空全部、只运行选中项 |
| **Order** | `Image Queue Loader · Order` | 可复现的批处理管线 | Select＋拖动排序、前移/后移、五种执行顺序、实时进度 |
| **Studio** | `Image Queue Loader · Studio` | 进阶无人值守批处理 | Order＋停留 2 秒预览、每张重复 1–99 次并真实重跑、完成当前后停止 |

<table>
<tr>
<td width="25%" valign="top"><img src="docs/images/node-core.png" alt="Core"><br><b>Core</b> — 轻量、直接、严格串行。</td>
<td width="25%" valign="top"><img src="docs/images/node-select.png" alt="Select"><br><b>Select</b> — 单击、Ctrl、Shift、Ctrl+A 自由选择。</td>
</tr>
<tr>
<td valign="top"><img src="docs/images/node-order.png" alt="Order"><br><b>Order</b> — 手动顺序、执行策略、实时进度。</td>
<td valign="top"><img src="docs/images/node-studio.png" alt="Studio"><br><b>Studio</b> — 2 秒悬停预览、重复轮次、协作式停止。</td>
</tr>
</table>

**每个节点底部都有简短的内置使用说明**，不用翻文档就知道当前版本怎么操作。

每个版本还有克制而独立的画布配色，一眼即可分辨：Core 石板蓝、Select 玉绿、Order 鸢尾紫、Studio 古铜棕。它们只是默认外观，用户手动自定义的节点颜色会被保留。

## 真实图片示例集

以下截图全部使用同一组四张真实照片，覆盖竖图、横图、日间、夜景与低调棚拍等不同场景。公开副本已重新命名、统一转换到 sRGB、按网页尺寸压缩并移除 EXIF/GPS 等元数据；原始文件保持不变。

<table>
<tr>
<td width="25%" align="center"><a href="docs/examples/example-01-still-life.jpg"><img src="docs/examples/example-01-still-life.jpg" alt="暗调静物与骷髅咖啡杯"></a><br><sub><b>01</b> · 暗调静物 · 832×1216</sub></td>
<td width="25%" align="center"><a href="docs/examples/example-02-daylight.jpg"><img src="docs/examples/example-02-daylight.jpg" alt="柔光日间人像"></a><br><sub><b>02</b> · 日间人像 · 1280×960</sub></td>
<td width="25%" align="center"><a href="docs/examples/example-03-evening.jpg"><img src="docs/examples/example-03-evening.jpg" alt="夜晚街头人像"></a><br><sub><b>03</b> · 夜景人像 · 1280×960</sub></td>
<td width="25%" align="center"><a href="docs/examples/example-04-studio.jpg"><img src="docs/examples/example-04-studio.jpg" alt="暗调棚拍人像"></a><br><sub><b>04</b> · 棚拍人像 · 690×1271</sub></td>
</tr>
</table>

## Studio 悬停预览

鼠标在缩略图上连续停留 **2 秒**，旁边弹出缓存的高清预览。提前移开会取消计时；移出后浮层立即消失。

![Studio 实时悬停预览](docs/images/studio-hover-preview.png)

## Order 实时工作流

![Order 接入真实工作流](docs/images/order-workflow.png)

## 安装

### Git 克隆

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/lityrdef/ComfyUI-ImageQueue-Loader.git
```

重启 ComfyUI，浏览器按 `Ctrl+F5` 强制刷新。

### 发布 ZIP

从 [GitHub Releases](https://github.com/lityrdef/ComfyUI-ImageQueue-Loader/releases) 下载 `ComfyUI-ImageQueue-Loader.zip`，解压到 `ComfyUI/custom_nodes/`，最终目录包含 `__init__.py`、`node.py`、`web/image_queue_loader.js`。

**环境：**已在 ComfyUI `0.50.0`、前端 `1.62.3`、Python `3.13.12` 实测。无第三方 Python/npm 运行时依赖，无需下载模型。现代 Chrome、Edge、Firefox、Safari 浏览器均可使用。

## 快速上手

1. 在节点菜单搜索 **`Image Queue Loader`**，选择需要的版本。
2. 点击 **＋ 选择图片**，或把多张图片拖进节点。
3. 像普通 Load Image 一样连接 `IMAGE` / `MASK` 到任意工作流。
4. 点一次 **Run**。节点逐张创建独立 prompt，前一张整条工作流成功后才继续下一张。

## 版本细节

### Core — `Image Queue Loader`

- 多文件选择、拖入、继续追加。
- 每张缩略图右上角 × 单独删除，剩余顺序保持。
- 一次 Run 为每张图完整执行一次下游工作流。
- 上传/执行期间锁定编辑；错误或中断停止尾队列。
- 队列随工作流保存，重新打开恢复缩略图和顺序。

### Select — `Image Queue Loader · Select`

| 操作 | 行为 |
|---|---|
| 单击缩略图 | 只选中该图 |
| Ctrl/⌘＋单击 | 切换单张，自由拼出任意子集 |
| Shift＋单击 | 从上次锚点连续范围选择 |
| Ctrl+Shift＋单击 | 在现有选择上追加范围 |
| Ctrl/⌘＋A | 全选 |
| 点击空白区域 | 清空选择，不删除图片 |
| 全选 / 取消全选 | 全部选中与全部取消切换 |
| 删除选中 (n) / Delete | 只删除选中项 |
| 清空全部 | 一键清空节点队列，不删除服务器原图 |

Run 只处理**选中的图片**，保持队列中的相对顺序；未选图片完整保留。选中状态逐项保存。

### Order — `Image Queue Loader · Order`

- **鼠标拖动缩略图排序**：源卡片半透明、目标虚线高亮，松手立即更新并保存。
- **← 前移 / 后移 →**：将选中的一张或多张图向前/后移动一位，选中项之间保持原顺序；支持 `Alt+方向键`。
- **五种执行顺序**：
  - `列表正序`：手动队列从头到尾。
  - `列表逆序`：手动队列从尾到头。
  - `文件名 A→Z`：自然数字排序，`2` 在 `10` 前。
  - `文件名 Z→A`：自然数字倒序。
  - `随机顺序`：每次 Run 重新 Fisher–Yates 洗牌。
- 执行策略只影响本次提交顺序，**绝不修改你手动排列的列表**；先筛选中项，再应用顺序。
- 实时进度：`执行中 2/5 · 文件名`，执行期间锁定所有排队控件。

### Studio — `Image Queue Loader · Studio`

#### 停留 2 秒高清预览

- 上传或后台补缩略图时同时生成：
  - `192×192` WebP 列表缩略图；
  - 最长边最大 `512px`、保持原始比例的 WebP 预览。
- 指针连续停留 **2000ms** 才显示；提前移开彻底取消计时。
- 浮层包含预览、序号徽标（如 `2/4`）、原始文件名；固定定位、自动避开屏幕边缘、`pointer-events:none` 不阻挡操作。
- 预览缓存保存在 item 的 `preview` 字段，重开工作流再次悬停无需解码原图。

#### 每张重复次数

- “每张重复 `[n]` 次”，整数 `1–99`，默认 `1`，随工作流保存。
- 先排序选中项，再逐张连续重复：图片 `A、B` ×2 → `A、A、B、B`。
- 进度显示轮次：`执行中 2/4 · 文件名 · 第 2/2 次`。
- 每次提交带唯一隐藏 `run_token`，相同图片的重复轮次会**真实重新执行并各自保存输出**，不会命中上一轮缓存直接复用。普通 API 调用留空保持原生内容 SHA-256 缓存。

#### 完成当前后停止

- **停止后续** 仅运行时可用；空闲时禁用。
- 点击后显示“正在停止…”，进度追加“当前完成后停止”。
- 当前图片及其整条下游工作流正常完成，随后不再提交剩余图片或重复轮次。
- 停止后解锁并保留列表、选中、排序模式、重复次数；真实错误或外部中断仍立即停止。

## 执行模型

```text
点击 Run
  └─ 快照当前选中项 → 应用执行策略 → 按重复次数展开任务
       └─ 对每个任务：
            设置隐藏 image 载体
            graphToPrompt() → 注入唯一 run_token
            通过当前 ComfyUI API 只提交一个 prompt
            等待 execution_success → 更新进度 → 下一个任务
            遇到 execution_error / execution_interrupted → 停止尾队列
            WebSocket 不可用时轮询 /history/{prompt_id} 兜底
```

核心是**终态门控**：不是一口气把所有 prompt 塞进后台，而是前一张完全成功后才创建下一张。详细内部设计见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 大图性能

原生加载 8 张 6144×8192 JPEG 作为 `<img>` 缩略图，会解码约 **1.15GB RGB 位图**；拖拽缩放必然卡顿。本项目在解码阶段即约束到预览尺寸：

| 8 张 50.3MP JPEG 缩放节点 | 原图 `<img>` | 192px WebP 缩略图 |
|---|---:|---:|
| 平均帧间隔 | 134.7–384.6 ms | **8.5–10.3 ms** |
| P95 帧间隔 | 740.8–819 ms | **9.3–13.8 ms** |
| 超过 50ms 的帧 | 40–67 / 100 | **0 / 100** |

8 张大图上传到缩略图全部就绪约 **2.2 秒**；旧工作流缺少缓存时后台顺序补生成，先显示轻量占位符。Studio 只在 2 秒停留后才显示 512px 预览，不增加常驻画布负担。

## 兼容性与状态契约

- **已测试：** ComfyUI `0.50.0`、前端 `1.62.3`、Python `3.13.12`、Windows 便携版。
- **重命名后保持工作流兼容**：公开显示名专业清晰，后端节点类型 ID 保持稳定。

| 版本 | 稳定节点类型 ID |
|---|---|
| Core | `AdvancedMultiImageLoader` |
| Select | `AdvancedMultiImageLoaderPlus` |
| Order | `AdvancedMultiImageLoaderUltra` |
| Studio | `AdvancedMultiImageLoaderMax` |

- 必填输入只有 `image`；输出只有 `IMAGE / MASK`；可选隐藏输入 `run_token` 仅用于缓存分隔。
- 前端状态位于 `node.properties.amiQueueV1`：`items[{name, originalName, subfolder, selected, thumb?, preview?}]`、`orderMode`、`repeatCount`。
- 每工作流一个队列节点（Core / Select / Order / Studio 合计一个），避免多套调度器互相插入。
- 不修改、不依赖具体模型或工作流节点；上游输入文件来自 ComfyUI 自己的 `input` 目录。

## 验证结果

在真实运行的 ComfyUI 上，通过 **Obscura 0.2.6 无头浏览器** 与 **真实 Chromium 159 无头浏览器** 做端到端和像素级验证：

| 套件 | 结果 |
|---|---:|
| 后端 V3 schema / 指纹 / 校验 / 原生张量契约 | 通过 |
| 无依赖前端单元测试 — 状态、排序、资源校验、版本配色 | **13 / 13** |
| Python 包契约测试 — 结构、元数据、版本一致性 | **4 / 4** |
| Core — Obscura 端到端 | **34 / 34** |
| Select — 多选、批量清理、仅运行选中项 | **28 / 28** |
| Order — 前移/后移、内部拖动、逆序运行、进度 | **22 / 22** |
| Studio — 悬停预览、重复边界、真实重复执行、停止后续 | **26 / 26** |
| Order — 真实 Chromium 原生拖动＋五种顺序＋6 次洗牌 / 40 个 prompt | **15 / 15** |
| Studio — 真实指针 2 秒定时 / 提前移开 / 512px 预览 | **10 / 10** |
| Studio — 真实 Chromium 上传 8 张 50MP 原图生成 WebP 资源 | 通过 |
| 展示集 — 四张公开示例生成 192px 缩略图、不同宽高比的 ≤512px 预览、真实悬停与节点连线 | 通过 |

关键证据：

- Order 逆序实际保存像素为 **金 → 红 → 绿 → 蓝**。
- Studio 重复 2 次实际保存四个独立文件：红、红、绿、绿；停止测试计划 8 个任务，仅完成第 1 个，其余 7 个未提交。
- 真实指针提前移开不出现延迟补弹；停留后浮层预览为 512px WebP，移出立即消失。
- 自动化 CI 每次 push/PR 运行无依赖前端状态测试和包契约测试。

完整摘要见 [docs/VERIFICATION.md](docs/VERIFICATION.md)。

## 开发与测试

```bash
python -m py_compile __init__.py node.py
node --check web/image_queue_loader.js
node --test tests/test_frontend.mjs
python tests/test_package.py
```

见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 版本历史

见 [CHANGELOG.md](CHANGELOG.md)。公开 **v1.1.0** 新增真实照片示例集、四版本独立画布配色、全新文档截图及版本元数据；**v1.0.0** 将早期内部版本统一为专业命名并完成首个正式 GitHub 发布。

## 许可

[MIT](LICENSE) © 2026 lityrdef
