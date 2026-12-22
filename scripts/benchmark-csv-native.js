'use strict';

const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const rustEngine = require('../src/rust-engine');
const { parseCsvJavaScriptForBenchmark } = require('../src/file-service');

if (!rustEngine.available) {
  console.error('The Sheets Rust native parser is required for this benchmark. Run npm run rust:build first.');
  process.exit(1);
}

const rowCount = 50_000;
const source = [
  'record,value,note',
  ...Array.from({ length: rowCount }, (_, index) => `record-${index},${index},"local note, item ${index}"`)
].join('\r\n');

function measure(parse, iterations = 5) {
  parse(source); // warm-up
  const times = [];
  for (let index = 0; index < iterations; index += 1) {
    const started = performance.now();
    const rows = parse(source);
    times.push(performance.now() - started);
    if (rows.length !== rowCount + 1) throw new Error('The CSV benchmark parser returned an unexpected row count.');
  }
  times.sort((a, b) => a - b);
  return { medianMs: Number(times[Math.floor(times.length / 2)].toFixed(2)), samplesMs: times.map(value => Number(value.toFixed(2))) };
}

const rustRows = rustEngine.parseDelimited(source, ',');
const javascriptRows = parseCsvJavaScriptForBenchmark(source);
assert.deepEqual(rustRows, javascriptRows, 'Rust and JavaScript CSV parsers must return identical cell matrices.');

const rust = measure(text => rustEngine.parseDelimited(text, ','));
const javascript = measure(parseCsvJavaScriptForBenchmark);
const speedup = javascript.medianMs / rust.medianMs;

console.log(JSON.stringify({
  benchmark: 'Brightdesk Sheets large local CSV parse',
  rows: rowCount,
  cells: rustRows.reduce((total, row) => total + row.length, 0),
  sourceBytes: Buffer.byteLength(source, 'utf8'),
  javascript,
  rust,
  speedupRatio: Number(speedup.toFixed(2)),
  rustFaster: rust.medianMs < javascript.medianMs,
  parity: true
}, null, 2));
