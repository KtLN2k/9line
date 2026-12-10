// The offline screen reloads itself once the server answers again: on the browser's
// `online` event, and with a light check every few seconds in case that event is missed.
let reloading = false;
async function tryBack() {
  if (reloading) return;
  try {
    const res = await fetch('/api/v1/health', { cache: 'no-store' });
    if (res.ok) {
      reloading = true;
      window.location.reload();
    }
  } catch {
    // Still offline.
  }
}
window.addEventListener('online', tryBack);
setInterval(() => {
  if (document.visibilityState === 'visible') void tryBack();
}, 4000);
document.getElementById('retry')?.addEventListener('click', () => window.location.reload());
