import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let registered = null;
globalThis.window = {
  comfyAPI: {
    app: { app: { api: {}, registerExtension(extension) { registered = extension; } } },
    api: { api: {} },
  },
};
const moduleUrl = pathToFileURL(resolve(here, '../web/image_queue_loader.js')).href;
const { __testing: api } = await import(moduleUrl);

const item = (name, extra = {}) => ({ name, subfolder: '', originalName: name, selected: true, ...extra });
const validWebp = 'data:image/webp;base64,UklGRg==';

test('extension registration uses the professional name and declares its two hooks', () => {
  assert.ok(registered, 'extension should register at import time');
  assert.equal(registered.name, 'ComfyUI.ImageQueueLoader');
  assert.equal(typeof registered.beforeRegisterNodeDef, 'function');
  assert.equal(typeof registered.setup, 'function');
});

test('four professional display names are stable and mutually distinct', () => {
  assert.deepEqual(Object.values(api.DISPLAY_NAMES), [
    'Image Queue Loader',
    'Image Queue Loader · Select',
    'Image Queue Loader · Order',
    'Image Queue Loader · Studio',
  ]);
  assert.equal(new Set(Object.values(api.DISPLAY_NAMES)).size, 4);
  assert.ok(Object.isFrozen(api.DISPLAY_NAMES));
});

test('every node role provides concise built-in usage guidance', () => {
  assert.deepEqual(Object.keys(api.GUIDE_TEXT).sort(), ['base', 'max', 'plus', 'ultra']);
  assert.match(api.GUIDE_TEXT.base, /每张完成整条工作流后再继续下一张/);
  assert.match(api.GUIDE_TEXT.plus, /Ctrl 点选/);
  assert.match(api.GUIDE_TEXT.plus, /只处理选中的图片/);
  assert.match(api.GUIDE_TEXT.ultra, /拖动缩略图排序/);
  assert.match(api.GUIDE_TEXT.ultra, /实时进度/);
  assert.match(api.GUIDE_TEXT.max, /悬停缩略图 2 秒/);
  assert.match(api.GUIDE_TEXT.max, /1–99 次/);
  assert.match(api.GUIDE_TEXT.max, /停止后续/);
  for (const guide of Object.values(api.GUIDE_TEXT)) assert.ok(guide.length > 20 && guide.length < 80);
});

test('normalizeState defaults old/empty payloads safely', () => {
  assert.deepEqual(api.normalizeState(undefined), { version: 1, items: [], orderMode: 'forward', repeatCount: 1 });
  assert.deepEqual(api.normalizeState('{bad json'), { version: 1, items: [], orderMode: 'forward', repeatCount: 1 });
  assert.deepEqual(api.normalizeState({ orderMode: 'bogus', repeatCount: 0 }).orderMode, 'forward');
  assert.equal(api.normalizeState({ repeatCount: 0 }).repeatCount, 1);
  assert.equal(api.normalizeState({ repeatCount: 250 }).repeatCount, 99);
  assert.equal(api.normalizeState({ repeatCount: 3.5 }).repeatCount, 1);
});

test('normalizeState keeps order, selected flags, safe preview assets and removes invalid rows', () => {
  const state = api.normalizeState({
    orderMode: 'nameDesc', repeatCount: 7,
    items: [
      'old-string.png',
      item('kept.png', { subfolder: '/set/a/', selected: false, thumb: validWebp, preview: validWebp }),
      item('bad-thumb.png', { thumb: 'data:text/html;base64,AAAA', preview: 'javascript:alert(1)' }),
      { name: '   ' }, null,
    ],
  });
  assert.equal(state.orderMode, 'nameDesc');
  assert.equal(state.repeatCount, 7);
  assert.deepEqual(state.items.map(x => x.name), ['old-string.png', 'kept.png', 'bad-thumb.png']);
  assert.equal(state.items[0].selected, true);
  assert.equal(state.items[1].selected, false);
  assert.equal(state.items[1].subfolder, 'set/a');
  assert.equal(state.items[1].thumb, validWebp);
  assert.equal(state.items[1].preview, validWebp);
  assert.equal('thumb' in state.items[2], false);
  assert.equal('preview' in state.items[2], false);
  assert.equal(api.itemPath(state.items[1]), 'set/a/kept.png');
});

