/* 会議メモ整理ツール（ブラウザの中だけで動く。入力したメモは送信も保存もしない）
   入力は DOM に textContent でだけ入れる（innerHTML は使わない）。 */
'use strict';
(function () {
  var OPEN_RE = /[?？]|未定|未決|未設定|要確認|確認中|要相談|検討|保留|決まっていない|決めていない|決まってない|どうするか|TBD/i;
  var TASK_RE = /する|します|しておく|やる|作る|作成|直す|修正|送る|送付|共有|連絡|確認|準備|対応|提出|更新|まとめ|登録|手配|依頼|調整|予約|発注|返信|チェック|用意|整理|見直|印刷|入力|集計|報告/;
  var DUE_RES = [
    /\d{1,2}\s*[\/／月]\s*\d{1,2}\s*日?(?:\s*[（(][月火水木金土日][)）])?(?:\s*\d{1,2}[:：]\d{2})?中?(?:(?:まで|迄)(?:に)?)?/,
    /\d{1,2}\s*月\s*(?:中旬|上旬|下旬|末|中)(?:(?:まで|迄)(?:に)?)?/,
    /(?:今日|本日|明日|明後日|あさって|今週|来週|再来週|今月|来月|月末|週明け|年内|月内|今期)(?:中|末)?(?:の)?(?:[月火水木金土日]曜日?)?(?:\s*\d{1,2}時)?(?:(?:まで|迄)(?:に)?)?/,
    /[月火水木金土日]曜日?(?:\s*\d{1,2}時)?中?(?:(?:まで|迄)(?:に)?)?/,
    /\d{1,2}日(?:(?:まで|迄)(?:に)?)/,
    /\d{1,2}時(?:(?:まで|迄)(?:に)?)/
  ];
  var NOT_NAME = /^(誰|だれ|みんな|全員|各自|自分|私|わたし|僕|こちら|先方|お客|顧客|取引先|今日|明日|来週|今週)$/;

  function cleanLine(s) {
    return s
      .replace(/^\s*[\[［(（]?\d{1,2}[:：]\d{2}(?:[:：]\d{2})?[\]］)）]?(?!\s*(?:まで|迄|から|に))\s*/, '')
      .replace(/^\s*(?:[-‐−ー*＊・●○◯■□◆◇▶▷>＞]+|\d{1,3}[.．)）]|[(（]\d{1,3}[)）])\s*/, '')
      .trim();
  }

  /* 担当の決め方（上から順に見て、最初に当たった物を使う）
     1 確定: 「担当」「担当者」の後に（空白を挟んでもよい）「:」「：」「は」があり、その後の名前
     2 確定: 「X（さん・様・氏・くん・君）が・は・で対応」「@X・＠X が・は・で対応」
     3 確定: 文の最初の「Xが」（発言者の「田中:」は外して見る）
     4 確定: 発言者がいて、その発言の語尾が「ます」（「ています・でいます・あります・なります・思います・です・ません」で終わる物と、
            「もらう・もらいます・ください・に頼・依頼します・お願いします」を含む物は除く）
     5 要確認: 受け手（「Xさん・様・氏・くん・君」「@X・＠X」の後に「に・へ・から・と・の」）でない、敬称つきの名前か @・＠ つきの名前の最初の1人
     6 要確認: 4 に当たらなかった発言者
     最後に: 「聞いて・聞きました・聞いた・らしい・そうです・とのこと・と言って・って言って・みたい」を含む文は、1〜6 のどれで決まっても「伝聞・要確認」にする */
  var HONOR = '(?:さん|様|氏|くん|君)';
  var HEARSAY = /(?:聞いて|聞きました|聞いた|らしい|そうです|とのこと|と言って|って言って|みたい)/;
  function findOwner(text) {
    var o = findOwnerCore(text);
    if (o && HEARSAY.test(text)) return { name: o.name, how: '伝聞・要確認', unsure: true };
    return o;
  }
  function findOwnerCore(text) {
    var m = text.match(/担当(?:者)?\s*(?:[:：]|は)\s*([^\s、。,，:：()（）]{1,10}?)(?:さん)?(?=[\s、。,，)）]|$)/);
    if (m && !NOT_NAME.test(m[1])) return { name: m[1], how: '' };
    m = text.match(new RegExp('(?:[@＠]([^\\s、。,，@＠]{1,12}?)|([一-龥ァ-ヶーA-Za-z]{1,8})' + HONOR + ')\\s*(?:が|は|で対応)'));
    if (m && !NOT_NAME.test(m[1] || m[2])) return { name: m[1] || m[2], how: '' };
    var sp = text.match(/^([一-龥ァ-ヶーA-Za-z]{1,8})[:：]\s*(.*)$/);
    var body = sp ? sp[2] : text;
    m = body.match(/^([一-龥ァ-ヶー]{2,6})が/);
    if (m && !NOT_NAME.test(m[1])) return { name: m[1], how: '' };
    if (sp && !NOT_NAME.test(sp[1])) {
      /* 規則4: 発言の語尾が「ます」で、除外する語尾・語が無いとき */
      var rest = sp[2].replace(/[。．.!！\s]+$/, '');
      var self = /ます$/.test(rest) && !/(?:ています|でいます|あります|なります|思います|です|ません)$/.test(rest) &&
        !/(?:もらう|もらいます|ください|に頼|依頼します|お願いします)/.test(rest);
      if (self) return { name: sp[1], how: '発言者' };
    }
    var re = new RegExp('(?:[@＠]([^\\s、。,，@＠]{1,12})|([一-龥ァ-ヶーA-Za-z]{1,8})' + HONOR + ')(\\s*(?:に|へ|から|と|の))?', 'g');
    var c;
    while ((c = re.exec(body)) !== null) {
      var nm = c[1] || c[2];
      if (!c[3] && !NOT_NAME.test(nm)) return { name: nm, how: '要確認', unsure: true };
    }
    if (sp && !NOT_NAME.test(sp[1])) return { name: sp[1], how: '発言者・要確認', unsure: true };
    return null;
  }

  var DEADLINE_BEFORE = /(?:締め?切り?|〆切?|期限|納期)\s*(?:は|:|：)?\s*$/;
  var DEADLINE_AFTER = /^\s*(?:締め?切り?|〆切?|期限|納期|迄)/;
  /* 期限の決め方（この説明が正本。about.html は主な例だけ）:
     候補 = DUE_RES に当たる言葉を全部拾い、重なった候補は長い方だけ残す。「12/8までの」のように「まで・迄」の直後が「の」の物は範囲として候補から外す
     確定 = 候補の言葉が「まで・迄（までに・迄に を含む）」を含む／「中」で終わる（今週中・12月8日中・金曜中 など）／「末」で終わる（月末・今月末・12月末 など）／
            「年内・月内」で始まる／候補の前の8文字が「締切・期限・納期（は・:・：）」で終わる／候補の後ろの4文字が（空白のあと）「締切・期限・納期・迄」で始まる
            （締切は「締め切り・締切り・締め切・〆切・〆」などの表記ゆれを含む）
            （「12月中旬・上旬・下旬」も、上のどれかに当たれば確定、当たらなければ要確認）
     確定が1つ → それを出す。2つ以上 → 全部を「／」でつないで「期限の候補が2つ以上・要確認」。0 → 最初の候補を「期限か要確認」
     出す言葉は前後の空白だけ詰めて、書かれたまま（日付には直さない） */
  function findDue(text) {
    var found = [];
    DUE_RES.forEach(function (r) {
      var g = new RegExp(r.source, 'g');
      var m;
      while ((m = g.exec(text)) !== null) {
        if (!m[0]) { g.lastIndex++; continue; }
        var s = m[0].trim();
        var before = text.slice(Math.max(0, m.index - 8), m.index);
        var after = text.slice(m.index + m[0].length, m.index + m[0].length + 4);
        /* 「12/8までの売上」のように「までの」は範囲なので期限にしない */
        var range = /(?:まで|迄)$/.test(s) && /^の/.test(after);
        var sure = !range && (/まで|迄|中$|中まで|末$|^(?:年内|月内)/.test(s) || DEADLINE_BEFORE.test(before) || DEADLINE_AFTER.test(after));
        if (range) continue;   /* 範囲は候補にしない */
        found.push({ text: s, sure: sure, at: m.index, end: m.index + m[0].length });
      }
    });
    if (!found.length) return null;
    /* 「来週火曜まで」と「火曜まで」のように重なった候補は、長い方だけ残す */
    found.sort(function (a, b) { return (b.end - b.at) - (a.end - a.at); });
    found = found.filter(function (f, i) {
      return !found.slice(0, i).some(function (g) { return f.at < g.end && g.at < f.end; });
    });
    found.sort(function (a, b) { return a.at - b.at; });
    var sure = found.filter(function (f) { return f.sure; });
    if (sure.length === 1) return sure[0];
    if (sure.length > 1) return { text: sure.map(function (f) { return f.text; }).join('／'), sure: false, conflict: true };
    return found[0];
  }

  function stripSpeaker(text) {
    return text.replace(/^([一-龥ァ-ヶーA-Za-z]{1,8})[:：]\s*/, '');
  }

  /* 公開: 文字列 → {tasks, open, other}。行番号は元メモの物理行（1始まり） */
  function parseMemo(raw) {
    var result = { tasks: [], open: [], other: [] };
    var lines = String(raw || '').replace(/\r\n?/g, '\n').split('\n');
    lines.forEach(function (line, idx) {
      var base = cleanLine(line);
      if (!base) return;
      var parts = base.split(/。(?=.)/).map(function (p) { return p.trim(); }).filter(Boolean);
      parts.forEach(function (part) {
        var item = { line: idx + 1, text: stripSpeaker(part).replace(/。$/, '') };
        var isOpen = OPEN_RE.test(part);
        if (isOpen) result.open.push(item);
        /* 「担当は未定だが金曜までに共有する」のように、担当・期限だけが未定の作業は、未決と作業の両方に入れる */
        var dual = isOpen && /(?:担当|期限|締め?切り?|誰が|いつまで).{0,6}(?:未定|未設定|決まっていない|決めていない|決まってない)/.test(part) && TASK_RE.test(part.replace(/要確認|確認中/g, ''));
        if (isOpen && !dual) return;
        var owner = dual && /(?:担当|誰が).{0,6}(?:未定|未設定|決ま)/.test(part) ? null : findOwner(part);
        var due = dual && /(?:期限|締め?切り?|いつまで).{0,6}(?:未定|未設定|決ま)/.test(part) ? null : findDue(part);
        if (dual || TASK_RE.test(part) || owner || due) {
          item = { line: item.line, text: item.text };
          item.owner = owner ? owner.name : '';
          item.ownerHow = owner ? owner.how : '';
          item.due = due ? due.text : '';
          item.dueHow = due && !due.sure ? (due.conflict ? '期限の候補が2つ以上・要確認' : '期限か要確認') : '';
          item.missing = [];
          if (!item.owner) item.missing.push('担当なし');
          else if (owner.unsure) item.missing.push('担当要確認');
          if (!item.due) item.missing.push('期限なし');
          else if (!due.sure) item.missing.push('期限要確認');
          result.tasks.push(item);
        } else {
          result.other.push(item);
        }
      });
    });
    return result;
  }

  /* Markdown の記号（リンク・画像・HTML・強調・表の区切り）を文字として出す */
  function mdCell(s) {
    return String(s == null ? '' : s).replace(/[\r\n]+/g, ' ')
      .replace(/[\\`*_{}\[\]()<>#+!|~&]/g, function (c) { return '\\' + c; })
      .replace(/([A-Za-z][A-Za-z0-9+.\-]*):\/\//g, '$1\\://')
      .replace(/\bwww\./gi, function (w) { return w.slice(0, 3) + '\\.'; })
      .replace(/@/g, '\\@');
  }
  function ownerLabel(t) { return t.owner ? t.owner + (t.ownerHow ? '（' + t.ownerHow + '）' : '') : '（未定）'; }
  function dueLabel(t) { return t.due ? t.due + (t.dueHow ? '（' + t.dueHow + '）' : '') : '（未定）'; }

  function toMarkdown(r) {
    var out = ['## やること（作業の候補）', '', '| No | 元メモの行 | やること | 担当 | 期限 | 抜け |', '|---|---|---|---|---|---|'];
    r.tasks.forEach(function (t, i) {
      out.push('| ' + [i + 1, t.line, t.text, ownerLabel(t), dueLabel(t), t.missing.join('・') || 'なし'].map(mdCell).join(' | ') + ' |');
    });
    out.push('', '## 未決のこと', '', '| No | 元メモの行 | 未決の内容 | 決める人 | 決める期限 |', '|---|---|---|---|---|');
    r.open.forEach(function (o, i) { out.push('| ' + [i + 1, o.line, o.text, '', ''].map(mdCell).join(' | ') + ' |'); });
    if (r.other.length) {
      out.push('', '## 振り分けなかった文', '');
      r.other.forEach(function (o) { out.push('- ' + o.line + '行目: ' + mdCell(o.text)); });
    }
    return out.join('\n') + '\n';
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    /* 先頭の空白・制御文字・全角の記号も見て、数式として読まれないよう ' を付ける */
    if (/^[\s\u0000-\u001f\u3000\ufeff]*[=+\-@＝＋－＠\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function toCsv(r) {
    var rows = [['No', '元メモの行', '種類', '内容', '担当', '期限', '抜け']];
    var n = 0;
    r.tasks.forEach(function (t) { rows.push([++n, t.line, 'やること', t.text, t.owner ? ownerLabel(t) : '', t.due ? dueLabel(t) : '', t.missing.join('・')]); });
    r.open.forEach(function (o) { rows.push([++n, o.line, '未決', o.text, '', '', '']); });
    r.other.forEach(function (o) { rows.push([++n, o.line, '振り分けなし', o.text, '', '', '']); });
    return rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  window.MemoTool = { parseMemo: parseMemo, toMarkdown: toMarkdown, toCsv: toCsv };

  /* ---------------- 画面 ---------------- */
  var $ = function (id) { return document.getElementById(id); };
  var memo = $('memo');
  if (!memo) return;
  var last = null;

  function cell(tr, text, cls) {
    var td = document.createElement('td');
    td.textContent = text;
    if (cls) td.className = cls;
    tr.appendChild(td);
    return td;
  }

  function render(r) {
    var tb = $('tbl-tasks').tBodies[0];
    var ob = $('tbl-open').tBodies[0];
    tb.textContent = '';
    ob.textContent = '';
    r.tasks.forEach(function (t, i) {
      var tr = document.createElement('tr');
      cell(tr, String(i + 1));
      cell(tr, String(t.line));
      cell(tr, t.text);
      cell(tr, ownerLabel(t), t.owner && !/要確認/.test(t.ownerHow) ? '' : 'missing');
      cell(tr, dueLabel(t), t.due && !t.dueHow ? '' : 'missing');
      cell(tr, t.missing.length ? '要確認: ' + t.missing.join('・') : 'なし', t.missing.length ? 'missing' : '');
      tb.appendChild(tr);
    });
    if (!r.tasks.length) { var e = document.createElement('tr'); cell(e, 'やることは見つかりませんでした').colSpan = 6; tb.appendChild(e); }
    r.open.forEach(function (o, i) {
      var tr = document.createElement('tr');
      cell(tr, String(i + 1)); cell(tr, String(o.line)); cell(tr, o.text);
      ob.appendChild(tr);
    });
    if (!r.open.length) { var e2 = document.createElement('tr'); cell(e2, '未決のことは見つかりませんでした').colSpan = 3; ob.appendChild(e2); }
    var ul = $('list-other');
    ul.textContent = '';
    r.other.forEach(function (o) { var li = document.createElement('li'); li.textContent = o.line + '行目: ' + o.text; ul.appendChild(li); });
    $('other-count').textContent = String(r.other.length);
    $('other-wrap').hidden = r.other.length === 0;

    var noOwner = r.tasks.filter(function (t) { return t.missing.some(function (x) { return x.indexOf('担当') === 0; }); }).length;
    var noDue = r.tasks.filter(function (t) { return t.missing.some(function (x) { return x.indexOf('期限') === 0; }); }).length;
    var s = $('summary');
    s.textContent = '';
    [['やること', r.tasks.length], ['担当の抜け・要確認', noOwner], ['期限の抜け・要確認', noDue], ['未決', r.open.length]].forEach(function (p) {
      var li = document.createElement('li');
      var b = document.createElement('strong');
      b.textContent = String(p[1]);
      li.appendChild(document.createTextNode(p[0] + ' '));
      li.appendChild(b);
      li.appendChild(document.createTextNode(' 件'));
      if (p[0].indexOf('抜け') > 0 && p[1] > 0) li.className = 'missing';
      s.appendChild(li);
    });
    $('result').hidden = false;
  }

  function setStatus(id, msg) { $(id).textContent = msg; }

  var EXPORT_IDS = ['btn-copy-md', 'btn-dl-md', 'btn-copy-csv', 'btn-dl-csv'];
  /* 前の結果を画面からも出力からも消す（メモを直した・消したとき） */
  function resetResult() {
    copySeq++;
    last = null;
    $('tbl-tasks').tBodies[0].textContent = '';
    $('tbl-open').tBodies[0].textContent = '';
    $('list-other').textContent = '';
    $('summary').textContent = '';
    $('other-count').textContent = '0';
    setStatus('copy-status', '');
    EXPORT_IDS.forEach(function (id) { $(id).disabled = true; });
    $('result').hidden = true;
  }

  function updateCount() { $('char-count').textContent = memo.value.length.toLocaleString('ja-JP'); }

  function run() {
    if (!memo.value.trim()) {
      setStatus('status', 'メモが空です。貼り付けるか「見本の4行を入れる」を押してください。');
      memo.focus();
      return;
    }
    resetResult();
    last = parseMemo(memo.value);
    render(last);
    EXPORT_IDS.forEach(function (id) { $(id).disabled = false; });
    setStatus('status', 'やること ' + last.tasks.length + ' 件・未決 ' + last.open.length + ' 件に分けました。');
    $('result-h').setAttribute('tabindex', '-1');
    $('result-h').focus();
  }

  var copySeq = 0;
  /* コピーは非同期。押した後に結果が消えた・変わったら、成功の表示も再試行もしない */
  function copyText(text, label) {
    var my = ++copySeq;
    var current = function () { return my === copySeq && last !== null; };
    var done = function () { if (current()) setStatus('copy-status', label + 'をコピーしました。'); };
    var fallback = function () {
      if (!current()) return;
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
      setStatus('copy-status', ok ? label + 'をコピーしました。' : 'コピーできませんでした。「保存」を使ってください。');
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function download(text, name, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    setStatus('copy-status', name + ' のダウンロードを始めました（保存できたかはブラウザの表示で確かめてください）。');
  }

  $('btn-sample').addEventListener('click', function () {
    var sample = memo.getAttribute('data-sample') || '';
    if (memo.value.trim() && memo.value !== sample && !window.confirm('入力中のメモを見本に置き換えます。よろしいですか？')) return;
    memo.value = sample;
    updateCount();
    run();
  });
  $('btn-clear').addEventListener('click', function () {
    memo.value = '';
    updateCount();
    resetResult();
    setStatus('status', '消しました。');
    memo.focus();
  });
  $('btn-run').addEventListener('click', run);
  memo.addEventListener('input', function () {
    updateCount();
    if (last) {
      resetResult();
      setStatus('status', 'メモが変わったので、前の結果を消しました。もう一度「表にする」を押してください。');
    }
  });
  memo.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run(); });
  $('btn-copy-md').addEventListener('click', function () { if (last) copyText(toMarkdown(last), 'Markdown '); });
  $('btn-copy-csv').addEventListener('click', function () { if (last) copyText(toCsv(last), 'CSV '); });
  $('btn-dl-md').addEventListener('click', function () { if (last) download(toMarkdown(last), 'meeting-memo.md', 'text/markdown;charset=utf-8'); });
  $('btn-dl-csv').addEventListener('click', function () { if (last) download('﻿' + toCsv(last), 'meeting-memo.csv', 'text/csv;charset=utf-8'); });
  updateCount();
  resetResult();
})();
