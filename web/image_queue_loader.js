// Resolve the already-bootstrapped singletons directly. This keeps the extension
// self-contained and avoids loading the internal scripts/*.js shim modules.
const app = window.comfyAPI?.app?.app ?? window.app;
const api = app?.api ?? window.comfyAPI?.api?.api;

const NODE_TYPE = "AdvancedMultiImageLoader";
const PLUS_NODE_TYPE = "AdvancedMultiImageLoaderPlus";
const ULTRA_NODE_TYPE = "AdvancedMultiImageLoaderUltra";
const MAX_NODE_TYPE = "AdvancedMultiImageLoaderMax";
const PROP_KEY = "amiQueueV1";
const STYLE_ID = "ami-multi-image-loader-style";
const DISPLAY_NAMES = Object.freeze({
    base: "Image Queue Loader",
    select: "Image Queue Loader · Select",
    order: "Image Queue Loader · Order",
    studio: "Image Queue Loader · Studio",
});
const GUIDE_TEXT = Object.freeze({
    base: "选择或拖入图片 → 连接 IMAGE → 运行；每张完成整条工作流后再继续下一张。",
    plus: "单击选择 · Ctrl 点选 · Shift 连选 · Ctrl+A 全选；运行只处理选中的图片。",
    ultra: "拖动缩略图排序 · 选择执行顺序；仅运行选中项，并在工具栏显示实时进度。",
    max: "悬停缩略图 2 秒高清预览 · 每张可重复 1–99 次 · 停止后续会在当前工作流完成后生效。",
});
// Quiet, dark canvas accents make the four editions recognizable at a glance.
// Only unset colors receive a default; user-customized node colors are kept.
const NODE_APPEARANCE = Object.freeze({
    base: Object.freeze({ title: "#325B78", body: "#182B38" }),
    plus: Object.freeze({ title: "#2C6B5A", body: "#17322D" }),
    ultra: Object.freeze({ title: "#5A4B8C", body: "#28213F" }),
    max: Object.freeze({ title: "#946533", body: "#372718" }),
});
const IMAGE_EXT = /\.(avif|bmp|gif|jpe?g|png|tiff?|webp)$/i;
const THUMB_SIDE = 192;
const PREVIEW_MAX_SIDE = 512;
const HOVER_PREVIEW_DELAY_MS = 2000;
const MAX_THUMB_CHARS = 512 * 1024;
const MAX_PREVIEW_CHARS = 2 * 1024 * 1024;
const THUMB_DATA_RE = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;
const ORDER_MODES = Object.freeze({
    forward: "列表正序",
    reverse: "列表逆序",
    nameAsc: "文件名 A→Z",
    nameDesc: "文件名 Z→A",
    random: "随机顺序",
});

let activeRun = null;
let hooksInstalled = false;
let previousQueuePrompt = null;
const terminalRecords = new Map();
const terminalWaiters = new Map();
const thumbnailCache = new Map();
const previewCache = new Map();
const failedThumbnails = new Set();
const failedPreviews = new Set();

function isValidThumbnail(value) {
    return typeof value === "string"
        && value.length <= MAX_THUMB_CHARS
        && THUMB_DATA_RE.test(value);
}

function isValidPreview(value) {
    return typeof value === "string"
        && value.length <= MAX_PREVIEW_CHARS
        && THUMB_DATA_RE.test(value);
}

function normalizeState(raw) {
    let source = raw;
    if (typeof raw === "string") {
        try {
            source = JSON.parse(raw);
        } catch {
            source = null;
        }
    }
    const items = [];
    if (source && typeof source === "object" && Array.isArray(source.items)) {
        for (const row of source.items) {
            if (!row) continue;
            const name = String(typeof row === "string" ? row : row.name ?? "").trim();
            if (!name) continue;
            const subfolder = String(row.subfolder ?? "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
            const originalName = typeof row.originalName === "string" && row.originalName
                ? row.originalName
                : name;
            const path = subfolder ? `${subfolder}/${name}` : name;
            const thumb = isValidThumbnail(row.thumb)
                ? row.thumb
                : thumbnailCache.get(path) || "";
            const preview = isValidPreview(row.preview)
                ? row.preview
                : previewCache.get(path) || "";
            const item = {
                name,
                subfolder,
                originalName,
                selected: row && typeof row === "object" ? row.selected !== false : true,
            };
            if (thumb) item.thumb = thumb;
            if (preview) item.preview = preview;
            items.push(item);
        }
    }
    const orderMode = source && typeof source === "object" && Object.hasOwn(ORDER_MODES, source.orderMode)
        ? source.orderMode
        : "forward";
    const rawRepeat = source && typeof source === "object" ? Number(source.repeatCount) : 1;
    const repeatCount = Number.isInteger(rawRepeat) ? Math.min(99, Math.max(1, rawRepeat)) : 1;
    return { version: 1, items, orderMode, repeatCount };
}

function itemPath(item) {
    return item.subfolder ? `${item.subfolder}/${item.name}` : item.name;
}

function thumbnailRoute(item) {
    const params = new URLSearchParams();
    params.set("filename", item.name);
    params.set("type", "input");
    if (item.subfolder) params.set("subfolder", item.subfolder);
    return `/view?${params.toString()}`;
}

function thumbnailURL(item) {
    const route = thumbnailRoute(item);
    try {
        return api.apiURL(route);
    } catch {
        return route;
    }
}

async function createImageAssetsFromSource(source, wantPreview = false) {
    let bitmap = null;
    let image = null;
    let objectUrl = null;
    const empty = { thumb: "", preview: "" };
    try {
        if (typeof createImageBitmap === "function") {
            try {
                // Ask Chromium to downscale during decoding. A width preserves
                // the original aspect ratio; 4x leaves enough pixels for a
                // sharp center-cropped square at device pixel ratio 2.
                bitmap = await createImageBitmap(source, {
                    resizeWidth: THUMB_SIDE * 4,
                    resizeQuality: "high",
                });
            } catch {
                bitmap = null;
            }
        }
        if (!bitmap) {
            if (typeof Image !== "function" || typeof URL?.createObjectURL !== "function") return empty;
            objectUrl = URL.createObjectURL(source);
            image = new Image();
            image.decoding = "async";
            await new Promise((resolve, reject) => {
                image.onload = resolve;
                image.onerror = () => reject(new Error("图片缩略图解码失败"));
                image.src = objectUrl;
            });
            bitmap = image;
        }

        const sourceWidth = Number(bitmap.width || bitmap.naturalWidth || 0);
        const sourceHeight = Number(bitmap.height || bitmap.naturalHeight || 0);
        if (!sourceWidth || !sourceHeight) return empty;
        const canvas = document.createElement("canvas");
        canvas.width = THUMB_SIDE;
        canvas.height = THUMB_SIDE;
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) return empty;
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.fillStyle = "#12141a";
        context.fillRect(0, 0, THUMB_SIDE, THUMB_SIDE);
        const cropSide = Math.min(sourceWidth, sourceHeight);
        context.drawImage(
            bitmap,
            (sourceWidth - cropSide) / 2,
            (sourceHeight - cropSide) / 2,
            cropSide,
            cropSide,
            0,
            0,
            THUMB_SIDE,
            THUMB_SIDE,
        );

        let thumb = "";
        for (const [mime, quality] of [["image/webp", 0.78], ["image/jpeg", 0.82], ["image/png", undefined]]) {
            try {
                thumb = quality === undefined ? canvas.toDataURL(mime) : canvas.toDataURL(mime, quality);
            } catch {
                thumb = "";
            }
            if (isValidThumbnail(thumb)) break;
        }
        if (!isValidThumbnail(thumb)) thumb = "";

        let preview = "";
        if (wantPreview) {
            const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(sourceWidth, sourceHeight));
            const previewWidth = Math.max(1, Math.round(sourceWidth * scale));
            const previewHeight = Math.max(1, Math.round(sourceHeight * scale));
            const previewCanvas = document.createElement("canvas");
            previewCanvas.width = previewWidth;
            previewCanvas.height = previewHeight;
            const previewContext = previewCanvas.getContext("2d", { alpha: false });
            if (previewContext) {
                previewContext.imageSmoothingEnabled = true;
                previewContext.imageSmoothingQuality = "high";
                previewContext.fillStyle = "#12141a";
                previewContext.fillRect(0, 0, previewWidth, previewHeight);
                previewContext.drawImage(bitmap, 0, 0, sourceWidth, sourceHeight, 0, 0, previewWidth, previewHeight);
                for (const [mime, quality] of [["image/webp", 0.8], ["image/jpeg", 0.84], ["image/png", undefined]]) {
                    try {
                        preview = quality === undefined ? previewCanvas.toDataURL(mime) : previewCanvas.toDataURL(mime, quality);
                    } catch {
                        preview = "";
                    }
                    if (isValidPreview(preview)) break;
                }
                if (!isValidPreview(preview)) preview = "";
            }
        }
        return { thumb, preview };
    } catch (error) {
        console.warn("[Image Queue Loader] preview asset generation failed", error);
        return empty;
    } finally {
        try {
            bitmap?.close?.();
        } catch {
            // HTMLImageElement and older bitmap shims do not implement close().
        }
        if (image) {
            image.onload = null;
            image.onerror = null;
        }
        if (objectUrl) {
            try {
                URL.revokeObjectURL(objectUrl);
            } catch {
                // Already released.
            }
        }
    }
}

