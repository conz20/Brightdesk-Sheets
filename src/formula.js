(function (root) {
  const MAX_ROWS = 1_048_576;
  const MAX_COLUMNS = 16_384;
  const MAX_RANGE_CELLS = 250_000;

  function columnIndex(label) {
    let value = 0;
    for (const ch of label.toUpperCase()) value = value * 26 + ch.charCodeAt(0) - 64;
    return value - 1;
  }


  function numericCellValue(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    const text = value.trim();
    // Keep zero-padded text identifiers; a leading apostrophe is handled by
    // scalar arithmetic coercion rather than automatic cell-value parsing.
    if (/^[+-]?0\d/.test(text)) return null;
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) {
      return numericScalarText(text);
    }

    const mantissa = text.split(/[eE]/, 1)[0].replace(/^[+-]/, '');
    const significantDigits = mantissa.replace('.', '').replace(/^0+/, '').length;
    if (significantDigits > 15) return null;

    const number = Number(text);
    if (!Number.isFinite(number) || (number === 0 && significantDigits > 0)) return null;
    return number;
  }

  function numericScalarText(value) {
    if (typeof value !== 'string') return null;
    let source = value.trim();
    if (!source) return null;

    let negative = false;
    let currency = false;
    let percent = false;
    if (source.startsWith('$')) {
      currency = true;
      source = source.slice(1).trimStart();
    }

    if (source.startsWith('(')) {
      if (source.endsWith(')%')) {
        percent = true;
        source = source.slice(1, -2).trim();
      } else if (source.endsWith(')')) {
        source = source.slice(1, -1).trim();
      } else {
        return null;
      }
      if (source.startsWith('$')) {
        if (currency) return null;
        currency = true;
        source = source.slice(1).trimStart();
      }
      if (source.startsWith('-') || source.startsWith('+') || source.startsWith('(')) return null;
      if (!percent && source.endsWith('%')) {
        percent = true;
        source = source.slice(0, -1).trimEnd();
      }
      negative = true;
    } else {
      if (source.startsWith('-')) {
        negative = true;
        source = source.slice(1).trimStart();
      } else if (source.startsWith('+')) {
        source = source.slice(1).trimStart();
      }
      if (source.startsWith('$')) {
        if (currency) return null;
        currency = true;
        source = source.slice(1).trimStart();
        if (!negative && source.startsWith('-')) {
          negative = true;
          source = source.slice(1).trimStart();
        }
      }
      if (source.endsWith('%')) {
        percent = true;
        source = source.slice(0, -1).trimEnd();
      }
    }

    if (currency && percent) return null;

    let number;
    const fraction = source.match(/^(\d+)\s+(\d+)\/(\d+)$/);
    if (fraction) {
      if (currency || percent) return null;
      const whole = Number(fraction[1]);
      const numerator = Number(fraction[2]);
      const denominator = Number(fraction[3]);
      if (!Number.isFinite(whole) || !Number.isFinite(numerator) ||
          !Number.isFinite(denominator) || denominator === 0) return null;
      number = whole + numerator / denominator;
    } else {
      const exponentMatch = source.match(/([eE][+-]?\d+)$/);
      const exponent = exponentMatch ? exponentMatch[1] : '';
      const mantissa = exponent ? source.slice(0, -exponent.length) : source;
      if (/[eE]/.test(mantissa) || (/[eE]/.test(source) && !exponent)) return null;
      const decimalParts = mantissa.split('.');
      if (decimalParts.length > 2) return null;
      const integerPart = decimalParts[0];
      const fractionalPart = decimalParts.length === 2 ? decimalParts[1] : null;
      let normalizedInteger = integerPart;
      if (integerPart.includes(',')) {
        const groups = integerPart.split(',');
        if (!/^\d{1,3}$/.test(groups[0]) ||
            groups.slice(1).some(group => !/^\d{3}$/.test(group))) return null;
        normalizedInteger = groups.join('');
      } else if (integerPart && !/^\d+$/.test(integerPart)) {
        return null;
      }
      if (fractionalPart !== null && fractionalPart !== '' && !/^\d+$/.test(fractionalPart)) return null;
      const normalized = (normalizedInteger || '') +
        (fractionalPart === null ? '' : '.' + fractionalPart) + exponent;
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) return null;
      const significantDigits = mantissa.replace(/,/g, '').replace('.', '').replace(/^0+/, '').length;
      if (significantDigits > 15) return null;
      number = Number(normalized);
      if (!Number.isFinite(number) || (number === 0 && significantDigits > 0)) return null;
    }

    if (percent) number /= 100;
    if (negative) number = -number;
    return Number.isFinite(number) ? number : null;
  }

  function arithmeticReferenceNumber(value) {
    if (value === '' || value === null || value === undefined) return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    if (value.startsWith("'")) return numericScalarText(value.slice(1));
    return numericCellValue(value);
  }

  function arithmetic(expression) {
    const source = String(expression ?? '');
    const tokens = [];
    const tokenPattern = /\s*((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[()+\-*/%])/giy;
    let position = 0;
    while (position < source.length) {
      tokenPattern.lastIndex = position;
      const match = tokenPattern.exec(source);
      if (!match) {
        if (!source.slice(position).trim()) break;
        throw new Error('Invalid formula');
      }
      tokens.push(match[1]);
      position = tokenPattern.lastIndex;
    }
    let at = 0;
    function factor() {
      const token = tokens[at++];
      if (token === '-') return -factor();
      if (token === '+') return factor();
      if (token === '(') {
        const value = expr();
        if (tokens[at++] !== ')') throw new Error('Missing closing parenthesis');
        return value;
      }
      const value = Number(token);
      const mantissa = String(token).split(/[eE]/, 1)[0].replace(/^[+-]/, '');
      const significantDigits = mantissa.replace('.', '').replace(/^0+/, '').length;
      if (!Number.isFinite(value) || significantDigits > 15 || (value === 0 && significantDigits > 0)) {
        throw new Error('Invalid number');
      }
      return value;
    }
    function term() {
      let value = factor();
      while (['*', '/', '%'].includes(tokens[at])) {
        const op = tokens[at++], next = factor();
        if ((op === '/' || op === '%') && next === 0) throw new Error('#DIV/0!');
        value = op === '*' ? value * next : op === '/' ? value / next : value % next;
      }
      return value;
    }
    function expr() {
      let value = term();
      while (['+', '-'].includes(tokens[at])) {
        const op = tokens[at++], next = term();
        value = op === '+' ? value + next : value - next;
      }
      return value;
    }
    if (!tokens.length) return 0;
    const value = expr();
    if (at !== tokens.length) throw new Error('Invalid formula');
    return value;
  }

  function splitArguments(value) {
    const result = [];
    let start = 0;
    let quoted = false;
    let doubleQuoted = false;
    for (let index = 0; index < value.length; index++) {
      if (value[index] === '"' && !quoted) {
        if (doubleQuoted && value[index + 1] === '"') { index += 1; continue; }
        doubleQuoted = !doubleQuoted;
      } else if (value[index] === "'" && !doubleQuoted) {
        if (quoted && value[index + 1] === "'") { index += 1; continue; }
        quoted = !quoted;
      } else if (value[index] === ',' && !quoted && !doubleQuoted) {
        result.push(value.slice(start, index).trim());
        start = index + 1;
      }
    }
    if (quoted) throw new Error('Invalid quoted worksheet name');
    if (doubleQuoted) throw new Error('Invalid quoted text argument');
    result.push(value.slice(start).trim());
    return result;
  }

  function parseTextLiteral(argument) {
    const source = String(argument).trim();
    if (source.length < 2 || source[0] !== '"' || source.at(-1) !== '"') return { matched: false };
    const content = source.slice(1, -1);
    if (/(^|[^"])"/.test(content.replace(/""/g, ''))) return { matched: false };
    return { matched: true, value: content.replace(/""/g, '"') };
  }

  const EMPTY_TEXT_ARGUMENT = Symbol('empty-text-argument');

  function parseReference(reference) {
    const value = String(reference).trim();
    const crossSheet = value.match(/^(?:'((?:[^']|'')+)'|([A-Z_][A-Z0-9_.]*))!([A-Z]+)([1-9]\d*)$/i);
    const localSheet = value.match(/^([A-Z]+)([1-9]\d*)$/i);
    if (!crossSheet && !localSheet) throw new Error('Invalid cell reference');
    const sheetName = crossSheet
      ? (crossSheet[1] ? crossSheet[1].replace(/''/g, "'") : crossSheet[2])
      : null;
    const columnLabel = crossSheet ? crossSheet[3] : localSheet[1];
    const rowNumber = Number(crossSheet ? crossSheet[4] : localSheet[2]);
    const col = columnIndex(columnLabel);
    const row = rowNumber - 1;
    if (col < 0 || col >= MAX_COLUMNS || row < 0 || row >= MAX_ROWS) throw new Error('Cell reference is outside the supported range');
    return { sheetName, row, col };
  }

  function parseRange(reference) {
    const value = String(reference).trim();
    const crossSheet = value.match(/^(?:'((?:[^']|'')+)'|([A-Z_][A-Z0-9_.]*))!([A-Z]+)([1-9]\d*):([A-Z]+)([1-9]\d*)$/i);
    const localSheet = value.match(/^([A-Z]+)([1-9]\d*):([A-Z]+)([1-9]\d*)$/i);
    if (!crossSheet && !localSheet) return null;
    const sheetName = crossSheet
      ? (crossSheet[1] ? crossSheet[1].replace(/''/g, "'") : crossSheet[2])
      : null;
    const firstColumn = crossSheet ? crossSheet[3] : localSheet[1];
    const firstRowNumber = Number(crossSheet ? crossSheet[4] : localSheet[2]);
    const lastColumn = crossSheet ? crossSheet[5] : localSheet[3];
    const lastRowNumber = Number(crossSheet ? crossSheet[6] : localSheet[4]);
    const firstCol = columnIndex(firstColumn);
    const lastCol = columnIndex(lastColumn);
    const firstRow = firstRowNumber - 1;
    const lastRow = lastRowNumber - 1;
    if (firstCol < 0 || lastCol < 0 || firstCol >= MAX_COLUMNS || lastCol >= MAX_COLUMNS ||
        firstRow < 0 || lastRow < 0 || firstRow >= MAX_ROWS || lastRow >= MAX_ROWS) {
      throw new Error('Cell range is outside the supported spreadsheet range');
    }
    const rowCount = Math.abs(lastRow - firstRow) + 1;
    const columnCount = Math.abs(lastCol - firstCol) + 1;
    if (rowCount * columnCount > MAX_RANGE_CELLS) throw new Error('Formula range exceeds the 250,000-cell limit');
    return {
      sheetName,
      firstRow: Math.min(firstRow, lastRow),
      lastRow: Math.max(firstRow, lastRow),
      firstCol: Math.min(firstCol, lastCol),
      lastCol: Math.max(firstCol, lastCol)
    };
  }

  function calculateCell(cells, row, col, stack = new Set(), context = {}) {
    const raw = String(cells?.[row]?.[col] ?? '').trim();
    if (!raw.startsWith('=')) return numericCellValue(raw) ?? (raw || '');

    const currentSheetId = context.activeWorksheetId || '__current__';
    const id = `${currentSheetId}:${row}:${col}`;
    if (stack.has(id)) return '#CYCLE!';
    stack.add(id);

    function resolveWorksheet(sheetName) {
      if (!sheetName) {
        return { id: currentSheetId, name: context.activeWorksheetName || '', cells };
      }
      const target = Array.isArray(context.worksheets)
        ? context.worksheets.find(sheet => String(sheet.name || '').toLocaleLowerCase() === sheetName.toLocaleLowerCase())
        : null;
      if (!target || !Array.isArray(target.cells)) throw new Error(`Worksheet not found: ${sheetName}`);
      if (target.id === currentSheetId) return { id: currentSheetId, name: target.name, cells };
      return { id: target.id || target.name, name: target.name, cells: target.cells };
    }

    function getRef(reference, sheetName = null) {
      const parsed = parseReference(reference);
      if (sheetName) parsed.sheetName = sheetName;
      const target = resolveWorksheet(parsed.sheetName);
      return calculateCell(target.cells, parsed.row, parsed.col, stack, {
        ...context,
        activeWorksheetId: target.id,
        activeWorksheetName: target.name
      });
    }

    function getRange(reference, allowErrors = false) {
      const parsed = parseRange(reference);
      if (!parsed) {
        const constant = numericCellValue(reference);
        if (constant !== null) return [constant];
        const value = getRef(reference);
        if (typeof value === 'string' && value.startsWith('#') && !allowErrors) {
          throw new Error(value);
        }
        return [value];
      }
      const target = resolveWorksheet(parsed.sheetName);
      const values = [];
      for (let r = parsed.firstRow; r <= parsed.lastRow; r++) {
        for (let c = parsed.firstCol; c <= parsed.lastCol; c++) {
          const result = calculateCell(target.cells, r, c, stack, {
            ...context,
            activeWorksheetId: target.id,
            activeWorksheetName: target.name
          });
          if (typeof result === 'string' && result.startsWith('#') && !allowErrors) throw new Error(result);
          values.push(result);
        }
      }
      return values;
    }

    try {
      const formula = root?.BrightdeskFormulaLibrary
        ? root.BrightdeskFormulaLibrary.expandFormula(raw.slice(1).trim(), context.formulaDefinitions, currentSheetId)
        : raw.slice(1).trim();
      const fn = formula.match(/^(SUM|AVERAGE|MIN|MAX|COUNT|COUNTA)\((.*)\)$/i);
      let result;
      if (fn) {
        const functionName = fn[1].toUpperCase();
        const ignoresReferenceErrors = functionName === 'COUNT' || functionName === 'COUNTA';
        const values = splitArguments(fn[2]).flatMap(argument => {
          const literal = parseTextLiteral(argument);
          if (!literal.matched) return getRange(argument, ignoresReferenceErrors);
          if (functionName === 'COUNTA' && literal.value === '') return [EMPTY_TEXT_ARGUMENT];
          if (functionName === 'COUNT' || functionName === 'COUNTA') {
            const numeric = numericScalarText(literal.value);
            return [numeric === null ? literal.value : numeric];
          }
          const number = numericScalarText(literal.value);
          if (number === null) throw new Error('#VALUE!');
          return [number];
        });
        const numbers = values
          .map(numericCellValue)
          .filter(value => value !== null);
        switch (functionName) {
          case 'SUM': result = numbers.reduce((sum, number) => sum + number, 0); break;
          case 'AVERAGE': result = numbers.length ? numbers.reduce((sum, number) => sum + number, 0) / numbers.length : 0; break;
          case 'MIN': result = numbers.length ? numbers.reduce((smallest, number) => Math.min(smallest, number), Infinity) : 0; break;
          case 'MAX': result = numbers.length ? numbers.reduce((largest, number) => Math.max(largest, number), -Infinity) : 0; break;
          case 'COUNT': result = numbers.length; break;
          case 'COUNTA': result = values.filter(value =>
            value === EMPTY_TEXT_ARGUMENT || (value !== '' && value !== null && value !== undefined)
          ).length; break;
        }
      } else {
        const referencePattern = /(?:'((?:[^']|'')+)'|([A-Z_][A-Z0-9_.]*))!([A-Z]+[1-9]\d*)|(?<![A-Z0-9_.])([A-Z]+[1-9]\d*)/gi;
        const expression = formula.replace(referencePattern, (match, quotedSheet, plainSheet, crossSheetAddress, localAddress) => {
          const value = getRef(crossSheetAddress || localAddress, quotedSheet ? quotedSheet.replace(/''/g, "'") : (plainSheet || null));
          if (typeof value === 'string' && value.startsWith('#')) throw new Error(value);
          const number = arithmeticReferenceNumber(value);
          if (number === null) throw new Error('Cell is not numeric');
          return String(number);
        });
        if (!/^[\d\s.eE+\-*/()%]+$/.test(expression)) throw new Error('Unsupported expression');
        result = arithmetic(expression);
      }
      return Number.isFinite(result) ? Number(result.toPrecision(15)) : '#VALUE!';
    } catch (error) {
      const code = typeof error?.message === 'string' ? error.message : '';
      if (/^#(?:NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|SPILL!|CALC!)$/.test(code)) return code;
      return '#VALUE!';
    } finally {
      stack.delete(id);
    }
  }

  const api = { columnIndex, arithmetic, calculateCell };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BrightdeskFormula = api;
})(typeof window !== 'undefined' ? window : globalThis);
