/* أدوات PDF — كل المعالجة على جهاز المستخدم، مفيش أي رفع لسيرفر */
(function(){
'use strict';
var P = window.PDFLib;

// ===== منطق المعالجة (قابل للاختبار من غير واجهة) =====
async function mergeBufs(bufs){
  var out = await P.PDFDocument.create();
  for (var i = 0; i < bufs.length; i++){
    var src = await P.PDFDocument.load(bufs[i]);
    var pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach(function(p){ out.addPage(p); });
  }
  return out.save();
}

async function splitBuf(buf, from, to){
  var src = await P.PDFDocument.load(buf);
  var n = src.getPageCount();
  if (from < 1 || to > n || from > to) throw 'range';
  var out = await P.PDFDocument.create();
  var idx = [];
  for (var i = from - 1; i <= to - 1; i++) idx.push(i);
  var pages = await out.copyPages(src, idx);
  pages.forEach(function(p){ out.addPage(p); });
  return out.save();
}

async function wmBuf(buf, text, logoBuf, logoIsPng){
  var doc = await P.PDFDocument.load(buf);
  var font = null, img = null, iw = 0, ih = 0;
  if (text){
    font = await doc.embedFont(P.StandardFonts.Helvetica);
  } else if (logoBuf){
    img = logoIsPng ? await doc.embedPng(logoBuf) : await doc.embedJpg(logoBuf);
    iw = img.width; ih = img.height;
  } else {
    throw 'empty';
  }
  doc.getPages().forEach(function(pg){
    var sz = pg.getSize();
    if (font){
      var size = 40;
      var tw = font.widthOfTextAtSize(text, size);
      pg.drawText(text, {x: (sz.width - tw) / 2, y: sz.height / 2, size: size, font: font,
        color: P.rgb(0.6, 0.6, 0.6), opacity: 0.3, rotate: P.degrees(45)});
    } else {
      var w = sz.width * 0.35;
      var h = ih * w / iw;
      pg.drawImage(img, {x: (sz.width - w) / 2, y: (sz.height - h) / 2, width: w, height: h,
        opacity: 0.25, rotate: P.degrees(45)});
    }
  });
  return doc.save();
}

window.PDFTools = { mergeBufs: mergeBufs, splitBuf: splitBuf, wmBuf: wmBuf };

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
// رسالة نجاح + رابط تحميل ظاهر (للموبايل والمتصفحات اللي بتمنع التنزيل التلقائي)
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
  el.appendChild(document.createElement('br'));
  var h = document.createElement('span');
  h.textContent = 'لو الرابط مش بيفتح: افتحوا الموقع من متصفح كروم مش من جوه تيليجرام.';
  h.style.cssText = 'font-size:12px;color:#94a3b8';
  el.appendChild(h);
}
function parseRange(s){
  var m = String(s || '').trim().match(/^(\d+)\s*-\s*(\d+)$/) || String(s || '').trim().match(/^(\d+)$/);
  if (!m) return null;
  return {from: +m[1], to: +(m[2] || m[1])};
}

function init(){
  // دمج
  var mgF = $('mg-files'), mgGo = $('mg-go'), mgList = $('mg-list'), mgSt = $('mg-status');
  if (mgF){
    mgF.addEventListener('change', function(){
      var fs = Array.prototype.slice.call(mgF.files || []);
      if (fs.length > 10){ st(mgSt, 'كفاية ١٠ ملفات 🙏 اختاروا أقل من كده.', 'err'); fs = []; mgF.value = ''; }
      mgList.innerHTML = fs.map(function(f, i){ return (i + 1) + ') ' + f.name; }).join('<br>');
      mgGo.disabled = fs.length < 2;
      if (fs.length && fs.length < 2) st(mgSt, 'اختاروا ملفين على الأقل.', 'err');
      else st(mgSt, '');
    });
    mgGo.addEventListener('click', async function(){
      var fs = Array.prototype.slice.call(mgF.files || []);
      if (fs.length < 2) return;
      mgGo.disabled = true;
      st(mgSt, '⏳ بنجمّع الملفات...', 'busy');
      try {
        var bufs = [];
        for (var i = 0; i < fs.length; i++) bufs.push(await readBuf(fs[i]));
        var bytes = await mergeBufs(bufs);
        var url = makeDl_(bytes, 'merged.pdf');
        stOk_(mgSt, 'اتفضلوا الملف المدموج 🎉', url, 'merged.pdf');
      } catch (e){
        st(mgSt, '😔 حصلت مشكلة — اتأكدوا إن كل الملفات PDF سليمة.', 'err');
      }
      mgGo.disabled = false;
    });
  }

  // تقسيم
  var spF = $('sp-file'), spR = $('sp-range'), spGo = $('sp-go'), spSt = $('sp-status');
  if (spF){
    function spCheck(){ spGo.disabled = !(spF.files && spF.files.length && parseRange(spR.value)); }
    spF.addEventListener('change', spCheck);
    spR.addEventListener('input', spCheck);
    spGo.addEventListener('click', async function(){
      var r = parseRange(spR.value);
      if (!r || !spF.files.length) return;
      spGo.disabled = true;
      st(spSt, '⏳ بنقسّم...', 'busy');
      try {
        var bytes = await splitBuf(await readBuf(spF.files[0]), r.from, r.to);
        var url = makeDl_(bytes, 'split.pdf');
        stOk_(spSt, 'اتفضلوا الجزء المطلوب 🎉', url, 'split.pdf');
      } catch (e){
        st(spSt, e === 'range' ? '😔 النطاق ده خارج عدد صفحات الملف.' : '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم.', 'err');
      }
      spGo.disabled = false;
    });
  }

  // علامة مائية
  var wmF = $('wm-file'), wmT = $('wm-text'), wmL = $('wm-logo'), wmGo = $('wm-go'), wmSt = $('wm-status');
  if (wmF){
    function wmCheck(){
      wmGo.disabled = !(wmF.files && wmF.files.length && (wmT.value.trim() || (wmL.files && wmL.files.length)));
    }
    wmF.addEventListener('change', wmCheck);
    wmT.addEventListener('input', wmCheck);
    wmL.addEventListener('change', wmCheck);
    wmGo.addEventListener('click', async function(){
      var hasLogo = wmL.files && wmL.files.length;
      if (!wmF.files.length || (!wmT.value.trim() && !hasLogo)) return;
      wmGo.disabled = true;
      st(wmSt, '⏳ بنركّب العلامة...', 'busy');
      try {
        var logoBuf = null, isPng = false;
        if (hasLogo){
          logoBuf = await readBuf(wmL.files[0]);
          isPng = /png/i.test(wmL.files[0].type || wmL.files[0].name);
        }
        var bytes = await wmBuf(await readBuf(wmF.files[0]), wmT.value.trim(), logoBuf, isPng);
        var url = makeDl_(bytes, 'watermarked.pdf');
        stOk_(wmSt, 'اتفضلوا الملف بالعلامة 🎉', url, 'watermarked.pdf');
      } catch (e){
        st(wmSt, '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم والنص إنجليزي.', 'err');
      }
      wmGo.disabled = false;
    });
  }
}

if (typeof document !== 'undefined' && document.addEventListener){
  document.addEventListener('DOMContentLoaded', init);
}
})();
