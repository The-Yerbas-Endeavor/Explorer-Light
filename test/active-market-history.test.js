import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

test('rebuilds four-exchange history from original prices and excludes incomplete points', async () => {
  const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  const start = server.indexOf('async function activeReferenceHistoryEntries()');
  const end = server.indexOf('async function gateviaMarketSummary', start);
  const sources = [
    { exchange: 'nestex', priceUsdt: 1 },
    { exchange: 'gatevia', priceUsdt: 2, nativeQuote: 'DOGE', quoteUsdt: 0.1 },
    { exchange: 'filodex', priceUsdt: 3 },
    { exchange: 'spotex', priceUsdt: 4 },
    { exchange: 'neoxex', priceUsdt: 100 }
  ];
  const context = vm.createContext({
    persistedMarketHistoryEntries: async key => key === 'yerb-reference-five'
      ? [{ timestamp: 10, price: 22, sources }, { timestamp: 20, price: 23, sources: sources.slice(1) }]
      : [{ timestamp: 30, price: 5, sources: sources.slice(0, 4) }]
  });
  vm.runInContext(server.slice(start, end), context);
  const result = await vm.runInContext('activeReferenceHistoryEntries()', context);
  assert.equal(result.length, 2);
  assert.equal(result[0].price, 2.5);
  assert.equal(result[0].sources.length, 4);
  assert.equal(result[0].sources.some(source => source.exchange === 'neoxex'), false);
  assert.equal(result[0].sources[1].quoteUsdt, 0.1);
  assert.equal(result[1].timestamp, 30);
});
