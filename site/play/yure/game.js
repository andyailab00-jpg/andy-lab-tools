/* 表記ゆれ見抜き60秒チャレンジ（Andy Lab）
 * ルール: 上の「基準」と同じ会社（同じ日付）を、下の候補から1つタップする。全10問・制限時間60秒・最初のタップで計時開始。
 * すべてこのブラウザの中だけで動く（通信・保存・Cookie なし）。社名・日付はすべて架空。
 * 正誤の決まり（このゲームの範囲。実務では法人番号などで最後に確かめる）:
 *   同じ扱い: ㈱・(株)・（株）・株式会社 の書き方／空白（半角・全角）の有無／全角半角（カナ・英字・数字）／日付の書き方（西暦・令和・区切り）
 *   別の扱い: 会社の種類（株式会社と有限会社・合同会社）／名前の1字ちがい（濁点を含む）／業種の名前（商事と商会など）／言葉の付け足し／日付の年・月・日
 */
'use strict';
(function () {
  var LIMIT_MS = 60000;
  var TOTAL = 10;
  var START_DAY = Date.UTC(2026, 11, 15); // 「今日の10問」#1 の日（日本時間）

  function jstDayIndex(now) {
    var d = new Date(now + 9 * 3600000);
    return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - START_DAY) / 86400000) + 1;
  }

  // ---------------------------------------------------------------- 乱数
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
  function shuffle(r, arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // ---------------------------------------------------------------- 文字の変換
  var HALF = { 'ア': 'ｱ', 'イ': 'ｲ', 'ウ': 'ｳ', 'エ': 'ｴ', 'オ': 'ｵ', 'カ': 'ｶ', 'キ': 'ｷ', 'ク': 'ｸ', 'ケ': 'ｹ', 'コ': 'ｺ',
    'サ': 'ｻ', 'シ': 'ｼ', 'ス': 'ｽ', 'セ': 'ｾ', 'ソ': 'ｿ', 'タ': 'ﾀ', 'チ': 'ﾁ', 'ツ': 'ﾂ', 'テ': 'ﾃ', 'ト': 'ﾄ',
    'ナ': 'ﾅ', 'ニ': 'ﾆ', 'ヌ': 'ﾇ', 'ネ': 'ﾈ', 'ノ': 'ﾉ', 'ハ': 'ﾊ', 'ヒ': 'ﾋ', 'フ': 'ﾌ', 'ヘ': 'ﾍ', 'ホ': 'ﾎ',
    'マ': 'ﾏ', 'ミ': 'ﾐ', 'ム': 'ﾑ', 'メ': 'ﾒ', 'モ': 'ﾓ', 'ヤ': 'ﾔ', 'ユ': 'ﾕ', 'ヨ': 'ﾖ', 'ラ': 'ﾗ', 'リ': 'ﾘ',
    'ル': 'ﾙ', 'レ': 'ﾚ', 'ロ': 'ﾛ', 'ワ': 'ﾜ', 'ン': 'ﾝ', 'ー': 'ｰ', 'ッ': 'ｯ',
    'ガ': 'ｶﾞ', 'ギ': 'ｷﾞ', 'グ': 'ｸﾞ', 'ゲ': 'ｹﾞ', 'ゴ': 'ｺﾞ', 'ザ': 'ｻﾞ', 'ジ': 'ｼﾞ', 'ズ': 'ｽﾞ', 'ゼ': 'ｾﾞ', 'ゾ': 'ｿﾞ',
    'ダ': 'ﾀﾞ', 'ヂ': 'ﾁﾞ', 'ヅ': 'ﾂﾞ', 'デ': 'ﾃﾞ', 'ド': 'ﾄﾞ', 'バ': 'ﾊﾞ', 'ビ': 'ﾋﾞ', 'ブ': 'ﾌﾞ', 'ベ': 'ﾍﾞ', 'ボ': 'ﾎﾞ',
    'パ': 'ﾊﾟ', 'ピ': 'ﾋﾟ', 'プ': 'ﾌﾟ', 'ペ': 'ﾍﾟ', 'ポ': 'ﾎﾟ' };
  function toHalfKana(s) { return s.split('').map(function (c) { return HALF[c] || c; }).join(''); }
  function toFullAscii(s) {
    return s.replace(/[A-Za-z0-9]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0xfee0); });
  }

  // ---------------------------------------------------------------- 架空の社名（[基準, 1字ちがい]）
  var KANA = [['アオバ', 'アオハ'], ['ミナト', 'ミナド'], ['ツバメ', 'ツハメ'], ['ヒカリ', 'ピカリ'], ['カモメ', 'カモノ'],
    ['コダマ', 'コタマ'], ['ホシノ', 'ホシソ'], ['ハヤテ', 'ハヤデ'], ['ナギサ', 'ナキサ'], ['クスノキ', 'クズノキ'],
    ['シズク', 'シスク'], ['イブキ', 'イフキ']];
  var LATIN = [['NOVA', 'NOVO'], ['LUCE', 'LUCA'], ['MIRAI', 'MIRAE'], ['HALO', 'HELO'], ['TERRA', 'TERA'], ['SOLA', 'SOLE']];
  // [基準の業種, まぎらわしい別の業種]
  var TRADE = [['商事', '商会'], ['精機', '精工'], ['物産', '物流'], ['運輸', '運送'], ['食品', '食糧'], ['設計', '設計室'],
    ['電機', '電気'], ['工業', '興業'], ['製作所', '製造所'], ['建設', '建築'], ['化成', '化学'], ['印刷', '印刷所']];
  var LATIN_TRADE = [['デザイン', 'デザインズ'], ['ラボ', 'ラボラトリー'], ['システム', 'システムズ'], ['ワークス', 'ワーク']];
  var ADD = ['販売', 'サービス', 'ホールディングス', '東日本'];

  var SAME_LABEL = { abbr: '㈱・(株) の書き方', space: '空白の有無', width: '全角・半角', datefmt: '日付の書き方' };
  var DIFF_LABEL = { legal: '会社の種類（株式会社と有限会社・合同会社）', trade: '業種の名前', char: '1字ちがい（濁点など）',
    add: '言葉の付け足し', date: '日付の年・月・日' };

  // 株式会社の書き方: abbr=略記の種類（0=株式会社 1=㈱ 2=(株) 3=（株））・space=間の空白（0=なし 1=半角 2=全角）
  function corp(name, front, abbr, space) {
    var mark = ['株式会社', '㈱', '(株)', '（株）'][abbr];
    var gap = ['', ' ', '　'][space];
    return front ? mark + gap + name : name + gap + mark;
  }
  function otherCorp(name, front, r, space) {
    var mark = pick(r, ['有限会社', '㈲', '(有)', '合同会社']);
    var gap = ['', ' ', '　'][space];
    return front ? mark + gap + name : name + gap + mark;
  }

  // level 0=やさしい 1=ふつう 2=むずかしい・n=候補の数
  function companyQuestion(r, n, level) {
    var front = r() < 0.6;
    var useLatin = r() < 0.25;
    var b = useLatin ? pick(r, LATIN) : pick(r, KANA);
    var t = useLatin ? pick(r, LATIN_TRADE) : pick(r, TRADE);
    var base = b[0] + t[0];
    var baseText = corp(base, front, 0, 0);
    // 正解（同じ会社の書き方ちがい）
    var tags, nameShown = base, abbr = 0, space = 0;
    if (level === 0) {
      if (r() < 0.5) { abbr = 1 + Math.floor(r() * 3); tags = ['abbr']; } else { space = 1 + Math.floor(r() * 2); tags = ['space']; }
    } else if (level === 1) {
      nameShown = (useLatin ? toFullAscii(b[0]) : toHalfKana(b[0])) + t[0];
      if (r() < 0.5) { abbr = 1 + Math.floor(r() * 3); tags = ['width', 'abbr']; } else { tags = ['width']; }
    } else {
      nameShown = (useLatin ? toFullAscii(b[0]) : toHalfKana(b[0])) + t[0];
      abbr = 1 + Math.floor(r() * 3); space = 1 + Math.floor(r() * 2); tags = ['width', 'abbr', 'space'];
    }
    var answer = corp(nameShown, front, abbr, space);
    // 別の会社（見た目の書き方もばらばらにする＝似ている順では当たらない）
    function look(name) { return corp(r() < 0.5 && level > 0 ? (useLatin ? toFullAscii(name) : toHalfKana(name)) : name, front, Math.floor(r() * 4), Math.floor(r() * 3)); }
    var pool = [];
    pool.push({ text: look(b[0] + t[1]), type: 'trade', why: '「' + t[0] + '」と「' + t[1] + '」は別の名前' });
    pool.push({ text: look(base + pick(r, ADD)), type: 'add', why: '言葉が付け足されると別の会社' });
    if (level > 0) pool.push({ text: otherCorp(base, front, r, Math.floor(r() * 3)), type: 'legal', why: '株式会社と有限会社・合同会社は別の会社' });
    if (level > 1 || (level === 1 && r() < 0.5)) pool.push({ text: look(b[1] + t[0]), type: 'char', why: '「' + b[0] + '」と「' + b[1] + '」は1字ちがい' });
    var wrong = shuffle(r, uniqBy(pool, baseText, answer)).slice(0, n - 1);
    var why = '同じ会社（' + tags.map(function (k) { return SAME_LABEL[k]; }).join('・') + 'がちがうだけ）';
    return pack(r, 'company', baseText, { text: answer, tags: tags, why: why }, wrong);
  }

  function pad(v) { return (v < 10 ? '0' : '') + v; }
  function dateQuestion(r, n, level) {
    var y = 2020 + Math.floor(r() * 7), m = 1 + Math.floor(r() * 9), d = 1 + Math.floor(r() * 9);
    if (m === d) d = (d % 9) + 1;
    var R = y - 2018; // 令和は 2019-05-01 から。ここでは 2020〜2026年だけを使う
    var baseText = y + '年' + m + '月' + d + '日';
    var same = level === 0 ? ['' + y + '/' + m + '/' + d, y + '-' + pad(m) + '-' + pad(d)]
      : level === 1 ? ['令和' + R + '年' + m + '月' + d + '日', '' + y + '/' + pad(m) + '/' + pad(d)]
        : ['R' + R + '.' + m + '.' + d, '令和' + toFullAscii('' + R) + '年' + toFullAscii('' + m) + '月' + toFullAscii('' + d) + '日'];
    var answer = pick(r, same);
    var tags = /[０-９]/.test(answer) ? ['datefmt', 'width'] : ['datefmt'];
    var why = '同じ日付（' + (answer.indexOf('令和') >= 0 || answer.charAt(0) === 'R' ? '令和' + R + '年＝' + y + '年' : '書き方がちがうだけ') + '）';
    var pool = [
      { text: '令和' + (R - 1) + '年' + m + '月' + d + '日', type: 'date', why: '令和' + (R - 1) + '年は' + (y - 1) + '年' },
      { text: '' + y + '/' + m + '/' + (d + 1), type: 'date', why: '日が1日ずれている' },
      { text: '' + y + '/' + pad(d) + '/' + pad(m), type: 'date', why: '月と日が入れ替わっている' },
      { text: 'R' + (R + 1) + '.' + m + '.' + d, type: 'date', why: 'R' + (R + 1) + 'は' + (y + 1) + '年' },
      { text: '' + (y + 1) + '年' + m + '月' + d + '日', type: 'date', why: '年がちがう' }
    ];
    var wrong = shuffle(r, uniqBy(pool, baseText, answer)).slice(0, n - 1);
    return pack(r, 'date', baseText, { text: answer, tags: tags, why: why }, wrong);
  }

  function uniqBy(pool, baseText, answer) {
    var seen = {}; seen[baseText] = 1; seen[answer] = 1;
    return pool.filter(function (p) { if (seen[p.text]) return false; seen[p.text] = 1; return true; });
  }

  function pack(r, cat, baseText, ok, wrong) {
    var cards = wrong.map(function (w) { return { text: w.text, ok: false, type: w.type, why: w.why }; });
    cards.push({ text: ok.text, ok: true, tags: ok.tags, why: ok.why });
    return { cat: cat, base: baseText, cards: shuffle(r, cards), answer: ok };
  }

  function makeQuestion(r, q) {
    var n = q < 5 ? 3 : 4;
    var level = q < 3 ? 0 : (q < 7 ? 1 : 2);
    if (q === 2 || q === 5 || q === 8) return dateQuestion(r, n, level);
    return companyQuestion(r, n, level);
  }
  function makeSet(seed) {
    var r = rng(seed), out = [];
    for (var q = 0; q < TOTAL; q++) out.push(makeQuestion(r, q));
    return out;
  }

  // ---------------------------------------------------------------- 画面
  var el = {};
  function $(id) { return document.getElementById(id); }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function make(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  var audio = null, soundOn = false;
  function beep(ok) {
    if (!soundOn) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      var o = audio.createOscillator(), g = audio.createGain();
      o.type = ok ? 'triangle' : 'square';
      o.frequency.value = ok ? 880 : 170;
      g.gain.setValueAtTime(0.05, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + (ok ? 0.15 : 0.25));
      o.connect(g); g.connect(audio.destination);
      o.start(); o.stop(audio.currentTime + 0.3);
    } catch (e) { soundOn = false; }
  }

  var st = null;
  function newGame(mode, seed) {
    if (st && st.timer) window.clearInterval(st.timer);
    var day = jstDayIndex(Date.now());
    if (seed == null) seed = mode === 'daily' ? 7919 * day + 17 : Math.floor(Math.random() * 4294967295);
    st = { mode: mode, day: day, set: makeSet(seed), q: 0, results: [], left: LIMIT_MS,
           started: false, paused: false, last: 0, locked: false, timer: 0, done: false };
    el.mode.textContent = mode === 'daily' ? '今日の10問 #' + day + '（全員同じ問題）' : '練習（毎回ちがう問題）';
    el.result.hidden = true;
    el.play.hidden = false;
    el.time.textContent = (LIMIT_MS / 1000).toFixed(1);
    el.bar.value = LIMIT_MS / 1000;
    el.timebox.classList.remove('is-low');
    el.status.textContent = '最初のタップで計時が始まります';
    renderQuestion();
  }

  function renderQuestion() {
    var Q = st.set[st.q];
    st.locked = false;
    el.qno.textContent = (st.q + 1) + ' / ' + TOTAL + '問';
    el.score.textContent = '正解 ' + st.results.filter(function (x) { return x.ok; }).length;
    el.baseLabel.textContent = Q.cat === 'date' ? '基準の日付' : '基準の社名';
    el.base.textContent = Q.base;
    el.ask.textContent = Q.cat === 'date' ? '同じ日付はどれ？' : '同じ会社はどれ？';
    el.feedback.textContent = '';
    el.feedback.className = 'yg-feedback';
    clear(el.grid);
    Q.cards.forEach(function (c, i) {
      var btn = make('button', 'yg-card');
      btn.type = 'button';
      var num = make('span', 'yg-num', String(i + 1));
      num.setAttribute('aria-hidden', 'true');
      btn.appendChild(num);
      btn.appendChild(make('span', 'yg-txt', c.text));
      btn.appendChild(make('span', 'yg-mark'));
      btn.setAttribute('aria-label', (i + 1) + '番 ' + c.text);
      btn.addEventListener('click', function () { answer(i); });
      el.grid.appendChild(btn);
    });
  }

  function startClock() {
    st.started = true;
    st.last = performance.now();
    el.status.textContent = '';
    st.timer = window.setInterval(tick, 100);
  }

  function answer(i) {
    if (!st || st.locked || st.done) return;
    if (!st.started) startClock();
    tick();
    if (st.done) return;
    st.locked = true;
    st.paused = true; // 答えの説明を読む間は時計を止める
    var Q = st.set[st.q], c = Q.cards[i];
    var btns = el.grid.children;
    Array.prototype.forEach.call(btns, function (b, k) {
      b.disabled = true;
      if (Q.cards[k].ok) { b.classList.add('is-ok'); b.lastChild.textContent = '正解'; }
    });
    if (c.ok) {
      st.results.push({ ok: true, q: Q, chosen: c });
      el.feedback.textContent = '◯ 正解。' + c.why;
      el.feedback.className = 'yg-feedback is-ok';
      beep(true);
    } else {
      btns[i].classList.add('is-ng');
      btns[i].lastChild.textContent = 'ちがう';
      st.results.push({ ok: false, q: Q, chosen: c });
      el.feedback.textContent = '✕ 別の' + (Q.cat === 'date' ? '日付' : '会社') + '。' + c.why + '。正解は「' + Q.answer.text + '」';
      el.feedback.className = 'yg-feedback is-ng';
      if (navigator.vibrate) { try { navigator.vibrate(50); } catch (e) { /* 対応していない端末 */ } }
      beep(false);
    }
    el.score.textContent = '正解 ' + st.results.filter(function (x) { return x.ok; }).length;
    window.setTimeout(function () {
      if (!st || st.done) return;
      st.paused = false;
      st.last = performance.now();
      st.q++;
      if (st.q >= TOTAL) finish(); else renderQuestion();
    }, c.ok ? 900 : 1700);
  }

  function tick() {
    if (!st || !st.started || st.paused || st.done) return;
    var now = performance.now();
    st.left -= now - st.last;
    st.last = now;
    var left = Math.max(0, st.left);
    el.time.textContent = (left / 1000).toFixed(1);
    el.bar.value = left / 1000;
    el.timebox.classList.toggle('is-low', left < 10000);
    if (left <= 0) finish();
  }

  function rank(n) {
    if (n >= 10) return '名寄せマスター';
    if (n >= 8) return '名寄せ職人';
    if (n >= 6) return '一人前の目';
    if (n >= 3) return '見習いの目';
    return 'これから伸びる目';
  }
  function cells() {
    var out = [];
    for (var q = 0; q < TOTAL; q++) {
      var r = st.results[q];
      out.push(!r ? '⬜' : (r.ok ? '🟩' : '🟥'));
    }
    return out.join('');
  }
  function correct() { return st.results.filter(function (x) { return x.ok; }).length; }
  function usedSec() { return ((LIMIT_MS - Math.max(0, st.left)) / 1000).toFixed(1); }

  function weakness() {
    // まちがえた問題で「見抜けなかった同じ扱いの書き方」と「選んでしまった別物の種類」を数える
    var same = {}, diff = {};
    st.results.forEach(function (x) {
      if (x.ok) return;
      (x.q.answer.tags || []).forEach(function (k) { same[k] = (same[k] || 0) + 1; });
      diff[x.chosen.type] = (diff[x.chosen.type] || 0) + 1;
    });
    return { same: same, diff: diff };
  }

  function shareUrl() {
    var c = document.querySelector('link[rel="canonical"]');
    var u = c && c.href ? c.href : location.origin + location.pathname;
    return u.replace(/index\.html$/, '');
  }
  function shareText() {
    var head = '表記ゆれ見抜き60秒チャレンジ ' + (st.mode === 'daily' ? '#' + st.day : '（練習）');
    return head + '\n' + correct() + ' / ' + TOTAL + '問正解（' + usedSec() + '秒）\n' + cells() + '\n' + shareUrl();
  }

  function finish() {
    if (!st || st.done) return;
    st.done = true;
    window.clearInterval(st.timer);
    el.play.hidden = true;
    el.result.hidden = false;
    var n = correct();
    el.rScore.textContent = n + ' / ' + TOTAL;
    el.rDetail.textContent = '使った時間 ' + usedSec() + '秒・未回答 ' + (TOTAL - st.results.length) + '問';
    el.rRank.textContent = rank(n);
    el.rGrid.textContent = cells();
    el.shareText.value = shareText();
    el.copied.textContent = '';
    var w = weakness();
    clear(el.weak);
    var misses = [];
    st.results.forEach(function (x, i) { if (!x.ok) misses.push({ i: i, x: x }); });
    if (!misses.length) {
      el.weak.appendChild(make('li', null, st.results.length ? 'まちがいは0問。答えた問題はすべて見抜けました。' : 'まだ1問も答えていません。'));
    }
    misses.forEach(function (m) {
      var li = make('li');
      li.appendChild(make('span', 'yg-rv-q', (m.i + 1) + '問目'));
      li.appendChild(make('span', 'yg-rv-line', '「' + m.x.q.answer.text + '」が同じだと見抜けず（' +
        (m.x.q.answer.tags || []).map(function (k) { return SAME_LABEL[k]; }).join('・') + 'のちがい）'));
      li.appendChild(make('span', 'yg-rv-line', '「' + m.x.chosen.text + '」を選んだ（' + DIFF_LABEL[m.x.chosen.type] + '）'));
      el.weak.appendChild(li);
    });
    var keys = Object.keys(w.same).sort(function (a, b) { return w.same[b] - w.same[a]; });
    el.weakSum.textContent = keys.length ? 'いちばん見落としたのは「' + SAME_LABEL[keys[0]] + '」のちがい（' + w.same[keys[0]] + '問）' : '';
    if (misses.length) {
      var q0 = misses[0].x.q;
      el.offerH.textContent = '見落とした「' + SAME_LABEL[keys[0]] + '」のちがい、実務の名簿でも起きます';
      el.offerEx.textContent = '例: 「' + q0.base + '」と「' + q0.answer.text + '」は同じ' + (q0.cat === 'date' ? '日付' : '会社') + '。';
    } else {
      el.offerH.textContent = '全問見抜けても、何千行は目では追えません';
      el.offerEx.textContent = '';
    }
    clear(el.review);
    st.set.forEach(function (Q, i) {
      var x = st.results[i];
      var li = make('li');
      li.appendChild(make('span', 'yg-rv-q', (i + 1) + '問目 ' + (!x ? '⬜ 未回答' : (x.ok ? '🟩 正解' : '🟥 まちがい'))));
      li.appendChild(make('span', 'yg-rv-line', '基準「' + Q.base + '」→ 同じ物「' + Q.answer.text + '」'));
      if (x && !x.ok) li.appendChild(make('span', 'yg-rv-line', '選んだ「' + x.chosen.text + '」… ' + x.chosen.why));
      el.review.appendChild(li);
    });
    el.rHead.focus();
  }

  function share() {
    var text = shareText();
    if (navigator.share) {
      navigator.share({ text: text }).catch(function () { /* 閉じただけ */ });
      return;
    }
    copy();
  }
  function copy() {
    var text = el.shareText.value;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { el.copied.textContent = '結果をコピーしました。'; },
        function () { el.shareText.select(); el.copied.textContent = '下の枠を選んでコピーしてください。'; });
    } else {
      el.shareText.select();
      el.copied.textContent = '下の枠を選んでコピーしてください。';
    }
  }

  function init() {
    ['play', 'result', 'mode', 'qno', 'score', 'baseLabel', 'base', 'ask', 'grid', 'feedback', 'time', 'bar', 'timebox', 'status',
      'rScore', 'rDetail', 'rRank', 'rGrid', 'rHead', 'shareText', 'copied', 'weak', 'weakSum', 'offerH', 'offerEx', 'review',
      'share', 'copy', 'again', 'daily', 'sound']
      .forEach(function (k) { el[k] = $('yg-' + k); });
    el.again.addEventListener('click', function () { newGame('practice'); el.base.focus(); });
    el.daily.addEventListener('click', function () { newGame('daily'); el.base.focus(); });
    el.share.addEventListener('click', share);
    el.copy.addEventListener('click', copy);
    el.sound.addEventListener('click', function () {
      soundOn = !soundOn;
      el.sound.textContent = soundOn ? '効果音: オン' : '効果音: オフ';
      el.sound.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    });
    document.addEventListener('keydown', function (e) {
      if (!st || el.play.hidden || e.altKey || e.ctrlKey || e.metaKey) return;
      var k = parseInt(e.key, 10);
      if (k >= 1 && k <= el.grid.children.length) answer(k - 1);
    });
    document.addEventListener('visibilitychange', function () {
      if (!st || !st.started || st.done || st.locked) return;
      if (document.hidden) { tick(); st.paused = true; } else { st.paused = false; st.last = performance.now(); }
    });
    newGame('daily');
  }

  // 試験用（ブラウザの試験から呼ぶ）。画面の動きには使わない
  window.__yg = { makeSet: makeSet, makeQuestion: makeQuestion, rng: rng, toHalfKana: toHalfKana, newGame: function (m, s) { newGame(m || 'practice', s); }, jstDayIndex: jstDayIndex,
                  state: function () { return st; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
