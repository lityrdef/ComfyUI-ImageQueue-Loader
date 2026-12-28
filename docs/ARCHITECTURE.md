# Architecture

Image Queue Loader is deliberately split into a very small ComfyUI backend and a self-contained browser scheduler.

## 1. Backend boundary — `node.py`

The backend does one thing: load exactly one selected file using ComfyUI's native `LoadImage().load_image(image)`.

```text
ComfyUI V3 Schema
  required: image : COMBO(input images)
  optional: run_token : STRING (internal, hidden by the frontend)
  outputs: IMAGE, MASK
```

Four `io.ComfyNode` classes share the same schema builder and helper functions:

| Public title | Python class | Stable node type ID |
|---|---|---|
| Image Queue Loader | `ImageQueueLoader` | `AdvancedMultiImageLoader` |
| Image Queue Loader · Select | `ImageQueueLoaderSelect` | `AdvancedMultiImageLoaderPlus` |
| Image Queue Loader · Order | `ImageQueueLoaderOrder` | `AdvancedMultiImageLoaderUltra` |
| Image Queue Loader · Studio | `ImageQueueLoaderStudio` | `AdvancedMultiImageLoaderMax` |

The old node type IDs are intentionally retained. They are the persisted API/workflow contract; changing them would break existing graphs for no user-visible gain. Public titles and Python classes use the professional names.

### Validation and fingerprints

- `validate_inputs` delegates to `LoadImage.VALIDATE_INPUTS(image)`.
- `fingerprint_inputs` hashes file contents with SHA-256 in 1MB chunks.
- If an internal `run_token` is non-empty, it is mixed into the fingerprint. Ordinary API calls leave it empty and keep native content-based caching.
- `run_token` is generated per queue submission by the frontend, making repeat rounds genuinely execute instead of reusing an identical previous prompt.

## 2. Frontend boundary — `web/image_queue_loader.js`

The module resolves `app`/`api` from ComfyUI's already bootstrapped `window.comfyAPI` singletons and registers as `ComfyUI.ImageQueueLoader`. It has no static runtime imports, bundler, framework, or npm dependency.

One implementation serves four modes:

| Mode key | Public title | Plus features | Ultra features | Studio features |
|---|---|---:|---:|---:|
| `base` | Image Queue Loader | — | — | — |
| `plus` | … · Select | ✓ | — | — |
| `ultra` | … · Order | ✓ | ✓ | — |
| `max` | … · Studio | ✓ | ✓ | ✓ |

Each mode receives a compact built-in guide line from `GUIDE_TEXT`.

### Persisted state

State lives in `node.properties.amiQueueV1`; native `image` / `run_token` widgets are hidden and retained only as the backend serialization carrier.

```jsonc
{
  "version": 1,
  "orderMode": "forward",      // forward | reverse | nameAsc | nameDesc | random
  "repeatCount": 1,            // Studio: integer 1..99
  "items": [
    {
      "name": "uploaded-server-name.jpg",
      "originalName": "client-file.jpg",
      "subfolder": "",
      "selected": true,
      "thumb": "data:image/webp;base64,...",    // optional 192px bounded cache
      "preview": "data:image/webp;base64,..."  // optional Studio ≤512px cache
    }
  ]
}
```

`normalizeState()` is the single defensive boundary:

- migrates old string-only arrays to objects;
- drops empty names and non-object junk;
- normalizes subfolders and selection defaults;
- accepts only bounded WebP/JPEG/PNG data URLs for thumbnail/preview caches;
- clamps repeat counts to integers `1..99`;
- falls back to `forward` for unknown execution modes.

The native hidden `image` carrier is synchronized to the first queue image when idle and to each scheduled image immediately before `graphToPrompt()`.

## 3. Serialized queue runner

`app.queuePrompt` is wrapped once during extension setup. If the active graph has no Image Queue Loader node, the original ComfyUI function runs unchanged. If it has a loader, the wrapper becomes the queue driver.

```text
serializedQueuePrompt(number, batchCount, …)
  ├─ reject re-entry while a managed batch is active
  ├─ enforce one loader node per workflow
  ├─ reject while asset upload is in progress
  ├─ normalize state
  ├─ Select+: keep only selected items
  ├─ Order+: apply execution strategy to the selected snapshot
  ├─ Studio: expand each item into repeatCount consecutive tasks
  ├─ create unique run token
  └─ executeBatch(run)
```

