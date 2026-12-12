/* テンプレのページ: 隠した Markdown をコピーする（通信・保存はしない） */
'use strict';
(function () {
  var status = document.getElementById('copy-status');
  function say(msg) { if (status) status.textContent = msg; }
  function fallback(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    say(ok ? 'Markdown をコピーしました。' : 'コピーできませんでした。「Markdown で保存」を使ってください。');
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-copy]'), function (btn) {
    btn.addEventListener('click', function () {
      var src = document.getElementById(btn.getAttribute('data-copy'));
      if (!src) return;
      var text = src.textContent;
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { say('Markdown をコピーしました。'); }, function () { fallback(text); });
      } else {
        fallback(text);
      }
    });
  });
})();
