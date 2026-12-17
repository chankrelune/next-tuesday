import { svgElement, tr } from './base.js';
// All angles are measured clockwise from the 12. The filled arc is the observed drift.
const polar = (deg, r) => [
  180 + r * Math.sin((deg * Math.PI) / 180),
  180 - r * Math.cos((deg * Math.PI) / 180),
];
function tick(angle, start, end, cls) {
  const [x1, y1] = polar(angle, start);
  const [x2, y2] = polar(angle, end);
  return svgElement('line', { x1, y1, x2, y2, class: cls });
}
function hand(angle, length, width, cls) {
  return svgElement('path', {
    d:
      'M ' +
      (180 - width) +
      ' 185 L ' +
      (180 - width * 0.76) +
      ' ' +
      (180 - length) +
      ' H ' +
      (180 + width * 0.76) +
      ' L ' +
      (180 + width) +
      ' 185 Z',
    class: cls,
    transform: 'rotate(' + angle + ' 180 180)',
  });
}
function arc(start, amount) {
  const turn = Math.min(359.98, Math.abs(amount));
  const end = start + (amount < 0 ? -turn : turn);
  const a = polar(start, 157);
  const b = polar(end, 157);
  const degrees = turn > 180 ? 1 : 0;
  const right = amount < 0 ? 0 : 1;
  return svgElement('path', {
    class: 'arc',
    d: 'M ' + a.join(' ') + ' A 157 157 0 ' + degrees + ' ' + right + ' ' + b.join(' '),
  });
}
function hour(value) {
  const [h, m] = value.split('T')[1].split(':').map(Number);
  return [(h % 12) * 30 + m / 2, m * 6];
}
function clock(expected, actual, minutes) {
  const [goal, minute] = hour(expected);
  const [landed, realMinute] = hour(actual);
  const msg = tr(
    'Expected ' + expected + ', observed ' + actual,
    '预期 ' + expected + '，实际 ' + actual
  );
  const face = svgElement(
    'svg',
    { viewBox: '0 0 360 360', class: 'dial', role: 'img', 'aria-label': msg },
    svgElement('title', {}, msg),
    svgElement('circle', { cx: 180, cy: 180, r: 157, class: 'ring' })
  );
  for (let i = 0; i < 60; i++) {
    face.append(tick(6 * i, i % 5 ? 141 : 134, 148, i % 5 ? 'tick' : 'major'));
  }
  for (let i = 1; i <= 12; i++) {
    const [x, y] = polar(i * 30, 113);
    face.append(
      svgElement('text', { x, y: y + 6.9, 'text-anchor': 'middle', class: 'digit' }, String(i))
    );
  }
  face.append(
    svgElement('text', { x: 180, y: 242, class: 'dial-name', 'text-anchor': 'middle' }, 'LOCAL')
  );
  if (minutes) face.append(arc(goal, minutes / 2));
  face.append(hand(minute, 99, 2.05, 'black'), hand(goal, 80, 4.9, 'black'));
  if (minutes) {
    if (minute !== realMinute) face.append(hand(realMinute, 99, 2, 'red'));
    face.append(hand(landed, 80, 4.35, 'red'), tick(goal, 152, 162, 'endpoint'));
  }
  face.append(
    svgElement('circle', { cx: 180, cy: 180, r: 9.6, class: 'black' }),
    svgElement('circle', { cx: 180, cy: 180, r: 4.8, class: minutes ? 'red' : 'paper' })
  );
  return face;
}
function brandMark() {
  return svgElement(
    'svg',
    { viewBox: '0 0 40 40', width: 34, height: 34, 'aria-hidden': true },
    svgElement('circle', {
      cx: 20,
      cy: 20,
      r: 18,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2.3',
    }),
    svgElement('path', { d: 'M20 5 V20 H7', fill: 'none', stroke: 'currentColor', 'stroke-width': 3.1 }),
    svgElement('path', { d: 'M20 20 L8.75 13.5', class: 'red-stroke', 'stroke-width': 3.2 }),
    svgElement('circle', { cx: 20, cy: 20, r: 2.5, class: 'red' })
  );
}

export { brandMark, clock };
