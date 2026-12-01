/* أدوات PDF — الجزء التالت: إعادة تسمية، استخراج الصور المدمجة، إضافة غلاف */
(function(){
'use strict';
var P = window.PDFLib;

// ===== منطق المعالجة =====
// استخراج صور JPEG المدمجة (DCTDecode) — نفس حدود النسخة المجانية بصراحة
function extractJpgs_(buf){
  return P.PDFDocument.load(buf).then(function(doc){
    var jpgs = [];
    doc.context.enumerateIndirectObjects().forEach(function(entry){
      var obj = entry[1];
      var dict = obj && obj.dict;
      if (!dict) return;
      var subtype = dict.get(P.PDFName.of('Subtype'));
      if (subtype === P.PDFName.of('Image') && obj.getContents){
        var filter = dict.get(P.PDFName.of('Filter'));
        var fname = filter && filter.toString ? filter.toString() : '';
        if (fname === '/DCTDecode') jpgs.push(obj.getContents());
      }
    });
    return jpgs;
  });
}

// غلاف: صورة كأول صفحة + باقي الملف
async function coverPdf_(pdfBuf, imgBuf, isPng){
  var img, first = await P.PDFDocument.create();
  img = isPng ? await first.embedPng(imgBuf) : await first.embedJpg(imgBuf);
  var page = first.addPage([595, 842]);
  var maxW = 515, maxH = 762;
  var w = img.width, h = img.height;
  var sc = Math.min(maxW / w, maxH / h);
  w *= sc; h *= sc;
  page.drawImage(img, {x: (595 - w) / 2, y: (842 - h) / 2, width: w, height: h});
  var src = await P.PDFDocument.load(pdfBuf);
  var pages = await first.copyPages(src, src.getPageIndices());
  pages.forEach(function(p){ first.addPage(p); });
  return first.save();
}

window.PDFTools3 = { extractJpgs: extractJpgs_, coverPdf: coverPdf_ };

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
function makeDl_(bytes, name, mime){
  var url = URL.createObjectURL(new Blob([bytes], {type: mime || 'application/pdf'}));
  var a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function(){ a.remove(); }, 4000);
  return url;
}
function linkStyle_(l){
  l.target = '_blank';
  l.rel = 'noopener';
  l.style.cssText = 'display:inline-block;background:#16a34a;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:bold;margin:8px 4px 0';
}
function stOk_(el, msg, url, name){
  el.className = 'status ok';
  el.textContent = msg;
  el.appendChild(document.createElement('br'));
  var l = document.createElement('a');
  l.href = url;
  l.download = name;
  l.textContent = '⬇️ لو الملف ما نزّلش لوحده، دوسوا هنا لتحميله';
  linkStyle_(l);
  el.appendChild(l);
}
function cleanName_(s, def){
  var nm = String(s || '').trim().replace(/[\\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!nm) nm = def || 'file';
  if (nm.length > 60) nm = nm.slice(0, 60);
  if (!/\.pdf$/i.test(nm)) nm += '.pdf';
  return nm;
}

function init(){
  // تبديل المظهر فاتح/معتم (يتذكر الاختيار)
  var tgl = $('theme-toggle');
  if (tgl){
    var cur_ = function(){
      return document.documentElement.getAttribute('data-theme') ||
        (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    };
    var paint_ = function(){ tgl.textContent = cur_() === 'light' ? '🌙' : '☀️'; };
    paint_();
    tgl.addEventListener('click', function(){
      var next = cur_() === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('pdfsite-theme', next); } catch (e) {}
      paint_();
    });
  }

  // إعادة تسمية
  var rnF = $('rn-file'), rnN = $('rn-name'), rnGo = $('rn-go'), rnSt = $('rn-status');
  if (rnF){
    rnF.addEventListener('change', function(){
      rnGo.disabled = !(rnF.files && rnF.files.length);
      if (rnF.files && rnF.files.length && !rnN.value) rnN.value = rnF.files[0].name;
      st(rnSt, '');
    });
    rnGo.addEventListener('click', async function(){
      if (!rnF.files.length) return;
      rnGo.disabled = true;
      st(rnSt, '⏳ ثانية...', 'busy');
      try {
        var buf = await readBuf(rnF.files[0]);
        var name = cleanName_(rnN.value, rnF.files[0].name);
        stOk_(rnSt, 'اتفضلوا الملف باسمه الجديد 🎉', makeDl_(buf, name), name);
      } catch (e){
        st(rnSt, '😔 حصلت مشكلة في قراءة الملف.', 'err');
      }
      rnGo.disabled = false;
    });
  }

  // استخراج الصور المدمجة
  var exF = $('ex-file'), exGo = $('ex-go'), exSt = $('ex-status');
  if (exF){
    exF.addEventListener('change', function(){ exGo.disabled = !(exF.files && exF.files.length); st(exSt, ''); });
    exGo.addEventListener('click', async function(){
      if (!exF.files.length) return;
      exGo.disabled = true;
      st(exSt, '⏳ بندوّر على الصور جوه الملف...', 'busy');
      try {
        var jpgs = await extractJpgs_(await readBuf(exF.files[0]));
        if (!jpgs.length){
          st(exSt, 'ملقيناش صور JPEG جوه الملف ده 🌆 الصور ممكن تكون بصيغة تانية (PNG أو مضغوطة) — استخراجها مش متاح في المسار المجاني.', 'err');
        } else {
          exSt.className = 'status ok';
          exSt.textContent = 'لقينا ' + jpgs.length + ' صورة 🎉 دوسوا على كل واحدة لتحميلها:';
          exSt.appendChild(document.createElement('br'));
          for (var i = 0; i < Math.min(20, jpgs.length); i++){
            var url = URL.createObjectURL(new Blob([jpgs[i]], {type: 'image/jpeg'}));
            var l = document.createElement('a');
            l.href = url;
            l.download = 'image-' + (i + 1) + '.jpg';
            l.textContent = '⬇️ صورة ' + (i + 1);
            linkStyle_(l);
            exSt.appendChild(l);
          }
        }
      } catch (e){
        st(exSt, '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم.', 'err');
      }
      exGo.disabled = false;
    });
  }

  // إضافة غلاف
  var cvF = $('cv-file'), cvI = $('cv-img'), cvGo = $('cv-go'), cvSt = $('cv-status');
  if (cvF){
    function cvCheck(){ cvGo.disabled = !(cvF.files && cvF.files.length && cvI.files && cvI.files.length); }
    cvF.addEventListener('change', cvCheck);
    cvI.addEventListener('change', cvCheck);
    cvGo.addEventListener('click', async function(){
      if (!cvF.files.length || !cvI.files.length) return;
      cvGo.disabled = true;
      st(cvSt, '⏳ بنركّب الغلاف...', 'busy');
      try {
        var isPng = /png/i.test(cvI.files[0].type || cvI.files[0].name);
        var bytes = await coverPdf_(await readBuf(cvF.files[0]), await readBuf(cvI.files[0]), isPng);
        stOk_(cvSt, 'اتفضلوا الملف بالغلاف 🎉', makeDl_(bytes, 'with-cover.pdf'), 'with-cover.pdf');
      } catch (e){
        st(cvSt, '😔 حصلت مشكلة — اتأكدوا إن الملف PDF سليم والصورة PNG أو JPG.', 'err');
      }
      cvGo.disabled = false;
    });
  }
}

if (typeof document !== 'undefined' && document.addEventListener){
  document.addEventListener('DOMContentLoaded', init);
}
})();
