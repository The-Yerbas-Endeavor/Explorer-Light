import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

async function refreshHarness() {
  const source = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const start = source.indexOf('const PAGE_REFRESH_MS');
  const end = source.indexOf('route().then(restorePageRefresh)', start);
  let now = 1000;
  let timer;
  let reloads = 0;
  let scroll;
  const store = new Map();
  const events = {};
  const search = { tagName: 'INPUT', type: 'text', value: 'draft address', id: 'search-input' };
  const document = {
    hidden: false,
    querySelectorAll: () => [search],
    addEventListener: (name, callback) => { events[name] = callback; }
  };
  const app = {
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const context = vm.createContext({
    document, app, Event,
    Date: { now: () => now },
    sessionStorage: {
      getItem: key => store.get(key),
      setItem: (key, value) => store.set(key, value),
      removeItem: key => store.delete(key)
    },
    location: { href: 'https://explorer.yerbas.org/address/example?page=2', reload: () => { reloads++; } },
    window: { scrollX: 0, scrollY: 625, scrollTo: (x, y) => { scroll = [x, y]; } },
    requestAnimationFrame: callback => callback(),
    setInterval: (callback, delay) => { timer = { callback, delay }; }
  });
  vm.runInContext(source.slice(start, end), context);
  return {
    document, events, search, timer, store,
    advance: amount => { now += amount; },
    reloads: () => reloads,
    restore: () => vm.runInContext('restorePageRefresh()', context),
    scroll: () => scroll
  };
}

test('refreshes at two minutes, preserves the current URL, search draft and scroll', async () => {
  const h = await refreshHarness();
  assert.equal(h.timer.delay, 120000);
  h.timer.callback();
  assert.equal(h.reloads(), 0);
  h.advance(120000);
  h.timer.callback();
  assert.equal(h.reloads(), 1);
  const saved = JSON.parse([...h.store.values()][0]);
  assert.equal(saved.url, 'https://explorer.yerbas.org/address/example?page=2');
  h.search.value = '';
  h.restore();
  assert.equal(h.search.value, 'draft address');
  assert.deepEqual(h.scroll(), [0, 625]);
  assert.equal(h.store.size, 0);
});

test('waits while hidden, refreshes on return, and prevents duplicate reloads', async () => {
  const h = await refreshHarness();
  h.document.hidden = true;
  h.advance(120000);
  h.timer.callback();
  assert.equal(h.reloads(), 0);
  h.document.hidden = false;
  h.events.visibilitychange();
  assert.equal(h.reloads(), 1);
  h.timer.callback();
  assert.equal(h.reloads(), 1);
});
