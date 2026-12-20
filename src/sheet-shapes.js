// Shapes, text boxes and diagrams on a sheet: what each may hold, how it is drawn, and how it goes to and from Excel.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(
    inNode ? require('./shape-library.js') : root.BrightdeskShapeLibrary,
    inNode ? require('./slide-diagrams.js') : root.BrightdeskSlideDiagrams
  );
  if (inNode) module.exports = api;
  else root.BrightdeskSheetShapes = api;
})(typeof window === 'undefined' ? globalThis : window, (library, diagrams) => {
  'use strict';

  const COLOUR = /^#[0-9a-f]{6}$/i;
  const ALIGN = { left: 'l', center: 'ctr', right: 'r' };
  const PIXEL = 9525;
  // Excel's names for shapes that look like ours. All others go along as an outline.
  const PRESETS = Object.fromEntries(
    'rect=Rectangle;roundRect=Rounded rectangle;ellipse=Oval;triangle=Triangle;rtTriangle=Right-angled triangle;parallelogram=Parallelogram;trapezoid=Trapezium;diamond=Diamond;pentagon=Pentagon;hexagon=Hexagon;heptagon=Heptagon;octagon=Octagon;plus=Cross;can=Can;cube=Cube;donut=Ring;heart=Heart;sun=Sun;moon=Moon;cloud=Cloud;rightArrow=Right arrow;leftArrow=Left arrow;upArrow=Up arrow;downArrow=Down arrow;leftRightArrow=Left and right arrow;chevron=Chevron;homePlate=Pointed box;star4=Star with 4 points;star5=Star with 5 points;star6=Star with 6 points;star8=Star with 8 points;line=Line;straightConnector1=Line;wedgeRectCallout=Speech box;wedgeRoundRectCallout=Rounded speech box;wedgeEllipseCallout=Speech bubble;cloudCallout=Thought bubble;flowChartProcess=Process;flowChartDecision=Decision;flowChartInputOutput=Data;flowChartDocument=Document;flowChartTerminator=Start or end'
      .split(';')
      .map(pair => pair.split('='))
  );
  const formOfPreset = preset => (Object.hasOwn(PRESETS, preset) && library.has(PRESETS[preset]) ? PRESETS[preset] : null);
  const colourOr = (value, otherwise) => (value === null ? null : COLOUR.test(value) ? value.toUpperCase() : otherwise);
  const isDark = colour => {
    if (!colour) return false;
    const [r, g, b] = [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16));
    return r * 0.299 + g * 0.587 + b * 0.114 < 150;
  };
  const tidy = value => Math.round(value * 100) / 100;

  function clean(item) {
    if (item?.kind === 'diagram') {
      if (!diagrams.has(item.type) || !diagrams.check(item.words) || !COLOUR.test(item.colour)) return null;
      return {
        kind: 'diagram',
        type: item.type,
        words: item.words,
        colour: item.colour.toUpperCase(),
        ...(item.many === true ? { many: true } : {})
      };
    }
    if (item?.kind !== 'shape' || !library.has(item.form)) return null;
    return {
      kind: 'shape',
      form: item.form,
      text: typeof item.text === 'string' ? item.text.slice(0, 4000) : '',
      fill: colourOr(item.fill, '#DFE7FB'),
      line: colourOr(item.line, '#2F5FD0'),
      ink: colourOr(item.ink, '#1F1F24') || '#1F1F24',
      size: Number.isInteger(item.size) && item.size >= 6 && item.size <= 96 ? item.size : 14,
      align: Object.hasOwn(ALIGN, item.align) ? item.align : 'center',
      ...(item.bold === true ? { bold: true } : {}),
      ...(item.top === true ? { top: true } : {})
    };
  }

  /* ---------- drawing ---------- */
  const partsOf = ({ type, words, colour, many, place }) =>
    diagrams.partsOf({
      kind: type,
      text: words,
      accent: colour,
      colours: many ? 'many' : 'one',
      width: place.width,
      height: place.height
    });
  // The picture without its words, and where the words go.
  function draw(item) {
    const { width, height } = item.place;
    const sheet = inside => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${inside}</svg>`;
    if (item.kind === 'shape') {
      const svg = sheet(
        library.inside(item.form, {
          width,
          height,
          fill: item.fill || 'none',
          line: item.line || 'none',
          weight: item.line ? 2 : 0
        })
      );
      const { text, size, align, bold, top } = item;
      return {
        svg,
        texts: text
          ? [
              {
                x: 0,
                y: 0,
                width,
                height,
                rotation: 0,
                text,
                size,
                align,
                bold,
                side: top ? 'top' : 'middle',
                ink: item.ink
              }
            ]
          : []
      };
    }
    const parts = partsOf(item);
    const inside = parts.map(part => {
      const own = diagrams.wayOf(part)?.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${tidy((x * part.width) / 100)} ${tidy((y * part.height) / 100)}`);
      const edge = part.stroke ? ` stroke="${part.stroke}" stroke-width="${part.strokeWidth}"` : '';
      const turn = `translate(${part.x} ${part.y}) rotate(${part.rotation} ${part.width / 2} ${part.height / 2})`;
      return `<path transform="${turn}" d="${own || library.pathsOf(part.form, part.width, part.height).d}" fill="${part.fill}" fill-opacity="${part.seeThrough || 1}"${edge}/>`;
    });
    const texts = parts
      .filter(part => part.text)
      .map(({ x, y, width: wide, height: high, rotation, text, size, align, inset, isLow, fill }) => ({
        x: x + inset,
        y,
        width: wide - inset * 2,
        height: high,
        rotation,
        text,
        size,
        align: align === 'left' ? 'left' : 'center',
        side: isLow ? 'bottom' : 'middle',
        ink: isDark(fill) ? '#FFFFFF' : '#1F1F24'
      }));
    return { svg: sheet(inside.join('')), texts };
  }

  /* ---------- Excel ---------- */
  const SAFE = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;'
  };
  const safe = words =>
    String(words)
      .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
      .replace(/[&<>"']/g, sign => SAFE[sign]);
  const unsafe = words =>
    String(words)
      .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, code) => String.fromCodePoint(Math.min(0x10ffff, parseInt(code, hex ? 16 : 10))))
      .replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name]);
  function outline(shape) {
    const path = (d, isOpen) => {
      const steps = [...d.matchAll(/([MLCZ])([^MLCZ]*)/g)].map(([, step, words]) => {
        const numbers = (words.match(/-?[\d.]+/g) || []).map(value => Math.round(Number(value) * 1000));
        const points = [];
        for (let at = 0; at < numbers.length; at += 2) points.push(`<a:pt x="${numbers[at]}" y="${numbers[at + 1]}"/>`);
        if (step === 'Z') return '<a:close/>';
        if (step === 'C') return points.map((_, at) => (at % 3 ? '' : `<a:cubicBezTo>${points.slice(at, at + 3).join('')}</a:cubicBezTo>`)).join('');
        return points.map((point, at) => (step === 'M' && !at ? `<a:moveTo>${point}</a:moveTo>` : `<a:lnTo>${point}</a:lnTo>`)).join('');
      });
      return `<a:path w="100000" h="100000"${isOpen ? ' fill="none"' : ''}>${steps.join('')}</a:path>`;
    };
    return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst>${path(shape.d, shape.open)}${shape.more ? path(shape.more, true) : ''}</a:pathLst></a:custGeom>`;
  }
  const paint = (colour, clear = 1) =>
    colour
      ? `<a:solidFill><a:srgbClr val="${colour.slice(1)}">${clear < 1 ? `<a:alpha val="${Math.round(clear * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>`
      : '<a:noFill/>';
  function oneXml({ id, name, box, form, way, fill, seeThrough, line, weight, words }) {
    const preset = !way && Object.keys(PRESETS).find(key => PRESETS[key] === form);
    const geometry = preset ? `<a:prstGeom prst="${preset}"><a:avLst/></a:prstGeom>` : outline(way ? { d: way } : library.get(form));
    const size = `<a:off x="${Math.round(box.x * PIXEL)}" y="${Math.round(box.y * PIXEL)}"/><a:ext cx="${Math.round(box.width * PIXEL)}" cy="${Math.round(box.height * PIXEL)}"/>`;
    const { text = '', size: points = 14, align = 'center', bold, side = 'middle', ink = '#1F1F24', inset = 0 } = words || {};
    const look = `lang="en-AU" sz="${Math.round(points * 100)}"${bold ? ' b="1"' : ''}`;
    const lines = text
      .split('\n')
      .map(
        row =>
          `<a:p><a:pPr algn="${ALIGN[align]}"/>${row ? `<a:r><a:rPr ${look}>${paint(ink)}</a:rPr><a:t>${safe(row)}</a:t></a:r>` : `<a:endParaRPr ${look}/>`}</a:p>`
      );
    const gap = Math.round((inset + 8) * PIXEL);
    const body = `<a:bodyPr wrap="square" lIns="${gap}" rIns="${gap}" tIns="38100" bIns="38100" anchor="${{ top: 't', middle: 'ctr', bottom: 'b' }[side]}"/>`;
    return `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${id}" name="${safe(name)}"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr><a:xfrm${box.rotation ? ` rot="${Math.round(box.rotation * 60000)}"` : ''}>${size}</a:xfrm>${geometry}${library.get(form)?.open ? '<a:noFill/>' : paint(fill, seeThrough)}<a:ln w="${Math.round((weight || 0) * PIXEL)}">${paint(line)}</a:ln></xdr:spPr><xdr:txBody>${body}<a:lstStyle/>${lines.join('')}</xdr:txBody></xdr:sp>`;
  }
  // `nextId` gives a fresh number for every part.
  function toExcel(item, nextId) {
    const { width, height } = item.place;
    if (item.kind === 'shape')
      return oneXml({
        id: nextId(),
        name: `Shape: ${item.form}`,
        box: { x: 0, y: 0, width, height },
        form: item.form,
        fill: item.fill,
        line: item.line,
        weight: item.line ? 2 : 0,
        words: { ...item, side: item.top ? 'top' : 'middle' }
      });
    const own = nextId();
    const parts = partsOf(item).map(part =>
      oneXml({
        id: nextId(),
        name: part.text ? 'Part' : 'Sign',
        box: part,
        form: part.form,
        way: diagrams.wayOf(part),
        fill: part.fill,
        seeThrough: part.seeThrough,
        line: part.stroke,
        weight: part.strokeWidth,
        words: {
          text: part.text,
          size: part.size,
          align: part.align === 'left' ? 'left' : 'center',
          side: part.isLow ? 'bottom' : 'middle',
          ink: isDark(part.fill) ? '#FFFFFF' : '#1F1F24',
          inset: part.inset
        }
      })
    );
    const size = `cx="${width * PIXEL}" cy="${height * PIXEL}"`;
    // The words are kept as the description too, so the diagram can be changed again in Sheets.
    const name = `Diagram: ${item.type} ${item.colour}${item.many ? ' many' : ''}`;
    return `<xdr:grpSp><xdr:nvGrpSpPr><xdr:cNvPr id="${own}" name="${name}" descr="${safe(item.words).replace(/\n/g, '&#10;').replace(/\t/g, '&#9;')}"/><xdr:cNvGrpSpPr/></xdr:nvGrpSpPr><xdr:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/><a:chOff x="0" y="0"/><a:chExt ${size}/></a:xfrm></xdr:grpSpPr>${parts.join('')}</xdr:grpSp>`;
  }

  const inside = (xml, name) => new RegExp(`<(?:\\w+:)?${name}\\b[^>]*?(?:/>|>([^]*?)</(?:\\w+:)?${name}>)`).exec(xml);
  const textOf = xml =>
    [...xml.matchAll(/<a:p\b(?:[^>]*\/>|[^>]*>([^]*?)<\/a:p>)/g)]
      .map(([, row = '']) => [...row.matchAll(/<a:t>([^<]*)<\/a:t>|<a:br\b/g)].map(([, words]) => (words === undefined ? '\n' : unsafe(words))).join(''))
      .join('\n');
  function colourIn(xml, otherwise) {
    if (xml === undefined) return otherwise;
    if (/^\s*(?:<a:ln\b[^>]*>)?\s*<a:noFill\b/.test(xml)) return null;
    const found = /<a:srgbClr val="([0-9a-f]{6})"/i.exec(xml)?.[1];
    return found ? `#${found.toUpperCase()}` : otherwise;
  }
  function readOne(xml, place) {
    const name = unsafe(/<(?:\w+:)?cNvPr\b[^>]*\bname="([^"]*)"/.exec(xml)?.[1] || '');
    const own = name.startsWith('Shape: ') && library.has(name.slice(7)) ? name.slice(7) : null;
    const look = inside(xml, 'spPr')?.[1] || '';
    const body = inside(xml, 'txBody')?.[1] || '';
    const isStyled = /<(?:\w+:)?style\b/.test(xml);
    const form = own || formOfPreset(/<a:prstGeom prst="(\w+)"/.exec(look)?.[1]) || 'Rectangle';
    const line = inside(look, 'ln')?.[0];
    const face = look.replace(/<a:ln\b[^]*?<\/a:ln>/, '').replace(/^[^]*<\/a:(?:prstGeom|custGeom)>/, '');
    const isOpen = library.get(form).open === true;
    const fill = isOpen ? null : colourIn(face || undefined, isStyled ? '#4472C4' : null);
    const size = Math.round(Number(/\bsz="(\d+)"/.exec(body)?.[1] || 1100) / 100);
    return clean({
      kind: 'shape',
      form,
      text: textOf(body),
      fill,
      line: colourIn(line, isStyled ? '#2F528F' : null),
      ink: colourIn(/<a:rPr\b[^>]*>([^]*?)<\/a:rPr>/.exec(body)?.[1], isStyled && isDark(fill) ? '#FFFFFF' : '#1F1F24'),
      size: Math.min(96, Math.max(6, size)),
      align: Object.keys(ALIGN).find(key => ALIGN[key] === /\balgn="(\w+)"/.exec(body)?.[1]) || (isStyled ? 'center' : 'left'),
      bold: /<a:rPr\b[^>]*\bb="1"/.test(body),
      top: !/\banchor="(?:ctr|b)"/.test(body) && body !== '',
      place
    });
  }
  // All shapes in one anchor of a drawing, with their places on the sheet.
  function fromExcel(xml, place) {
    const group = /<(?:\w+:)?grpSp\b/.test(xml);
    if (!group) {
      const item = readOne(xml, place);
      return item ? [{ ...item, place }] : [];
    }
    const list = [...xml.matchAll(/<(?:\w+:)?(sp|cxnSp)\b[^]*?<\/(?:\w+:)?\1>/g)].map(([one]) => one);
    const about = /<(?:\w+:)?cNvPr\b[^>]*\bname="Diagram: (\w+) (#[0-9A-F]{6})( many)?"[^>]*\bdescr="([^"]*)"/.exec(xml);
    const item =
      about &&
      clean({
        kind: 'diagram',
        type: about[1],
        colour: about[2],
        many: Boolean(about[3]),
        words: unsafe(about[4])
      });
    if (item) {
      const diagram = { ...item, place };
      // Words that were changed in Excel win: then the parts come in as shapes of their own.
      const now = list.map(one => textOf(inside(one, 'txBody')?.[1] || '')).filter(Boolean);
      const then = partsOf(diagram)
        .filter(part => part.text)
        .map(part => part.text);
      if (now.length === then.length && now.every((words, at) => words === then[at])) return [diagram];
    }
    const frame = inside(xml, 'grpSpPr')?.[1] || '';
    const pair = (text, name, a, b) => {
      const found = new RegExp(`<a:${name} ${a}="(-?\\d+)" ${b}="(-?\\d+)"`).exec(text);
      return found ? [Number(found[1]), Number(found[2])] : [0, 0];
    };
    const [left, top] = pair(frame, 'chOff', 'x', 'y');
    const [wide, high] = pair(frame, 'chExt', 'cx', 'cy');
    if (!wide || !high) return [];
    return list.flatMap(one => {
      const [x, y] = pair(one, 'off', 'x', 'y');
      const [width, height] = pair(one, 'ext', 'cx', 'cy');
      const own = {
        x: Math.round(place.x + ((x - left) / wide) * place.width),
        y: Math.round(place.y + ((y - top) / high) * place.height),
        width: Math.round((width / wide) * place.width),
        height: Math.round((height / high) * place.height)
      };
      const made = readOne(one, own);
      return made ? [{ ...made, place: own }] : [];
    });
  }

  return Object.freeze({
    clean,
    draw,
    toExcel,
    fromExcel,
    formOfPreset,
    DIAGRAMS: diagrams.NAMES,
    startOf: diagrams.startOf
  });
});
