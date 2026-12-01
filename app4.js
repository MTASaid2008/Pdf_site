/* أدوات PDF — الجزء الرابع: قص الصفحات، PDF لصور، ضغط بسيط */
(function(){
'use strict';
var P = window.PDFLib;
var PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
var WORKER_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';

function $(id){ return document.getElementById(id); }
function readBuf(f){
  return new Promise(function(res, rej){
    var r = new FileReader();
    r.onload = function(){ res(r.result); };
    r.onerror = rej;
    r.readAsArrayBuffer(f);
  });
}
function st(el, msg, cls){ el.textContent = msg; el.className = 'status ' + (cls || ''); }
function mk_(bytes, mime){ return URL.createObjectURL(new Blob([bytes], {type: mime})); }
function btn_(url, name, text){
  var l = document.createElement('a');
  l.href = url; l.download = name; l.target = '_blank'; l.rel = 'noopener';
  l.textContent = text;
  l.style.cssText = 'display:inline-block;background:#16a34a;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:bold;margin:8px 4px 0';
  return l;
}
function kb_(n){ return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

// تحميل pdf.js مرة واحدة عند أول استخدام
var pdfjsP_ = null;
function loadPdfjs_(){
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!pdfjsP_) pdfjsP_ = new Promise(function(res, rej){
    var s = document.createElement('script');
    s.src = PDFJS_URL;
    s.onload = function(){ window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER_URL; res(window.pdfjsLib); };
    s.onerror = function(){ pdfjsP_ = null; rej(new Error('cdn')); };
    document.head.appendChild(s);
  });
  return pdfjsP_;
}

// يرسم كل صفحة (لحد max) كصورة JPEG ويرجّع [{bytes, w, h}] (w,h بوحدات PDF)
async function renderJpgs_(buf, scale, quality, max, onPage){
  var lib = await loadPdfjs_();
  var doc = await lib.getDocument({data: new Uint8Array(buf.slice(0))}).promise;
  var n = doc.numPages;
  if (n > max) throw new Error('toomany');
  var out = [];
  for (var i = 1; i <= n; i++){
    var pg = await doc.getPage(i);
    var v1 = pg.getViewport({scale: 1});
    var vp = pg.getViewport({scale: scale});
    var c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({canvasContext: ctx, viewport: vp}).promise;
    var blob = await new Promise(function(r){ c.toBlob(r, 'image/jpeg', quality); });
    out.push({bytes: new Uint8Array(await blob.arrayBuffer()), w: v1.width, h: v1.height});
    c.width = c.height = 0;
    if (onPage) onPage(i, n);
  }
  return out;
}

// ===== قص الصفحات =====
// margins: [أعلى، أسفل، يمين، شمال] نسبة مئوية من الصفحة
function parseMargins_(s){
  var a = String(s || '').split(/[\s,،]+/).filter(Boolean).map(Number);
  if (a.length === 1) a = [a[0], a[0], a[0], a[0]];
  if (a.length !== 4 || a.some(function(x){ return !isFinite(x) || x < 0 || x > 45; })) return null;
  return a;
}
async function cropBuf_(buf, m){
  var doc = await P.PDFDocument.load(buf);
  doc.getPages().forEach(function(pg){
    var b = pg.getMediaBox();
    var x = b.x + b.width * m[3] / 100, y = b.y + b.height * m[1] / 100;
    var w = b.width * (1 - (m[2] + m[3]) / 100), h = b.height * (1 - (m[0] + m[1]) / 100);
    pg.setMediaBox(x, y, w, h);
    pg.setCropBox(x, y, w, h);
  });
  return doc.save();
}

// ===== ZIP بدون ضغط (store) =====
var crcT_ = null;
function crc32_(u8){
  if (!crcT_){
    crcT_ = new Uint32Array(256);
    for (var n = 0; n < 256; n++){ var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT_[n] = c >>> 0; }
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < u8.length; i++) crc = crcT_[(crc ^ u8[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function zip_(files){ // [{name, bytes}]
  var enc = new TextEncoder(), parts = [], cd = [], off = 0;
  files.forEach(function(f){
    var nm = enc.encode(f.name), crc = crc32_(f.bytes), sz = f.bytes.length;
    var h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);
    h.setUint32(14, crc, true); h.setUint32(18, sz, true); h.setUint32(22, sz, true); h.setUint16(26, nm.length, true);
    parts.push(h.buffer, nm, f.bytes);
    var d = new DataView(new ArrayBuffer(46));
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true);
    d.setUint32(16, crc, true); d.setUint32(20, sz, true); d.setUint32(24, sz, true); d.setUint16(28, nm.length, true);
    d.setUint32(42, off, true);
    cd.push(d.buffer, nm);
    off += 30 + nm.length + sz;
  });
  var cdSize = cd.reduce(function(a, p){ return a + (p.byteLength || p.length); }, 0);
  var e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  return new Blob(parts.concat(cd, [e.buffer]), {type: 'application/zip'});
}

// ===== ضغط بسيط: كل صفحة تتحول لصورة JPEG =====
async function compressBuf_(buf, onPage){
  var pages = await renderJpgs_(buf, 1.3, 0.6, 60, onPage);
  var out = await P.PDFDocument.create();
  for (var i = 0; i < pages.length; i++){
    var img = await out.embedJpg(pages[i].bytes);
    var pg = out.addPage([pages[i].w, pages[i].h]);
    pg.drawImage(img, {x: 0, y: 0, width: pages[i].w, height: pages[i].h});
  }
  return out.save();
}

window.PDFTools4 = {parseMargins: parseMargins_, cropBuf: cropBuf_, zip: zip_, compressBuf: compressBuf_, renderJpgs: renderJpgs_};

function init(){
  // قص
  var cF = $('cr-file'), cM = $('cr-m'), cGo = $('cr-go'), cSt = $('cr-status');
  if (cF){
    var cCheck = function(){ cGo.disabled = !(cF.files && cF.files.length && parseMargins_(cM.value)); };
    cF.addEventListener('change', cCheck);
    cM.addEventListener('input', cCheck);
    cGo.addEventListener('click', async function(){
      var m = parseMargins_(cM.value);
      if (!m || !cF.files.length) return;
      if (m[0] + m[1] >= 90 || m[2] + m[3] >= 90){ st(cSt, 'النسب كبيرة أوي، هتمسح الصفحة كلها.', 'err'); return; }
      cGo.disabled = true; st(cSt, '⏳ بنقص...', 'busy');
      try {
        var bytes = await cropBuf_(await readBuf(cF.files[0]), m);
        var url = mk_(bytes, 'application/pdf');
        cSt.className = 'status ok'; cSt.textContent = 'اتفضلوا الملف بعد القص 🎉';
        cSt.appendChild(document.createElement('br'));
        var l = btn_(url, 'cropped.pdf', '⬇️ حمّلوا الملف'); cSt.appendChild(l); l.click();
      } catch (e){ st(cSt, '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم.', 'err'); }
      cGo.disabled = false;
    });
  }

  // PDF لصور
  var iF = $('p2i-file'), iGo = $('p2i-go'), iSt = $('p2i-status');
  if (iF){
    iF.addEventListener('change', function(){ iGo.disabled = !(iF.files && iF.files.length); st(iSt, ''); });
    iGo.addEventListener('click', async function(){
      if (!iF.files.length) return;
      iGo.disabled = true; st(iSt, '⏳ بنحوّل الصفحات لصور...', 'busy');
      try {
        var pages = await renderJpgs_(await readBuf(iF.files[0]), 2, 0.85, 30, function(i, n){ st(iSt, '⏳ صفحة ' + i + ' من ' + n + '...', 'busy'); });
        iSt.className = 'status ok';
        iSt.textContent = 'جاهز ' + pages.length + ' صورة 🎉';
        iSt.appendChild(document.createElement('br'));
        var files = pages.map(function(p, i){ return {name: 'page-' + (i + 1) + '.jpg', bytes: p.bytes}; });
        if (files.length > 1) iSt.appendChild(btn_(URL.createObjectURL(zip_(files)), 'pages.zip', '⬇️ تحميل الكل ZIP'));
        files.forEach(function(f, i){ iSt.appendChild(btn_(mk_(f.bytes, 'image/jpeg'), f.name, '⬇️ صفحة ' + (i + 1))); });
      } catch (e){
        st(iSt, e && e.message === 'toomany' ? '😔 الملف أكبر من ٣٠ صفحة، قسّموه الأول.' :
          e && e.message === 'cdn' ? '😔 مقدرناش نحمّل الأداة، اتأكدوا من النت وجرّبوا تاني.' : '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم.', 'err');
      }
      iGo.disabled = false;
    });
  }

  // ضغط
  var zF = $('cp-file'), zGo = $('cp-go'), zSt = $('cp-status');
  if (zF){
    zF.addEventListener('change', function(){ zGo.disabled = !(zF.files && zF.files.length); st(zSt, ''); });
    zGo.addEventListener('click', async function(){
      if (!zF.files.length) return;
      zGo.disabled = true; st(zSt, '⏳ بنضغط...', 'busy');
      try {
        var buf = await readBuf(zF.files[0]);
        var bytes = await compressBuf_(buf, function(i, n){ st(zSt, '⏳ صفحة ' + i + ' من ' + n + '...', 'busy'); });
        zSt.className = 'status ok';
        if (bytes.length >= buf.byteLength){
          zSt.textContent = 'الملف الأصلي (' + kb_(buf.byteLength) + ') أصغر أو زي الناتج (' + kb_(bytes.length) + ')، فالأحسن تسيبوه زي ما هو.';
        } else {
          zSt.textContent = 'اتضغط من ' + kb_(buf.byteLength) + ' لـ ' + kb_(bytes.length) + ' 🎉 (النص بقى صورة ومش قابل للتحديد)';
          zSt.appendChild(document.createElement('br'));
          var l = btn_(mk_(bytes, 'application/pdf'), 'compressed.pdf', '⬇️ حمّلوا الملف المضغوط');
          zSt.appendChild(l); l.click();
        }
      } catch (e){
        st(zSt, e && e.message === 'toomany' ? '😔 الملف أكبر من ٦٠ صفحة.' :
          e && e.message === 'cdn' ? '😔 مقدرناش نحمّل الأداة، اتأكدوا من النت وجرّبوا تاني.' : '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم.', 'err');
      }
      zGo.disabled = false;
    });
  }
}
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('DOMContentLoaded', init);
})();
