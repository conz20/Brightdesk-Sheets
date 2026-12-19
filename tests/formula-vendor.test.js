const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('the bundled formula functions are the published file, with their licence', () => {
  const file = fs.readFileSync(path.join(root, 'src/vendor/formulajs/formula.min.js'));
  assert.equal(crypto.createHash('sha256').update(file).digest('hex'), '580bb2b043dd7b40184e395cd29758faa3ddc90b396cad9f50445d06abf98060');
  const licence = fs.readFileSync(path.join(root, 'src/vendor/formulajs/LICENSE'), 'utf8').trim();
  assert.ok(fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8').includes(licence));
});
