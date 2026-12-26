# Changelog

All notable changes follow [Keep a Changelog](https://keepachangelog.com/) and semantic versioning.

## [1.0.0] — 2026-12-26

First public release. The four iterations are consolidated under one professional product name and discoverable node titles.

### Added

- Native-contract V3 backend with four editions: Core, Select, Order, Studio.
- Built-in concise usage guidance rendered inside every node.
- Select: Explorer-style selection (click, Ctrl/⌘, Shift, Ctrl+Shift, Ctrl+A), bulk delete, clear all, selected-only runs.
- Order: drag-to-reorder, move-selected controls, keyboard move shortcuts, five execution orders, live progress.
- Studio: cached 2-second hover preview (512px WebP), per-image repeat rounds 1–99, cooperative stop-after-current.
- Unique hidden `run_token` so repeat/batch submissions genuinely execute instead of reusing identical cache entries.
- Bounded 192px WebP thumbnail pipeline and sequential legacy hydration for smooth work on very large photos.
- Persistent selected/order/repeat/thumbnail/preview state under `node.properties.amiQueueV1`.
- MIT license, English + Chinese documentation, architecture and verification docs, screenshots, CI and release workflows.
- Dependency-free Node unit tests and Python package-contract tests.

### Renamed — public titles

Stable node type IDs were retained so existing workflows keep loading.

| Previous internal title | Professional title |
|---|---|
| Advanced Multi Image Loader | **Image Queue Loader** |
| Advanced Multi Image Loader Plus | **Image Queue Loader · Select** |
| Advanced Multi Image Loader Ultra | **Image Queue Loader · Order** |
| Advanced Multi Image Loader Max | **Image Queue Loader · Studio** |

### Verified

- 34 Core / 28 Select / 22 Order / 26 Studio Obscura checks.
- 15 real-Chromium ordering checks across 40 executed prompts.
- 10 real-Chromium hover-preview checks.
- Backend V3 contract and dependency-free frontend unit suites.
