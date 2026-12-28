# Changelog

All notable changes follow [Keep a Changelog](https://keepachangelog.com/) and semantic versioning.

## [1.1.0] — 2026-12-28

### Added

- Curated real-photo example gallery: four public, metadata-free sRGB JPEG copies in `docs/examples/`, with portrait/landscape variety and a dedicated gallery in both READMEs.
- Quiet edition-specific canvas accents (slate blue Core, jade Select, iris Order, copper Studio), implemented independently for this suite. Existing user-customized node colors are never overwritten.
- Real Chromium documentation captures using the public example photos: refreshed banner, all four node previews, connected Order workflow, and Studio hover preview.
- `__version__ = "1.1.0"` and consistent Python/Node package metadata; project homepage, repository, issues, and changelog links.
- Public unit coverage for edition accents and release-version consistency.

### Changed

- README and Chinese README now showcase the real example set and the refreshed screenshots instead of synthetic pixel-labelled demo imagery.
- Verification report records real-photo thumbnail/preview aspect ratios, actual pointer hover dimensions, and theme defaults.

### Notes

- Functional regression fixtures remain deterministic pixel-labelled images so ordering and pixel assertions stay exact; they are QA-only and are not published as product examples.
- Evaluated [1038lab/ComfyUI-QwenVL](https://github.com/1038lab/ComfyUI-QwenVL) as a design reference. Its model-inference domain and GPL-3.0 implementation were not copied or added as dependencies; only independent, compatible UX ideas (accent themes and package presentation) were adopted.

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
