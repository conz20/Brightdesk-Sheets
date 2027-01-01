'use strict';

// Misspellings that were found in the translated wording and corrected. They must not come back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const MISSPELLED = {
  'sk-SK': ['prevedte'], // preveďte
  'he-IL': ['גליון'] // גיליון, as in the rest of the wording
};

for (const [language, words] of Object.entries(MISSPELLED)) {
  test(`the ${language} wording has none of the misspellings that were corrected`, () => {
    const file = path.join(__dirname, '..', 'src', 'window-words', `${language}.json`);
    const wording = fs.readFileSync(file, 'utf8');
    for (const word of words) assert.equal(wording.includes(word), false, `${word} is back in ${language}.json`);
  });
}
