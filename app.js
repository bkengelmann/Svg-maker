/* Snip: picture -> Cricut cut file (SVG). Everything runs on the device. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var KEY = 'snip.v1';
  var CLEAN = [0, 1 / 64, 1 / 32, 3 / 64, 1 / 16, 5 / 64, 3 / 32, 1 / 8, 5 / 32, 3 / 16, 1 / 4];
  var CLEAN_IN = ['Off', '1/64 in', '1/32 in', '3/64 in', '1/16 in', '5/64 in', '3/32 in', '1/8 in', '5/32 in', '3/16 in', '1/4 in'];
  var CUT_HELP = {
    dark: 'Keeps the dark parts of the picture, like black text or a drawing on white.',
    light: 'Keeps the light parts, like white letters on a dark background.',
    shape: 'Removes the background around the edges and keeps the whole outline as one solid shape.'
  };

  var S = {
    mode: 'one', cut: 'dark', threshold: -1, bgTol: 30, colors: 4, skipBg: true, keepInner: true, stacked: false,
    clean: 3, smooth: 4, weight: 0, widthIn: 4, unit: 'in'
  };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || '{}'); for (var k in saved) if (k in S && k !== 'threshold') S[k] = saved[k]; } catch (e) {}
  function persist() { try { var c = {}; for (var k in S) if (k !== 'threshold') c[k] = S[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }

  var img = null, last = null, jobId = 0, worker = null, workerOK = false, timer = null, origUrl = null;
  var view = 'cut';

  // ---------- worker ----------
  try {
    worker = new Worker('worker.js?v=2');
    worker.onmessage = function (e) { workerOK = true; onResult(e.data.id, e.data.res); };
    worker.onerror = function () { worker = null; if (img) run(true); };
  } catch (e) { worker = null; }
  var sentImg = false;

  function opts() {
    return {
      mode: S.mode, cut: S.cut, threshold: S.threshold, bgTol: S.bgTol, colors: S.colors, skipBg: S.skipBg, keepInner: S.keepInner,
      stacked: S.stacked, cleanup: CLEAN[S.clean], smooth: S.smooth, weight: S.weight, widthIn: S.widthIn,
      name: fileName()
    };
  }
  function run(force) {
    if (!img) return;
    clearTimeout(timer);
    timer = setTimeout(function () {
      var id = ++jobId; $('busy').hidden = false;
      if (worker) {
        worker.postMessage(sentImg && !force ? { id: id, opts: opts() } : { id: id, img: img, opts: opts() });
        sentImg = true;
      } else {
        setTimeout(function () {
          var r; try { r = SnipEngine.process(img, opts()); } catch (err) { r = { error: 'failed', message: String(err) }; }
          onResult(id, r);
        }, 10);
      }
    }, force ? 0 : 140);
  }

  function onResult(id, res) {
    if (id !== jobId) return;
    $('busy').hidden = true;
    last = res;
    var warn = $('warn'); warn.hidden = true; warn.className = 'warn';
    if (res.error) {
      $('preview').innerHTML = '';
      $('stats').textContent = '';
      warn.hidden = false; warn.classList.add('bad');
      warn.textContent = res.error === 'empty'
        ? (S.mode === 'one' && S.cut !== 'shape' ? 'Nothing to cut with these settings. Try moving the darkness cutoff, or switch Dark parts and Light parts.' : 'Nothing to cut with these settings. Try another style or less clean up.')
        : 'Something went wrong tracing this picture. Try a smaller or simpler picture.';
      $('saveBtn').disabled = true; $('dlBtn').disabled = true;
      if (res.threshold != null) setThrUI(res.threshold);
      return;
    }
    $('saveBtn').disabled = false; $('dlBtn').disabled = false;
    if (res.threshold != null) setThrUI(res.threshold);
    var pv = $('preview');
    pv.className = 'preview ' + (S.mode === 'one' ? 'one' : 'multi');
    pv.innerHTML = res.svg.replace(/<\?xml[^>]*>\s*/, '');
    var svg = pv.querySelector('svg');
    svg.removeAttribute('width'); svg.removeAttribute('height');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.style.aspectRatio = res.px.w + ' / ' + res.px.h;
    svg.style.width = res.px.w >= res.px.h ? '100%' : 'auto';
    svg.style.height = res.px.w >= res.px.h ? 'auto' : '100%';
    requestAnimationFrame(fitGrid);
    // stats
    var n = res.pieces;
    $('stats').textContent = n + (n === 1 ? ' piece' : ' pieces') + ' · ' + fmt(res.widthIn) + ' × ' + fmt(res.heightIn) + ' ' + S.unit;
    var notes = [];
    if (res.tiny > 0) notes.push(res.tiny + (res.tiny === 1 ? ' piece is' : ' pieces are') + ' smaller than 1/8 in, which can be hard to cut and weed. Raise "Clean up tiny bits" or make it bigger.');
    if (res.thin >= 0.6) notes.push('Much of this design is very thin. Try "Line thickness" toward Bolder, or make it bigger, so the lines cut cleanly.');
    if (res.pieces > 150) notes.push('That\'s a lot of separate pieces. A simpler picture or more clean up will be easier to weed.');
    if (notes.length) { warn.hidden = false; warn.textContent = notes.join(' '); }
    // swatches
    var sw = $('swatches'); sw.innerHTML = '';
    if (S.mode === 'multi') res.layers.forEach(function (L) {
      var el = document.createElement('span'); el.className = 'sw';
      el.innerHTML = '<i style="background:' + L.color + '"></i>' + L.pieces + (L.pieces === 1 ? ' piece' : ' pieces');
      sw.appendChild(el);
    });
    if (document.activeElement !== $('wIn')) $('wIn').value = fmt(res.widthIn);
    if (document.activeElement !== $('hIn')) $('hIn').value = fmt(res.heightIn);
  }

  // line the mat grid up with the design, one big square = 1 inch (or 1 cm)
  function fitGrid() {
    var svg = $('preview').querySelector('svg'); if (!svg || !last || last.error) return;
    var r = svg.getBoundingClientRect(), m = $('mat').getBoundingClientRect();
    if (!r.width) return;
    var unitsWide = S.unit === 'cm' ? last.widthIn * 2.54 : last.widthIn;
    var cell = r.width / unitsWide, mat = $('mat');
    mat.style.setProperty('--cell', cell.toFixed(2) + 'px');
    mat.style.setProperty('--ox', (r.left - m.left).toFixed(1) + 'px');
    mat.style.setProperty('--oy', (r.top - m.top).toFixed(1) + 'px');
  }
  window.addEventListener('resize', function () { requestAnimationFrame(fitGrid); });

  function fmt(inches) {
    var v = S.unit === 'cm' ? inches * 2.54 : inches;
    return (Math.round(v * 100) / 100).toString();
  }
  function parseLen(str) {
    var v = parseFloat(String(str).replace(',', '.'));
    if (!isFinite(v) || v <= 0) return null;
    return S.unit === 'cm' ? v / 2.54 : v;
  }

  // ---------- loading pictures ----------
  function decode(blob) {
    if (window.createImageBitmap && !/svg/.test(blob.type)) {
      return createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(function () { return viaImg(blob); });
    }
    return viaImg(blob);
  }
  function viaImg(blob) {
    return new Promise(function (res, rej) {
      var im = new Image(), u = URL.createObjectURL(blob);
      im.onload = function () { res(im); setTimeout(function () { URL.revokeObjectURL(u); }, 1000); };
      im.onerror = function () { rej(new Error('decode')); };
      im.src = u;
    });
  }

  function loadBlob(blob, name) {
    if (!blob || !/^image\//.test(blob.type || 'image/')) { toast('That doesn\'t look like a picture.'); return; }
    toast('Opening picture…');
    decode(blob).then(function (bmp) {
      var w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
      if (!w || !h) throw new Error('size');
      var big = Math.max(w, h), target = big > 1600 ? 1600 : (big < 1000 ? 1000 : big);
      var sc = target / big, cw = Math.max(1, Math.round(w * sc)), ch = Math.max(1, Math.round(h * sc));
      var c = document.createElement('canvas'); c.width = cw; c.height = ch;
      var ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, cw, ch);
      if (bmp.close) bmp.close();
      var data = ctx.getImageData(0, 0, cw, ch);
      img = { width: cw, height: ch, data: data.data };
      if (origUrl) URL.revokeObjectURL(origUrl);
      origUrl = URL.createObjectURL(blob); $('origImg').src = origUrl;
      if (name) $('fname').value = name.replace(/\.[a-z0-9]+$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) + ' cut';
      S.threshold = -1; sentImg = false;
      showResult(true);
      run(true);
      toast('');
    }).catch(function () {
      toast('This picture couldn\'t be opened here. Try a JPG or PNG.');
    });
  }

  function showResult(on) {
    $('empty').hidden = on; $('result').hidden = !on; $('panel').hidden = !on; $('newBtn').hidden = !on;
    document.querySelector('.layout').classList.toggle('solo', !on);
    if (on) setView('cut');
  }

  $('file').addEventListener('change', function () { var f = this.files && this.files[0]; if (f) loadBlob(f, f.name); this.value = ''; });
  $('newBtn').addEventListener('click', function () { $('file').click(); });
  $('sampleBtn').addEventListener('click', function () {
    fetch('samples/sample.jpg').then(function (r) { return r.blob(); }).then(function (b) { loadBlob(b, 'sample cat.jpg'); });
  });
  var drop = $('drop'), stage = $('stage');
  ['dragenter', 'dragover'].forEach(function (ev) { stage.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { stage.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  stage.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) loadBlob(f, f.name); });
  document.addEventListener('paste', function (e) {
    var items = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) if (items[i].type.indexOf('image/') === 0) {
      if (document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.type === 'text') return;
      loadBlob(items[i].getAsFile(), 'pasted picture.png'); e.preventDefault(); return;
    }
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) $('pasteKey').textContent = '⌘';

  // ---------- controls ----------
  function seg(id, attr, onPick) {
    var box = $(id);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !box.contains(b)) return;
      onPick(b.getAttribute(attr)); syncUI(); persist(); run();
    });
  }
  seg('modeSeg', 'data-mode', function (v) { S.mode = v; });
  seg('cutSeg', 'data-cut', function (v) { S.cut = v; S.threshold = -1; });
  seg('unitSeg', 'data-u', function (v) { S.unit = v; });
  $('viewSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setView(b.dataset.v); });
  function setView(v) {
    view = v;
    [].forEach.call($('viewSeg').children, function (b) { b.classList.toggle('on', b.dataset.v === v); });
    $('origImg').hidden = v !== 'orig';
  }

  function slider(id, key, cast) {
    $(id).addEventListener('input', function () { S[key] = cast(this.value); syncUI(); run(); });
    $(id).addEventListener('change', persist);
  }
  slider('tol', 'bgTol', Number);
  slider('clean', 'clean', Number);
  slider('smooth', 'smooth', Number);
  slider('weight', 'weight', Number);
  $('thr').addEventListener('input', function () { S.threshold = Number(this.value); $('autoBtn').classList.remove('on'); run(); });
  $('autoBtn').addEventListener('click', function () { S.threshold = -1; this.classList.add('on'); run(); });
  function setThrUI(t) { $('thr').value = t; $('autoBtn').classList.toggle('on', S.threshold < 0); }

  $('colMinus').addEventListener('click', function () { if (S.colors > 2) { S.colors--; syncUI(); persist(); run(); } });
  $('colPlus').addEventListener('click', function () { if (S.colors < 6) { S.colors++; syncUI(); persist(); run(); } });
  $('skipBg').addEventListener('change', function () { S.skipBg = this.checked; $('keepInnerRow').hidden = !S.skipBg; persist(); run(); });
  $('keepInner').addEventListener('change', function () { S.keepInner = this.checked; persist(); run(); });
  $('stacked').addEventListener('change', function () { S.stacked = this.checked; persist(); run(); });

  function sizeInput(id, isH) {
    var el = $(id);
    function apply() {
      var v = parseLen(el.value); if (v == null) return;
      if (isH) { if (!last || last.error) return; v = v * last.px.w / last.px.h; }
      v = Math.max(0.25, Math.min(100, v));
      if (Math.abs(v - S.widthIn) < 1e-4) return;
      S.widthIn = v; persist(); run();
    }
    el.addEventListener('input', apply);
    el.addEventListener('change', function () { apply(); if (last && !last.error) { $('wIn').value = fmt(last.widthIn); $('hIn').value = fmt(last.heightIn); } });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter') el.blur(); });
  }
  sizeInput('wIn', false); sizeInput('hIn', true);
  $('fname').addEventListener('keydown', function (e) { if (e.key === 'Enter') this.blur(); });

  function syncUI() {
    [].forEach.call($('modeSeg').children, function (b) { b.classList.toggle('on', b.dataset.mode === S.mode); });
    [].forEach.call($('cutSeg').children, function (b) { b.classList.toggle('on', b.dataset.cut === S.cut); });
    [].forEach.call($('unitSeg').children, function (b) { b.classList.toggle('on', b.dataset.u === S.unit); });
    $('oneOpts').hidden = S.mode !== 'one'; $('multiOpts').hidden = S.mode !== 'multi';
    $('thrGroup').hidden = S.cut === 'shape'; $('tolGroup').hidden = S.cut !== 'shape';
    $('cutHelp').textContent = CUT_HELP[S.cut];
    $('tol').value = S.bgTol; $('clean').value = S.clean; $('smooth').value = S.smooth; $('weight').value = S.weight;
    $('colOut').textContent = S.colors; $('skipBg').checked = S.skipBg; $('keepInner').checked = S.keepInner !== false; $('keepInnerRow').hidden = !S.skipBg; $('stacked').checked = S.stacked;
    $('cleanVal').textContent = S.unit === 'cm' && S.clean ? (CLEAN[S.clean] * 25.4).toFixed(1) + ' mm' : CLEAN_IN[S.clean];
    $('weightVal').textContent = S.weight === 0 ? 'As drawn' : (S.weight > 0 ? 'Bolder +' + S.weight : 'Thinner ' + S.weight);
    if (last && !last.error) {
      $('wIn').value = fmt(last.widthIn); $('hIn').value = fmt(last.heightIn);
      var n = last.pieces;
      $('stats').textContent = n + (n === 1 ? ' piece' : ' pieces') + ' · ' + fmt(last.widthIn) + ' × ' + fmt(last.heightIn) + ' ' + S.unit;
      requestAnimationFrame(fitGrid);
    } else $('wIn').value = fmt(S.widthIn);
  }

  // ---------- saving ----------
  function fileName() {
    var n = ($('fname').value || 'cut file').replace(/\.svg$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'cut file';
    return n.slice(0, 80);
  }
  var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  var canShareFiles = false;
  try { canShareFiles = !!(navigator.canShare && navigator.canShare({ files: [new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' })] })); } catch (e) {}
  var useShare = coarse && canShareFiles;
  var usePicker = !useShare && typeof window.showSaveFilePicker === 'function';
  $('saveHelp').textContent = useShare
    ? 'Opens the share menu. Choose "Save to Files" and pick a folder, then upload it in Design Space.'
    : usePicker
      ? 'You\'ll choose where it goes, like your Desktop.'
      : 'It goes to your Downloads folder (your browser may ask where to save it). From there you can drag it to your Desktop.';
  $('dlBtn').hidden = !useShare;

  function currentFile() {
    if (!last || last.error) return null;
    var svg = last.svg.replace(/<title>[^<]*<\/title>/, '<title>' + fileName().replace(/[<&>]/g, '') + '</title>');
    var name = fileName() + '.svg';
    return { name: name, blob: new Blob([svg], { type: 'image/svg+xml' }) };
  }

  $('saveBtn').addEventListener('click', function () {
    var f = currentFile(); if (!f) return;
    if (useShare) {
      var file = new File([f.blob], f.name, { type: 'image/svg+xml' });
      navigator.share({ files: [file] }).then(function () { toast('Saved. Now upload it in Design Space.'); })
        .catch(function (e) { if (!e || e.name !== 'AbortError') download(f); });
      return;
    }
    if (usePicker) {
      window.showSaveFilePicker({ suggestedName: f.name, types: [{ description: 'SVG cut file', accept: { 'image/svg+xml': ['.svg'] } }] })
        .then(function (h) { return h.createWritable().then(function (w) { return w.write(f.blob).then(function () { return w.close(); }); }); })
        .then(function () { toast('Saved ' + f.name); })
        .catch(function (e) { if (!e || e.name !== 'AbortError') download(f); });
      return;
    }
    download(f);
  });
  $('dlBtn').addEventListener('click', function () { var f = currentFile(); if (f) download(f); });

  function download(f) {
    var u = URL.createObjectURL(f.blob), a = document.createElement('a');
    a.href = u; a.download = f.name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 30000);
    toast('Downloaded ' + f.name);
  }

  var tt = null;
  function toast(msg) {
    var t = $('toast'); clearTimeout(tt);
    if (!msg) { t.classList.remove('show'); return; }
    t.textContent = msg; t.classList.add('show');
    tt = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  syncUI();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  window.__snip = { S: S, get last() { return last; }, loadBlob: loadBlob };
})();
