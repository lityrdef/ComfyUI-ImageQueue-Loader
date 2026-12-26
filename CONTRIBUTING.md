# Contributing

Thanks for helping improve Image Queue Loader.

## Design principles

1. **Native loader contract first.** Required input stays `image`; outputs stay `IMAGE` and `MASK`; decode through ComfyUI's native loader. Do not couple features to a model or sampler.
2. **Serial means completion-gated.** Never submit the next prompt before the previous prompt reaches terminal success.
3. **No runtime dependencies.** Backend uses ComfyUI's Python environment. Frontend is a plain ES module with no bundler or npm runtime packages.
4. **Keep node type IDs stable.** Public titles may evolve, but persisted `AdvancedMultiImageLoader*` IDs are compatibility contracts.
5. **Preserve state safety.** All persisted/legacy data goes through `normalizeState`; asset caches must remain bounded raster data URLs.
6. **Protect the canvas.** Originals are never rendered as visible thumbnails. Keep WebP thumb caches small and previews bounded.
7. **Keep guidance visible.** Each edition should explain itself in one concise line inside the node.

## Development checks

```bash
python -m py_compile __init__.py node.py
node --check web/image_queue_loader.js
node --test tests/test_frontend.mjs
python tests/test_package.py
```

On Windows, `py -3` or ComfyUI's embedded interpreter may replace `python`.

## Pull requests

- Keep changes focused; explain user-facing behavior and compatibility impact.
- Add or update pure helper tests when changing state normalization, ordering, or validation.
- If UI behavior changes, include a synthetic-media screenshot (never user photos or local paths).
- If execution sequencing changes, verify terminal event ordering against `/history/{prompt_id}` and include prompt IDs/timestamps in the PR notes.
- Do not commit credentials, cookies, local `tests/artifacts`, virtual environments, or machine-specific paths.

## Reporting bugs

Include:

- ComfyUI and frontend versions;
- which edition and action (select, order, run, repeat, stop, hover);
- expected vs observed behavior;
- browser console errors and relevant `/history/{prompt_id}` status;
- synthetic reproduction images when possible.

Security issues: avoid attaching workflow metadata that contains private paths or user images.
