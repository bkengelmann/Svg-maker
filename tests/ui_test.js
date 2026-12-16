const { chromium } = require('playwright'); const fs = require('fs');
const URL = 'http://127.0.0.1:8766/index.html', S = __dirname + '/samples/', SH = __dirname + '/shots/';
let fails = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
function validSvg(p, txt) { return p.evaluate((t) => { const d = new DOMParser().parseFromString(t, 'image/svg+xml'); const s = d.documentElement;
  return { err: !!d.querySelector('parsererror'), root: s.nodeName, w: s.getAttribute('width'), h: s.getAttribute('height'), vb: s.getAttribute('viewBox'), paths: d.querySelectorAll('path').length, groups: [...d.querySelectorAll('g')].map(g => g.getAttribute('fill')), style: d.querySelectorAll('style,clipPath,mask,image,use,transform').length }; }, txt); }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME });
  async function open(kind, init) {
    const ctx = kind === 'phone'
      ? await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, acceptDownloads: true })
      : await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
    const p = await ctx.newPage(); p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    if (init) await p.addInitScript(init);
    await p.addInitScript(() => localStorage.clear());
    await p.goto(URL); return p;
  }
  async function pick(p, f) { await p.evaluate(() => { window.__prev = window.__snip.last; }); await p.setInputFiles('#file', S + f); await p.waitForFunction(() => window.__snip.last && window.__snip.last !== window.__prev && document.querySelector('#busy').hidden, null, { timeout: 15000 }); }
  async function settle(p) { await p.waitForTimeout(250); await p.waitForFunction(() => document.querySelector('#busy').hidden, null, { timeout: 15000 }); await p.waitForTimeout(50); }
  const stats = p => p.textContent('#stats');

  // ---------- laptop ----------
  let p = await open('laptop', () => {
    window.__saved = null;
    window.showSaveFilePicker = async (o) => ({ createWritable: async () => { let parts = []; return { write: async (bl) => parts.push(await bl.text()), close: async () => { window.__saved = { name: o.suggestedName, types: o.types, text: parts.join('') }; } }; } });
  });
  await p.screenshot({ path: SH + 'laptop-empty.png' });
  ok(await p.isVisible('text=Choose a picture'), 'laptop: empty state shows picker');
  ok(await p.isVisible('text=drag one here'), 'laptop: drag/paste hint shown');
  ok((await p.getAttribute('meta[name=viewport]', 'content')).includes('user-scalable=no'), 'no double-tap zoom (viewport)');
  await pick(p, 'logo.png');
  ok(await p.evaluate(() => !!document.querySelector('#preview svg')), 'laptop: logo traced to preview');
  ok(/4 pieces · 4 × 1/.test(await stats(p)), 'laptop: logo stats ' + await stats(p));
  ok(await p.evaluate(() => { const r1 = document.querySelector('#stage').getBoundingClientRect(), r2 = document.querySelector('#panel').getBoundingClientRect(); return r2.left > r1.right - 2 && r2.top < r1.top + 40; }), 'laptop: preview and controls side by side');
  ok((await p.textContent('#saveHelp')).includes('Desktop'), 'laptop: save help mentions choosing Desktop');
  await p.screenshot({ path: SH + 'laptop-logo.png' });
  // size change
  await p.fill('#wIn', '8'); await settle(p);
  ok(/· 8 × 2/.test(await stats(p)), 'laptop: width 8 in -> ' + await stats(p));
  await p.fill('#hIn', '1'); await p.press('#hIn', 'Enter'); await settle(p);
  ok(/× 1 in/.test(await stats(p)), 'laptop: height 1 in -> ' + await stats(p));
  await p.click('#unitSeg button[data-u=cm]'); await settle(p);
  ok(/cm$/.test(await stats(p)), 'laptop: cm units -> ' + await stats(p));
  await p.click('#unitSeg button[data-u=in]');
  await p.fill('#wIn', '4'); await p.press('#wIn', 'Enter'); await settle(p);
  // save via save dialog
  await p.fill('#fname', 'Home sign');
  await p.click('#saveBtn'); await p.waitForFunction(() => window.__saved, null, { timeout: 5000 });
  let sv = await p.evaluate(() => window.__saved);
  ok(sv.name === 'Home sign.svg', 'laptop: save dialog suggested name ' + sv.name);
  let v = await validSvg(p, sv.text);
  ok(!v.err && v.root === 'svg' && /in$/.test(v.w) && v.paths >= 1 && v.style === 0, 'laptop: saved SVG valid ' + JSON.stringify(v));
  fs.writeFileSync(__dirname + '/out/saved-laptop.svg', sv.text);
  // silhouette whole shape
  await pick(p, 'silhouette.jpg');
  await p.click('#cutSeg button[data-cut=shape]'); await settle(p);
  ok(await p.isVisible('#tolGroup') && !(await p.isVisible('#thrGroup')), 'laptop: whole shape shows background match slider');
  ok(/^2 pieces/.test(await stats(p)), 'laptop: cat whole shape ' + await stats(p));
  await p.screenshot({ path: SH + 'laptop-cat-shape.png' });
  await p.click('#viewSeg button[data-v=orig]'); ok(await p.isVisible('#origImg'), 'laptop: original view');
  await p.click('#viewSeg button[data-v=cut]');
  // multi colour
  await pick(p, 'photo.jpg');
  await p.click('#modeSeg button[data-mode=multi]'); await settle(p);
  ok(await p.isVisible('#multiOpts'), 'laptop: several colors options');
  let sw = await p.$$eval('.sw', e => e.length);
  ok(sw === 3, 'laptop: 4 colors minus background = ' + sw + ' layers');
  await p.click('#colMinus'); await settle(p); sw = await p.$$eval('.sw', e => e.length);
  ok(sw === 2, 'laptop: 3 colors -> ' + sw + ' layers');
  await p.click('#colPlus'); await settle(p);
  await p.check('#stacked'); await settle(p);
  await p.screenshot({ path: SH + 'laptop-flower.png' });
  // fallback download (no save dialog)
  await p.evaluate(() => { window.__saved = null; });
  // tiny/thin warnings
  await p.click('#modeSeg button[data-mode=one]'); await p.click('#cutSeg button[data-cut=dark]');
  await pick(p, 'lineart.png'); await settle(p);
  ok((await p.isVisible('#warn')) && /thin/.test(await p.textContent('#warn')), 'laptop: thin-line warning shows');
  await p.fill('#weight', '3'); await p.dispatchEvent('#weight', 'input'); await settle(p);
  ok(!(await p.isVisible('#warn')) || !/thin/.test(await p.textContent('#warn')), 'laptop: bolder lines clears warning');
  await p.screenshot({ path: SH + 'laptop-lineart-bold.png' });
  // empty
  await pick(p, 'blank.png');
  ok((await p.isVisible('#warn')) && /Nothing to cut/.test(await p.textContent('#warn')) && await p.isDisabled('#saveBtn'), 'laptop: blank picture -> nothing to cut, save off');
  // sample button
  await p.click('#newBtn').catch(() => {});
  ok(p.errs.length === 0, 'laptop: no console errors ' + p.errs.join(' | '));
  ok(await p.evaluate(() => !!window.Worker), 'worker available');
  await p.context().close();

  // ---------- laptop without save dialog (Safari/Firefox) ----------
  p = await open('laptop', () => { delete window.showSaveFilePicker; });
  await p.click('#sampleBtn'); await p.waitForFunction(() => window.__snip.last && document.querySelector('#busy').hidden, null, { timeout: 15000 });
  ok(/Downloads/.test(await p.textContent('#saveHelp')), 'fallback: help says Downloads');
  ok((await p.inputValue('#fname')) === 'sample cat cut', 'sample: file name from picture ' + await p.inputValue('#fname'));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#saveBtn')]);
  ok(dl.suggestedFilename() === 'sample cat cut.svg', 'fallback: download name ' + dl.suggestedFilename());
  const txt = fs.readFileSync(await dl.path(), 'utf8'); v = await validSvg(p, txt);
  ok(!v.err && v.paths >= 1, 'fallback: downloaded SVG valid');
  ok(p.errs.length === 0, 'fallback: no console errors ' + p.errs.join(' | '));
  await p.context().close();

  // ---------- phone ----------
  p = await open('phone', () => {
    window.__shared = null;
    navigator.canShare = (d) => !!(d && d.files);
    navigator.share = async (d) => { const f = d.files[0]; window.__shared = { name: f.name, type: f.type, text: await f.text() }; };
  });
  await p.screenshot({ path: SH + 'phone-empty.png' });
  ok(await p.isVisible('text=from your photos, camera or files'), 'phone: touch hint');
  await pick(p, 'silhouette.jpg');
  await p.screenshot({ path: SH + 'phone-cat.png' });
  ok((await p.textContent('#saveHelp')).includes('Save to Files'), 'phone: save help mentions Save to Files');
  ok(await p.isVisible('#dlBtn'), 'phone: download-instead link');
  const fits = await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  ok(fits, 'phone: no sideways scrolling');
  await p.tap('#saveBtn'); await p.waitForFunction(() => window.__shared, null, { timeout: 5000 });
  const sh = await p.evaluate(() => window.__shared);
  ok(sh.name === 'silhouette cut.svg' && sh.type === 'image/svg+xml', 'phone: shared file ' + sh.name + ' ' + sh.type);
  v = await validSvg(p, sh.text); ok(!v.err && v.paths >= 1, 'phone: shared SVG valid');
  const [dl2] = await Promise.all([p.waitForEvent('download'), p.tap('#dlBtn')]);
  ok(/\.svg$/.test(dl2.suggestedFilename()), 'phone: download instead works');
  await p.tap('#modeSeg button[data-mode=multi]'); await settle(p);
  const sws = await p.$$eval('.sw i', e => e.map(x => x.style.background));
  ok(sws.length === 2, 'phone: cat in colors = ' + sws.length + ' layers (body + eyes, no edge ring)');
  // white inside the picture stays, outside background goes (Brian's jackrabbit)
  await pick(p, 'mascot.jpg'); await p.tap('#colMinus'); await settle(p);
  let mw = await p.$$eval('.sw i', e => e.map(x => x.style.background));
  ok(mw.length === 3 && mw.some(c => /254|255/.test(c)), 'phone: mascot keeps inside white as a layer: ' + mw.join(' '));
  ok(await p.isVisible('#keepInner'), 'phone: keep inside option shows');
  await p.uncheck('#keepInner'); await settle(p);
  mw = await p.$$eval('.sw i', e => e.length); ok(mw === 2, 'phone: untick keep inside -> ' + mw + ' layers');
  await p.check('#keepInner'); await settle(p);
  await p.uncheck('#skipBg'); await settle(p);
  ok(!(await p.isVisible('#keepInner')), 'phone: keep inside hides when background is kept');
  await p.check('#skipBg'); await settle(p);
  await p.screenshot({ path: SH + 'phone-mascot.png' });
  await p.evaluate(() => document.querySelector('#panel').scrollIntoView());
  await p.screenshot({ path: SH + 'phone-controls.png', fullPage: true });
  ok(p.errs.length === 0, 'phone: no console errors ' + p.errs.join(' | '));
  await b.close();
  console.log((n - fails) + '/' + n + ' passed'); process.exit(fails ? 1 : 0);
})();
