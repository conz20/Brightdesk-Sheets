'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');
const rustEngine = require('../src/rust-engine');
const { parseCsvJavaScriptForBenchmark } = require('../src/file-service');

if (!rustEngine.available) {
  throw new Error('The native CSV parser is required for this Stage 1 benchmark.');
}

const rowCounts = [50_000, 83_332]; // 83,332 data rows + header = 249,999 cells; stay inside the existing 250,000-cell product limit.
const TRIALS = 5;

function makeCsv(rowCount) {
  return [
    'record,value,note',
    ...Array.from(
      { length: rowCount },
      (_, index) => 'record-' + index + ',' + index + ',"local note, item ' + index + '"'
    )
  ].join('\r\n');
}

function digestRows(rows) {
  const hash = crypto.createHash('sha256');
  for (const row of rows) {
    for (const cell of row) {
      hash.update(String(cell));
      hash.update('\0');
    }
    hash.update('\n');
  }
  return hash.digest('hex');
}

function measure(parse, source, expectedRows) {
  let warmup = parse(source);
  if (warmup.length !== expectedRows) throw new Error('Warm-up returned an unexpected row count.');
  warmup = null;
  if (global.gc) global.gc();

  const samplesMs = [];
  for (let iteration = 0; iteration < TRIALS; iteration += 1) {
    const started = performance.now();
    let rows = parse(source);
    const elapsedMs = performance.now() - started;
    if (rows.length !== expectedRows) throw new Error('A measured parse returned an unexpected row count.');
    rows = null;
    samplesMs.push(elapsedMs);
    if (global.gc) global.gc();
  }

  samplesMs.sort((a, b) => a - b);
  return {
    medianMs: Number(samplesMs[Math.floor(samplesMs.length / 2)].toFixed(2)),
    samplesMs: samplesMs.map(value => Number(value.toFixed(2)))
  };
}

function compareParity(source, rowCount) {
  let rustRows = rustEngine.parseDelimited(source, ',');
  let javascriptRows = parseCsvJavaScriptForBenchmark(source);
  const rustDigest = digestRows(rustRows);
  const javascriptDigest = digestRows(javascriptRows);
  const rustCount = rustRows.length;
  const javascriptCount = javascriptRows.length;
  rustRows = null;
  javascriptRows = null;
  if (global.gc) global.gc();

  assert.equal(rustCount, rowCount + 1);
  assert.equal(javascriptCount, rowCount + 1);
  assert.equal(rustDigest, javascriptDigest, 'Rust and JavaScript must return identical parsed rows.');
  return rustDigest;
}

const results = [];
for (const rowCount of rowCounts) {
  const source = makeCsv(rowCount);
  const sourceBytes = Buffer.byteLength(source, 'utf8');
  const digest = compareParity(source, rowCount);
  const rust = measure(text => rustEngine.parseDelimited(text, ','), source, rowCount + 1);
  const javascript = measure(parseCsvJavaScriptForBenchmark, source, rowCount + 1);
  results.push({
    rows: rowCount,
    sourceBytes,
    resultDigestSha256: digest,
    javascript,
    rust,
    speedupRatio: Number((javascript.medianMs / rust.medianMs).toFixed(3)),
    rustFaster: rust.medianMs < javascript.medianMs,
    parity: true
  });
}

process.stdout.write(JSON.stringify({
  benchmark: 'Brightdesk large CSV native parser crossover',
  platform: process.platform,
  architecture: process.arch,
  nativeEngine: rustEngine.engineInfo?.() ?? { available: rustEngine.available },
  trialsPerParserAndSize: TRIALS,
  sizes: results
}, null, 2) + '\n');
