/* Snip engine: picture -> clean cut-file SVG.
   Runs in a Web Worker in the app, and in Node for tests.
   Tracing by potrace (vendor/potrace.js, GPL-2.0). */
(function (root) {
  'use strict';

  function lib() {
    var L = (typeof self !== 'undefined' && self.PotraceLib) || root.PotraceLib;
    if (!L) throw new Error('potrace not loaded');
    return L;
  }

  // ---------- helpers ----------
  function lum(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

  function otsu(hist, total) {
    var sum = 0, i;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    var sumB = 0, wB = 0, best = 0, t = 128;
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      var wF = total - wB; if (!wF) break;
      sumB += i * hist[i];
      var mB = sumB / wB, mF = (sum - sumB) / wF;
      var between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; t = i; }
    }
    return t;
  }

  // luminance with transparency composited over white
  function luminance(img) {
    var n = img.width * img.height, d = img.data, out = new Uint8Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) {
      var a = d[j + 3] / 255;
      out[i] = Math.round(lum(255 + (d[j] - 255) * a, 255 + (d[j + 1] - 255) * a, 255 + (d[j + 2] - 255) * a));
    }
    return out;
  }

  function autoThreshold(img) {
    var L = luminance(img), hist = new Float64Array(256), n = 0, d = img.data;
    for (var i = 0; i < L.length; i++) { if (d[i * 4 + 3] >= 128) { hist[L[i]]++; n++; } }
    if (!n) return 128;
    return otsu(hist, n);
  }

  // separable box blur of a float field, radius r, repeated 3x ~ gaussian
  function blurField(f, w, h, r) {
    if (r < 1) return f;
    var tmp = new Float32Array(w * h), a = f, pass, x, y, acc, i;
    var win = 2 * r + 1;
    for (pass = 0; pass < 3; pass++) {
      for (y = 0; y < h; y++) {
        var row = y * w; acc = 0;
        for (x = -r; x <= r; x++) acc += a[row + Math.min(w - 1, Math.max(0, x))];
        for (x = 0; x < w; x++) {
          tmp[row + x] = acc / win;
          acc += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
        }
      }
      var out = new Float32Array(w * h);
      for (x = 0; x < w; x++) {
        acc = 0;
        for (y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (y = 0; y < h; y++) {
          out[y * w + x] = acc / win;
          acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
        }
      }
      a = out;
    }
    return a;
  }

  function smoothMask(m, w, h, r) {
    if (r < 1) return m;
    var f = new Float32Array(w * h);
    for (var i = 0; i < f.length; i++) f[i] = m[i];
    f = blurField(f, w, h, r);
    var out = new Uint8Array(w * h);
    for (i = 0; i < f.length; i++) out[i] = f[i] >= 0.5 ? 1 : 0;
    return out;
  }

  // exact squared euclidean distance transform (Felzenszwalb)
  function edt(feature, w, h) {
    var INF = 1e20, n = Math.max(w, h);
    var f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    var g = new Float64Array(w * h), x, y, i;
    for (i = 0; i < w * h; i++) g[i] = feature[i] ? 0 : INF;
    function pass(len) {
      var k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (var q = 1; q < len; q++) {
        var s;
        while (true) {
          s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
          if (s <= z[k]) { k--; if (k < 0) { k = 0; break; } } else break;
        }
        k++; v[k] = q; z[k] = s; z[k + 1] = INF;
      }
      k = 0;
      for (q = 0; q < len; q++) {
        while (z[k + 1] < q) k++;
        d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
      }
    }
    for (x = 0; x < w; x++) {
      for (y = 0; y < h; y++) f[y] = g[y * w + x];
      pass(h);
      for (y = 0; y < h; y++) g[y * w + x] = d[y];
    }
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) f[x] = g[y * w + x];
      pass(w);
      for (x = 0; x < w; x++) g[y * w + x] = d[x];
    }
    return g;
  }

  // grow (r>0) or shrink (r<0) the shape by r pixels
  function offsetMask(m, w, h, r) {
    if (!r) return m;
    var out = new Uint8Array(w * h), i, dist;
    if (r > 0) {
      dist = edt(m, w, h);
      for (i = 0; i < out.length; i++) out[i] = dist[i] <= r * r ? 1 : 0;
    } else {
      var inv = new Uint8Array(w * h);
      for (i = 0; i < inv.length; i++) inv[i] = m[i] ? 0 : 1;
      dist = edt(inv, w, h);
      for (i = 0; i < out.length; i++) out[i] = (m[i] && dist[i] > r * r) ? 1 : 0;
    }
    return out;
  }

  // label connected components; returns {labels, sizes, touches, count}
  function components(m, w, h, value, eight) {
    var n = w * h, labels = new Int32Array(n), stack = new Int32Array(n), sizes = [0], touches = [false], ext = [0], count = 0;
    for (var s = 0; s < n; s++) {
      if (m[s] !== value || labels[s]) continue;
      count++; var size = 0, touch = false, sp = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      stack[sp++] = s; labels[s] = count;
      while (sp) {
        var p = stack[--sp], x = p % w, y = (p - x) / w; size++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touch = true;
        for (var dy = -1; dy <= 1; dy++) {
          var ny = y + dy; if (ny < 0 || ny >= h) continue;
          for (var dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            if (!eight && dx && dy) continue;
            var nx = x + dx; if (nx < 0 || nx >= w) continue;
            var q = ny * w + nx;
            if (m[q] === value && !labels[q]) { labels[q] = count; stack[sp++] = q; }
          }
        }
      }
      sizes.push(size); touches.push(touch); ext.push(Math.max(x1 - x0, y1 - y0) + 1);
    }
    return { labels: labels, sizes: sizes, touches: touches, ext: ext, count: count };
  }

  // drop specks smaller than minArea and fill pinholes smaller than minArea
  function cleanMask(m, w, h, minArea) {
    var out = new Uint8Array(m), i, c;
    if (minArea > 1) {
      c = components(out, w, h, 1, true);
      for (i = 0; i < out.length; i++) if (out[i] && c.sizes[c.labels[i]] < minArea) out[i] = 0;
      c = components(out, w, h, 0, false);
      for (i = 0; i < out.length; i++) if (!out[i] && !c.touches[c.labels[i]] && c.sizes[c.labels[i]] < minArea) out[i] = 1;
    }
    return out;
  }

  function countPieces(m, w, h) { return components(m, w, h, 1, true).count; }

  function bbox(m, w, h) {
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (m[y * w + x]) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  function unionBox(a, b) {
    if (!a) return b; if (!b) return a;
    var x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x: x, y: y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
  }

  // ---------- masks ----------
  function colorDist2(d, j, c) {
    var dr = d[j] - c[0], dg = d[j + 1] - c[1], db = d[j + 2] - c[2];
    return 2 * dr * dr + 4 * dg * dg + 3 * db * db; // rough perceptual weighting
  }

  function borderColor(img) {
    var w = img.width, h = img.height, d = img.data, bins = {}, best = null, bestN = 0;
    function add(x, y) {
      var j = (y * w + x) * 4; if (d[j + 3] < 128) return;
      var key = (d[j] >> 4) + ',' + (d[j + 1] >> 4) + ',' + (d[j + 2] >> 4);
      var b = bins[key] || (bins[key] = { n: 0, r: 0, g: 0, b: 0 });
      b.n++; b.r += d[j]; b.g += d[j + 1]; b.b += d[j + 2];
      if (b.n > bestN) { bestN = b.n; best = b; }
    }
    for (var x = 0; x < w; x++) { add(x, 0); add(x, h - 1); }
    for (var y = 0; y < h; y++) { add(0, y); add(w - 1, y); }
    if (!best) return null;
    return [best.r / best.n, best.g / best.n, best.b / best.n];
  }

  // everything except the background that touches the edges.
  // Grows from the border through pixels that change gently (so gradients and
  // noisy photo backgrounds go too), but stops at real edges.
  function shapeMask(img, tol) {
    var w = img.width, h = img.height, n = w * h, d = img.data, i;
    var R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A = new Uint8Array(n);
    for (i = 0; i < n; i++) { R[i] = d[i * 4]; G[i] = d[i * 4 + 1]; B[i] = d[i * 4 + 2]; A[i] = d[i * 4 + 3] >= 128 ? 1 : 0; }
    var br = Math.max(1, Math.round(Math.max(w, h) / 500));
    R = blurField(R, w, h, br); G = blurField(G, w, h, br); B = blurField(B, w, h, br);
    var bg = borderColor(img);
    var local2 = Math.pow(Math.max(3, tol * 0.3), 2), global2 = Math.pow(tol * 4, 2);
    function dist2(p, q) { var a = R[p] - R[q], b = G[p] - G[q], c = B[p] - B[q]; return a * a + b * b + c * c; }
    function refDist2(p) { if (!bg) return 0; var a = R[p] - bg[0], b = G[p] - bg[1], c = B[p] - bg[2]; return a * a + b * b + c * c; }
    var isBg = new Uint8Array(n), stack = new Int32Array(n), sp = 0;
    function seed(p) { if (isBg[p]) return; if (!A[p] || refDist2(p) <= global2 * 0.25) { isBg[p] = 1; stack[sp++] = p; } }
    for (var x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
    for (var y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
    function grow(p, q) {
      if (isBg[q]) return;
      if (!A[q] || (A[p] && dist2(p, q) <= local2 && refDist2(q) <= global2)) { isBg[q] = 1; stack[sp++] = q; }
    }
    while (sp) {
      var p = stack[--sp], px = p % w, py = (p - px) / w;
      if (px > 0) grow(p, p - 1); if (px < w - 1) grow(p, p + 1);
      if (py > 0) grow(p, p - w); if (py < h - 1) grow(p, p + w);
    }
    var m = new Uint8Array(n);
    for (i = 0; i < n; i++) m[i] = isBg[i] ? 0 : 1;
    return m;
  }

  function toneMask(img, threshold, light) {
    var L = luminance(img), d = img.data, m = new Uint8Array(L.length);
    for (var i = 0; i < L.length; i++) {
      if (d[i * 4 + 3] < 128) { m[i] = 0; continue; }
      m[i] = light ? (L[i] > threshold ? 1 : 0) : (L[i] <= threshold ? 1 : 0);
    }
    return m;
  }

  // k-means colour reduction; returns {centers, assign(Int16Array, -1 = transparent)}
  function quantize(img, k, skip) {
    var w = img.width, h = img.height, n = w * h, d = img.data;
    var idx = [], step = Math.max(1, Math.floor(n / 30000)), i, j, c;
    for (i = 0; i < n; i += step) if (d[i * 4 + 3] >= 128 && !(skip && skip[i])) idx.push(i * 4);
    if (!idx.length) return null;
    // k-means++ style seeding (deterministic)
    var centers = [[d[idx[0]], d[idx[0] + 1], d[idx[0] + 2]]];
    var dmin = new Float64Array(idx.length).fill(Infinity);
    while (centers.length < k) {
      var last = centers[centers.length - 1], far = -1, farI = 0;
      for (j = 0; j < idx.length; j++) {
        var dd = colorDist2(d, idx[j], last); if (dd < dmin[j]) dmin[j] = dd;
        if (dmin[j] > far) { far = dmin[j]; farI = j; }
      }
      if (far <= 0) break;
      centers.push([d[idx[farI]], d[idx[farI] + 1], d[idx[farI] + 2]]);
    }
    k = centers.length;
    var lab = new Int16Array(idx.length);
    for (var it = 0; it < 12; it++) {
      var sums = []; for (c = 0; c < k; c++) sums.push([0, 0, 0, 0]);
      for (j = 0; j < idx.length; j++) {
        var best = 0, bd = Infinity;
        for (c = 0; c < k; c++) { var e = colorDist2(d, idx[j], centers[c]); if (e < bd) { bd = e; best = c; } }
        lab[j] = best; var s = sums[best]; s[0] += d[idx[j]]; s[1] += d[idx[j] + 1]; s[2] += d[idx[j] + 2]; s[3]++;
      }
      var moved = 0;
      for (c = 0; c < k; c++) if (sums[c][3]) {
        var nc = [sums[c][0] / sums[c][3], sums[c][1] / sums[c][3], sums[c][2] / sums[c][3]];
        moved += Math.abs(nc[0] - centers[c][0]) + Math.abs(nc[1] - centers[c][1]) + Math.abs(nc[2] - centers[c][2]);
        centers[c] = nc;
      }
      if (moved < 1) break;
    }
    var assign = new Int16Array(n);
    for (i = 0; i < n; i++) {
      j = i * 4; if (d[j + 3] < 128) { assign[i] = -1; continue; }
      var b2 = 0, bd2 = Infinity;
      for (c = 0; c < k; c++) { var e2 = colorDist2(d, j, centers[c]); if (e2 < bd2) { bd2 = e2; b2 = c; } }
      assign[i] = b2;
    }
    return { centers: centers, assign: assign };
  }

  // A colour that only shows up as hairline rings (the soft, anti-aliased edge
  // between two colours) is not a real colour, and too thin to cut anyway.
  function haloClusters(q, w, h) {
    var k = q.centers.length, n = w * h, out = [], c, p;
    for (c = 0; c < k; c++) {
      var m = new Uint8Array(n), cnt = 0;
      for (p = 0; p < n; p++) if (q.assign[p] === c) { m[p] = 1; cnt++; }
      if (!cnt) continue;
      var inv = new Uint8Array(n); for (p = 0; p < n; p++) inv[p] = m[p] ? 0 : 1;
      var dist = edt(inv, w, h), thin = 0;
      for (p = 0; p < n; p++) if (m[p] && dist[p] <= 9) thin++;
      if (thin >= 0.7 * cnt) out.push(c);
    }
    return out;
  }

  function quantizeClean(img, k) {
    var w = img.width, h = img.height, n = w * h, d = img.data, p, c;
    var q = quantize(img, k); if (!q) return q;
    var halo = haloClusters(q, w, h);
    if (!halo.length) return q;
    // try again without the edge pixels, so a real colour gets the slot
    var skip = new Uint8Array(n);
    for (p = 0; p < n; p++) if (halo.indexOf(q.assign[p]) >= 0) skip[p] = 1;
    q = quantize(img, k, skip);
    halo = haloClusters(q, w, h);
    if (!halo.length || halo.length >= q.centers.length) return q;
    // still there: give those pixels to the nearest real colour
    var keep = [], remap = [];
    for (c = 0; c < q.centers.length; c++) if (halo.indexOf(c) < 0) { remap[c] = keep.length; keep.push(q.centers[c]); }
    for (p = 0; p < n; p++) {
      var a = q.assign[p]; if (a < 0) continue;
      if (halo.indexOf(a) < 0) { q.assign[p] = remap[a]; continue; }
      var best = 0, bd = Infinity;
      for (c = 0; c < keep.length; c++) { var e = colorDist2(d, p * 4, keep[c]); if (e < bd) { bd = e; best = c; } }
      q.assign[p] = best;
    }
    q.centers = keep;
    return q;
  }

  function hex(c) {
    return '#' + c.map(function (v) { var s = Math.round(Math.max(0, Math.min(255, v))).toString(16); return s.length < 2 ? '0' + s : s; }).join('');
  }

  // ---------- tracing ----------
  function trace(m, w, h, box, smooth) {
    var P = lib(), bm = new P.Bitmap(box.w, box.h);
    for (var y = 0; y < box.h; y++) {
      var src = (y + box.y) * w + box.x, dst = y * box.w;
      for (var x = 0; x < box.w; x++) bm.data[dst + x] = m[src + x] ? 0 : 255;
    }
    var pt = new P.Potrace({
      threshold: 128, turdSize: 2, optCurve: true,
      alphaMax: 0.75 + 0.05 * smooth, optTolerance: 0.2 + 0.02 * smooth
    });
    pt._luminanceData = bm; pt._imageLoaded = true;
    pt.getPathTag('black');
    return pt._pathlist.map(function (p) { return P.utils.renderCurve(p.curve); }).join(' ');
  }

  // Stacked layering: each layer fills in the holes where upper colours sit,
  // and reaches ~1/32 in under neighbouring upper colours, so no gaps show.
  function stackLayers(layers, w, h, overlap) {
    var n = w * h, i, j, p;
    for (i = 0; i < layers.length - 1; i++) {
      var above = new Uint8Array(n);
      for (j = i + 1; j < layers.length; j++) { var u = layers[j].mask; for (p = 0; p < n; p++) if (u[p]) above[p] = 1; }
      var m = new Uint8Array(layers[i].mask);
      var c = components(m, w, h, 0, false), cover = new Float64Array(c.count + 1);
      for (p = 0; p < n; p++) if (!m[p] && above[p]) cover[c.labels[p]]++;
      for (p = 0; p < n; p++) if (!m[p]) { var l = c.labels[p]; if (!c.touches[l] && cover[l] >= 0.85 * c.sizes[l]) m[p] = 1; }
      var grown = offsetMask(m, w, h, overlap);
      for (p = 0; p < n; p++) if (grown[p] && above[p]) m[p] = 1;
      layers[i].mask = m;
    }
  }

  var qCache = { img: null, k: 0, q: null };

  var DEFAULTS = {
    mode: 'one',          // 'one' | 'multi'
    cut: 'dark',          // 'dark' | 'light' | 'shape'
    threshold: -1,        // -1 = auto
    bgTol: 30,            // background match for 'shape'
    colors: 4,            // multi
    skipBg: true,         // multi: leave out the background colour
    keepInner: true,      // multi: keep that colour where it is closed inside the picture
    stacked: false,       // multi: each layer fills in under the ones above
    cleanup: 0.06,        // inches: drop pieces/holes smaller than this across
    smooth: 4,            // 0..10
    weight: 0,            // -3..3 steps of 0.015 in
    widthIn: 4,           // output width in inches
    color: '#111111',     // one-colour fill
    name: 'cut file'
  };

  function process(img, options) {
    var o = {}, k;
    for (k in DEFAULTS) o[k] = DEFAULTS[k];
    for (k in options || {}) if (options[k] !== undefined) o[k] = options[k];
    var w = img.width, h = img.height, t0 = Date.now();
    var layers = [], usedThreshold = null;

    if (o.mode === 'multi') {
      var kq = Math.max(2, Math.min(8, o.colors | 0));
      if (qCache.img !== img || qCache.k !== kq) { qCache = { img: img, k: kq, q: quantizeClean(img, kq) }; }
      var q = qCache.q;
      if (!q) return { error: 'empty' };
      var kk = q.centers.length, masks = [], areas = [], c, i;
      for (c = 0; c < kk; c++) { masks.push(new Uint8Array(w * h)); areas.push(0); }
      for (i = 0; i < w * h; i++) { var a = q.assign[i]; if (a >= 0) { masks[a][i] = 1; areas[a]++; } }
      var order = [];
      for (c = 0; c < kk; c++) order.push(c);
      if (o.skipBg) {
        var bc = borderColor(img), bgc = -1;
        if (bc) {
          var counts = new Array(kk).fill(0), tot = 0;
          var addB = function (p) { var a2 = q.assign[p]; tot++; if (a2 >= 0) counts[a2]++; };
          for (var x = 0; x < w; x++) { addB(x); addB((h - 1) * w + x); }
          for (var y = 0; y < h; y++) { addB(y * w); addB(y * w + w - 1); }
          var top = 0; for (c = 1; c < kk; c++) if (counts[c] > counts[top]) top = c;
          if (counts[top] >= 0.4 * tot) bgc = top;
        }
        // the main background colour, plus any other colour that also runs along
        // much of the edge (a shaded or gradient background splits into two)
        if (bgc >= 0) {
          var removed = order.filter(function (c2) { return c2 === bgc || (counts[c2] >= 0.25 * tot && order.length > 2); });
          order = order.filter(function (c2) { return removed.indexOf(c2) < 0; });
          // Only the background that reaches the edge goes. The same colour
          // closed inside the picture (an eye highlight, teeth, a white gap
          // between outline and fill) stays as its own layer.
          var isRem = new Uint8Array(kk + 1);
          removed.forEach(function (c2) { isRem[c2] = 1; });
          var bgAt = function (p) { var a4 = q.assign[p]; return a4 < 0 || isRem[a4] === 1; };
          var outside = new Uint8Array(w * h), st = new Int32Array(w * h), sp2 = 0;
          var push = function (p) { if (!outside[p] && bgAt(p)) { outside[p] = 1; st[sp2++] = p; } };
          for (x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
          for (y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
          while (sp2) {
            var p5 = st[--sp2], px5 = p5 % w;
            if (px5 > 0) push(p5 - 1); if (px5 < w - 1) push(p5 + 1);
            if (p5 >= w) push(p5 - w); if (p5 < w * h - w) push(p5 + w);
          }
          var inner = masks[bgc], innerN = 0;
          for (i = 0; i < w * h; i++) {
            if (inner[i] && outside[i]) inner[i] = 0;
            if (inner[i]) innerN++;
          }
          areas[bgc] = innerN;
          if (innerN && o.keepInner) order.push(bgc);
        }
      }
      order.sort(function (a3, b3) { return areas[b3] - areas[a3]; }); // biggest first = bottom layer
      for (i = 0; i < order.length; i++) {
        layers.push({ color: hex(q.centers[order[i]]), mask: masks[order[i]] });
      }
    } else {
      var m;
      if (o.cut === 'shape') m = shapeMask(img, o.bgTol);
      else {
        usedThreshold = o.threshold >= 0 ? o.threshold : autoThreshold(img);
        m = toneMask(img, usedThreshold, o.cut === 'light');
      }
      layers.push({ color: o.color, mask: m });
    }

    // physical scale from the raw outline
    var raw = null;
    layers.forEach(function (L) { raw = unionBox(raw, bbox(L.mask, w, h)); });
    if (!raw) return { error: 'empty', threshold: usedThreshold };
    var ppi = raw.w / o.widthIn;
    var smoothR = Math.floor(o.smooth * Math.max(w, h) / 6000);
    var minSide = o.cleanup * ppi, minArea = Math.max(2, Math.round(minSide * minSide * 0.7));
    var weightR = Math.round(o.weight * 0.015 * ppi);
    if (o.mode === 'multi' && o.stacked) stackLayers(layers, w, h, Math.max(1, Math.round(ppi / 32)));

    var box = null;
    layers.forEach(function (L) {
      var mm2 = offsetMask(L.mask, w, h, weightR);
      mm2 = smoothMask(mm2, w, h, smoothR);
      mm2 = cleanMask(mm2, w, h, minArea);
      L.mask = mm2;
      L.box = bbox(mm2, w, h);
      box = unionBox(box, L.box);
    });
    layers = layers.filter(function (L) { return L.box; });
    if (!box) return { error: 'empty', threshold: usedThreshold };

    var widthIn = o.widthIn, heightIn = o.widthIn * box.h / box.w;
    var tiny = 0, pieces = 0;
    var tinySide = 0.125 * box.w / widthIn; // pieces under ~1/8 in across
    // how much of the design is thinner than ~1/32 in (hard to cut and weed)
    var thinR = 0.016 * box.w / widthIn, thinCount = 0, solidCount = 0;
    layers.forEach(function (L) {
      var inv = new Uint8Array(w * h);
      for (var i2 = 0; i2 < inv.length; i2++) inv[i2] = L.mask[i2] ? 0 : 1;
      var dist = edt(inv, w, h), r2 = thinR * thinR;
      for (i2 = 0; i2 < inv.length; i2++) if (L.mask[i2]) { solidCount++; if (dist[i2] <= r2) thinCount++; }
    });
    var thin = solidCount ? thinCount / solidCount : 0;
    var out = layers.map(function (L) {
      var cc = components(L.mask, w, h, 1, true), small = 0;
      for (var s = 1; s <= cc.count; s++) if (cc.ext[s] < tinySide) small++;
      tiny += small; pieces += cc.count;
      return { color: L.color, pieces: cc.count, d: trace(L.mask, w, h, box, o.smooth) };
    }).filter(function (L) { return L.d; });

    var svg = buildSVG(out, box.w, box.h, widthIn, heightIn, o.name);
    return {
      svg: svg, layers: out.map(function (L) { return { color: L.color, pieces: L.pieces }; }),
      pieces: pieces, tiny: tiny, thin: Math.round(thin * 100) / 100, widthIn: widthIn, heightIn: heightIn,
      px: { w: box.w, h: box.h }, threshold: usedThreshold, ms: Date.now() - t0
    };
  }

  function esc(s) { return String(s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }

  function buildSVG(layers, wpx, hpx, win, hin, name) {
    var s = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="' + win.toFixed(3) + 'in" height="' + hin.toFixed(3) + 'in" viewBox="0 0 ' + wpx + ' ' + hpx + '">\n' +
      '<title>' + esc(name) + '</title>\n';
    layers.forEach(function (L, i) {
      s += '<g id="layer' + (i + 1) + '-' + L.color.slice(1) + '" fill="' + L.color + '">\n' +
        '<path fill="' + L.color + '" fill-rule="evenodd" d="' + L.d + '"/>\n</g>\n';
    });
    return s + '</svg>\n';
  }

  var api = {
    process: process, DEFAULTS: DEFAULTS, autoThreshold: autoThreshold,
    _t: { otsu: otsu, edt: edt, offsetMask: offsetMask, cleanMask: cleanMask, components: components, shapeMask: shapeMask, quantize: quantize, smoothMask: smoothMask, countPieces: countPieces }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SnipEngine = api;
})(typeof self !== 'undefined' ? self : this);
