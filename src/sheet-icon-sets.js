// The small icons that a colour rule can put in front of numbers. Icon 0 is for the lowest numbers.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetIconSets = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const [RED, AMBER, GREEN, GREY, PALE] = ['#D0393B', '#E0A100', '#2E9E5B', '#6F6F78', '#C9C9D1'];
  const arrow = (turn, colour) => `<path transform="rotate(${turn} 8 8)" d="M8 1.500 14 7.800h-3.600v6.700H5.600V7.800H2z" fill="${colour}"/>`;
  const disc = (colour, inside = '') => `<circle cx="8" cy="8" r="6.500" fill="${colour}"/>${inside}`;
  const line = path => `<path d="${path}" fill="none" stroke="#fff" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"/>`;
  const flag = colour =>
    `<path d="M3.500 1.500v13" stroke="${GREY}" stroke-width="1.600" stroke-linecap="round"/><path d="M4.300 2.300h8.700l-2.200 3 2.200 3H4.300z" fill="${colour}"/>`;
  const steps = many =>
    [0, 1, 2, 3]
      .map(at => `<rect x="${1.5 + at * 3.4}" y="${11 - at * 3}" width="2.600" height="${3.5 + at * 3}" rx=".6" fill="${at < many ? '#3565C9' : PALE}"/>`)
      .join('');
  const quarters = many => {
    const part = ['', 'M8 8V2.200A5.800 5.800 0 0 1 13.800 8z', 'M8 8V2.200a5.800 5.800 0 0 1 0 11.600z', 'M8 8V2.200A5.800 5.800 0 1 1 2.200 8z'][many];
    return `<circle cx="8" cy="8" r="6.200" fill="${many === 4 ? '#3565C9' : PALE}"/>${part ? `<path d="${part}" fill="#3565C9"/>` : ''}`;
  };

  // `excel` is the name in an Excel file. `icons` go from the lowest to the highest.
  const SETS = {
    arrows3: {
      caption: 'Three arrows',
      excel: '3Arrows',
      icons: [arrow(180, RED), arrow(90, AMBER), arrow(0, GREEN)]
    },
    arrows4: {
      caption: 'Four arrows',
      excel: '4Arrows',
      icons: [arrow(180, RED), arrow(135, AMBER), arrow(45, AMBER), arrow(0, GREEN)]
    },
    arrows5: {
      caption: 'Five arrows',
      excel: '5Arrows',
      icons: [arrow(180, RED), arrow(135, AMBER), arrow(90, AMBER), arrow(45, AMBER), arrow(0, GREEN)]
    },
    lights: {
      caption: 'Traffic lights',
      excel: '3TrafficLights1',
      icons: [disc(RED), disc(AMBER), disc(GREEN)]
    },
    shapes: {
      caption: 'Shapes',
      excel: '3Signs',
      icons: [`<path d="M8 1 15 8 8 15 1 8z" fill="${RED}"/>`, `<path d="M8 1.500 15 14H1z" fill="${AMBER}"/>`, disc(GREEN)]
    },
    marks: {
      caption: 'Cross, warning and tick',
      excel: '3Symbols',
      icons: [
        disc(RED, line('M5.600 5.600l4.800 4.800M10.400 5.600l-4.800 4.800')),
        disc(AMBER, line('M8 4.600v4M8 11.300v.1')),
        disc(GREEN, line('M5 8.300l2.100 2.100L11 6.200'))
      ]
    },
    flags: {
      caption: 'Flags',
      excel: '3Flags',
      icons: [flag(RED), flag(AMBER), flag(GREEN)]
    },
    bars: {
      caption: 'Filling bars',
      excel: '5Rating',
      icons: [0, 1, 2, 3, 4].map(steps)
    },
    quarters: {
      caption: 'Filling circles',
      excel: '5Quarters',
      icons: [0, 1, 2, 3, 4].map(quarters)
    }
  };
  for (const set of Object.values(SETS)) set.count = set.icons.length;

  // Sets of Excel that look nearly the same as one of these.
  const NEAR = {
    '3ArrowsGray': 'arrows3',
    '4ArrowsGray': 'arrows4',
    '5ArrowsGray': 'arrows5',
    '3TrafficLights2': 'lights',
    '3TrafficLights': 'lights',
    '3Symbols2': 'marks'
  };
  const fromExcel = name => Object.keys(SETS).find(id => SETS[id].excel === name) || NEAR[name] || null;
  const usualSteps = count => ({ 3: [33, 67], 4: [25, 50, 75], 5: [20, 40, 60, 80] })[count];
  const draw = (name, at, size = 16) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16">${SETS[name].icons[at]}</svg>`;

  // How bars and icons lie in a cell. The colour of the cell itself is not touched.
  function background(look) {
    const layers = [];
    if (look?.icon)
      layers.push({
        image: `url("data:image/svg+xml,${encodeURIComponent(draw(look.icon.set, look.icon.at))}")`,
        place: look.icon.only ? 'center' : '4px center',
        size: '15px 15px'
      });
    if (look?.bar !== undefined) {
      const part = `${Math.round(look.bar * 100)}%`;
      // One plain colour, as wide as the bar. A change to see-through left a dark edge on paper and in the preview.
      layers.push({ image: `linear-gradient(${look.barColour}, ${look.barColour})`, place: '0 0', size: `${part} 100%` });
    }
    const all = name => layers.map(layer => layer[name]).join(', ');
    return {
      backgroundImage: all('image'),
      backgroundPosition: all('place'),
      backgroundSize: all('size'),
      backgroundRepeat: layers.length ? 'no-repeat' : '',
      paddingLeft: look?.icon && !look.icon.only ? '23px' : ''
    };
  }

  return Object.freeze({ background, SETS, fromExcel, usualSteps, draw });
});
