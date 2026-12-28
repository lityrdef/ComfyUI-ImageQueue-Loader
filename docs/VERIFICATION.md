# Verification report

**Date:** 2026-12-28 (v1.1.0 refresh)
**Environment:** ComfyUI 0.50.0 · comfyui-frontend 1.62.3 · Windows portable · Python 3.13.12 · NVIDIA RTX 4070 Laptop GPU
**Browsers:** Obscura 0.2.6 headless via CDP + Playwright Core; Microsoft Edge/Chromium 159 headless for real pointer/input and network event behavior.

Functional regression media is deterministic and synthetic (red/green/blue/gold pixel-labelled fixtures plus locally available large photos for memory profiling). The public banner, README gallery, and documentation screenshots now use four user-supplied real photos as optimized copies under `docs/examples/`. Tests ran against a live ComfyUI server and real output files; results below are summaries only.

## Automated suites

| Area | Harness | Checks | Result | Notable assertions |
|---|---|---:|---:|---|
| Backend | ComfyUI embedded Python | 7 groups | Pass | Four V3 schemas, stable IDs, public names, single required input, two outputs, validation, SHA-256 + token fingerprints, RGBA mask, RGB zero-mask, native tensor shapes |
| Dependency-free frontend | Node `node:test` | 13 | Pass | registration name, professional titles, guide text, state migration/validation, 5 ordering modes, natural filename sort, random permutation, gap logic, four unique dark theme accents, no overwrite of user colors |
| Python package contracts | CPython test script | 4 | Pass | required files, four V3 classes + stable IDs, professional titles, built-in guidance, no machine-specific frontend paths, v1.1.0 version consistency and project links |
| Core | Obscura E2E | 34 | Pass | upload order, drag append, × delete, serial 3-prompt completion gate, cache nodes = 0, pixel order red→blue→gold |
| Select | Obscura E2E | 28 | Pass | click/Ctrl/Shift/Ctrl+A, select all/none, bulk delete, selected-only run, clear all |
| Order | Obscura E2E | 22 | Pass | selected earlier/later, internal HTML5 drag, reverse execution, progress 1/4→4/4, pixel order gold→red→green→blue |
| Studio | Obscura E2E | 26 | Pass | 2s dwell timer, early-leave cancellation, popup caption/source, repeat bounds 1..99, distinct fresh repeat outputs, stop-after-current, restore state |
| Order | Chromium E2E | 15 | Pass | native pointer drag, forward/reverse/name A→Z/Z→A, 6 random runs with multiple distinct permutations, 40 prompts completed |
| Studio | Chromium E2E | 10 | Pass | real pointer early-leave, real 2s dwell, 512×512 WebP popup, non-interactive fixed placement, immediate removal on leave, no errors |
| Core asset path | Chromium E2E | pass | Pass | uploading eight 50.3MP JPEGs produced eight unique 192px WebP thumbs in ~1.9–2.2s |
| Real-photo gallery | Chromium docs capture | pass | Pass | four public examples rendered as 192px WebP thumbs; Studio previews preserved aspect at ≤512px; actual pointer hover and connected workflow captured with zero page errors |

## Backend behavior verified

- `ImageQueueLoader`, `ImageQueueLoaderSelect`, `ImageQueueLoaderOrder`, `ImageQueueLoaderStudio` all register through one `comfy_entrypoint`.
- Each has exactly one required input (`image`) and one optional hidden internal `run_token`; outputs are `IMAGE`, `MASK`.
- Old node type IDs are preserved for workflow compatibility.
- RGBA input returns RGB tensor `(1,48,64,3)` and alpha-derived mask `(1,48,64)`.
- RGB input returns `(1,24,32,3)` and native zero-mask `(1,64,64)`.
- Fingerprint is stable for identical content, changes with file content, and changes deterministically with distinct `run_token` values.

## Real execution evidence highlights

### Core sequential gate

- Three images created exactly three distinct prompt IDs.
- Each `execution_start` of prompt N+1 occurred after `execution_success` of prompt N; measured event-loop gap in Obscura ~1.1–1.2s due to history fallback cadence.
- Each prompt independently cached with zero reused nodes and produced one saved 256×256 image.
- Saved outputs matched inverted fixtures in order: red→cyan, blue→orange, gold→deep blue (labels red, blue, gold).

### Studio repeats are real executions

- Two selected images × repeat count 2 produced submitted sequence `[red, red, green, green]`.
- Four prompts completed with four **distinct output filenames**.
- Progress rows:
  `执行中 1/4 · red · 第 1/2 次`, `2/4 … 第 2/2 次`, then green `1/2`, `2/2`.