### Completion-gated submission

For task `i`:

1. Set the backend carrier and call `app.graphToPrompt()`.
2. Locate the loader entry in `prompt.output[node.id]`.
3. Force the exact `image` and unique `run_token` inputs.
4. Submit **one** prompt via the active `app.api.queuePrompt`, receiving its `prompt_id`.
5. Await a terminal state for that exact ID:
   - `execution_success` → next task;
   - `execution_error` / `execution_interrupted` → fail fast, do not submit tail;
   - WebSocket event not observed → poll `/history/{prompt_id}` as a fallback.
6. Update progress only after success.

This is not a "submit N prompts up front" design. The next prompt does not exist until the previous full workflow completes.

### Cooperative stop (Studio)

`run.cancelRequested` is checked at the top of every task iteration. Clicking **停止后续** flips the flag while the current prompt is in flight. When that prompt succeeds, the loop sees the flag and exits before creating the next prompt. No backend task is killed mid-workflow.

## 4. Asset pipeline

Full-resolution originals are never used as visible thumbnails.

```text
Uploaded File / fetched original Blob
        │ createImageBitmap(..., { resizeWidth: 768, resizeQuality: "high" })
        ▼
bounded decoded bitmap (aspect preserved)
        ├─ center crop 192×192 → WebP quality .78 → item.thumb
        └─ fit inside 512px     → WebP quality .80 → item.preview (Studio only)
```

- Encoding tries WebP → JPEG → PNG and accepts only bounded raster data URLs.
- Studio generates both assets from the same bounded bitmap.
- If neither canvas decoding nor data URLs are available, rendering falls back to the native ComfyUI `/view` image so the queue remains usable.
- Legacy saved items missing caches are hydrated **sequentially**, one bitmap at a time, preventing an N-image memory spike.
- A generation job is keyed by file path and deduplicated; removed nodes cancel further work.

### Why this matters

Eight 6144×8192 JPEGs are ~402 megapixels total. As RGB bitmaps that is ~1.15GB of decoded data. Resizing a DOM layout that forces browsers to re-rasterize those sources is dominated by image work, not JavaScript. Tiny WebP caches cut the node-resize P95 frame interval from ~740–819ms to ~9–14ms in testing.

## 5. Interaction model

### Selection (Select+)

- `selected` is a persisted boolean per item, default `true`.
- plain click → only that item; Ctrl/⌘ click → toggle; Shift click → inclusive range from anchor; Ctrl+Shift adds range.
- Ctrl/⌘+A → all selected; blank click → none selected.
- Delete / toolbar → remove selected only; clear-all button → empty queue.
- During upload/run, editing is locked.

### Ordering (Order+)

- Native HTML5 drag on tile; drop uses slot replacement (`remove(from)`, `insert(to, moved)`).
- Earlier/later movement swaps selected items with adjacent unselected items, preserving relative order.
- `orderItemsForRun` returns a copy, so execution strategy never mutates the manual list.
- Filename modes use `localeCompare("zh-CN", { numeric: true, sensitivity: "base" })`.
- Random uses Fisher–Yates.

### Preview (Studio)

- `pointerenter` starts a 2000ms timer; `pointerleave`, `pointercancel`, scroll, resize, refresh, or teardown cancels it.
- The popup is a fixed, non-interactive `<body>` overlay positioned beside the source tile and clamped to the viewport.
- Source is prioritized as `item.preview` → preview cache → thumb → `/view` fallback.

### Edition accents

`NODE_APPEARANCE` assigns each mode a dark title/body pair (Core slate blue, Select jade, Order iris, Studio copper). `applyEditionAppearance` fills only empty `color` / `bgcolor` fields, so colors explicitly chosen by a user and saved in a graph are left untouched. The accents are purely presentational and do not affect serialization, queue state, or backend execution.

## 6. Deliberate limits

- One loader node per workflow. Multiple independent queue drivers would make submission ordering ambiguous.
- Studio stop is cooperative after the current image; it is not a mid-sampling kill switch. ComfyUI's native interrupt controls remain available.
- Queue edits remain disabled during work to avoid submitting a torn snapshot.
- Workflow/preview caches are data URLs; many huge Studio queues increase saved workflow JSON size by roughly tens of KB per image, intentionally trading small persistent metadata for instant previews and smooth canvas interaction.
