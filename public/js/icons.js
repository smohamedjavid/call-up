// One icon set, one stroke: 24 grid, 1.75 stroke, round caps and joins, drawn in currentColor.
import { s } from './dom.js';

const PATHS = {
  // a magnifier whose handle runs off the corner
  search: ['M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z', 'M15.4 15.4 20 20'],
  // a ticket with a notch on each side and a perforation between
  ticket: ['M3.5 7h17v3a2 2 0 0 0 0 4v3h-17v-3a2 2 0 0 0 0-4z', 'M14 7.5v1.5M14 11.25v1.5M14 15v1.5'],
  // an arrow leaving a tray
  share: ['M12 15V3.5', 'M7.5 8 12 3.5 16.5 8', 'M5 12.5v6.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-6.5'],
  // an arrow into a tray
  download: ['M12 3.5V15', 'M7.5 10.5 12 15l4.5-4.5', 'M5 17v2a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-2'],
};

export function icon(name, cls = 'icon') {
  const svg = s('svg', { class: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' });
  for (const d of PATHS[name]) svg.append(s('path', { d }));
  return svg;
}