function messageOf(error) {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
}

function notify(severity, summary, detail, life = 5000) {
    const toast = app.extensionManager?.toast;
    if (toast && typeof toast.add === "function") {
        try {
            toast.add({ severity, summary, detail: detail || "", life });
            return;
        } catch (error) {
            console.warn("[Image Queue Loader] toast failed", error);
        }
    }
    const line = `[Image Queue Loader] ${summary}: ${detail || ""}`;
    if (severity === "error") console.error(line);
    else console.info(line);
}

function getLoaderNodes() {
    const graph = app.graph;
    const nodes = graph?._nodes || graph?.nodes || [];
    return Array.from(nodes).filter((node) => node && (
        node.type === NODE_TYPE || node.comfyClass === NODE_TYPE
        || node.type === PLUS_NODE_TYPE || node.comfyClass === PLUS_NODE_TYPE
        || node.type === ULTRA_NODE_TYPE || node.comfyClass === ULTRA_NODE_TYPE
        || node.type === MAX_NODE_TYPE || node.comfyClass === MAX_NODE_TYPE
    ));
}

function isPlusNode(node) {
    return node?.type === PLUS_NODE_TYPE || node?.comfyClass === PLUS_NODE_TYPE;
}

function isUltraNode(node) {
    return node?.type === ULTRA_NODE_TYPE || node?.comfyClass === ULTRA_NODE_TYPE;
}

function isMaxNode(node) {
    return node?.type === MAX_NODE_TYPE || node?.comfyClass === MAX_NODE_TYPE;
}

function displayNameFor(node) {
    if (isMaxNode(node)) return DISPLAY_NAMES.studio;
    if (isUltraNode(node)) return DISPLAY_NAMES.order;
    if (isPlusNode(node)) return DISPLAY_NAMES.select;
    return DISPLAY_NAMES.base;
}

function applyEditionAppearance(node, mode) {
    const theme = NODE_APPEARANCE[mode];
    if (!node || !theme) return false;
    let changed = false;
    if (!node.color) {
        node.color = theme.title;
        changed = true;
    }
    if (!node.bgcolor) {
        node.bgcolor = theme.body;
        changed = true;
    }
    return changed;
}

function orderItemsForRun(items, orderMode) {
    const ordered = items.slice();
    if (orderMode === "reverse") {
        ordered.reverse();
    } else if (orderMode === "nameAsc" || orderMode === "nameDesc") {
        const direction = orderMode === "nameAsc" ? 1 : -1;
        ordered.sort((a, b) => direction * String(a.originalName || a.name).localeCompare(
            String(b.originalName || b.name),
            "zh-CN",
            { numeric: true, sensitivity: "base" },
        ));
    } else if (orderMode === "random") {
        for (let i = ordered.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
        }
    }
    return ordered;
}

function hasReorderGap(items, direction) {
    if (direction < 0) {
        return items.some((item, index) => item.selected !== false && index > 0 && items[index - 1].selected === false);
    }
    return items.some((item, index) => item.selected !== false && index < items.length - 1 && items[index + 1].selected === false);
}

function getCarrier(node) {
    return (node.widgets || []).find((widget) => widget.name === "image");
}

function setCarrier(node, value) {
    const widget = getCarrier(node);
    if (!widget) return;
    widget.value = value;
}

function ensureCarrierOption(node, name) {
    const values = getCarrier(node)?.options?.values;
    if (Array.isArray(values) && !values.includes(name)) values.push(name);
}

function settleTerminal(promptId, record) {
    if (!promptId) return;
    if (!terminalRecords.has(promptId)) {
        terminalRecords.set(promptId, record);
        if (terminalRecords.size > 128) {
            const oldest = terminalRecords.keys().next().value;
            terminalRecords.delete(oldest);
        }
    }
    const waiters = terminalWaiters.get(promptId);
    if (!waiters) return;
    terminalWaiters.delete(promptId);
    for (const waiter of waiters) waiter.resolve(record);
}

function waitForTerminal(promptId) {
    const known = terminalRecords.get(promptId);
    if (known) {
        terminalRecords.delete(promptId);
        return Promise.resolve(known);
    }

    return new Promise((resolve) => {
        let polling = false;
        let timer = null;
        const finish = (record) => {
            if (timer !== null) {
                clearInterval(timer);
                timer = null;
            }
            resolve(record);
        };
        const waiters = terminalWaiters.get(promptId) || new Set();
        waiters.add({ resolve: finish });
        terminalWaiters.set(promptId, waiters);

        // WebSocket execution events are the primary signal. History polling is
        // only a fallback for a dropped socket or an event emitted before the
        // submit response was parsed.
        timer = setInterval(async () => {
            if (polling) return;
            polling = true;
            try {
                const response = await api.fetchApi(`/history/${encodeURIComponent(promptId)}`);
                if (response.ok) {
                    const history = await response.json();
                    const entry = history?.[promptId];
                    if (entry) {
                        const status = entry.status;
                        const succeeded = status
                            ? status.status_str === "success" && status.completed !== false
                            : true;
                        settleTerminal(promptId, {
                            status: succeeded ? "success" : "error",
                            detail: status || entry,
                            via: "history",
                        });
                    }
                }
            } catch {
                // The next interval retries while the prompt is still active.
            } finally {
                polling = false;
            }
        }, 1200);
    });
}

function describeExecutionError(record) {
    const detail = record.detail || {};
    if (typeof detail.exception_message === "string" && detail.exception_message) {
        return detail.exception_message;
    }
    const messages = detail.messages;
    if (Array.isArray(messages)) {
        for (let index = messages.length - 1; index >= 0; index -= 1) {
            const message = messages[index]?.[1];
            if (typeof message?.exception_message === "string" && message.exception_message) {
                return message.exception_message;
            }
        }
    }
    return record.status === "interrupted" ? "工作流执行被中断。" : "工作流执行失败。";
}

async function submitOne(node, item, number, index, total, runToken = "") {
    setCarrier(node, itemPath(item));
    let prompt;
    try {
        prompt = await app.graphToPrompt();
    } catch (error) {
        throw new Error(`生成工作流失败：${messageOf(error)}`);
    }

    const output = prompt?.output;
    if (!output || typeof output !== "object") {
        throw new Error("当前工作流没有可执行的节点。");
    }
    const target = output[String(node.id)];
    const expectedClass = isMaxNode(node) ? MAX_NODE_TYPE
        : (isUltraNode(node) ? ULTRA_NODE_TYPE : (isPlusNode(node) ? PLUS_NODE_TYPE : NODE_TYPE));
    if (!target || target.class_type !== expectedClass) {
        throw new Error("当前工作流中找不到 Image Queue Loader 节点。");
    }
    target.inputs = target.inputs || {};
    target.inputs.image = itemPath(item);
    target.inputs.run_token = runToken;

    let response;
    try {
        response = await api.queuePrompt(number, prompt);
    } catch (error) {
        throw new Error(`提交第 ${index + 1}/${total} 张图片失败：${messageOf(error)}`);
    }
    if (!response?.prompt_id) {
        throw new Error(`提交第 ${index + 1}/${total} 张图片后未返回任务编号。`);
    }

    const record = await waitForTerminal(response.prompt_id);
    terminalRecords.delete(response.prompt_id);
    if (record.status !== "success") {
        const error = new Error(describeExecutionError(record));
        error.promptId = response.prompt_id;
        error.status = record.status;
        throw error;
    }
    return response.prompt_id;
}

