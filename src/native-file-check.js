'use strict';

// Linux ends the whole program at once when it loads a module whose file was cut short, for example by a full disk.
// Windows and macOS refuse such a file themselves. This reads the file's own description of its length first, so a
// damaged module is an ordinary error and the JavaScript version takes over.
const fs = require('node:fs');

const HEADER_BYTES = 64;

function assertWholeNativeFile(file) {
  let handle;
  try {
    handle = fs.openSync(file, 'r');
  } catch (error) {
    if (error.code === 'ENOENT') return; // Loading it reports a missing file better.
    throw error;
  }
  try {
    const header = Buffer.alloc(HEADER_BYTES);
    const read = fs.readSync(handle, header, 0, HEADER_BYTES, 0);
    if (header.toString('latin1', 0, 4) !== '\x7fELF') return;
    // The list of sections is the last thing in a 64-bit Linux module: where it starts, then the size and number of its entries.
    const end = read < HEADER_BYTES ? Infinity : Number(header.readBigUInt64LE(40)) + header.readUInt16LE(58) * header.readUInt16LE(60);
    if (fs.fstatSync(handle).size < end) {
      throw Object.assign(new Error('The native module file is incomplete.'), { code: 'NATIVE_MODULE_INCOMPLETE' });
    }
  } finally {
    fs.closeSync(handle);
  }
}

module.exports = { assertWholeNativeFile };
