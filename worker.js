/* Snip worker: traces off the main thread so the screen stays smooth. */
importScripts('vendor/potrace.js?v=2', 'engine.js?v=2');
var img = null;
self.onmessage = function (e) {
  var m = e.data;
  if (m.img) img = m.img;
  if (!img) return;
  var res;
  try { res = SnipEngine.process(img, m.opts); }
  catch (err) { res = { error: 'failed', message: String(err && err.message || err) }; }
  self.postMessage({ id: m.id, res: res });
};