async function executeBatch(run, number) {
    const node = run.node;
    const items = run.items;
    let completed = 0;
    try {
        for (let index = 0; index < items.length; index += 1) {
            if (run.cancelRequested) break;
            if (!getLoaderNodes().includes(node)) {
                throw new Error("Image Queue Loader 节点已从当前工作流移除。");
            }
            const item = items[index];
            const progressEntry = { current: index + 1, total: items.length, label: item.originalName };
            if (item.repeatTotal > 1) {
                progressEntry.repeatIndex = item.repeatIndex;
                progressEntry.repeatTotal = item.repeatTotal;
            }
            node._amiUI?.setProgress?.(progressEntry);
            const promptId = await submitOne(node, item, number, index, items.length, run.token ? `${run.token}:${index}` : "");
            completed = index + 1;
            const repeatLabel = item.repeatTotal > 1 ? ` · 第 ${item.repeatIndex}/${item.repeatTotal} 次` : "";
            console.info(
                `[Image Queue Loader] 完成 ${completed}/${items.length}: ${item.originalName}${repeatLabel} (${promptId})`,
            );
        }
        const title = displayNameFor(node);
        if (completed < items.length) {
            notify("info", title, `已停止：完成 ${completed}/${items.length} 个任务，剩余 ${items.length - completed} 个未提交。`, 5200);
            return true;
        }
        const modeName = run.ultra && run.orderMode !== "forward" ? ORDER_MODES[run.orderMode] : "";
        const prefix = modeName ? `已按「${modeName}」` : "已按顺序";
        const repeatSummary = run.max && run.repeats > 1 ? `（每张重复 ${run.repeats} 次）` : "";
        notify("success", title, `${prefix}完成 ${items.length} 个图片任务${repeatSummary}。`, 3500);
        return true;
    } catch (error) {
        console.error("[Image Queue Loader]", error);
        notify("error", displayNameFor(node), messageOf(error), 7000);
        return false;
    } finally {
        activeRun = null;
        setCarrier(node, itemPath(items[0]));
        node._amiUI?.setProgress?.(null);
        node._amiUI?.refresh();
    }
}

async function serializedQueuePrompt(...args) {
    if (activeRun) {
        notify("info", "Image Queue Loader", "图片队列正在执行，请等待当前队列结束。", 3000);
        return false;
    }

    const nodes = getLoaderNodes();
    if (nodes.length === 0) return previousQueuePrompt.apply(this, args);
    if (nodes.length > 1) {
        notify("error", "Image Queue Loader", "每个工作流仅支持一个 Image Queue Loader 节点（Core / Select / Order / Studio 合计一个）。", 6000);
        return false;
    }

    const node = nodes[0];
    if (node._amiUI?.isUploading?.()) {
        notify("info", displayNameFor(node), "图片仍在上传，请等待上传完成后再运行。", 3200);
        return false;
    }
    const state = normalizeState(node.properties?.[PROP_KEY]);
    if (state.items.length === 0) {
        notify("warn", displayNameFor(node), "请先点击“选择图片”，或将多张图片拖入节点。", 4200);
        return false;
    }

    const max = isMaxNode(node);
    const ultra = isUltraNode(node) || max;
    const plus = isPlusNode(node) || ultra;
    const selectedItems = state.items
        .filter((item) => !plus || item.selected !== false)
        .map((item) => ({ ...item }));
    const orderMode = ultra ? state.orderMode : "forward";
    let items = ultra ? orderItemsForRun(selectedItems, orderMode) : selectedItems;
    if (items.length === 0) {
        const title = displayNameFor(node);
        notify("warn", title, "请先选择至少一张要运行的图片：点击缩略图、按住 Ctrl 点选，或点击“全选”。", 4800);
        return false;
    }
    const repeats = max ? state.repeatCount : 1;
    if (max && repeats > 1) {
        const expanded = [];
        for (const item of items) {
            for (let repeatIndex = 1; repeatIndex <= repeats; repeatIndex += 1) {
                expanded.push({ ...item, repeatIndex, repeatTotal: repeats });
            }
        }
        items = expanded;
    }

    const run = {
        node,
        items,
        ultra,
        orderMode,
        max,
        repeats,
        cancelRequested: false,
        token: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    };
    activeRun = run;
    setCarrier(node, itemPath(run.items[0]));
    node._amiUI?.refresh();
    const number = typeof args[0] === "number" ? args[0] : 0;
    return executeBatch(run, number);
}

function installQueueHook() {
    if (hooksInstalled) return;
    hooksInstalled = true;
    previousQueuePrompt = app.queuePrompt;
    app.queuePrompt = serializedQueuePrompt;

    api.addEventListener("execution_success", (event) => {
        const promptId = event.detail?.prompt_id;
        if (promptId) settleTerminal(promptId, { status: "success", detail: event.detail, via: "event" });
    });
    api.addEventListener("execution_error", (event) => {
        const promptId = event.detail?.prompt_id;
        if (promptId) settleTerminal(promptId, { status: "error", detail: event.detail, via: "event" });
    });
    api.addEventListener("execution_interrupted", (event) => {
        const promptId = event.detail?.prompt_id;
        if (promptId) settleTerminal(promptId, { status: "interrupted", detail: event.detail, via: "event" });
    });
}

