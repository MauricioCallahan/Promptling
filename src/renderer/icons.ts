// Lucide icons (ISC, lucide-static 1.94.0), see THIRD_PARTY_NOTICES.md. The node data is copied
// from assets/icons/<name>.svg (icons.test.ts checks they match). Built with createElementNS, never from text.
export type IconName = 'bell-ring' | 'bell-dot' | 'triangle-alert';

type IconNode = [tag: 'path' | 'circle' | 'line', attrs: Record<string, string>];

export const ICONS: Record<IconName, IconNode[]> = {
  'bell-ring': [
    ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0' }],
    ['path', { d: 'M22 8c0-2.3-.8-4.3-2-6' }],
    ['path', { d: 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326' }],
    ['path', { d: 'M4 2C2.8 3.7 2 5.7 2 8' }],
  ],
  'bell-dot': [
    ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0' }],
    ['path', { d: 'M11.68 2.009A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673c-.824-.85-1.678-1.731-2.21-3.348' }],
    ['circle', { cx: '18', cy: '5', r: '3' }],
  ],
  'triangle-alert': [
    ['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }],
    ['path', { d: 'M12 9v4' }],
    ['path', { d: 'M12 17h.01' }],
  ],
};

const SVG_NS = 'http://www.w3.org/2000/svg';

export function iconSvg(name: IconName, doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
  const attrs: Record<string, string> = {
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'data-icon': name,
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const [tag, a] of ICONS[name]) {
    const el = doc.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(a)) el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}