- Saved pixels: `red, red, green, green`.

### Studio stop-after-current

- Selected all four, repeat count 2 → planned 8 tasks.
- Clicked **停止后续** during task 1. UI immediately showed `正在停止…` and progress suffix `当前完成后停止`.
- Exactly one prompt was submitted and completed; seven were never created.
- After stop: locked=false, stop disabled, progress ready, selected count still 4, repeat count still 2.
- Additional saved pixel from stopped run was red, confirming the first task finished normally.

## Browser compatibility notes

Obscura 0.2.6 was intentionally used as a constrained V8/headless target. Its DOM shim reports DOM-overlay buttons inert to raw pointer hit-testing, lacks `DragEvent`/`DataTransfer`, and did not deliver WebSocket execution events to the page. The integration harness therefore uses:

- DOM `click()` for overlay buttons;
- raw CDP `DOM.setFileInputFiles` with `--allow-file-access` for multi-file selection;
- synthetic `File` objects on cancelable drop events;
- ComfyUI `/history/{prompt_id}` timestamps when WebSocket events are unavailable.

Those are test-driver adaptations, not production UI overrides. The same production code was additionally exercised with real Chromium:

- native Playwright `setInputFiles` with eight real large photos;
- real pointer hover/leave timing over thumbnails;
- native HTML5 `dragTo` reordering;
- real WebSocket execution of 40 prompts across five ordering modes.

No extension page errors occurred in Chromium tests.

## v1.1.0 real-photo gallery verification

Four user-provided images were independently optimized into metadata-free public copies. The originals were not modified. One landscape photo carried a Display P3 profile and was color-managed to sRGB before JPEG encoding; the other copies were normalized to sRGB as well.

| Public example | Public JPEG dimensions | Size | Studio cached preview | Aspect check |
|---|---:|---:|---:|---|
| `example-01-still-life.jpg` | 832 × 1216 | 229 KB | 350 × 512 WebP | Portrait preserved, height capped at 512 |
| `example-02-daylight.jpg` | 1280 × 960 | 191 KB | 512 × 384 WebP | 4:3 landscape preserved, width capped at 512 |
| `example-03-evening.jpg` | 1280 × 960 | 237 KB | 512 × 384 WebP | 4:3 landscape preserved, width capped at 512 |
| `example-04-studio.jpg` | 690 × 1271 | 94 KB | 278 × 512 WebP | Portrait preserved, height capped at 512 |

Real Chromium evidence (`examples-docs-evidence.json` in the local QA workspace):

- Uploading the four public photos through the actual file input produced four `192×192` natural-width WebP thumbnails in every edition.
- Studio generated four distinct data-URL previews (about 12–39 KB for this gallery), with exact dimensions in the table above instead of forcing square crops.
- A real pointer dwell on tile 2 showed caption `2/4`, filename `example-02-daylight.jpg`, and a `512×384` WebP preview; leaving hid it.
- The Order workflow screenshot was taken from a real connected graph: two nodes, one link, manual order `01 → 04 → 02 → 03`, all four selected.
- Fresh canvas colors were observed in Chromium: Core `#325B78 / #182B38`, Select `#2C6B5A / #17322D`, Order `#5A4B8C / #28213F`, Studio `#946533 / #372718`. A dedicated unit test confirms existing non-empty custom colors remain unchanged.
- Public copies expose no EXIF, GPS, XMP, ICC payload, or original filename metadata.

## Performance measurements

Dataset: eight 6144×8192 JPEG photos (13.4–15.7MB each, ~50.3 megapixels each).

| Test | Before optimization | Final bounded thumbnails |
|---|---:|---:|
| Idle rAF over 1.4s with full-res thumbnails | 2 frames rendered | ~325–337 frames |
| Resize mean frame interval | 134.7–384.6ms | **8.5–10.3ms** |
| Resize P95 frame interval | 740.8–819ms | **9.3–13.8ms** |
| Resize max frame | ~879ms | **~10–47ms** |
| Frames >50ms per 100 resize steps | 40–67 | **0** |

Studio also generated both bounded `thumb` and `preview` WebPs from the same resized bitmap. Flat-color fixtures compress to ~4–6KB previews; the real-photo gallery compressed to ~12–39KB per preview while remaining bounded to 512px.

## Reproduce locally

The committed CI-safe checks are:

```bash
python -m py_compile __init__.py node.py
node --check web/image_queue_loader.js
node --test tests/test_frontend.mjs
python tests/test_package.py
```

Full browser/workflow integration requires a running ComfyUI instance with the extension installed plus a Playwright/Chromium or Obscura environment; those harnesses are maintained in the development workspace and summarized here.