test('preview asset validation accepts only bounded raster data URLs', () => {
  assert.equal(api.isValidThumbnail(validWebp), true);
  assert.equal(api.isValidPreview('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(api.isValidPreview('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(api.isValidPreview('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(api.isValidPreview('https://example.com/image.png'), false);
  assert.equal(api.isValidPreview(''), false);
  assert.equal(api.isValidThumbnail(validWebp + 'A'.repeat(512 * 1024)), false);
  assert.equal(api.isValidPreview(validWebp + 'A'.repeat(2 * 1024 * 1024)), false);
});

test('deterministic execution orders are correct and never mutate the manual queue', () => {
  const names = ['red', 'green', 'blue', 'gold'];
  const queue = names.map(n => item(n));
  const labels = list => list.map(x => x.name);
  assert.deepEqual(labels(api.orderItemsForRun(queue, 'forward')), names);
  assert.deepEqual(labels(api.orderItemsForRun(queue, 'reverse')), ['gold', 'blue', 'green', 'red']);
  assert.deepEqual(labels(api.orderItemsForRun(queue, 'nameAsc')), ['blue', 'gold', 'green', 'red']);
  assert.deepEqual(labels(api.orderItemsForRun(queue, 'nameDesc')), ['red', 'green', 'gold', 'blue']);
  assert.deepEqual(labels(queue), names);
  const returned = api.orderItemsForRun(queue, 'forward');
  assert.notEqual(returned, queue);
});

test('filename sorting is natural for numeric suffixes', () => {
  const queue = ['shot10.png', 'shot2.png', 'shot1.png'].map(n => item(n));
  assert.deepEqual(api.orderItemsForRun(queue, 'nameAsc').map(x => x.name), ['shot1.png', 'shot2.png', 'shot10.png']);
  assert.deepEqual(api.orderItemsForRun(queue, 'nameDesc').map(x => x.name), ['shot10.png', 'shot2.png', 'shot1.png']);
});

test('random order is always a permutation and shuffles across repeated runs', () => {
  const queue = ['a', 'b', 'c', 'd', 'e', 'f'].map(n => item(n));
  const baseline = queue.map(x => x.name).join(',');
  const outcomes = new Set();
  for (let i = 0; i < 30; i += 1) {
    const out = api.orderItemsForRun(queue, 'random');
    assert.equal(out.length, queue.length);
    assert.deepEqual(out.map(x => x.name).sort(), queue.map(x => x.name).sort());
    assert.equal(queue.map(x => x.name).join(','), baseline);
    outcomes.add(out.map(x => x.name).join(','));
  }
  assert.ok(outcomes.size >= 2, 'random mode should produce more than one permutation');
});

test('reorder gap logic enables movement only at a selected/unselected boundary', () => {
  const s = flags => flags.map((selected, i) => item(`i${i}`, { selected }));
  assert.equal(api.hasReorderGap(s([true, true, true, true]), -1), false);
  assert.equal(api.hasReorderGap(s([true, true, true, true]), 1), false);
  assert.equal(api.hasReorderGap(s([true, false, true, false]), -1), true);
  assert.equal(api.hasReorderGap(s([true, false, true, false]), 1), true);
  assert.equal(api.hasReorderGap(s([true, true, false, false]), -1), false);
  assert.equal(api.hasReorderGap(s([true, true, false, false]), 1), true);
  assert.equal(api.hasReorderGap(s([false, false, true, true]), -1), true);
  assert.equal(api.hasReorderGap(s([false, false, true, true]), 1), false);
});

test('all five execution modes are offered with human-readable labels', () => {
  assert.deepEqual(Object.keys(api.ORDER_MODES), ['forward', 'reverse', 'nameAsc', 'nameDesc', 'random']);
  for (const label of Object.values(api.ORDER_MODES)) assert.ok(label.length > 0);
});

test('each edition has a distinct, valid dark canvas accent', () => {
  assert.deepEqual(Object.keys(api.NODE_APPEARANCE), ['base', 'plus', 'ultra', 'max']);
  const titles = new Set();
  const bodies = new Set();
  for (const theme of Object.values(api.NODE_APPEARANCE)) {
    assert.match(theme.title, /^#[0-9A-F]{6}$/i);
    assert.match(theme.body, /^#[0-9A-F]{6}$/i);
    const luminance = value => parseInt(value.slice(1, 3), 16) * 0.2126 + parseInt(value.slice(3, 5), 16) * 0.7152 + parseInt(value.slice(5, 7), 16) * 0.0722;
    assert.ok(luminance(theme.title) < 160, 'title accent should stay dark enough for white labels');
    assert.ok(luminance(theme.body) < 70, 'body accent should stay dark');
    titles.add(theme.title);
    bodies.add(theme.body);
  }
  assert.equal(titles.size, 4);
  assert.equal(bodies.size, 4);
});

test('appearance applies only as a default and never overwrites user-customized colors', () => {
  const fresh = {};
  assert.equal(api.applyEditionAppearance(fresh, 'max'), true);
  assert.equal(fresh.color, api.NODE_APPEARANCE.max.title);
  assert.equal(fresh.bgcolor, api.NODE_APPEARANCE.max.body);

  const custom = { color: '#112233', bgcolor: '#445566' };
  assert.equal(api.applyEditionAppearance(custom, 'ultra'), false);
  assert.deepEqual(custom, { color: '#112233', bgcolor: '#445566' });

  const partial = { color: '#abcdef' };
  assert.equal(api.applyEditionAppearance(partial, 'plus'), true);
  assert.deepEqual(partial, { color: '#abcdef', bgcolor: api.NODE_APPEARANCE.plus.body });
  assert.equal(api.applyEditionAppearance({}, 'unknown'), false);
});
