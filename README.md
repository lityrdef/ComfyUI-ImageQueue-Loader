<div align="center">

![Image Queue Loader — professional serial image queues for ComfyUI](docs/images/banner.png)

### Professional serial image queues for ComfyUI

**Drop in a set of images. Press Run once. Every image runs as its own complete workflow — in the exact order you choose.**

[![CI](https://github.com/lityrdef/ComfyUI-ImageQueue-Loader/actions/workflows/ci.yml/badge.svg)](https://github.com/lityrdef/ComfyUI-ImageQueue-Loader/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-3da639.svg)](LICENSE)
[![Release v1.1.0](https://img.shields.io/badge/release-v1.1.0-f59e0b.svg)](https://github.com/lityrdef/ComfyUI-ImageQueue-Loader/releases)
[![ComfyUI 0.50.0 tested](https://img.shields.io/badge/ComfyUI-0.50.0%20tested-4f8cff.svg)](https://github.com/comfyanonymous/ComfyUI)
[![No dependencies](https://img.shields.io/badge/dependencies-none-22c55e.svg)](#installation)

[English](README.md) · [简体中文](README.zh-CN.md) · [Architecture](docs/ARCHITECTURE.md) · [Verification](docs/VERIFICATION.md) · [Changelog](CHANGELOG.md)

</div>

---

## Why this project

ComfyUI's native **Load Image** loads one file. Queueing several files usually means submitting a batch and hoping order, failures, and output names stay predictable.

**Image Queue Loader** treats each image as a first-class queue item instead:

- **One image = one prompt = one complete downstream workflow.**
- The next image is submitted only after the previous prompt reaches `execution_success`.
- Errors and interruptions stop the tail of the queue.
- Selection, drag order, execution strategy, repeat rounds, and live progress are all visible in the node.
- The backend remains a thin, workflow-agnostic wrapper around ComfyUI's native image decoder.

No model-specific assumptions. No custom sampler. No hidden batch dimension. Connect `IMAGE` or `MASK` to any workflow and it behaves like the native loader — with a serious queue in front of it.

## Four professional editions

Every edition shares the same native `IMAGE / MASK` contract. Choose the amount of queue control you need; all four can coexist in one installation, with one active queue node per workflow.

| Edition | Node title shown in ComfyUI | Best for | Queue essentials |
|---|---|---|---|
| **Core** | `Image Queue Loader` | Simple ordered multi-file loading | Drag & drop, multi-select picker, thumbnails, per-item ×, serial completion gate |
| **Select** | `Image Queue Loader · Select` | Cleaning and curating a queue before running | Everything in Core + Explorer-style selection, select all/none, delete selected, clear all, selected-only runs |
| **Order** | `Image Queue Loader · Order` | Repeatable batch pipelines | Everything in Select + drag reorder, move earlier/later, five execution orders, live progress |
| **Studio** | `Image Queue Loader · Studio` | Production-grade unattended batches | Everything in Order + 2-second hover preview, 1–99 repeat rounds with fresh execution, stop-after-current |

### At a glance

<table>
<tr>
<td width="25%" valign="top"><img src="docs/images/node-core.png" alt="Core node"><br><b>Core</b> — clean, minimal, sequential.</td>
<td width="25%" valign="top"><img src="docs/images/node-select.png" alt="Select node"><br><b>Select</b> — arbitrary subsets with familiar multi-select gestures.</td>
</tr>
<tr>
<td valign="top"><img src="docs/images/node-order.png" alt="Order node"><br><b>Order</b> — manual drag order, execution strategies, progress.</td>
<td valign="top"><img src="docs/images/node-studio.png" alt="Studio node"><br><b>Studio</b> — dwell preview, repeat rounds, cooperative stop.</td>
</tr>
</table>

Every node displays a **short built-in usage guide** at the bottom — no manual lookup required while building a graph.

Each edition also carries a quiet canvas accent so it is recognizable at a glance: slate blue for Core, jade for Select, iris for Order, and copper for Studio. These are only defaults — user-customized node colors are preserved.

## Example gallery

All screenshots below use one coherent four-photo example set covering portrait and landscape compositions, daylight, evening, and low-key studio lighting. The public copies are renamed, color-managed to sRGB, resized for the web, and stripped of EXIF/GPS/metadata; the originals stay untouched.

<table>
<tr>
<td width="25%" align="center"><a href="docs/examples/example-01-still-life.jpg"><img src="docs/examples/example-01-still-life.jpg" alt="Dark still-life with coffee cup"></a><br><sub><b>01</b> · Still life · 832×1216</sub></td>
<td width="25%" align="center"><a href="docs/examples/example-02-daylight.jpg"><img src="docs/examples/example-02-daylight.jpg" alt="Soft daylight fashion portrait"></a><br><sub><b>02</b> · Daylight · 1280×960</sub></td>
<td width="25%" align="center"><a href="docs/examples/example-03-evening.jpg"><img src="docs/examples/example-03-evening.jpg" alt="Evening street portrait"></a><br><sub><b>03</b> · Evening · 1280×960</sub></td>
<td width="25%" align="center"><a href="docs/examples/example-04-studio.jpg"><img src="docs/examples/example-04-studio.jpg" alt="Low-key studio fashion portrait"></a><br><sub><b>04</b> · Studio · 690×1271</sub></td>
</tr>
</table>

## Studio in action

Hold the pointer on a thumbnail for **2 seconds** to open a cached high-resolution preview beside it. Move away early and nothing appears; leave the tile and the popup disappears immediately.

![Studio hover preview in real Chromium](docs/images/studio-hover-preview.png)

## Order in a real workflow

`Image Queue Loader · Order` wired to a downstream transform. The manual queue, progress area, and selected-only execution are visible directly on the node.

![Order node connected to a real workflow](docs/images/order-workflow.png)

## Installation

### Git clone

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/lityrdef/ComfyUI-ImageQueue-Loader.git
```

Restart ComfyUI and hard-refresh the browser (`Ctrl+F5`).

### Release ZIP

Download `ComfyUI-ImageQueue-Loader.zip` from [GitHub Releases](https://github.com/lityrdef/ComfyUI-ImageQueue-Loader/releases) and extract it under `ComfyUI/custom_nodes/` so the folder contains:

```text
ComfyUI/custom_nodes/ComfyUI-ImageQueue-Loader/
├── __init__.py
├── node.py
└── web/
    └── image_queue_loader.js
```

**Requirements:** ComfyUI `0.50.0` (V3 node API, tested with frontend `1.62.3`), Python bundled with ComfyUI, a modern Chromium/Firefox/Safari browser. No `pip install`, no npm runtime dependencies, no model downloads.

## Quick start

1. Search **`Image Queue Loader`** in the node menu and choose the edition you want.
2. Click **＋ 选择图片** or drop multiple images directly onto the node.
3. Connect `IMAGE` and/or `MASK` exactly like a native **Load Image** node.
4. Press **Run** once. The node submits a private prompt for each scheduled image and waits for its complete downstream workflow before moving on.

That is the whole core contract. The editions add queue ergonomics on top.

## Edition details

### Core — `Image Queue Loader`

- Multi-file picker, drag-and-drop files, append more at any time.
- Each thumbnail has its own × remove button; remaining order is preserved.
- One Run produces one complete downstream execution per image.
- Locked editing while uploading/running; errors and interruptions stop remaining items.
- Queue state survives workflow save/reload.

### Select — `Image Queue Loader · Select`

| Gesture / control | Action |
|---|---|
| Click tile | Select only that image |
| Ctrl/⌘ + click | Toggle one image; build any arbitrary subset |
| Shift + click | Select inclusive range from last anchor |
| Ctrl + Shift + click | Add range to existing selection |
| Ctrl/⌘ + A | Select all |
| Click empty area | Clear selection without deleting |
| **全选 / 取消全选** | Toggle between all and none |
| **删除选中 (n)** / Delete | Remove selected items only |
| **清空全部** | One-click empty the queue (source files stay untouched) |

Run processes **only selected images**, in manual queue order. Unselected items remain in the list. Selected state is persisted per item.

### Order — `Image Queue Loader · Order`

- **Drag any thumbnail to a new position.** Source dims, drop target gets a dashed focus ring, the list and workflow state update immediately.
- **← 前移 / 后移 →** moves all selected items one slot toward the front/back while preserving their relative order. `Alt+←/↑` and `Alt+→/↓` provide keyboard equivalents.
- **Five execution strategies:**

| Mode | Submission order |
|---|---|
| `列表正序` | Manual queue forward |
| `列表逆序` | Manual queue reversed |
| `文件名 A→Z` | Natural filename ascending (`2` before `10`) |
| `文件名 Z→A` | Natural filename descending |
| `随机顺序` | Fresh Fisher–Yates shuffle on every Run |

Execution strategy never mutates the manual queue. It is applied **after** selection filtering, so an arbitrary subset can be run forward, reverse, sorted, or shuffled.

Live output: `执行中 2/5 · filename` updates after every successful prompt. All sorting and editing controls lock during a run.

### Studio — `Image Queue Loader · Studio`

Everything in Order, plus:

#### 2-second dwell preview

- Generates and caches two derived assets during upload/hydration:
  - `192×192` WebP thumbnail for the grid;
  - aspect-preserving WebP preview up to `512px` on its longest side.
- Shows the popup only after the pointer stays on a tile for **2000 ms**.
- Early leave cancels the timer completely; moving off the tile closes the popup.
- Popup shows preview, `position/total` badge, and original filename; placed next to the tile, clamped to viewport, non-interactive.
- Both assets are persisted on the item; original full-resolution files are never used as visible thumbnails.

#### Repeat rounds

- `每张重复 [n] 次`, integer `1–99`, default `1`.
- Selected items are ordered first, then each item repeats **consecutively**:
  images `A, B` × 2 → `A, A, B, B`.
- Progress includes round: `执行中 2/4 · filename · 第 2/2 次`.
- Every submission carries an internal unique `run_token`, so repeated identical images are **fresh executions with distinct outputs**, not cached copies. API calls without a token keep native content-hash caching.

#### Stop after current

- **停止后续** is available only while a queue is running.
- Click → button becomes “正在停止…”, progress appends “当前完成后停止”.
- The current prompt and its entire downstream graph finish normally; no further images or rounds are submitted.
- UI unlocks and preserves list, selection, ordering mode, and repeat count.
- Genuine node errors or cancellation events still stop immediately as before.

## Execution model

```text
User presses Run
      │
      ▼
Capture selected items ──► apply execution strategy
      │
      ▼
For each scheduled task (image × round):
      │  set hidden image carrier
      │  graphToPrompt() → inject unique run_token
      │  POST one prompt through the active ComfyUI API
      │
      ├── execution_success ──► update progress ──► next task
      ├── execution_error / execution_interrupted ──► stop tail
      └── WebSocket unavailable ──► /history/{prompt_id} polling fallback
```

Key properties:

- **Completion-gated, not enqueue-all.** The next task is created only after the previous prompt reaches a terminal success state.
- **True single-image contract.** Native `LoadImage().load_image(image)` provides `IMAGE` and `MASK`, EXIF orientation, transparency, supported formats, and animated frame behavior.
- **Cache-aware repeats.** Content SHA-256 preserves normal native caching; `run_token` isolates intentional repeat/batch submissions.
- **Defensive state normalization.** Old string-only queues migrate safely; invalid asset data is ignored; repeat values are clamped.
- **No external runtime services.** Only ComfyUI's own upload/view/history endpoints are used.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Built for very large photos

A grid of full-resolution thumbnails is expensive: eight 6144×8192 JPEGs decode to roughly 1.15 GB of RGB bitmap data. Resizing a node that re-rasterizes those bitmaps becomes visibly sluggish.

Image Queue Loader decodes at a bounded preview size during upload instead:

| Metric on 8 × 50.3 MP JPEGs | Full-resolution `<img>` previews | 192px WebP thumbnails |
|---|---:|---:|
| Mean node-resize frame interval | 134.7–384.6 ms | **8.5–10.3 ms** |
| P95 frame interval | 740.8–819 ms | **9.3–13.8 ms** |
| Frames over 50 ms | 40–67 / 100 | **0 / 100** |

Uploading eight large photos to ready thumbnails took about **2.2 s** in the test environment. Legacy saved queues without cached thumbnails are hydrated sequentially in the background with lightweight placeholders. Studio previews are capped at 512px and cached per item.

## Compatibility & data contract

- **Tested:** ComfyUI `0.50.0`, frontend `1.62.3`, Windows portable, Python `3.13.12`.
- **Node IDs stay stable** across the professional rename so existing graphs and API clients continue loading:

| Edition | Stable node type ID |
|---|---|
| Core | `AdvancedMultiImageLoader` |
| Select | `AdvancedMultiImageLoaderPlus` |
| Order | `AdvancedMultiImageLoaderUltra` |
| Studio | `AdvancedMultiImageLoaderMax` |

- Required backend input: `image`. Outputs: `IMAGE`, `MASK`.
- Optional hidden input `run_token`: cache separation only.
- Frontend state lives under `node.properties.amiQueueV1`:
  `items[{name, originalName, subfolder, selected, thumb?, preview?}]`, `orderMode`, `repeatCount`.
- One loader node per workflow (Core / Select / Order / Studio combined). Multiple queue drivers would make submission order ambiguous.
- Thumbnail/preview data are compact WebP data URLs generated client-side. They are stored in workflow properties to make reloads instant.

## Verification

Tested against a live ComfyUI instance using **Obscura 0.2.6 headless** and **real Chromium 159 headless**, with pixel-level output validation:

| Suite | Result |
|---|---:|
| Backend V3 schema / fingerprint / validation / native tensor contract | Passed |
| Dependency-free frontend unit tests — state, ordering, validation, edition accents | **13 / 13** |
| Python package contracts — structure, metadata, versions | **4 / 4** |
| Core — Obscura end-to-end | **34 / 34** |
| Select — selection, bulk cleanup, selected-only run | **28 / 28** |
| Order — move, drag reorder, reverse run, progress | **22 / 22** |
| Studio — dwell preview, repeat bounds, fresh repeated outputs, stop-after-current | **26 / 26** |
| Order — real Chromium native drag + five modes + 6 shuffles / 40 prompts | **15 / 15** |
| Studio — real pointer 2s timing / early leave / 512px popup | **10 / 10** |
| Studio — real Chromium upload of eight 50MP photos → WebP assets | Passed |
| Gallery — four public photos → 192px thumbs, varied-aspect ≤512px previews, real hover & connected workflow | Passed |

Highlights:

- Core reverse execution pixels matched **gold → red → green → blue**.
- Studio repeats `2` produced four distinct files for `red, red, green, green`; stop test submitted **1 of 8** planned tasks and left seven untouched.
- Real pointer hover produced zero popup before 2s, 512×512 WebP preview after dwell, immediate dismissal on leave.
- CI workflow runs dependency-free frontend state tests and package contract tests on every push/PR.

Full notes: [docs/VERIFICATION.md](docs/VERIFICATION.md).

## Development

```bash
python -m py_compile __init__.py node.py
node --check web/image_queue_loader.js
node --test tests/test_frontend.mjs
python tests/test_package.py
```

No package installation is needed for these checks. See [CONTRIBUTING.md](CONTRIBUTING.md) for design rules and integration test guidance.

## Version history

See [CHANGELOG.md](CHANGELOG.md). Public **v1.1.0** adds the real-photo example gallery, per-edition canvas accents, refreshed documentation, and version metadata. **v1.0.0** consolidated the earlier tiers under a professional, discoverable naming scheme as the first public GitHub release.

## License

[MIT](LICENSE) © 2026 lityrdef.
