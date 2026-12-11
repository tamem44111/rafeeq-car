// The riding dua, on screen while the car is connected and has not moved yet. Text only.

/** The largest font size (px, max down to min) for which fits(px) is true; min if none fits. */
export function fitFont(fits, max, min) {
  for (let px = max; px > min; px--) if (fits(px)) return px;
  return min;
}

/** True while the card should show: connected, not moved since the engine started, not tapped away. */
export function showDua({ live, tripMoved, dismissed, enabled }) {
  return !!(live && enabled && !tripMoved && !dismissed);
}
