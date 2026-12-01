/* أدوات PDF — الجزء التاني: صور لـ PDF، تدوير، ترتيب وحذف، أرقام صفحات */
(function(){
'use strict';
var P = window.PDFLib;

// ===== منطق المعالجة =====
async function imgsToPdf_(items){
  var doc = await P.PDFDocument.create();
  for (var i = 0; i < items.length; i++){
    var img = items[i].png ? await doc.embedPng(items[i].buf) : await doc.embedJpg(items[i].buf);
    var page = doc.addPage([595, 842]);
    var maxW = 515, maxH = 762;
    var w = img.width, h = img.height;
    var sc = Math.min(maxW / w, maxH / h);
    w *= sc; h *= sc;
    page.drawImage(img, {x: (595 - w) / 2, y: (842 - h) / 2, width: w, height: h});
  }
  return doc.save();
}

async function rotatePdf_(buf, deg){
  var doc = await P.PDFDocument.load(buf);
  doc.getPages().forEach(function(pg){
    pg.setRotation(P.degrees((pg.getRotation().angle + deg) % 360));
  });
  return doc.save();
}

async function reorderPdf_(buf, order){
  var src = await P.PDFDocument.load(buf);
  var n = src.getPageCount();
  for (var i = 0; i < order.length; i++){
    if (!order[i] || order[i] < 1 || order[i] > n) throw 'range';
  }
  var out = await P.PDFDocument.create();
  var pages = await out.copyPages(src, order.map(function(p){ return p - 1; }));
  pages.forEach(function(p){ out.addPage(p); });
  return out.save();
}

async function numberPdf_(buf){
  var doc = await P.PDFDocument.load(buf);
  var font = await doc.embedFont(P.StandardFonts.Helvetica);
  var pages = doc.getPages();
  var n = pages.length;
  pages.forEach(function(pg, i){
    var t = (i + 1) + ' / ' + n;
    var sz = pg.getSize();
    var tw = font.widthOfTextAtSize(t, 10);
    pg.drawText(t, {x: (sz.width - tw) / 2, y: 15, size: 10, font: font, color: P.rgb(0.4, 0.4, 0.4)});
  });
  return doc.save();
}

window.PDFTools2 = { imgsToPdf: imgsToPdf_, rotatePdf: rotatePdf_, reorderPdf: reorderPdf_, numberPdf: numberPdf_ };

// ===== واجهة =====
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
function makeDl_(bytes, name){
  var url = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'}));
  var a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function(){ a.remove(); }, 4000);
  return url;
}
function stOk_(el, msg, url, name){
  el.className = 'status ok';
  el.textContent = msg;
  el.appendChild(document.createElement('br'));
  var l = document.createElement('a');
  l.href = url;
  l.download = name;
  l.target = '_blank';
  l.rel = 'noopener';
  l.textContent = '⬇️ لو الملف ما نزّلش لوحده، دوسوا هنا لتحميله';
  l.style.cssText = 'display:inline-block;background:#16a34a;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:bold;margin-top:8px';
  el.appendChild(l);
}
function parseOrder_(s){
  var parts = String(s || '').split(',');
  var out = [];
  for (var i = 0; i < parts.length; i++){
    var v = parseInt(parts[i].trim(), 10);
    if (!v) return null;
    out.push(v);
  }
  return out.length ? out : null;
}

function init(){
  // صور لـ PDF
  var ipF = $('i2p-files'), ipGo = $('i2p-go'), ipList = $('i2p-list'), ipSt = $('i2p-status');
  if (ipF){
    ipF.addEventListener('change', function(){
      var fs = Array.prototype.slice.call(ipF.files || []);
      ipList.innerHTML = fs.map(function(f, i){ return (i + 1) + ') ' + f.name; }).join('<br>');
      ipGo.disabled = !fs.length;
      st(ipSt, '');
    });
    ipGo.addEventListener('click', async function(){
      var fs = Array.prototype.slice.call(ipF.files || []);
      if (!fs.length) return;
      ipGo.disabled = true;
      st(ipSt, '⏳ بنحوّل الصور...', 'busy');
      try {
        var items = [];
        for (var i = 0; i < fs.length; i++){
          items.push({buf: await readBuf(fs[i]), png: /png/i.test(fs[i].type || fs[i].name)});
        }
        var bytes = await imgsToPdf_(items);
        stOk_(ipSt, 'اتفضلوا الـ PDF 🎉', makeDl_(bytes, 'images.pdf'), 'images.pdf');
      } catch (e){
        st(ipSt, '😔 حصلت مشكلة — اتأكدوا إن الملفات صور PNG أو JPG سليمة.', 'err');
      }
      ipGo.disabled = false;
    });
  }

  // تدوير
  var rtF = $('rt-file'), rtD = $('rt-deg'), rtGo = $('rt-go'), rtSt = $('rt-status');
  if (rtF){
    rtF.addEventListener('change', function(){ rtGo.disabled = !(rtF.files && rtF.files.length); st(rtSt, ''); });
    rtGo.addEventListener('click', async function(){
      if (!rtF.files.length) return;
      rtGo.disabled = true;
      st(rtSt, '⏳ بنلفّ الصفحات...', 'busy');
      try {
        var bytes = await rotatePdf_(await readBuf(rtF.files[0]), parseInt(rtD.value, 10));
        stOk_(rtSt, 'اتفضلوا الملف بعد التدوير 🎉', makeDl_(bytes, 'rotated.pdf'), 'rotated.pdf');
      } catch (e){
        st(rtSt, '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم.', 'err');
      }
      rtGo.disabled = false;
    });
  }

  // ترتيب وحذف
  var roF = $('ro-file'), roO = $('ro-order'), roGo = $('ro-go'), roSt = $('ro-status');
  if (roF){
    function roCheck(){ roGo.disabled = !(roF.files && roF.files.length && parseOrder_(roO.value)); }
    roF.addEventListener('change', roCheck);
    roO.addEventListener('input', roCheck);
    roGo.addEventListener('click', async function(){
      var order = parseOrder_(roO.value);
      if (!order || !roF.files.length) return;
      roGo.disabled = true;
      st(roSt, '⏳ بنرتّب الصفحات...', 'busy');
      try {
        var bytes = await reorderPdf_(await readBuf(roF.files[0]), order);
        stOk_(roSt, 'اتفضلوا الملف بالترتيب الجديد 🎉', makeDl_(bytes, 'ordered.pdf'), 'ordered.pdf');
      } catch (e){
        st(roSt, e === 'range' ? '😔 في رقم صفحة خارج عدد صفحات الملف.' : '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم.', 'err');
      }
      roGo.disabled = false;
    });
  }

  // أرقام الصفحات
  var pnF = $('pn-file'), pnGo = $('pn-go'), pnSt = $('pn-status');
  if (pnF){
    pnF.addEventListener('change', function(){ pnGo.disabled = !(pnF.files && pnF.files.length); st(pnSt, ''); });
    pnGo.addEventListener('click', async function(){
      if (!pnF.files.length) return;
      pnGo.disabled = true;
      st(pnSt, '⏳ بنرقّم الصفحات...', 'busy');
      try {
        var bytes = await numberPdf_(await readBuf(pnF.files[0]));
        stOk_(pnSt, 'اتفضلوا الملف مرقّم 🎉', makeDl_(bytes, 'numbered.pdf'), 'numbered.pdf');
      } catch (e){
        st(pnSt, '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم.', 'err');
      }
      pnGo.disabled = false;
    });
  }
}

if (typeof document !== 'undefined' && document.addEventListener){
  document.addEventListener('DOMContentLoaded', init);
}
})();
