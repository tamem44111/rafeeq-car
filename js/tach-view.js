// Draws the RPM arc (js/tach.js) with the rpm number inside it, so the two scale together,
// and updates it on every render. The HTML number stays for screen readers.

import { app } from './app.js';
import { bars, litCount, zoneOf, sweepDelays, VIEW_BOX } from './tach.js';

const NS = 'http://www.w3.org/2000/svg';
const gauge = document.querySelector('.gauge[data-key="rpm"]');
const svg = document.createElementNS(NS, 'svg');
svg.setAttribute('class', 'tach');
svg.setAttribute('viewBox', VIEW_BOX);
svg.setAttribute('aria-hidden', 'true');

const lines = bars().map((b, i) => {
  const line = document.createElementNS(NS, 'line');
  for (const k of ['x1', 'y1', 'x2', 'y2']) line.setAttribute(k, b[k].toFixed(2));
  line.setAttribute('class', 'z-' + zoneOf(i));
  return line;
});
const text = (cls, y) => {
  const el = document.createElementNS(NS, 'text');
  el.setAttribute('class', cls);
  el.setAttribute('x', '100');
  el.setAttribute('y', y);
  el.setAttribute('text-anchor', 'middle');
  return el;
};
const num = text('tach-num', '96');
const unit = text('tach-unit', '120');
svg.append(...lines, num, unit);
gauge.prepend(svg);
gauge.classList.add('has-tach');

let shown = 0;

function renderTach() {
  num.textContent = gauge.querySelector('.num').textContent;
  unit.textContent = gauge.querySelector('.unit').textContent;
  const r = app.readings.rpm;
  const next = r ? litCount(r.value) : 0; // an old reading stays lit but greys out (the gauge's stale class)
  if (next === shown) return;
  for (const [i, ms] of sweepDelays(shown, next)) {
    lines[i].style.transitionDelay = `${ms}ms`;
    lines[i].classList.toggle('on', i < next);
  }
  shown = next;
}

app.hooks.push(renderTach);
