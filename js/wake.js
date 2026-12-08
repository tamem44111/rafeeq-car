// Keeps the screen on while driving: the Screen Wake Lock if the browser has it, otherwise a
// muted 1-second looping video (which also keeps iOS awake). Asked again when the page returns.

let wanted = false, video = null, lock = null;

export async function keepAwake(videoEl) {
  wanted = true;
  video = videoEl;
  return acquire();
}

async function acquire() {
  if ('wakeLock' in navigator) {
    try {
      if (!lock || lock.released) lock = await navigator.wakeLock.request('screen');
      return 'wakelock';
    } catch { /* fall through to the video */ }
  }
  if (video) {
    try {
      await video.play();
      return 'video';
    } catch { /* nothing else to try: Auto-Lock "Never" while driving */ }
  }
  return 'none';
}

document.addEventListener('visibilitychange', () => {
  if (wanted && !document.hidden) acquire();
});