function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
    .ami-root {
        --ami-accent: var(--p-primary-color, #4f8cff);
        box-sizing: border-box;
        width: 100%;
        color: var(--input-text, var(--fg-color, #e7e8ec));
        font: 12px/1.35 system-ui, "Segoe UI", sans-serif;
        user-select: none;
    }
    .ami-root *, .ami-root *::before, .ami-root *::after { box-sizing: border-box; }
    .ami-drop {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-height: 142px;
        padding: 9px;
        border: 1px dashed rgba(148, 163, 184, .42);
        border-radius: 10px;
        background: rgba(20, 22, 28, .38);
        transition: border-color .14s ease, background .14s ease, box-shadow .14s ease;
    }
    .ami-drop.ami-over {
        border-color: var(--ami-accent);
        background: rgba(79, 140, 255, .13);
        box-shadow: inset 0 0 0 1px rgba(79, 140, 255, .28);
    }
    .ami-head {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        min-height: 24px;
    }
    .ami-pick {
        display: inline-flex;
        flex: 0 0 auto;
        align-items: center;
        justify-content: center;
        min-height: 24px;
        padding: 3px 10px;
        border: 1px solid rgba(255, 255, 255, .16);
        border-radius: 6px;
        background: var(--comfy-input-bg, #2c303a);
        color: var(--input-text, var(--fg-color, #e7e8ec));
        font: 600 12px/1.2 system-ui, "Segoe UI", sans-serif;
        white-space: nowrap;
        cursor: pointer;
        transition: background .12s ease, border-color .12s ease, opacity .12s ease;
    }
    .ami-pick:hover:not(:disabled) {
        background: var(--comfy-input-bg, #373c49);
        border-color: var(--ami-accent);
    }
    .ami-pick:focus-visible, .ami-remove:focus-visible {
        outline: 2px solid var(--ami-accent);
        outline-offset: 1px;
    }
    .ami-root.ami-plus .ami-head { gap: 6px; }
    .ami-root.ami-plus .ami-pick { padding-left: 8px; padding-right: 8px; }
    .ami-ultra-bar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        min-height: 26px;
    }
    .ami-order-label {
        color: var(--descrip-text, #aeb4c0);
        font-size: 11px;
        white-space: nowrap;
    }
    .ami-order-select {
        height: 24px;
        min-width: 118px;
        max-width: 154px;
        padding: 0 6px;
        border: 1px solid rgba(255, 255, 255, .16);
        border-radius: 6px;
        background: var(--comfy-input-bg, #2c303a);
        color: var(--input-text, var(--fg-color, #e7e8ec));
        font: 500 11px/1.2 system-ui, "Segoe UI", sans-serif;
        outline: none;
        cursor: pointer;
    }
    .ami-order-select:focus-visible { outline: 2px solid var(--ami-accent); outline-offset: 1px; }
    .ami-order-select:disabled { cursor: default; opacity: .52; }
    .ami-progress {
        flex: 1 1 90px;
        min-width: 70px;
        margin-left: auto;
        overflow: hidden;
        color: var(--descrip-text, #aeb4c0);
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        text-align: right;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .ami-progress.is-running { color: var(--ami-accent); }
    .ami-pick.ami-danger:hover:not(:disabled) {
        background: rgba(216, 72, 72, .18);
        border-color: #e06060;
    }
    .ami-pick:disabled, .ami-remove:disabled { cursor: default; opacity: .52; }
    .ami-count {
        margin-left: auto;
        color: var(--descrip-text, #aeb4c0);
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
    }
    .ami-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(62px, 1fr));
        grid-auto-rows: max-content;
        align-content: start;
        gap: 7px;
        min-height: 90px;
        max-height: 168px;
        overflow-y: auto;
        scrollbar-width: thin;
    }
    .ami-empty {
        grid-column: 1 / -1;
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 88px;
        padding: 8px;
        color: var(--descrip-text, #9ca3af);
        font-size: 11px;
        line-height: 1.65;
        text-align: center;
    }
    .ami-thumb {
        position: relative;
        min-width: 0;
        aspect-ratio: 1 / 1;
        overflow: hidden;
        border: 1px solid rgba(255, 255, 255, .12);
        border-radius: 7px;
        background: #12141a;
        contain: layout paint style;
    }
    .ami-thumb img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
        pointer-events: none;
    }
    .ami-thumb-pending {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
        color: rgba(174, 180, 192, .55);
        font: 600 18px/1 system-ui, sans-serif;
        letter-spacing: 2px;
        background: #161920;
    }
    .ami-thumb-pending::after { content: "···"; }
    .ami-remove {
        position: absolute;
        top: 3px;
        right: 3px;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 19px;
        height: 19px;
        padding: 0;
        border: 1px solid rgba(255, 255, 255, .28);
        border-radius: 50%;
        background: rgba(12, 14, 19, .82);
        color: #fff;
        font: 400 15px/1 system-ui, sans-serif;
        cursor: pointer;
        box-shadow: 0 1px 3px rgba(0, 0, 0, .45);
        transition: background .12s ease, transform .12s ease;
    }
    .ami-remove:hover:not(:disabled) { background: #d84848; transform: scale(1.06); }
    .ami-root.ami-plus .ami-thumb { cursor: pointer; }
    .ami-root.ami-plus .ami-thumb:hover { border-color: rgba(255, 255, 255, .38); }
    .ami-root.ami-ultra .ami-thumb { cursor: grab; }
    .ami-root.ami-ultra .ami-thumb.is-dragging { opacity: .38; }
    .ami-root.ami-ultra .ami-thumb.is-drop-target {
        outline: 2px dashed var(--ami-accent);
        outline-offset: -3px;
    }
    .ami-root.ami-plus .ami-thumb:focus-visible {
        outline: 2px solid var(--ami-accent);
        outline-offset: 1px;
    }
    .ami-root.ami-plus .ami-thumb.is-selected {
        border-color: var(--ami-accent);
        box-shadow: inset 0 0 0 2px var(--ami-accent), inset 0 0 0 3px rgba(255, 255, 255, .3);
    }
    .ami-max-bar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        min-height: 26px;
    }
    .ami-repeat-input {
        width: 52px;
        height: 24px;
        padding: 0 4px;
        border: 1px solid rgba(255, 255, 255, .16);
        border-radius: 6px;
        background: var(--comfy-input-bg, #2c303a);
        color: var(--input-text, var(--fg-color, #e7e8ec));
        font: 600 11px/1.2 system-ui, "Segoe UI", sans-serif;
        font-variant-numeric: tabular-nums;
        text-align: center;
        outline: none;
        color-scheme: dark;
    }
    .ami-repeat-input:focus-visible { outline: 2px solid var(--ami-accent); outline-offset: 1px; }
    .ami-repeat-input:disabled { cursor: default; opacity: .52; }
    .ami-max-unit, .ami-hover-hint {
        color: var(--descrip-text, #aeb4c0);
        font-size: 11px;
        white-space: nowrap;
    }
    .ami-hover-hint { margin-left: auto; }
    .ami-hover-preview {
        position: fixed;
        z-index: 100000;
        display: flex;
        flex-direction: column;
        gap: 7px;
        max-width: calc(100vw - 24px);
        max-height: calc(100vh - 24px);
        padding: 8px;
        border: 1px solid rgba(255, 255, 255, .2);
        border-radius: 12px;
        background: rgba(15, 17, 23, .97);
        color: #e7e8ec;
        font: 12px/1.3 system-ui, "Segoe UI", sans-serif;
        box-shadow: 0 18px 52px rgba(0, 0, 0, .58);
        pointer-events: none;
        opacity: 0;
        transform: translateY(4px);
        animation: ami-preview-in .16s ease forwards;
    }
    @keyframes ami-preview-in {
        to { opacity: 1; transform: translateY(0); }
    }
    .ami-hover-preview img {
        display: block;
        width: auto;
        height: auto;
        max-width: min(520px, calc(100vw - 42px));
        max-height: min(520px, calc(100vh - 82px));
        object-fit: contain;
        border-radius: 8px;
        background: #0b0d12;
    }
    .ami-hover-preview-caption {
        display: flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
        padding: 0 1px 1px;
        color: #cbd2de;
        font-size: 11px;
    }
    .ami-hover-preview-index {
        flex: 0 0 auto;
        padding: 1px 7px;
        border-radius: 999px;
        background: rgba(79, 140, 255, .22);
        color: #9bbcff;
        font-variant-numeric: tabular-nums;
    }
    .ami-hover-preview-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .ami-selected-mark {
        position: absolute;
        top: 3px;
        left: 3px;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 19px;
        height: 19px;
        border-radius: 50%;
        background: var(--ami-accent);
        color: #fff;
        font: 700 12px/1 system-ui, sans-serif;
        box-shadow: 0 1px 3px rgba(0, 0, 0, .45);
        pointer-events: none;
    }
    .ami-root.ami-busy .ami-grid { opacity: .72; }
    .ami-root.ami-running .ami-drop { border-color: rgba(79, 140, 255, .62); }
    .ami-guide {
        display: flex;
        align-items: flex-start;
        gap: 6px;
        padding: 5px 2px 0;
        border-top: 1px solid rgba(148, 163, 184, .12);
        color: var(--descrip-text, #9ca3af);
        font-size: 11px;
        line-height: 1.5;
        user-select: text;
    }
    .ami-guide-icon {
        flex: 0 0 auto;
        width: 15px;
        height: 15px;
        margin-top: 1px;
        border: 1px solid rgba(121, 160, 255, .6);
        border-radius: 50%;
        color: #9bbcff;
        font: italic 700 10px/13px Georgia, "Times New Roman", serif;
        text-align: center;
    }
    .ami-guide-text { min-width: 0; }
    `;
    document.head.appendChild(style);
}

function isImageFile(file) {
    return Boolean(file) && ((file.type || "").startsWith("image/") || IMAGE_EXT.test(file.name || ""));
}

async function uploadOne(file) {
    const form = new FormData();
    form.append("image", file, file.name || "image.png");
    form.append("type", "input");
    const response = await api.fetchApi("/upload/image", { method: "POST", body: form });
    if (!response.ok) {
        let body = "";
        try {
            body = await response.text();
        } catch {
            // The status alone is enough for the message.
        }
        throw new Error(`上传失败 (${response.status})${body ? `: ${body.slice(0, 180)}` : ""}`);
    }
    const data = await response.json();
    if (!data?.name) throw new Error("上传接口未返回文件名。");
    return {
        name: String(data.name),
        subfolder: String(data.subfolder || ""),
        originalName: file.name || String(data.name),
    };
}

function setupNode(node, mode = "base") {
    const maxMode = mode === "max";
    const plusMode = mode === "plus" || mode === "ultra" || maxMode;
    const ultraMode = mode === "ultra" || maxMode;
    applyEditionAppearance(node, mode);
    ensureStyle();
    node.properties = node.properties || {};
    if (!node.properties[PROP_KEY]) node.properties[PROP_KEY] = { version: 1, items: [] };

    // Keep the backend input as a serialized carrier, but do not draw any of
    // ComfyUI's automatic combo/upload/preview widgets. The only visible
    // controls are the picker and each thumbnail's remove button.
    for (const nativeWidget of [...(node.widgets || [])]) {
        nativeWidget.hidden = true;
        nativeWidget.options = nativeWidget.options || {};
        nativeWidget.options.hidden = true;
        nativeWidget.type = "hidden";
        nativeWidget.computeSize = () => [0, -4];
        nativeWidget.draw = () => {};
    }

    const root = document.createElement("div");
    root.className = `ami-root${plusMode ? " ami-plus" : ""}${ultraMode ? " ami-ultra" : ""}${maxMode ? " ami-max" : ""}`;
    root.dataset.amiNode = String(node.id);
    root.dataset.amiPlus = plusMode ? "true" : "false";
    root.dataset.amiUltra = ultraMode ? "true" : "false";
    root.dataset.amiMax = maxMode ? "true" : "false";
    const orderOptions = Object.entries(ORDER_MODES)
        .map(([value, label]) => `<option value="${value}">${label}</option>`)
        .join("");
    const guideText = GUIDE_TEXT[mode] || GUIDE_TEXT.base;
    root.innerHTML = `
        <div class="ami-drop">
            <div class="ami-head">
                <button type="button" class="ami-pick" aria-label="选择图片">＋ 选择图片</button>
                ${plusMode ? `
                <button type="button" class="ami-pick ami-plus-select-all" title="全选 (Ctrl+A)">全选</button>
                <button type="button" class="ami-pick ami-danger ami-plus-delete" title="删除当前选中的图片">删除选中</button>
                <button type="button" class="ami-pick ami-danger ami-plus-clear" title="一次清除节点中的全部图片">清空全部</button>
                ` : ""}
                <span class="ami-count" aria-live="polite">0 张</span>
            </div>
            ${ultraMode ? `
            <div class="ami-ultra-bar">
                <label class="ami-order-label">执行顺序</label>
                <select class="ami-order-select" aria-label="执行顺序" title="仅决定 Run 时的提交顺序，不改变缩略图列表顺序">${orderOptions}</select>
                <button type="button" class="ami-pick ami-move-up" title="将选中的图片向队列前方移动一位">← 前移</button>
                <button type="button" class="ami-pick ami-move-down" title="将选中的图片向队列后方移动一位">后移 →</button>
                <span class="ami-progress" role="status" aria-live="polite"></span>
            </div>
            ` : ""}
            ${maxMode ? `
            <div class="ami-max-bar">
                <label class="ami-order-label">每张重复</label>
                <input class="ami-repeat-input" type="number" min="1" max="99" step="1" value="1" inputmode="numeric" aria-label="每张选中图片连续重复执行的次数" title="每张选中的图片连续执行的次数（1–99）">
                <span class="ami-max-unit">次</span>
                <button type="button" class="ami-pick ami-danger ami-stop-button" title="当前图片及其下游完成后停止，不提交剩余图片" disabled>停止后续</button>
                <span class="ami-hover-hint">悬停缩略图 2 秒预览</span>
            </div>
            ` : ""}
            <div class="ami-grid" aria-label="已选择的图片"></div>
            <div class="ami-guide" role="note" aria-label="使用说明">
                <span class="ami-guide-icon" aria-hidden="true">i</span>
                <span class="ami-guide-text">${guideText}</span>
            </div>
        </div>
        <input class="ami-file" type="file" accept="image/*" multiple hidden tabindex="-1" aria-hidden="true">
    `;
    const drop = root.querySelector(".ami-drop");
    const grid = root.querySelector(".ami-grid");
    const pick = root.querySelector(".ami-pick");
    const count = root.querySelector(".ami-count");
    const fileInput = root.querySelector(".ami-file");
    const selectAllButton = root.querySelector(".ami-plus-select-all");
    const deleteSelectedButton = root.querySelector(".ami-plus-delete");
    const clearAllButton = root.querySelector(".ami-plus-clear");
    const orderSelect = root.querySelector(".ami-order-select");
    const moveUpButton = root.querySelector(".ami-move-up");
    const moveDownButton = root.querySelector(".ami-move-down");
    const progressElement = root.querySelector(".ami-progress");
    const repeatInput = root.querySelector(".ami-repeat-input");
    const stopButton = root.querySelector(".ami-stop-button");

    let mounted = true;
    let selectionAnchor = null;
    let dragIndex = null;
    let progress = null;
    let hoverTimer = null;
    let previewElement = null;
    let previewTarget = null;
    let removeMaxViewportListeners = () => {};
    let uploadDepth = 0;
    let uploadChain = Promise.resolve();
    let hydrationChain = Promise.resolve();
    const thumbJobs = new Map();

    function clearHoverTimer() {
        if (hoverTimer !== null) {
            clearTimeout(hoverTimer);
            hoverTimer = null;
        }
    }

    function hideHoverPreview() {
        clearHoverTimer();
        if (previewElement) {
            previewElement.remove();
            previewElement = null;
        }
        previewTarget = null;
    }

    function positionHoverPreview(anchor) {
        if (!previewElement || !anchor?.isConnected) return;
        const gap = 12;
        const margin = 8;
        const rect = anchor.getBoundingClientRect();
        const panel = previewElement.getBoundingClientRect();
        let left = rect.right + gap;
        if (left + panel.width > window.innerWidth - margin) left = rect.left - panel.width - gap;
        if (left < margin) left = Math.max(margin, Math.min(window.innerWidth - panel.width - margin, rect.left));
        let top = rect.top + (rect.height - panel.height) / 2;
        top = Math.max(margin, Math.min(window.innerHeight - panel.height - margin, top));
        previewElement.style.left = `${Math.round(left)}px`;
        previewElement.style.top = `${Math.round(top)}px`;
    }

    function showHoverPreview(item, index, anchor, total) {
        clearHoverTimer();
        if (!mounted || !maxMode || activeRun || uploadDepth > 0 || !anchor?.isConnected) return;
        hideHoverPreview();
        const path = itemPath(item);
        const source = item.preview
            || previewCache.get(path)
            || item.thumb
            || thumbnailCache.get(path)
            || thumbnailURL(item);
        const panel = document.createElement("div");
        panel.className = "ami-hover-preview";
        panel.dataset.amiPreviewFor = path;
        const image = document.createElement("img");
        image.src = source;
        image.alt = item.originalName;
        image.draggable = false;
        image.decoding = "async";
        image.addEventListener("load", () => {
            if (previewElement === panel) positionHoverPreview(anchor);
        }, { once: true });
        const caption = document.createElement("div");
        caption.className = "ami-hover-preview-caption";
        const badge = document.createElement("span");
        badge.className = "ami-hover-preview-index";
        badge.textContent = `${index + 1}/${total}`;
        const name = document.createElement("span");
        name.className = "ami-hover-preview-name";
        name.textContent = item.originalName;
        caption.append(badge, name);
        panel.append(image, caption);
        document.body.appendChild(panel);
        previewElement = panel;
        previewTarget = anchor;
        positionHoverPreview(anchor);
        requestAnimationFrame(() => {
            if (previewElement === panel) positionHoverPreview(anchor);
        });
    }

    const refresh = () => {
        if (!mounted) return;
        if (maxMode) hideHoverPreview();
        const state = normalizeState(node.properties[PROP_KEY]);
        const locked = Boolean(activeRun);
        const uploading = uploadDepth > 0;
        const blocked = locked || uploading;
        root.classList.toggle("ami-running", locked);
        root.classList.toggle("ami-busy", uploading);
        root.dataset.amiLocked = locked ? "true" : "false";
        root.dataset.amiUploading = uploading ? "true" : "false";
        pick.disabled = blocked;
        fileInput.disabled = blocked;
        const selectedCount = state.items.filter((item) => item.selected !== false).length;
        const allSelected = state.items.length > 0 && selectedCount === state.items.length;
        if (plusMode) {
            selectAllButton.textContent = allSelected ? "取消全选" : "全选";
            selectAllButton.title = allSelected ? "取消全部选择" : "全选 (Ctrl+A)";
            selectAllButton.disabled = blocked || state.items.length === 0;
            deleteSelectedButton.textContent = selectedCount > 0 ? `删除选中 (${selectedCount})` : "删除选中";
            deleteSelectedButton.disabled = blocked || selectedCount === 0;
            clearAllButton.disabled = blocked || state.items.length === 0;
            count.textContent = `已选 ${selectedCount}/${state.items.length} 张`;
        } else {
            count.textContent = `${state.items.length} 张`;
        }
        if (ultraMode) {
            orderSelect.value = state.orderMode;
            orderSelect.disabled = blocked;
            moveUpButton.disabled = blocked || !hasReorderGap(state.items, -1);
            moveDownButton.disabled = blocked || !hasReorderGap(state.items, 1);
            if (activeRun && progress) {
                const repeatInfo = progress.repeatTotal > 1
                    ? ` · 第 ${progress.repeatIndex}/${progress.repeatTotal} 次`
                    : "";
                const stopInfo = activeRun.cancelRequested ? " · 当前完成后停止" : "";
                progressElement.textContent = `执行中 ${progress.current}/${progress.total} · ${progress.label}${repeatInfo}${stopInfo}`;
                progressElement.classList.add("is-running");
            } else {
                progressElement.textContent = state.items.length ? (maxMode ? "就绪 · 悬停 2 秒可预览" : "就绪") : "";
                progressElement.classList.remove("is-running");
            }
        }
        if (maxMode) {
            repeatInput.value = String(state.repeatCount);
            repeatInput.disabled = blocked;
            const runningHere = Boolean(activeRun && activeRun.node === node);
            stopButton.disabled = !runningHere || Boolean(activeRun.cancelRequested);
            stopButton.textContent = activeRun?.cancelRequested ? "正在停止…" : "停止后续";
        }

        grid.replaceChildren();
        if (state.items.length === 0) {
            const empty = document.createElement("div");
            empty.className = "ami-empty";
            empty.textContent = "将多张图片拖到这里，或点击“选择图片”";
            grid.appendChild(empty);
            return;
        }

        state.items.forEach((item, index) => {
            const cell = document.createElement("div");
            cell.className = "ami-thumb";
            cell.dataset.amiIndex = String(index);
            cell.dataset.amiFile = itemPath(item);
            cell.title = `${index + 1}. ${item.originalName}`;
            const selected = plusMode && item.selected !== false;
            if (plusMode) {
                cell.tabIndex = 0;
                cell.setAttribute("role", "option");
                cell.setAttribute("aria-selected", selected ? "true" : "false");
                if (selected) cell.classList.add("is-selected");
                cell.addEventListener("pointerdown", (event) => {
                    if (!event.target.closest?.(".ami-remove")) event.stopPropagation();
                });
                cell.addEventListener("click", (event) => {
                    if (event.target.closest?.(".ami-remove")) return;
                    event.preventDefault();
                    event.stopPropagation();
                    selectTile(index, {
                        ctrl: event.ctrlKey || event.metaKey,
                        shift: event.shiftKey,
                        focus: true,
                    });
                });
                cell.addEventListener("keydown", (event) => {
                    if (event.target !== cell || (event.key !== "Enter" && event.key !== " ")) return;
                    event.preventDefault();
                    event.stopPropagation();
                    selectTile(index, {
                        ctrl: event.ctrlKey || event.metaKey,
                        shift: event.shiftKey,
                        focus: true,
                    });
                });
            }
            if (ultraMode) {
                cell.draggable = true;
                cell.title += " · 可拖动排序";
                cell.addEventListener("dragstart", (event) => {
                    if (maxMode) hideHoverPreview();
                    if (!canEdit()) {
                        event.preventDefault();
                        return;
                    }
                    dragIndex = index;
                    event.stopPropagation();
                    try {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", String(index));
                    } catch {
                        // Synthetic test drag events may omit dataTransfer.
                    }
                    cell.classList.add("is-dragging");
                });
                cell.addEventListener("dragover", (event) => {
                    if (dragIndex === null || dragIndex === index || !canEdit()) return;
                    event.preventDefault();
                    event.stopPropagation();
                    try {
                        event.dataTransfer.dropEffect = "move";
                    } catch {
                        // Optional on synthetic events.
                    }
                    cell.classList.add("is-drop-target");
                });
                cell.addEventListener("dragleave", (event) => {
                    if (!cell.contains(event.relatedTarget)) cell.classList.remove("is-drop-target");
                });
                cell.addEventListener("drop", (event) => {
                    if (dragIndex === null || !canEdit()) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const from = dragIndex;
                    dragIndex = null;
                    cell.classList.remove("is-dragging", "is-drop-target");
                    if (from !== index) reorderItem(from, index);
                });
                cell.addEventListener("dragend", () => {
                    dragIndex = null;
                    grid.querySelectorAll(".is-dragging, .is-drop-target")
                        .forEach((dragged) => dragged.classList.remove("is-dragging", "is-drop-target"));
                });
            }
            if (maxMode) {
                cell.title += " · 悬停 2 秒预览";
                cell.addEventListener("pointerenter", () => {
                    clearHoverTimer();
                    if (!canEdit()) return;
                    hoverTimer = setTimeout(() => {
                        hoverTimer = null;
                        showHoverPreview(item, index, cell, state.items.length);
                    }, HOVER_PREVIEW_DELAY_MS);
                });
                cell.addEventListener("pointerleave", hideHoverPreview);
                cell.addEventListener("pointercancel", hideHoverPreview);
            }

            const path = itemPath(item);
            const thumb = item.thumb || thumbnailCache.get(path) || "";
            if (thumb && isValidThumbnail(thumb)) {
                const image = document.createElement("img");
                image.src = thumb;
                image.alt = item.originalName;
                image.draggable = false;
                image.decoding = "async";
                image.width = THUMB_SIDE;
                image.height = THUMB_SIDE;
                cell.appendChild(image);
            } else if (failedThumbnails.has(path)) {
                // Last-resort preview for formats the browser canvas cannot
                // decode. Normal JPEG/PNG/WebP inputs always use tiny data URLs.
                const image = document.createElement("img");
                image.src = thumbnailURL(item);
                image.alt = item.originalName;
                image.draggable = false;
                image.decoding = "async";
                cell.appendChild(image);
            } else {
                const placeholder = document.createElement("div");
                placeholder.className = "ami-thumb-pending";
                placeholder.setAttribute("role", "img");
                placeholder.setAttribute("aria-label", `${item.originalName}：正在生成缩略图`);
                cell.appendChild(placeholder);
            }
            if (selected) {
                const mark = document.createElement("span");
                mark.className = "ami-selected-mark";
                mark.textContent = "✓";
                mark.setAttribute("aria-hidden", "true");
                cell.appendChild(mark);
            }

            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "ami-remove";
            remove.textContent = "×";
            remove.title = "删除";
            remove.setAttribute("aria-label", `删除 ${item.originalName}`);
            remove.disabled = blocked;
            remove.addEventListener("pointerdown", (event) => event.stopPropagation());
            remove.addEventListener("click", (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!mounted || activeRun || uploadDepth > 0) return;
                const current = normalizeState(node.properties[PROP_KEY]);
                if (index >= current.items.length) return;
                current.items.splice(index, 1);
                if (plusMode && selectionAnchor !== null) {
                    if (index < selectionAnchor) selectionAnchor -= 1;
                    else if (index === selectionAnchor) selectionAnchor = null;
                }
                commit(current);
            });
            cell.appendChild(remove);
            grid.appendChild(cell);
        });
        if (state.items.some((item) => {
            const path = itemPath(item);
            if (failedThumbnails.has(path)) return false;
            const missingThumb = !item.thumb;
            const missingPreview = maxMode && !item.preview && !failedPreviews.has(path);
            return missingThumb || missingPreview;
        })) {
            queueMicrotask(() => {
                if (!mounted) return;
                for (const item of normalizeState(node.properties[PROP_KEY]).items) {
                    const path = itemPath(item);
                    const missingThumb = !item.thumb && !failedThumbnails.has(path);
                    const missingPreview = maxMode && !item.preview && !failedPreviews.has(path) && !failedThumbnails.has(path);
                    if (missingThumb || missingPreview) void ensureHydratedThumbnail(item);
                }
            });
        }
    };

    const commit = (state) => {
        if (!mounted) return;
        const clean = normalizeState(state);
        node.properties[PROP_KEY] = clean;
        for (const item of clean.items) ensureCarrierOption(node, item.name);
        setCarrier(node, clean.items.length ? itemPath(clean.items[0]) : "");
        refresh();
        try {
            app.graph?.setDirtyCanvas(true, true);
        } catch {
            // The canvas is optional in headless tests.
        }
    };

    const canEdit = () => mounted && !activeRun && uploadDepth === 0;

    const setAllSelected = (selected) => {
        if (!plusMode || !canEdit()) return;
        const current = normalizeState(node.properties[PROP_KEY]);
        if (current.items.length === 0) return;
        let changed = false;
        for (const item of current.items) {
            if (item.selected !== selected) {
                item.selected = selected;
                changed = true;
            }
        }
        selectionAnchor = selected ? 0 : null;
        if (changed) commit(current);
    };

    const clearSelection = () => {
        if (!plusMode || !canEdit()) return;
        const current = normalizeState(node.properties[PROP_KEY]);
        if (!current.items.some((item) => item.selected !== false)) return;
        for (const item of current.items) item.selected = false;
        selectionAnchor = null;
        commit(current);
    };

    const deleteSelected = () => {
        if (!plusMode || !canEdit()) return;
        const current = normalizeState(node.properties[PROP_KEY]);
        const remaining = current.items.filter((item) => item.selected === false);
        if (remaining.length === current.items.length) return;
        current.items = remaining;
        selectionAnchor = null;
        commit(current);
    };

    const clearAll = () => {
        if (!plusMode || !canEdit()) return;
        const current = normalizeState(node.properties[PROP_KEY]);
        if (current.items.length === 0) return;
        current.items = [];
        selectionAnchor = null;
        commit(current);
    };

    const selectTile = (index, { ctrl = false, shift = false, focus = false } = {}) => {
        if (!plusMode || !canEdit()) return;
        const current = normalizeState(node.properties[PROP_KEY]);
        if (index < 0 || index >= current.items.length) return;

        if (shift) {
            const anchor = selectionAnchor !== null && selectionAnchor >= 0 && selectionAnchor < current.items.length
                ? selectionAnchor
                : index;
            const low = Math.min(anchor, index);
            const high = Math.max(anchor, index);
            if (ctrl) {
                for (let i = low; i <= high; i += 1) current.items[i].selected = true;
            } else {
                current.items.forEach((item, i) => { item.selected = i >= low && i <= high; });
            }
            selectionAnchor = anchor;
        } else if (ctrl) {
            current.items[index].selected = current.items[index].selected === false;
            selectionAnchor = index;
        } else {
            current.items.forEach((item, i) => { item.selected = i === index; });
            selectionAnchor = index;
        }

        commit(current);
        if (focus) {
            grid.querySelector(`.ami-thumb[data-ami-index="${index}"]`)?.focus({ preventScroll: true });
        }
    };

    const moveSelected = (direction) => {
        if (!ultraMode || !canEdit()) return false;
        const current = normalizeState(node.properties[PROP_KEY]);
        const items = current.items;
        const anchorItem = selectionAnchor !== null ? items[selectionAnchor] : null;
        let moved = false;
        if (direction < 0) {
            for (let i = 1; i < items.length; i += 1) {
                if (items[i].selected !== false && items[i - 1].selected === false) {
                    [items[i - 1], items[i]] = [items[i], items[i - 1]];
                    moved = true;
                }
            }
        } else {
            for (let i = items.length - 2; i >= 0; i -= 1) {
                if (items[i].selected !== false && items[i + 1].selected === false) {
                    [items[i + 1], items[i]] = [items[i], items[i + 1]];
                    moved = true;
                }
            }
        }
        if (!moved) return false;
        if (anchorItem) selectionAnchor = items.indexOf(anchorItem);
        commit(current);
        return true;
    };

    const reorderItem = (from, to) => {
        if (!ultraMode || !canEdit()) return false;
        const current = normalizeState(node.properties[PROP_KEY]);
        const items = current.items;
        if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return false;
        const anchorItem = selectionAnchor !== null ? items[selectionAnchor] : null;
        const [moved] = items.splice(from, 1);
        items.splice(to, 0, moved);
        if (anchorItem) selectionAnchor = items.indexOf(anchorItem);
        commit(current);
        return true;
    };

    const applyHydratedAssets = (path, thumb, preview = "") => {
        if (thumb) {
            thumbnailCache.set(path, thumb);
            failedThumbnails.delete(path);
        }
        if (preview) {
            previewCache.set(path, preview);
            failedPreviews.delete(path);
        }
        if (!mounted) return;
        node.properties[PROP_KEY] = normalizeState(node.properties[PROP_KEY]);
        refresh();
    };

    const ensureHydratedThumbnail = (item) => {
        const path = itemPath(item);
        const cachedThumb = thumbnailCache.get(path);
        const cachedPreview = previewCache.get(path);
        if (cachedThumb && (!maxMode || cachedPreview || failedPreviews.has(path))) return Promise.resolve(cachedThumb);
        if (!cachedThumb && failedThumbnails.has(path)) return Promise.resolve("");
        if (thumbJobs.has(path)) return thumbJobs.get(path);

        // Old saved workflows only contain names. Shrink missing previews one
        // at a time so a large legacy queue never decodes N huge bitmaps at once.
        const job = hydrationChain.catch(() => "").then(async () => {
            if (!mounted) return "";
            const ready = thumbnailCache.get(path);
            const readyPreview = previewCache.get(path);
            if (ready && (!maxMode || readyPreview || failedPreviews.has(path))) return ready;
            try {
                const response = await api.fetchApi(thumbnailRoute(item));
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const blob = await response.blob();
                const assets = await createImageAssetsFromSource(blob, maxMode);
                const thumb = assets.thumb || ready || "";
                const preview = assets.preview || readyPreview || "";
                if (!mounted) return "";
                if (!thumb) {
                    failedThumbnails.add(path);
                    if (maxMode) failedPreviews.add(path);
                    refresh();
                    return "";
                }
                if (maxMode && !preview) failedPreviews.add(path);
                applyHydratedAssets(path, thumb, preview);
                return thumb;
            } catch (error) {
                console.warn("[Image Queue Loader] 缩略图生成失败", item.originalName || path, error);
                if (mounted) {
                    if (ready) {
                        failedPreviews.add(path);
                    } else {
                        failedThumbnails.add(path);
                        if (maxMode) failedPreviews.add(path);
                    }
                    refresh();
                }
                return "";
            } finally {
                thumbJobs.delete(path);
            }
        });
        hydrationChain = job;
        thumbJobs.set(path, job);
        return job;
    };

    const enqueueFiles = (files) => {
        if (!mounted || activeRun) return Promise.resolve();
        const selected = Array.from(files || []).filter(isImageFile);
        if (selected.length === 0) {
            if ((files || []).length) notify("warn", displayNameFor(node), "仅支持图片文件。", 3500);
            return Promise.resolve();
        }

        uploadDepth += 1;
        refresh();
        uploadChain = uploadChain.catch((error) => {
            console.error("[Image Queue Loader] previous upload chain failed", error);
        }).then(async () => {
            try {
                for (const file of selected) {
                    if (!mounted || activeRun) break;
                    try {
                        const [item, assets] = await Promise.all([
                            uploadOne(file),
                            createImageAssetsFromSource(file, maxMode),
                        ]);
                        if (!mounted || activeRun) break;
                        const path = itemPath(item);
                        if (assets.thumb) {
                            thumbnailCache.set(path, assets.thumb);
                            failedThumbnails.delete(path);
                            item.thumb = assets.thumb;
                        } else {
                            failedThumbnails.add(path);
                        }
                        if (maxMode) {
                            if (assets.preview) {
                                previewCache.set(path, assets.preview);
                                failedPreviews.delete(path);
                                item.preview = assets.preview;
                            } else {
                                failedPreviews.add(path);
                            }
                        }
                        const current = normalizeState(node.properties[PROP_KEY]);
                        current.items.push(item);
                        commit(current);
                    } catch (error) {
                        console.error("[Image Queue Loader] upload failed", error);
                        notify("error", displayNameFor(node), `${file.name || "图片"}：${messageOf(error)}`, 6500);
                        break;
                    }
                }
            } finally {
                uploadDepth -= 1;
                if (uploadDepth === 0) refresh();
            }
        });
        return uploadChain;
    };

    pick.addEventListener("pointerdown", (event) => event.stopPropagation());
    pick.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!pick.disabled) fileInput.click();
    });
    fileInput.addEventListener("change", () => {
        const files = Array.from(fileInput.files || []);
        fileInput.value = "";
        void enqueueFiles(files);
    });

    if (plusMode) {
        const bindAction = (button, action) => {
            button.addEventListener("pointerdown", (event) => event.stopPropagation());
            button.addEventListener("click", (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!button.disabled) action();
            });
        };
        bindAction(selectAllButton, () => {
            const current = normalizeState(node.properties[PROP_KEY]);
            const allSelected = current.items.length > 0 && current.items.every((item) => item.selected !== false);
            setAllSelected(!allSelected);
        });
        bindAction(deleteSelectedButton, deleteSelected);
        bindAction(clearAllButton, clearAll);
        if (ultraMode) {
            bindAction(moveUpButton, () => moveSelected(-1));
            bindAction(moveDownButton, () => moveSelected(1));
            orderSelect.addEventListener("pointerdown", (event) => event.stopPropagation());
            orderSelect.addEventListener("change", () => {
                if (!canEdit() || !Object.hasOwn(ORDER_MODES, orderSelect.value)) return;
                const current = normalizeState(node.properties[PROP_KEY]);
                if (current.orderMode === orderSelect.value) return;
                current.orderMode = orderSelect.value;
                commit(current);
            });
        }
        if (maxMode) {
            repeatInput.addEventListener("pointerdown", (event) => event.stopPropagation());
            repeatInput.addEventListener("click", (event) => event.stopPropagation());
            repeatInput.addEventListener("change", () => {
                if (!canEdit()) return;
                const value = Number.parseInt(repeatInput.value, 10);
                const next = Number.isFinite(value) ? Math.min(99, Math.max(1, value)) : 1;
                repeatInput.value = String(next);
                const current = normalizeState(node.properties[PROP_KEY]);
                if (current.repeatCount === next) return;
                current.repeatCount = next;
                commit(current);
            });
            bindAction(stopButton, () => {
                if (!activeRun || activeRun.node !== node || activeRun.cancelRequested) return;
                activeRun.cancelRequested = true;
                refresh();
            });
            const onViewportChange = () => hideHoverPreview();
            window.addEventListener("resize", onViewportChange, { passive: true });
            window.addEventListener("scroll", onViewportChange, true);
            removeMaxViewportListeners = () => {
                window.removeEventListener("resize", onViewportChange);
                window.removeEventListener("scroll", onViewportChange, true);
            };
            root.addEventListener("pointerdown", hideHoverPreview, true);
        }

        // Clicking empty space clears the selection, as in a file manager.
        drop.addEventListener("click", (event) => {
            if (event.target.closest?.(".ami-thumb, button, .ami-ultra-bar, .ami-max-bar")) return;
            clearSelection();
        });
        root.addEventListener("keydown", (event) => {
            if (!canEdit()) return;
            if (event.target === repeatInput || event.target === orderSelect) return;
            const key = String(event.key || "").toLowerCase();
            if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === "a") {
                event.preventDefault();
                event.stopPropagation();
                setAllSelected(true);
                return;
            }
            if (event.key === "Delete" && !event.ctrlKey && !event.metaKey && !event.altKey) {
                event.preventDefault();
                event.stopPropagation();
                deleteSelected();
                return;
            }
            if (ultraMode && event.altKey && !event.ctrlKey && !event.metaKey) {
                if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                    event.preventDefault();
                    event.stopPropagation();
                    moveSelected(-1);
                } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                    event.preventDefault();
                    event.stopPropagation();
                    moveSelected(1);
                }
            }
        });
    }

    const dragEnter = (event) => {
        if (activeRun) return;
        if (!event.dataTransfer) return;
        const types = Array.from(event.dataTransfer.types || []);
        if (!types.includes("Files")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        drop.classList.add("ami-over");
    };
    const dragOver = (event) => {
        if (activeRun || !event.dataTransfer) return;
        const types = Array.from(event.dataTransfer.types || []);
        if (!types.includes("Files")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        try {
            event.dataTransfer.dropEffect = "copy";
        } catch {
            // Some synthetic drag events expose a read-only dropEffect.
        }
        drop.classList.add("ami-over");
    };
    const dragLeave = (event) => {
        if (!root.contains(event.relatedTarget)) drop.classList.remove("ami-over");
    };
    const dropFiles = (event) => {
        drop.classList.remove("ami-over");
        if (!event.dataTransfer) return;
        const files = Array.from(event.dataTransfer.files || []);
        if (files.length === 0) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (activeRun) return;
        void enqueueFiles(files);
    };
    for (const type of ["dragenter", "dragover", "dragleave", "drop"]) {
        root.addEventListener(type, (event) => {
            if (type === "dragenter") dragEnter(event);
            else if (type === "dragover") dragOver(event);
            else if (type === "dragleave") dragLeave(event);
            else dropFiles(event);
        }, true);
    }

    const controller = {
        refresh,
        root,
        isPlus: plusMode,
        isUltra: ultraMode,
        isMax: maxMode,
        isUploading: () => uploadDepth > 0,
        getItemCount: () => normalizeState(node.properties[PROP_KEY]).items.length,
        getItems: () => normalizeState(node.properties[PROP_KEY]).items,
        getSelectedCount: () => normalizeState(node.properties[PROP_KEY]).items.filter((item) => item.selected !== false).length,
        getOrderMode: () => normalizeState(node.properties[PROP_KEY]).orderMode,
        getRepeatCount: () => normalizeState(node.properties[PROP_KEY]).repeatCount,
        getProgress: () => progress,
        setProgress(value) {
            progress = value && typeof value === "object" ? value : null;
            if (mounted && activeRun) refresh();
        },
        selectTile,
        moveSelected,
        reorderItem,
        waitForUploads: () => uploadChain,
        waitForThumbnails: () => Promise.allSettled(Array.from(thumbJobs.values())),
        destroy() {
            removeMaxViewportListeners();
            hideHoverPreview();
            mounted = false;
            root.remove();
        },
    };
    node._amiUI = controller;

    const minWidgetHeight = maxMode ? 310 : (ultraMode ? 270 : (plusMode ? 232 : 226));
    const widget = node.addDOMWidget("ami_queue_ui", "ami_queue_ui", root, {
        serialize: false,
        hideOnZoom: false,
        hideInPanel: true,
        getValue: () => undefined,
        setValue: () => {},
        getMinHeight: () => minWidgetHeight,
    });
    widget.computeSize = () => [0, minWidgetHeight];

    node.size[0] = Math.max(node.size[0] || 0, maxMode ? 560 : (ultraMode ? 516 : (plusMode ? 500 : 384)));
    node.size[1] = Math.max(node.size[1] || 0, maxMode ? 376 : (ultraMode ? 332 : (plusMode ? 304 : 288)));
    refresh();
}

app.registerExtension({
    name: "ComfyUI.ImageQueueLoader",

    async init() {
        installQueueHook();
    },

    async setup() {
        installQueueHook();
    },

    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData?.name !== NODE_TYPE && nodeData?.name !== PLUS_NODE_TYPE && nodeData?.name !== ULTRA_NODE_TYPE && nodeData?.name !== MAX_NODE_TYPE) return;
        const mode = nodeData.name === MAX_NODE_TYPE ? "max"
            : (nodeData.name === ULTRA_NODE_TYPE ? "ultra" : (nodeData.name === PLUS_NODE_TYPE ? "plus" : "base"));

        const originalCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            const result = originalCreated?.apply(this, arguments);
            setupNode(this, mode);
            return result;
        };

        const originalConfigure = nodeType.prototype.onConfigure;
        nodeType.prototype.onConfigure = function () {
            const result = originalConfigure?.apply(this, arguments);
            if (this.properties) {
                this.properties[PROP_KEY] = normalizeState(this.properties[PROP_KEY]);
                const state = this.properties[PROP_KEY];
                setCarrier(this, state.items.length ? itemPath(state.items[0]) : "");
            }
            this._amiUI?.refresh();
            return result;
        };

        const originalRemoved = nodeType.prototype.onRemoved;
        nodeType.prototype.onRemoved = function () {
            this._amiUI?.destroy();
            this._amiUI = null;
            return originalRemoved?.apply(this, arguments);
        };
    },
});

// Pure helpers are exported for the dependency-free Node test suite. ComfyUI
// simply ignores this extra named export.
export const __testing = Object.freeze({
    DISPLAY_NAMES,
    GUIDE_TEXT,
    NODE_APPEARANCE,
    ORDER_MODES,
    applyEditionAppearance,
    normalizeState,
    orderItemsForRun,
    hasReorderGap,
    itemPath,
    isValidThumbnail,
    isValidPreview,
});
