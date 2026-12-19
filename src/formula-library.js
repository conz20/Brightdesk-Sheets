(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BrightdeskFormulaLibrary = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const MAX_NAMED_RANGES = 500;
  const MAX_MODULES = 100;
  const MAX_FUNCTIONS_PER_MODULE = 100;
  const MAX_PARAMETERS = 32;
  const MAX_FORMULA_LENGTH = 4096;
  const MAX_EXPANSION_LENGTH = 8192;
  const MAX_EXPANSION_DEPTH = 12;
  const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
  const CELL_NAME_PATTERN = /^[A-Za-z]{1,3}[1-9][0-9]*$/;
  const RANGE_PATTERN = /^(?:'((?:[^']|'')+)'!|([A-Za-z_][A-Za-z0-9_]*)!)?\$?[A-Za-z]{1,3}\$?[1-9][0-9]*(?::\$?[A-Za-z]{1,3}\$?[1-9][0-9]*)?$/;

  function validName(value) {
    return typeof value === 'string' && NAME_PATTERN.test(value) && !CELL_NAME_PATTERN.test(value);
  }

  function normalizeRangeReference(value) {
    if (typeof value !== 'string') return null;
    const reference = value.trim();
    if (!reference || reference.length > 160 || !RANGE_PATTERN.test(reference)) return null;
    return reference;
  }

  function normalizeFormula(value) {
    if (typeof value !== 'string') return null;
    let formula = value.trim();
    if (formula.startsWith('=')) formula = formula.slice(1).trim();
    if (!formula || formula.length > MAX_FORMULA_LENGTH) return null;
    return formula;
  }

  function normalizeDefinitions(input) {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const namedRanges = [];
    const rangeNames = new Set();

    if (Array.isArray(source.namedRanges)) {
      for (const item of source.namedRanges.slice(0, MAX_NAMED_RANGES)) {
        if (!item || typeof item !== 'object' || !validName(item.name)) continue;
        const name = item.name.trim();
        const key = name.toLocaleLowerCase();
        const reference = normalizeRangeReference(item.reference);
        if (!reference || rangeNames.has(key)) continue;
        const entry = { name, reference };
        if (typeof item.scopeWorksheetId === 'string' && item.scopeWorksheetId.trim()) {
          entry.scopeWorksheetId = item.scopeWorksheetId.trim().slice(0, 128);
        }
        rangeNames.add(key);
        namedRanges.push(entry);
      }
    }

    const modules = [];
    const moduleNames = new Set();
    const functionNames = new Set();
    const reserved = new Set(['sum', 'average', 'min', 'max', 'count', 'counta']);
    if (Array.isArray(source.modules)) {
      for (const item of source.modules.slice(0, MAX_MODULES)) {
        if (!item || typeof item !== 'object' || !validName(item.name)) continue;
        const name = item.name.trim();
        const moduleKey = name.toLocaleLowerCase();
        if (moduleNames.has(moduleKey)) continue;
        moduleNames.add(moduleKey);
        const functions = [];
        if (Array.isArray(item.functions)) {
          for (const fn of item.functions.slice(0, MAX_FUNCTIONS_PER_MODULE)) {
            if (!fn || typeof fn !== 'object' || !validName(fn.name)) continue;
            const functionName = fn.name.trim();
            const functionKey = functionName.toLocaleLowerCase();
            if (reserved.has(functionKey) || functionNames.has(functionKey)) continue;
            if (!Array.isArray(fn.parameters) || fn.parameters.length > MAX_PARAMETERS) continue;
            const parameters = [];
            const parameterNames = new Set();
            let invalid = false;
            for (const rawParameter of fn.parameters) {
              if (!validName(rawParameter)) {
                invalid = true;
                break;
              }
              const parameter = rawParameter.trim();
              const parameterKey = parameter.toLocaleLowerCase();
              if (parameterNames.has(parameterKey)) {
                invalid = true;
                break;
              }
              parameterNames.add(parameterKey);
              parameters.push(parameter);
            }
            const formula = normalizeFormula(fn.formula);
            if (invalid || formula === null) continue;
            functionNames.add(functionKey);
            functions.push({ name: functionName, parameters, formula });
          }
        }
        modules.push({ name, functions });
      }
    }

    return { version: 1, namedRanges, modules };
  }

  function cloneDefinitions(value) {
    return JSON.parse(JSON.stringify(normalizeDefinitions(value)));
  }

  function findClosingParenthesis(source, openIndex) {
    let depth = 0;
    let quote = '';
    for (let index = openIndex; index < source.length; index += 1) {
      const character = source[index];
      if (quote) {
        if (character === quote) {
          if (source[index + 1] === quote) {
            index += 1;
            continue;
          }
          quote = '';
        }
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        continue;
      }
      if (character === '(') depth += 1;
      if (character === ')') {
        depth -= 1;
        if (depth === 0) return index;
      }
    }
    throw new Error('Unclosed formula function call');
  }

  function splitCallArguments(source) {
    if (!source.trim()) return [];
    const values = [];
    let start = 0;
    let depth = 0;
    let quote = '';
    for (let index = 0; index < source.length; index += 1) {
      const character = source[index];
      if (quote) {
        if (character === quote) {
          if (source[index + 1] === quote) {
            index += 1;
            continue;
          }
          quote = '';
        }
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        continue;
      }
      if (character === '(') depth += 1;
      else if (character === ')') {
        depth -= 1;
        if (depth < 0) throw new Error('Invalid formula function arguments');
      } else if (character === ',' && depth === 0) {
        values.push(source.slice(start, index).trim());
        start = index + 1;
      }
    }
    if (quote || depth !== 0) throw new Error('Invalid formula function arguments');
    values.push(source.slice(start).trim());
    if (values.some(value => !value)) throw new Error('Formula function arguments cannot be empty');
    return values;
  }

  function rewriteIdentifiers(source, mapper) {
    let output = '';
    let index = 0;
    let quote = '';
    while (index < source.length) {
      const character = source[index];
      if (quote) {
        output += character;
        if (character === quote) {
          if (source[index + 1] === quote) {
            output += source[index + 1];
            index += 2;
            continue;
          }
          quote = '';
        }
        index += 1;
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        output += character;
        index += 1;
        continue;
      }
      if (/[A-Za-z_]/.test(character)) {
        let end = index + 1;
        while (end < source.length && /[A-Za-z0-9_]/.test(source[end])) end += 1;
        const identifier = source.slice(index, end);
        let next = end;
        while (next < source.length && /\s/.test(source[next])) next += 1;
        const previous = index > 0 ? source[index - 1] : '';
        const protectedContext = /[A-Za-z0-9_.]/.test(previous) || source[next] === '(' || source[next] === '!';
        output += protectedContext ? identifier : (mapper(identifier) ?? identifier);
        index = end;
        continue;
      }
      output += character;
      index += 1;
    }
    return output;
  }

  function expandCustomFunctions(source, functions, stack = [], depth = 0) {
    if (depth > MAX_EXPANSION_DEPTH) throw new Error('Formula function expansion is too deep');
    let output = '';
    let index = 0;
    let quote = '';
    while (index < source.length) {
      const character = source[index];
      if (quote) {
        output += character;
        if (character === quote) {
          if (source[index + 1] === quote) {
            output += source[index + 1];
            index += 2;
            continue;
          }
          quote = '';
        }
        index += 1;
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        output += character;
        index += 1;
        continue;
      }
      if (/[A-Za-z_]/.test(character)) {
        let end = index + 1;
        while (end < source.length && /[A-Za-z0-9_]/.test(source[end])) end += 1;
        const identifier = source.slice(index, end);
        let open = end;
        while (open < source.length && /\s/.test(source[open])) open += 1;
        const definition = functions.get(identifier.toLocaleLowerCase());
        if (definition && source[open] === '(') {
          const close = findClosingParenthesis(source, open);
          const args = splitCallArguments(source.slice(open + 1, close));
          if (args.length !== definition.parameters.length) {
            throw new Error('Function ' + definition.name + ' expects ' + definition.parameters.length + ' argument(s)');
          }
          const key = identifier.toLocaleLowerCase();
          if (stack.includes(key)) throw new Error('Circular named formula function');
          const expandedArgs = args.map(argument => expandCustomFunctions(argument, functions, stack, depth + 1));
          const replacements = new Map(
            definition.parameters.map((parameter, argumentIndex) => [parameter.toLocaleLowerCase(), '(' + expandedArgs[argumentIndex] + ')'])
          );
          const body = rewriteIdentifiers(definition.formula, token => replacements.get(token.toLocaleLowerCase()));
          output += '(' + expandCustomFunctions(body, functions, [...stack, key], depth + 1) + ')';
          index = close + 1;
          if (output.length > MAX_EXPANSION_LENGTH) throw new Error('Expanded formula is too long');
          continue;
        }
        output += identifier;
        index = end;
        continue;
      }
      output += character;
      index += 1;
    }
    if (output.length > MAX_EXPANSION_LENGTH) throw new Error('Expanded formula is too long');
    return output;
  }

  function expandFormula(formula, definitions, worksheetId) {
    const source = String(formula ?? '');
    const library = normalizeDefinitions(definitions);
    if (!library.namedRanges.length && !library.modules.some(module => module.functions.length)) return source;

    const functions = new Map();
    for (const module of library.modules) {
      for (const fn of module.functions) functions.set(fn.name.toLocaleLowerCase(), fn);
    }
    let expanded = expandCustomFunctions(source, functions);
    const ranges = new Map();
    for (const item of library.namedRanges) {
      if (!item.scopeWorksheetId || item.scopeWorksheetId === worksheetId) {
        ranges.set(item.name.toLocaleLowerCase(), item.reference);
      }
    }
    expanded = rewriteIdentifiers(expanded, identifier => ranges.get(identifier.toLocaleLowerCase()));
    if (expanded.length > MAX_EXPANSION_LENGTH) throw new Error('Expanded formula is too long');
    return expanded;
  }

  return {
    normalizeDefinitions,
    cloneDefinitions,
    expandFormula,
    splitCallArguments
  };
});
