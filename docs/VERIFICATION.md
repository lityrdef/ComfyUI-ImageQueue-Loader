# Verification report

**Date:** 2026-12-26
**Environment:** ComfyUI 0.50.0 · comfyui-frontend 1.62.3 · Windows portable · Python 3.13.12 · NVIDIA RTX 4070 Laptop GPU
**Browsers:** Obscura 0.2.6 headless via CDP + Playwright Core; Microsoft Edge/Chromium 159 headless for real pointer/input and network event behavior.

All test media was synthetic (red/green/blue/gold numbered fixtures plus locally available large photos for memory profiling). Tests ran against a real ComfyUI server and real output files; results below are summaries only.

## Automated suites

| Area | Harness | Checks | Result | Notable assertions |
|---|---|---:|---:|---|
| Backend | ComfyUI embedded Python | 7 groups | Pass | Four V3 schemas, stable IDs, public names, single required input, two outputs, validation, SHA-256 + token fingerprints, RGBA mask, RGB zero-mask, native tensor shapes |
| Dependency-free frontend | Node `node:test` | 11 | Pass | registration name, professional titles, guide text, state migration/validation, 5 ordering modes, natural filename sort, random permutation, gap logic |
| Core | Obscura E2E | 34 | Pass | upload order, drag append, × delete, serial 3-prompt completion gate, cache nodes = 0, pixel order red→blue→gold |
| Select | Obscura E2E | 28 | Pass | click/Ctrl/Shift/Ctrl+A, select all/none, bulk delete, selected-only run, clear all |
| Order | Obscura E2E | 22 | Pass | selected earlier/later, internal HTML5 drag, reverse execution, progress 1/4→4/4, pixel order gold→red→green→blue |
| Studio | Obscura E2E | 26 | Pass | 2s dwell timer, early-leave cancellation, popup caption/source, repeat bounds 1..99, distinct fresh repeat outputs, stop-after-current, restore state |
| Order | Chromium E2E | 15 | Pass | native pointer drag, forward/reverse/name A→Z/Z→A, 6 random runs with multiple distinct permutations, 40 prompts completed |
| Studio | Chromium E2E | 10 | Pass | real pointer early-leave, real 2s dwell, 512×512 WebP popup, non-interactive fixed placement, immediate removal on leave, no errors |
| Core asset path | Chromium E2E | pass | Pass | uploading eight 50.3MP JPEGs produced eight unique 192px WebP thumbs in ~1.9–2.2s |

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

## Performance measurements

Dataset: eight 6144×8192 JPEG photos (13.4–15.7MB each, ~50.3 megapixels each).

| Test | Before optimization | Final bounded thumbnails |
|---|---:|---:|
| Idle rAF over 1.4s with full-res thumbnails | 2 frames rendered | ~325–337 frames |
| Resize mean frame interval | 134.7–384.6ms | **8.5–10.3ms** |
| Resize P95 frame interval | 740.8–819ms | **9.3–13.8ms** |
| Resize max frame | ~879ms | **~10–47ms** |
| Frames >50ms per 100 resize steps | 40–67 | **0** |

Studio also generated both bounded `thumb` and `preview` WebPs from the same resized bitmap. In synthetic-Chromium upload tests each preview was ~4–6KB for flat-color fixtures; real-world photos are larger but bounded to 512px.

## Reproduce locally

The committed CI-safe checks are:

```bash
python -m py_compile __init__.py node.py
node --check web/image_queue_loader.js
node --test tests/test_frontend.mjs
python tests/test_package.py
```

Full browser/workflow integration requires a running ComfyUI instance with the extension installed plus a Playwright/Chromium or Obscura environment; those harnesses are maintained in the development workspace and summarized here.
