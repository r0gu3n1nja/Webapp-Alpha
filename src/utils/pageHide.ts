/**
 * Runs `fn` when the page is hidden: tab switch, close, reload, or a phone sending the browser
 * to the background. Unlike beforeunload these fire reliably, including on mobile.
 */
export function onPageHide(fn: () => void): () => void {
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      fn();
    }
  };
  window.addEventListener('pagehide', fn);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.removeEventListener('pagehide', fn);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
