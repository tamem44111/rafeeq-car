// The riding dua, on screen while the car is connected and has not moved yet. Text only.

/** True while the card should show: connected, not moved since the engine started, not tapped away. */
export function showDua({ live, tripMoved, dismissed, enabled }) {
  return !!(live && enabled && !tripMoved && !dismissed);
}
