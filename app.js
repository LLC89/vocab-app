'use strict';
/* ========== 存储 ========== */
const KEY = 'vb1';
const DAY = 86400000;
const IV = [0, 1, 2, 4, 7, 15, 30, 60]; // 各阶段复习间隔（天）
const MASTER = 5;
let S = load();
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  s = s || {};
  s.prog = s.prog || {};
  s.log = s.log || {};
  s.fav = s.fav || {}; // 收藏：key = 书|en或ko|词
  s.favDel = s.favDel || {}; // 取消收藏的时间（多设备同步用）
  if (!s.rv || s.rv.date !== new Date().toLocaleDateString('sv')) s.rv = { date: new Date().toLocaleDateString('sv'), done: {} }; // 今天复习过的卡片
  s.set = Object.assign({ daily: 20, rate: 0.9, enLang: 'en-US', enVoice: '', koVoice: '', auto: true, days: [], book: 'ielts', daysBy: {} }, s.set || {});
  if (s.set.days.length && !s.set.daysBy.ky) s.set.daysBy.ky = s.set.days; // 兼容旧版本
  return s;
}
/* ========== 书架 ========== */
const BOOKS = {
  ielts: { name: '雅思词汇真经', short: '雅思真经', base: 'data/ielts/' },
  ky: { name: '考研 · 单词之间', short: '单词之间', base: 'data/' },
};
const bookId = () => 'ielts'; // 考研那本已隐藏，只用雅思真经
const BOOK = () => BOOKS[bookId()];
function selDays() { const b = bookId(); return S.set.daysBy[b] = S.set.daysBy[b] || []; }
function unitLabel(d) { return d.label || `Day ${String(d.d).padStart(2, '0')}`; }
function saveLocal() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('无法保存进度（浏览器存储不可用）'); } }
function save() { saveLocal(); if (typeof syncSoon === 'function') syncSoon(); }
const today = () => new Date().toLocaleDateString('sv');
function logInc(k) { const t = today(); S.log[t] = S.log[t] || { n: 0, r: 0 }; S.log[t][k]++; }

/* ========== 数据 ========== */
let IDX = null; let DATA = {}; let KGR = {};
async function loadIndex() {
  if (!Object.keys(KGR).length) { try { KGR = await (await fetch('data/kgram.json')).json(); } catch (e) { KGR = {}; } }
  const r = await fetch(BOOK().base + 'index.json'); IDX = await r.json(); DATA = {};
  IDX.byWord = {}; IDX.order = [];
  for (const d of IDX.days) for (const w of d.words) { IDX.order.push(w); }
  for (const [w, v] of Object.entries(IDX.dict)) IDX.byWord[w.toLowerCase()] = w;
  const sd = selDays();
  if (!sd.length) sd.push(...IDX.days.filter(d => d.ok).map(d => d.d).slice(0, 1));
}
async function switchBook(b) { if (!BOOKS[b] || b === bookId()) return; S.set.book = b; save(); await loadIndex(); }
async function loadDay(d) {
  if (DATA[d]) return DATA[d];
  const it = IDX.days.find(x => x.d === d);
  const r = await fetch(BOOK().base + (it && it.f ? it.f : `d${String(d).padStart(2, '0')}.json`));
  const arr = await r.json(); DATA[d] = {};
  for (const x of arr) DATA[d][x.w] = x;
  return DATA[d];
}
async function getWord(w) { const info = IDX.dict[w]; if (!info) return null; const m = await loadDay(info[4]); return m[w]; }

/* ========== 发音 ========== */
let voices = [];
function refreshVoices() { voices = speechSynthesis ? speechSynthesis.getVoices() : []; }
if ('speechSynthesis' in window) { refreshVoices(); speechSynthesis.onvoiceschanged = refreshVoices; }
function pickVoice(lang) {
  const want = lang === 'ko' ? S.set.koVoice : S.set.enVoice;
  if (want) { const v = voices.find(v => v.voiceURI === want); if (v) return v; }
  const pref = lang === 'ko' ? 'ko' : lang === 'zh' ? 'zh' : S.set.enLang;
  const cand = voices.filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(pref.toLowerCase()));
  return cand.find(v => /natural|enhanced|premium|neural|google/i.test(v.name)) || cand[0] || null;
}
// 单词/短语：优先用在线词典发音（有道，iPhone 静音键开着也能响）；失败或句子再用系统语音
function speak(text, lang, rate) {
  const t = String(text || '').trim(); if (!t) return;
  const short = t.length <= 40 && !/[.!?。！？,，;；:：]/.test(t) && t.split(/\s+/).length <= 4;
  if (lang !== 'zh' && S.set.src !== 'sys' && short && navigator.onLine !== false) { playOnline(t, lang, rate).catch(() => { ttsLog('在线发音不可用，改用系统语音'); speakSystem(t, lang, rate || S.set.rate); }); return; }
  speakSystem(t, lang, rate || S.set.rate);
}
const AU = new Audio(); AU.preload = 'auto';
function playOnline(t, lang, rate) {
  return new Promise((res, rej) => {
    try { if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel(); } catch (e) {}
    let done = false; const fail = () => { if (!done) { done = true; rej(); } };
    AU.onerror = fail; AU.onended = () => { done = true; res(); };
    AU.src = 'https://dict.youdao.com/dictvoice?' + (lang === 'ko' ? 'le=ko' : 'type=' + (S.set.enLang === 'en-GB' ? 1 : 2)) + '&audio=' + encodeURIComponent(t);
    AU.playbackRate = rate && rate < 0.8 ? 0.7 : 1;
    ttsLog(`在线发音：${t.slice(0, 20)}`);
    const p = AU.play(); if (p) p.then(() => ttsLog('在线发音开始 ✓')).catch(fail);
    setTimeout(() => { if (!done && AU.paused) fail(); }, 4000);
  });
}
/* iPhone：第一次触摸时“解锁”音频播放，之后自动读单词才能出声 */
let auWarm = false;
function silentWav() { const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, s) => [...s].forEach((c, i) => b[o + i] = c.charCodeAt(0));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
  let s = ''; b.forEach(x => s += String.fromCharCode(x)); return 'data:audio/wav;base64,' + btoa(s); }
['touchend', 'click'].forEach(ev => document.addEventListener(ev, () => { if (auWarm) return; auWarm = true; try { AU.src = silentWav(); AU.play().catch(() => {}); } catch (e) {} }, { passive: true, capture: true }));
function speakSystem(text, lang, rate) {
  if (!('speechSynthesis' in window)) { toast('这个浏览器不支持发音，请换用 Safari / Chrome / Edge'); return; }
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  try { speechSynthesis.resume(); } catch (e) {}
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(lang);
  u.lang = lang === 'ko' ? 'ko-KR' : lang === 'zh' ? 'zh-CN' : S.set.enLang;
  if (v) u.voice = v; else if (lang === 'ko' && voices.length) toast(/iPhone|iPad|Mac/.test(navigator.userAgent) ? '手机里没有韩语语音：设置 → 辅助功能 → 朗读内容 → 声音 → 韩语，下载一个' : '手机里没有韩语语音：设置里搜索“文字转语音”，安装韩语语音数据（或安装 Google 语音服务）', 5000);
  u.rate = rate || S.set.rate;
  u.onstart = () => ttsLog('开始发音 ✓');
  u.onend = () => ttsLog('发音结束');
  u.onerror = e => ttsLog('出错：' + e.error);
  ttsLog(`请求发音：${text.slice(0, 20)}（${u.lang}，语音：${v ? v.name : '系统默认'}）`);
  window._lastUtter = u; // iPhone 上防止被回收
  speechSynthesis.speak(u);
}
let ttsLines = [];
function ttsLog(m) { ttsLines.push(new Date().toLocaleTimeString() + ' ' + m); ttsLines = ttsLines.slice(-8); const el = document.getElementById('ttsLog'); if (el) el.textContent = ttsLines.join('\n'); }
/* iPhone：第一次触摸时先“预热”语音功能 */
let ttsWarm = false;
document.addEventListener('touchend', () => {
  if (ttsWarm || !('speechSynthesis' in window)) return; ttsWarm = true;
  try { const w = new SpeechSynthesisUtterance(' '); w.volume = 0; speechSynthesis.speak(w); } catch (e) {}
}, { passive: true });

/* ========== 工具 ========== */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(m, ms) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, ms || 2200); }
function sayBtn(text, lang, label) { return `<button class="say${lang === 'ko' ? ' ko' : ''}" data-say="${esc(text)}" data-lang="${lang}"${label === '🐢' ? ' data-rate="0.6"' : ''} aria-label="${label === '🐢' ? '慢速发音' : '发音'}">${label || '🔊'}</button>`; }
function setTitle(t, back) { $('#title').textContent = t; $('#backBtn').hidden = !back; }
function stageOf(w) { const p = S.prog[w]; return p ? p.s : -1; }

/* ========== 学习队列 ========== */
function dueList() { const now = Date.now(); return Object.entries(S.prog).filter(([w, p]) => p.s < 8 && p.due <= now && IDX.dict[w]).sort((a, b) => a[1].due - b[1].due).map(x => x[0]); }
function newList() {
  const done = (S.log[today()] || {}).n || 0;
  const left = Math.max(0, S.set.daily - done);
  const out = [];
  for (const d of IDX.days) {
    if (!d.ok || !selDays().includes(d.d)) continue;
    for (const w of d.words) { if (!S.prog[w] && IDX.dict[w]) out.push(w); if (out.length >= left) return out; }
  }
  return out;
}
function grade(w, g) { // g: 2认识 1模糊 0不认识
  const p = S.prog[w] || { s: 0, due: 0, seen: 0, lapse: 0, isNew: true };
  const wasNew = !S.prog[w];
  if (g === 2) p.s = wasNew ? 3 : Math.min(p.s + 1, 7);
  else if (g === 1) p.s = Math.max(1, wasNew ? 1 : p.s - 1);
  else { p.s = 1; p.lapse++; }
  p.due = Date.now() + (g === 0 ? 10 * 60000 : IV[p.s] * DAY);
  p.seen++; p.last = Date.now(); delete p.isNew;
  S.prog[w] = p; logInc(wasNew ? 'n' : 'r'); save();
}

/* ========== 收藏 ========== */
const favKey = (t, w) => `${bookId()}|${t}|${w}`;
function favs() { const b = bookId() + '|'; return Object.entries(S.fav).filter(([k]) => k.startsWith(b)).map(([k, v]) => Object.assign({ k }, v)).sort((a, c) => c.at - a.at); }
function starBtn(t, w, data) {
  const on = !!S.fav[favKey(t, w)];
  return `<button class="star${on ? ' on' : ''}" data-fav="${esc(JSON.stringify(Object.assign({ t, w }, data)))}" aria-label="收藏">${on ? '★' : '☆'}</button>`;
}
function toggleFav(btn) {
  const d = JSON.parse(btn.dataset.fav), k = favKey(d.t, d.w);
  if (S.fav[k]) { delete S.fav[k]; S.favDel[k] = Date.now(); toast('已取消收藏'); } else { S.fav[k] = Object.assign({}, d, { at: Date.now() }); toast('已收藏 ★ 可在「单词本 → 收藏」查看'); }
  save();
  const on = !!S.fav[k];
  document.querySelectorAll('.star[data-fav]').forEach(b => { try { const x = JSON.parse(b.dataset.fav); if (favKey(x.t, x.w) === k) { b.classList.toggle('on', on); b.textContent = on ? '★' : '☆'; } } catch (e) {} });
}

/* ========== 复习生词：不认识的词 + 收藏，先过英语，再过韩语 ========== */
const kmain = s => String(s || '').split(/[；;]/)[0].trim();
function reviewDeck() {
  const en = [], ko = [], seen = new Set(), done = S.rv.done, b = bookId() + '|';
  const add = (arr, c) => { if (!done[b + c.key]) arr.push(c); };
  const addWord = (w, why) => {
    if (seen.has(w) || !IDX.dict[w]) return; seen.add(w);
    add(en, { key: 'en|' + w, t: 'en', w, why });
    if (IDX.dict[w][3]) add(ko, { key: 'ko2en|' + w, t: 'ko2en', w, why });
  };
  Object.entries(S.prog).filter(([w, p]) => p.lapse > 0 && p.s < MASTER).sort((a, c) => (c[1].last || 0) - (a[1].last || 0)).forEach(([w]) => addWord(w, '不认识'));
  for (const f of favs()) {
    if (f.t === 'en' && IDX.dict[f.w]) addWord(f.w, '收藏');
    else if (f.t === 'en') add(en, { key: f.k.slice(b.length), t: 'fav', f, why: '收藏' });
    else add(ko, { key: f.k.slice(b.length), t: 'fav', f, why: '收藏' });
  }
  return [...en, ...ko];
}

/* ========== 视图：首页 ========== */
async function home() {
  setTitle(BOOK().short, false);
  const due = dueList().length, nw = newList().length, rv = reviewDeck().length;
  const learned = Object.keys(S.prog).length, mast = Object.values(S.prog).filter(p => p.s >= MASTER).length;
  const lg = S.log[today()] || { n: 0, r: 0 };
  const total = IDX.order.length, ready = Object.keys(IDX.dict).length;
  let html = `<div class="card"><div class="stats">
    <div><b>${lg.n}</b><span>今日新学</span></div><div><b>${lg.r}</b><span>今日复习</span></div><div><b>${mast}</b><span>已掌握 / ${learned}</span></div></div>
    <div class="daily">每天新学 <button class="step" data-step="-5" aria-label="减少">−</button><b>${S.set.daily}</b><button class="step" data-step="5" aria-label="增加">+</button> 个词</div>
    <button class="btn" id="goLearn" ${nw + due ? '' : 'disabled'}>开始背单词 · 新词 ${nw} · 到期复习 ${due}</button>
    <button class="btn rev" id="goRev" ${rv ? '' : 'disabled'}>复习生词 · ${rv} 张卡片<small>不认识的词和收藏：先过英语，再过韩语</small></button>
    <div class="row"><button class="btn ghost" id="goList">单词本</button><button class="btn ghost" id="goFav">★ 收藏 ${favs().length}</button><button class="btn ghost" id="goSearch">查词</button></div></div>
    <h2>单元（点开看哪些学了、哪些没学）</h2><p class="muted" style="margin-top:-6px">绿色边框 = 已加入每日学习（首页“开始背单词”会从这些单元出新词）</p><div class="days">`;
  let lastCh = null;
  for (const d of IDX.days) {
    const n = d.words.length, l = d.words.filter(w => S.prog[w]).length;
    if (d.ch && d.ch !== lastCh) { lastCh = d.ch; html += `<div class="chap">${esc(d.ch)}</div>`; }
    html += `<button class="day ${selDays().includes(d.d) ? 'on' : ''} ${d.ok ? '' : 'off'}" data-day="${d.d}">${esc(unitLabel(d))}<small>${d.ok ? `${l}/${n}` : '准备中'}</small><div class="bar"><i style="width:${n ? l / n * 100 : 0}%"></i></div></button>`;
  }
  html += `</div><p class="muted">《${esc(BOOK().name)}》共 ${total} 个词，已生成详细内容 ${ready} 个。进度保存在本设备上。</p>`;
  $('#view').innerHTML = html;
  $('#goLearn').onclick = () => go('#/learn');
  $('#goList').onclick = () => { listTab = 'all'; go('#/list'); };
  $('#goFav').onclick = () => { listTab = 'fav'; go('#/list'); };
  $('#goRev').onclick = () => go('#/review');
  $('#goSearch').onclick = () => go('#/find');
  document.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { S.set.daily = Math.min(200, Math.max(5, S.set.daily + +b.dataset.step)); S.set.at = Date.now(); save(); home(); });
  document.querySelectorAll('.day').forEach(b => b.onclick = () => {
    const d = +b.dataset.day, it = IDX.days.find(x => x.d === d);
    if (!it.ok) { toast('这个单元的内容还在生成中'); return; }
    go('#/unit/' + d);
  });
  document.querySelectorAll('[data-book]').forEach(b => b.onclick = async () => { await switchBook(b.dataset.book); home(); });
}

/* ========== 词卡渲染 ========== */
function tokensEn(s, ei, hitStem) {
  return String(s).split(/([A-Za-z][A-Za-z'’\-]*)/).map((m, i) => {
    if (i % 2 === 0) return esc(m);
    const hit = hitStem && m.toLowerCase().startsWith(hitStem);
    return `<span class="t${hit ? ' hit' : ''}" data-en="${esc(m)}" data-ei="${ei}">${esc(m)}</span>`;
  }).join('');
}
function tokensKo(s, ei) {
  return s.split(/(\s+)/).map(p => /\S/.test(p) ? `<span class="t" data-ko="${esc(p)}" data-ei="${ei}">${esc(p)}</span>` : p).join('');
}
function stemOf(w) { w = w.toLowerCase(); return w.length > 5 ? w.slice(0, w.length - 2) : w.length > 3 ? w.slice(0, w.length - 1) : w; }
function wordHead(x, info, hide) {
  const st = stageOf(x.w);
  const tag = info && info[6] ? info[6] : `真题 ${info ? info[5] : ''} 次`;
  return `<div class="card"><span class="freq">${esc(tag)}${st >= 0 ? ' · ' + ['', '生词', '生词', '学习中', '学习中', '熟悉', '熟悉', '掌握', '掌握'][st + 1] : ''}</span>
    <div class="word">${esc(x.w)} ${starBtn('en', x.w, { zh: x.zh, ko: x.ko })}</div>
    <div class="ipa">${esc(x.ipa)} ${sayBtn(x.w, 'en')} ${sayBtn(x.w, 'en', '🐢')}</div>
    <div class="${hide ? 'blur' : ''}" id="meanBox">
      <div class="mean"><span class="pos">${esc(x.pos)}</span>${esc(x.zh)}</div>
      <div class="ko-line">${esc(x.ko)}<small>${esc(x.kor)}</small> ${sayBtn(x.ko.split(/[；;]/)[0], 'ko')}</div>
    </div></div>`;
}
function exBlock(e, i, stem, hideTrans) {
  let h = `<div class="ex">${e.src ? `<span class="src">${e.src === '雅思风格' ? '雅思例句' : '真题 · ' + esc(e.src)}</span>` : `<span class="src" style="background:none;padding:0">例句</span>`}
    <div class="sent">${tokensEn(e.en, i, stem)} ${sayBtn(e.en, 'en')}</div>
    <div class="${hideTrans ? 'blur' : ''} trans">
    <div class="zh">${esc(e.zh)} ${sayBtn(e.zh, 'zh')}</div>
    <div class="sent ko">${tokensKo(e.ko, i)} ${sayBtn(e.ko, 'ko')}</div>`;
  for (const g of e.gram || []) {
    h += `<details class="gram"><summary>${esc(g.t)}</summary><p>${esc(g.d)}</p>`;
    for (const gx of g.ex || []) h += `<div class="gx">${esc(gx.en)} ${sayBtn(gx.en, 'en')}<div class="zh">${esc(gx.zh)}</div><div class="ko-line" style="font-size:15px">${esc(gx.ko)} ${sayBtn(gx.ko, 'ko')}</div></div>`;
    h += `</details>`;
  }
  for (const id of e.kgr || []) {
    const k = KGR[id]; if (!k) continue;
    h += `<details class="gram kgram"><summary>${esc(k.t)}</summary><p>${esc(k.d)}</p>`;
    for (const kx of k.ex || []) h += `<div class="gx"><span class="ko-line" style="font-size:15px">${esc(kx.ko)}</span> ${sayBtn(kx.ko, 'ko')} ${sayBtn(kx.ko, 'ko', '🐢')}<div class="zh">${esc(kx.zh)}</div></div>`;
    h += `</details>`;
  }
  return h + `</div></div>`;
}
function wordBody(x, hide) {
  const stem = stemOf(x.w);
  let h = '';
  if (!hide && x.mn) h += `<div class="card mn"><b>💡 助记</b>${x.mn.r ? `<div class="mn-r">${esc(x.mn.r)}</div>` : ''}<p>${esc(x.mn.d)}</p>${(x.mn.fam || []).length ? `<div class="mn-f">${x.mn.fam.map(f => `<span class="t2" data-say="${esc(f.split(' ')[0])}" data-lang="en">${esc(f)}</span>`).join('')}</div>` : ''}</div>`;
  h += `<div class="card">`;
  x.ex.forEach((e, i) => h += exBlock(e, i, stem, hide));
  h += `</div>`;
  if (!hide && x.phr && x.phr.length) {
    h += `<div class="card"><b>常用搭配</b>`;
    for (const p of x.phr) h += `<div class="phr">${esc(p.en)} ${sayBtn(p.en, 'en')} <span class="muted">${esc(p.zh)}</span><br><span class="ko-line" style="font-size:15px">${esc(p.ko)}</span> ${sayBtn(p.ko, 'ko')}</div>`;
    h += `</div>`;
  }
  return h;
}
let curWord = null;
function lookupEn(tok, ei) {
  const t = tok.toLowerCase().replace(/’/g, "'");
  const cands = [t, t.replace(/'s$/, ''), t.replace(/s$/, ''), t.replace(/es$/, ''), t.replace(/ed$/, ''), t.replace(/d$/, ''), t.replace(/ing$/, ''), t.replace(/ing$/, 'e'), t.replace(/ies$/, 'y'), t.replace(/ied$/, 'y'), t.replace(/ly$/, '')];
  let gloss = null;
  if (curWord) {
    const exs = [curWord.ex[ei], ...curWord.ex];
    for (const e of exs) { if (!e) continue; const g = lower(e.g); if (g[t]) { gloss = g[t]; break; } if (g[cands[1]]) { gloss = g[cands[1]]; break; } }
  }
  let head = null;
  for (const c of cands) { if (IDX.byWord[c]) { head = IDX.byWord[c]; break; } }
  return { gloss, head };
}
const lowerCache = new WeakMap();
function lower(g) { if (!g) return {}; if (lowerCache.has(g)) return lowerCache.get(g); const o = {}; for (const k in g) o[k.toLowerCase().replace(/’/g, "'")] = g[k]; lowerCache.set(g, o); return o; }
function showPop(html) { const p = $('#pop'); p.innerHTML = `<button class="x" aria-label="关闭">×</button>` + html; p.hidden = false; p.querySelector('.x').onclick = hidePop; }
function hidePop() { $('#pop').hidden = true; document.querySelectorAll('.t.act').forEach(x => x.classList.remove('act')); }
function onTokenEn(el) {
  const tok = el.dataset.en, { gloss, head } = lookupEn(tok, +el.dataset.ei);
  const ex = curWord && curWord.ex[+el.dataset.ei];
  const [gz, gk] = gloss ? gloss.split('|').map(s => s.trim()) : [];
  const hi = head && IDX.dict[head];
  const fd = { zh: gz || (hi ? hi[2] : ''), ko: gk || (hi ? hi[3] : ''), sen: ex ? ex.en : '', sen2: ex ? ex.zh : '', src: curWord ? curWord.w : '' };
  let h = `<div class="pw">${esc(tok)} ${sayBtn(tok, 'en')} ${sayBtn(tok, 'en', '🐢')} ${starBtn('en', head || tok.toLowerCase(), fd)}</div>`;
  if (gloss) { const [zh, ko] = gloss.split('|'); h += `<div class="mean" style="font-size:16px">${esc(zh)}</div>${ko ? `<div class="ko-line" style="font-size:16px">${esc(ko.trim())} ${sayBtn(ko.trim().split(/[；;,，]/)[0], 'ko')}</div>` : ''}`; }
  if (head) { const i = IDX.dict[head]; h += `<div class="muted" style="margin-top:6px">核心词 <b>${esc(head)}</b> ${esc(i[0])}：${esc(i[1])} ${esc(i[2])} · ${esc(i[3])}</div>`; if (!curWord || head !== curWord.w) h += `<span class="lk" data-open="${esc(head)}">查看词卡 ›</span>`; }
  if (!gloss && !head) h += `<div class="muted">这是一个常见基础词，点 🔊 听发音。</div>`;
  h += `<span class="lk" data-find="${esc(tok)}">🔍 在哪儿出现过 ›</span>`;
  showPop(h);
}
function onTokenKo(el) {
  const raw = el.dataset.ko, t = raw.replace(/[^\p{L}\p{N}]/gu, '');
  const e = curWord && curWord.ex[+el.dataset.ei];
  let gloss = e && e.kg ? (e.kg[t] || e.kg[raw]) : null;
  if (!gloss && curWord) for (const x of curWord.ex) if (x.kg && x.kg[t]) { gloss = x.kg[t]; break; }
  const fd = { zh: gloss || '', sen: e ? e.ko : '', sen2: e ? e.zh : '', src: curWord ? curWord.w : '' };
  showPop(`<div class="pw" style="color:var(--ko)">${esc(t)} ${sayBtn(t, 'ko')} ${sayBtn(t, 'ko', '🐢')} ${starBtn('ko', t, fd)}</div><div class="mean" style="font-size:16px">${esc(gloss || '暂无该词块的解析')}</div><span class="lk" data-find="${esc(t)}">🔍 在哪儿出现过 ›</span>`);
}

/* ========== 视图：学习 ========== */
let Q = [], qi = 0, sessionDone = 0, pendingQ = null, LV = { m: 'front' }; // LV：当前停在哪个画面，返回时恢复
async function learn() {
  setTitle('背单词', true);
  if (!pendingQ && Q.length && qi < Q.length) { // 中途去看词卡/搜索，回来接着原来的词
    if (LV.m === 'reveal') return showReveal(Q[qi], LV.g);
    if (LV.m === 'peek') return peek(LV.i);
    return showCard();
  }
  if (pendingQ) { Q = pendingQ; pendingQ = null; }
  else { const due = dueList(), nw = newList(); Q = [...due.slice(0, 200), ...nw]; }
  qi = 0; sessionDone = 0; gradedAt = -1; LV = { m: 'front' };
  if (!Q.length) { $('#view').innerHTML = `<div class="card"><p>今天的任务完成啦 🎉</p><button class="btn" onclick="go('#/')">回首页</button></div>`; return; }
  showCard();
}
async function showCard() {
  hidePop();
  LV = { m: 'front' };
  if (qi >= Q.length) { Q = []; $('#view').innerHTML = `<div class="card"><p style="font-size:18px">本轮完成 🎉 共 ${sessionDone} 个</p><button class="btn" onclick="route()">再来一轮</button><button class="btn ghost" onclick="go('#/')">回首页</button></div>`; removeAnswer(); return; }
  const w = Q[qi], x = await getWord(w); curWord = x;
  const info = IDX.dict[w];
  const isNew = !S.prog[w];
  $('#view').innerHTML = `<div class="prog">${qi + 1} / ${Q.length} · ${isNew ? '新词' : '复习'}</div>` + wordHead(x, info, true) +
    `<div class="card">${exBlock(x.ex[0], 0, stemOf(x.w), true)}</div><div id="more"></div>`;
  setAnswer(`${qi > 0 ? PREV_BTN : ''}<button class="btn b-yes" data-g="2">认识</button><button class="btn b-mid" data-g="1">模糊</button><button class="btn b-no" data-g="0">不认识</button>`, g => g === 'prev' ? peek(qi - 1) : reveal(w, +g));
  if (S.set.auto) setTimeout(() => speak(x.w, 'en'), 150);
}
const PREV_BTN = `<button class="btn ghost prev" data-g="prev" aria-label="上一个">‹ 上一个</button>`;
let gradedAt = -1; // 当前这张（Q[qi]）是否已经答过
function reveal(w, g) {
  grade(w, g); sessionDone++; gradedAt = qi;
  if (g === 0) Q.splice(Math.min(qi + 6, Q.length), 0, w); // 稍后再考一次
  showReveal(w, g);
}
async function showReveal(w, g) {
  LV = { m: 'reveal', g }; hidePop();
  const x = await getWord(w); curWord = x;
  $('#view').innerHTML = `<div class="prog">${qi + 1} / ${Q.length}</div>` + wordHead(x, IDX.dict[w], false) + wordBody(x, false);
  setAnswer(`${qi > 0 ? PREV_BTN : ''}${g === 2 ? `<button class="btn ghost" data-g="wrong" style="flex:.6">记错了</button>` : ''}<button class="btn" data-g="next">下一个 ›</button>`, a => {
    if (a === 'prev') return peek(qi - 1);
    if (a === 'wrong') { const p = S.prog[w]; p.s = 1; p.lapse++; p.due = Date.now() + 10 * 60000; p.last = Date.now(); save(); Q.splice(Math.min(qi + 6, Q.length), 0, w); toast('已标为不认识，稍后再复习'); }
    qi++; showCard(); window.scrollTo(0, 0);
  });
}
// 回看前面背过的词（只看，不重新打分）
async function peek(i) {
  hidePop(); window.scrollTo(0, 0); LV = { m: 'peek', i };
  const w = Q[i], x = await getWord(w); curWord = x;
  $('#view').innerHTML = `<div class="prog">回看 ${i + 1} / ${Q.length}</div>` + wordHead(x, IDX.dict[w], false) + wordBody(x, false);
  setAnswer(`${i > 0 ? PREV_BTN : ''}<button class="btn" data-g="next">下一个 ›</button>`, a => {
    if (a === 'prev') return peek(i - 1);
    if (i + 1 < qi || (i + 1 === qi && gradedAt === qi)) return peek(i + 1);
    if (i === qi) { qi++; return showCard(); } // 当前这张已答过，继续往后
    showCard();
  });
}
function setAnswer(html, fn) {
  let a = $('#answer'); if (!a) { a = document.createElement('div'); a.id = 'answer'; a.className = 'answer'; document.body.appendChild(a); }
  a.innerHTML = `<div class="inner">${html}</div>`;
  a.querySelectorAll('[data-g]').forEach(b => b.onclick = () => fn(b.dataset.g));
}
function removeAnswer() { const a = $('#answer'); if (a) a.remove(); }

/* ========== 视图：复习生词 ========== */
let RQ = [], ri = 0, rvOk = 0, rvBack = false;
function review() {
  setTitle('复习生词', true);
  if (RQ.length && ri < RQ.length) return showRev(rvBack); // 回来接着复习
  RQ = reviewDeck(); ri = 0; rvOk = 0; showRev();
}
async function showRev(showBack) {
  hidePop(); if (!showBack) window.scrollTo(0, 0); rvBack = false;
  if (ri >= RQ.length) {
    const had = RQ.length; RQ = [];
    $('#view').innerHTML = `<div class="card"><p style="font-size:18px">${had ? `复习完成 🎉 记住了 ${rvOk} 张` : '现在没有要复习的生词'}</p><p class="muted">背单词时点“不认识”，或者点 ☆ 收藏的词，都会出现在这里。今天记住的卡片明天会再出现，直到这个词掌握为止；收藏的词取消 ★ 后就不再出现。</p><button class="btn" onclick="go('#/')">回首页</button></div>`;
    removeAnswer(); return;
  }
  const c = RQ[ri], ko = c.t === 'ko2en' || (c.t === 'fav' && c.f.t === 'ko');
  const tag = `<div class="prog">${ri + 1} / ${RQ.length} · ${ko ? '韩语' : '英语'} · ${esc(c.why)}</div>`;
  let front, back;
  if (c.t === 'fav') {
    const f = c.f; curWord = null;
    front = `<div class="card"><span class="freq">${f.src ? '来自 ' + esc(f.src) : '收藏'}</span><div class="word${ko ? ' kw' : ''}">${esc(f.w)} ${starBtn(f.t, f.w, { zh: f.zh, ko: f.ko, sen: f.sen, sen2: f.sen2, src: f.src })}</div>
      <div class="ipa">${sayBtn(f.w, f.t)} ${sayBtn(f.w, f.t, '🐢')}</div><div class="muted">${ko ? '这个韩语是什么意思？' : '这个词是什么意思？'}</div></div>`;
    back = `<div class="card"><div class="mean">${esc(f.zh || '（收藏时没有解析）')}</div>${f.ko ? `<div class="ko-line">${esc(f.ko)} ${sayBtn(kmain(f.ko), 'ko')}</div>` : ''}
      ${f.sen ? `<div class="ex"><div class="sent${ko ? ' ko' : ''}">${esc(f.sen)} ${sayBtn(f.sen, f.t)}</div><div class="zh">${esc(f.sen2 || '')}</div></div>` : ''}
      ${f.src && IDX.dict[f.src] ? `<span class="lk" data-open="${esc(f.src)}">查看词卡 ${esc(f.src)} ›</span>` : ''}</div>`;
  } else {
    const x = await getWord(c.w); curWord = x;
    if (c.t === 'en') {
      front = `<div class="card"><div class="word">${esc(x.w)} ${starBtn('en', x.w, { zh: x.zh, ko: x.ko })}</div><div class="ipa">${esc(x.ipa)} ${sayBtn(x.w, 'en')} ${sayBtn(x.w, 'en', '🐢')}</div><div class="muted">还记得这个词的意思吗？</div></div>`;
      back = wordHead(x, IDX.dict[c.w], false) + `<div class="card">${exBlock(x.ex[0], 0, stemOf(x.w), false)}</div>`;
    } else {
      const k = kmain(x.ko);
      front = `<div class="card"><div class="word kw">${esc(k)}</div><div class="ipa">${sayBtn(k, 'ko')} ${sayBtn(k, 'ko', '🐢')} <small class="muted">${esc(x.kor || '')}</small></div><div class="muted">这个韩语是哪个英语单词？什么意思？</div></div>`;
      back = wordHead(x, IDX.dict[c.w], false) + `<div class="card">${exBlock(x.ex[0], 0, stemOf(x.w), false)}</div>`;
    }
  }
  const flip = () => {
    rvBack = true;
    $('#view').innerHTML = tag + (c.t === 'fav' ? front : '') + back;
    setAnswer(`<button class="btn b-no" data-g="0">还不会</button><button class="btn b-yes" data-g="2">记住了</button>`, g => {
      if (g === '2') { S.rv.done[bookId() + '|' + c.key] = 1; rvOk++; if (c.t === 'en' && S.prog[c.w]) grade(c.w, 2); else save(); }
      else { RQ.splice(Math.min(ri + 5, RQ.length), 0, c); if (c.t === 'en' && S.prog[c.w]) grade(c.w, 0); }
      ri++; showRev();
    });
  };
  if (showBack) return flip();
  $('#view').innerHTML = tag + front;
  if (S.set.auto) setTimeout(() => speak(c.t === 'fav' ? c.f.w : c.t === 'en' ? c.w : kmain(curWord.ko), ko ? 'ko' : 'en'), 150);
  setAnswer(`<button class="btn" data-g="show">显示答案</button>`, flip);
}

/* ========== 视图：单词本 / 查词 ========== */
let listTab = 'all', listQ = '';
function list(focus) {
  setTitle('单词本', true);
  const tabs = [['all', '全部'], ['new', '不认识'], ['fav', '★ 收藏'], ['learn', '学习中'], ['mast', '已掌握']];
  $('#view').innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${listTab === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <input type="search" id="q" placeholder="搜索英文或中文…" value="${esc(listQ)}"><div class="card list" id="lst" style="margin-top:10px"></div>`;
  const draw = () => {
    const q = listQ.trim().toLowerCase();
    if (listTab === 'fav') {
      let fs = favs();
      if (q) fs = fs.filter(f => (f.w + ' ' + (f.zh || '') + ' ' + (f.ko || '')).toLowerCase().includes(q));
      $('#lst').innerHTML = fs.length ? fs.map(f => `<div class="it"${f.t === 'en' && IDX.dict[f.w] ? ` data-open="${esc(f.w)}"` : f.src && IDX.dict[f.src] ? ` data-open="${esc(f.src)}"` : ''}><b>${starBtn(f.t, f.w, { zh: f.zh, ko: f.ko, sen: f.sen, sen2: f.sen2, src: f.src })} <span class="${f.t === 'ko' ? 'kotag' : ''}">${esc(f.w)}</span></b><span>${esc(f.zh || '')}${f.t === 'en' && f.ko ? ' · ' + esc(kmain(f.ko)) : ''}</span></div>`).join('')
        : '<p class="muted">还没有收藏。背单词时点单词旁的 ☆，或者点例句里的英语/韩语词再点 ☆，就能收藏。</p>';
      return;
    }
    let ws = Object.keys(IDX.dict);
    ws = ws.filter(w => { const s = stageOf(w); return listTab === 'all' || (listTab === 'new' && (S.prog[w] || {}).lapse > 0 && s < MASTER) || (listTab === 'learn' && s >= 0 && s < MASTER) || (listTab === 'mast' && s >= MASTER); });
    if (q) ws = ws.filter(w => w.toLowerCase().includes(q) || IDX.dict[w][2].includes(q) || IDX.dict[w][3].includes(q));
    const shown = ws.slice(0, 300);
    $('#lst').innerHTML = shown.length ? shown.map(w => { const s = stageOf(w); return `<div class="it" data-open="${esc(w)}"><b><i class="dot ${s < 0 ? '' : s < 3 ? 's1' : s < MASTER ? 's2' : 's3'}"></i>${esc(w)}</b><span>${esc(IDX.dict[w][2])}</span></div>`; }).join('') + (ws.length > 300 ? `<p class="muted">还有 ${ws.length - 300} 个，请用搜索缩小范围</p>` : '') : '<p class="muted">没有单词</p>';
  };
  draw();
  $('#q').oninput = e => { listQ = e.target.value; draw(); };
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { listTab = b.dataset.tab; list(); });
  if (focus) $('#q').focus();
}
async function wordPage(w) {
  setTitle(w, true);
  const x = await getWord(w); if (!x) { $('#view').innerHTML = '<p>找不到这个词</p>'; return; }
  curWord = x;
  $('#view').innerHTML = wordHead(x, IDX.dict[w], false) + wordBody(x, false);
}

/* ========== 视图：单元详情 ========== */
let unitTab = 'all';
function statusOf(w) {
  const p = S.prog[w]; if (!p) return ['new', '未学', ''];
  if (p.s >= MASTER) return ['mast', '已掌握', 's3'];
  if (p.lapse > 0) return ['bad', '不认识', 's1'];
  return ['learn', '学习中', 's2'];
}
function unitPage(d) {
  const u = IDX.days.find(x => x.d === d); if (!u) return home();
  setTitle(`单元 ${unitLabel(u)}`, true);
  const st = u.words.filter(w => IDX.dict[w]).map(w => [w, statusOf(w)]);
  const cnt = k => st.filter(x => x[1][0] === k).length;
  const nNew = cnt('new'), learned = st.length - nNew, on = selDays().includes(d);
  const tabs = [['all', `全部 ${st.length}`], ['new', `未学 ${nNew}`], ['learned', `已学 ${learned}`], ['bad', `不认识 ${cnt('bad')}`]];
  const shown = st.filter(([, s]) => unitTab === 'all' || (unitTab === 'learned' ? s[0] !== 'new' : s[0] === unitTab));
  $('#view').innerHTML = `<div class="card"><div class="muted">${esc(u.ch || '')}</div>
    <div class="stats" style="margin:8px 0"><div><b>${learned}</b><span>已学 / ${st.length}</span></div><div><b>${cnt('mast')}</b><span>已掌握</span></div><div><b>${cnt('bad')}</b><span>不认识</span></div></div>
    <div class="bar" style="margin-bottom:10px"><i style="width:${st.length ? learned / st.length * 100 : 0}%"></i></div>
    <button class="btn" id="uLearn" ${nNew ? '' : 'disabled'}>${learned ? '继续学习' : '开始学习'}这个单元 · 未学 ${nNew} 个</button>
    <button class="btn ghost" id="uRev" ${learned ? '' : 'disabled'}>复习这个单元学过的 ${learned} 个</button>
    <button class="btn ghost" id="uSel">${on ? '✓ 已加入每日学习（点击移除）' : '＋ 加入每日学习'}</button></div>
    <div class="tabs">${tabs.map(([k, n]) => `<button data-ut="${k}" class="${unitTab === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="card list">${shown.length ? shown.map(([w, s]) => `<div class="it" data-open="${esc(w)}"><b><i class="dot ${s[2]}"></i>${esc(w)} <small class="ust ${s[0]}">${s[1]}</small></b><span>${esc(IDX.dict[w][2])}</span></div>`).join('') : '<p class="muted">没有单词</p>'}</div>`;
  $('#uLearn').onclick = () => { pendingQ = st.filter(x => x[1][0] === 'new').map(x => x[0]); Q = []; go('#/learn'); };
  $('#uRev').onclick = () => { pendingQ = st.filter(x => x[1][0] !== 'new').map(x => x[0]); Q = []; go('#/learn'); };
  $('#uSel').onclick = () => { const sd = selDays(), i = sd.indexOf(d); i >= 0 ? sd.splice(i, 1) : sd.push(d); S.set.at = Date.now(); save(); unitPage(d); };
  document.querySelectorAll('[data-ut]').forEach(b => b.onclick = () => { unitTab = b.dataset.ut; unitPage(d); });
}

/* ========== 视图：搜索（这个词在哪儿出现过） ========== */
let findQ = '', allLoaded = false;
async function loadAll(onProg) {
  if (allLoaded) return;
  const ds = IDX.days.filter(d => d.ok); let n = 0;
  await Promise.all(ds.map(d => loadDay(d.d).then(() => onProg && onProg(++n, ds.length))));
  allLoaded = true;
}
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function hl(s, re) { return esc(s).replace(re, m => `<mark>${m}</mark>`); }
async function find(q0) {
  setTitle('搜索', true);
  if (q0 != null) findQ = q0;
  $('#view').innerHTML = `<input type="search" id="fq" placeholder="输入英语、韩语或中文，查它在哪儿出现过" value="${esc(findQ)}" autocomplete="off" autocapitalize="off"><div id="fr" style="margin-top:10px"></div>`;
  const run = async () => {
    const q = findQ.trim(), box = $('#fr');
    if (!q) { box.innerHTML = '<p class="muted">可以搜单词（如 climate）、韩语（如 기후）或中文（如 气候）。会列出：单词本身，以及它出现过的所有例句、语法例句和搭配。</p>'; return; }
    if (!allLoaded) { box.innerHTML = '<p class="muted" id="ld">正在载入全部单词…</p>'; await loadAll((a, b) => { const l = $('#ld'); if (l) l.textContent = `正在载入全部单词… ${a}/${b}`; }); if (q !== findQ.trim()) return; }
    const isEn = /^[A-Za-z][A-Za-z'’ \-]*$/.test(q), ql = q.toLowerCase();
    const re = isEn ? new RegExp(`\\b${reEsc(q)}[a-z]*`, 'gi') : new RegExp(reEsc(q), 'g');
    const test = s => { re.lastIndex = 0; return !!s && re.test(s); };
    const heads = Object.keys(IDX.dict).filter(w => isEn ? w.toLowerCase().startsWith(ql) : (IDX.dict[w][2].includes(q) || IDX.dict[w][3].includes(q))).slice(0, 30);
    const hits = []; let more = 0;
    for (const d of IDX.days) {
      const m = DATA[d.d]; if (!m) continue;
      for (const x of Object.values(m)) {
        const add = (kind, en, zh, ko) => { if (hits.length >= 200) { more++; return; } hits.push({ w: x.w, d, kind, en, zh, ko }); };
        x.ex.forEach((e, i) => { if (test(e.en) || test(e.ko) || test(e.zh)) add(i ? '例句' : '例句', e.en, e.zh, e.ko);
          for (const g of e.gram || []) for (const gx of g.ex || []) if (test(gx.en) || test(gx.ko) || test(gx.zh)) add('语法例句', gx.en, gx.zh, gx.ko); });
        for (const p of x.phr || []) if (test(p.en) || test(p.ko) || test(p.zh)) add('搭配', p.en, p.zh, p.ko);
      }
    }
    re.lastIndex = 0;
    let h = '';
    if (heads.length) h += `<div class="card list"><b>单词</b>${heads.map(w => `<div class="it" data-open="${esc(w)}"><b>${esc(w)}</b><span>${esc(IDX.dict[w][2])}</span></div>`).join('')}</div>`;
    h += `<div class="card"><b>出现过 ${hits.length + more} 次</b>${hits.length ? '' : '<p class="muted">没有找到</p>'}` +
      hits.map(r => `<div class="fhit" data-open="${esc(r.w)}"><div class="fsrc">${esc(r.kind)} · 单词 <b>${esc(r.w)}</b> · ${esc(r.d.ch ? r.d.ch.replace(/^第(\d+)章.*/, '第$1章') + ' ' + unitLabel(r.d) : unitLabel(r.d))}</div>
        <div>${hl(r.en, re)}</div><div class="zh">${hl(r.zh, re)}</div><div class="kos">${hl(r.ko, re)}</div></div>`).join('') +
      (more ? `<p class="muted">还有 ${more} 处没列出，请输入更具体的词</p>` : '') + '</div>';
    box.innerHTML = h;
  };
  let t = 0;
  $('#fq').oninput = e => { findQ = e.target.value; clearTimeout(t); t = setTimeout(run, 300); };
  run();
  if (!findQ) $('#fq').focus();
}

/* ========== 视图：设置 ========== */
function settings() {
  setTitle('设置', true); refreshVoices();
  const vopt = (pref, cur) => `<option value="">自动选择</option>` + voices.filter(v => v.lang.toLowerCase().replace('_', '-').startsWith(pref)).map(v => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === cur ? 'selected' : ''}>${esc(v.name)} (${v.lang})</option>`).join('');
  $('#view').innerHTML = `<div class="card">
    <label>每天新学单词数</label><input type="number" id="daily" min="5" max="200" value="${S.set.daily}">
    <label>发音方式</label><select id="src"><option value="auto" ${S.set.src !== 'sys' ? 'selected' : ''}>自动：单词用在线发音，句子用手机自带语音（推荐）</option><option value="sys" ${S.set.src === 'sys' ? 'selected' : ''}>只用手机自带语音（不联网）</option></select>
    <label>英语口音</label><select id="enLang"><option value="en-US" ${S.set.enLang === 'en-US' ? 'selected' : ''}>美式</option><option value="en-GB" ${S.set.enLang === 'en-GB' ? 'selected' : ''}>英式</option></select>
    <label>英语语音</label><select id="enVoice">${vopt(S.set.enLang.toLowerCase(), S.set.enVoice)}</select>
    <label>韩语语音</label><select id="koVoice">${vopt('ko', S.set.koVoice)}</select>
    <label>语速：<span id="rv">${S.set.rate}</span></label><input type="range" id="rate" min="0.5" max="1.3" step="0.05" value="${S.set.rate}" style="width:100%">
    <label><input type="checkbox" id="auto" ${S.set.auto ? 'checked' : ''}> 出现新卡片时自动读单词</label>
    <div class="row"><button class="btn ghost" id="tEn">试听英语</button><button class="btn ghost" id="tKo">试听韩语</button></div>
  </div>
  <div class="card"><b>发音检测</b><div class="muted" id="ttsInfo" style="white-space:pre-line;margin-top:6px"></div>
    <button class="btn ghost" id="tOnline">测试在线发音（会读 climate 和 학생）</button><button class="btn ghost" id="tDiag">测试手机自带语音（会读 hello 和 안녕하세요）</button>
    <pre id="ttsLog" class="muted" style="white-space:pre-wrap;font-size:13px;margin:8px 0 0"></pre></div>
  <div class="card" id="syCard"><b>多设备同步（GitHub）</b>${SY.gist ? `<p class="muted">已连接 ✓ 进度会自动同步。上次同步：${SY.at ? new Date(SY.at).toLocaleString() : '还没有'}${SY.err ? `<br><span style="color:var(--warn)">⚠ ${esc(SY.err)}</span>` : ''}</p>
    <div class="row"><button class="btn ghost" id="syNow">立即同步</button><button class="btn ghost" id="syOff">断开这台设备</button></div>`
    : `<p class="muted">每台设备都填同一个 GitHub 令牌，背单词进度、收藏、每天数量就会自动同步。</p>
    <ol class="muted sy-steps"><li><a href="https://github.com/settings/tokens/new?scopes=gist&description=vocab-app" target="_blank" rel="noopener">点这里打开 GitHub 生成令牌</a>（先登录你的 GitHub）</li><li>Note 已自动填好；Expiration 选 <b>No expiration</b>；下面只勾 <b>gist</b>（已自动勾上）</li><li>拉到最底点 <b>Generate token</b>，复制 ghp_ 开头的那串字符</li><li>粘贴到下面，点“连接”。另外两台设备也用同一个令牌（可以把令牌存到备忘录里）</li></ol>
    <input type="password" id="syTok" placeholder="粘贴 ghp_ 开头的令牌" autocomplete="off" autocapitalize="off"><button class="btn" id="syGo">连接</button>`}</div>
  <div class="card"><b>手动备份</b><p class="muted">不用同步的话也可以手动：在旧设备点“导出”，把文字发到新设备，粘贴后点“导入”。</p>
    <textarea id="bk" rows="3" placeholder="导出的进度文字会显示在这里"></textarea>
    <div class="row"><button class="btn ghost" id="exp">导出</button><button class="btn ghost" id="imp">导入</button></div>
    <button class="btn ghost" id="reset" style="color:var(--warn)">清空所有进度</button></div>
  <p class="muted">iPhone 读句子没声音时：检查侧边的静音键（手机自带语音在静音模式下不出声），并把音量调大。单词用在线发音，静音也能响。</p><p class="muted">${voices.filter(v => v.lang.toLowerCase().startsWith('ko')).length ? '' : '⚠ 当前设备没有检测到韩语语音。iPhone：设置 → 辅助功能 → 朗读内容 → 声音 → 韩语 下载；小米平板：设置 → 更多设置 → 语言与输入法 → 文字转语音 → 安装韩语语音数据。'}</p>`;
  const upd = () => { S.set.daily = Math.max(1, +$('#daily').value || 20); S.set.enLang = $('#enLang').value; S.set.enVoice = $('#enVoice').value; S.set.koVoice = $('#koVoice').value; S.set.rate = +$('#rate').value; S.set.auto = $('#auto').checked; S.set.src = $('#src').value; S.set.at = Date.now(); $('#rv').textContent = S.set.rate; save(); };
  ['daily', 'enVoice', 'koVoice', 'rate', 'auto', 'src'].forEach(id => $('#' + id).oninput = upd);
  $('#src').onchange = upd;
  $('#enLang').onchange = () => { upd(); S.set.enVoice = ''; save(); settings(); };
  $('#tEn').onclick = () => speak('Practice makes perfect.', 'en');
  const info = () => { refreshVoices(); const en = voices.filter(v => /^en/i.test(v.lang)).length, ko = voices.filter(v => /^ko/i.test(v.lang)).length;
    $('#ttsInfo').textContent = `支持发音：${'speechSynthesis' in window ? '是' : '否'}
语音总数：${voices.length}（英语 ${en} 个，韩语 ${ko} 个）
打开方式：${navigator.standalone || matchMedia('(display-mode: standalone)').matches ? '主屏幕图标' : '浏览器'}`; };
  info(); setTimeout(info, 800); $('#ttsLog').textContent = ttsLines.join('\n');
  $('#tDiag').onclick = () => { ttsLines = []; speakSystem('hello', 'en'); const n = new SpeechSynthesisUtterance('안녕하세요'); n.lang = 'ko-KR'; const kv = pickVoice('ko'); if (kv) n.voice = kv; n.onstart = () => ttsLog('韩语开始 ✓'); n.onerror = e => ttsLog('韩语出错：' + e.error); window._u2 = n; speechSynthesis.speak(n); setTimeout(() => { if (!ttsLines.some(l => l.includes('✓'))) ttsLog('⚠ 没有开始发音：请检查静音键和音量'); info(); }, 2500); };
  $('#tOnline').onclick = () => { ttsLines = []; playOnline('climate', 'en').then(() => playOnline('학생', 'ko')).catch(() => ttsLog('⚠ 在线发音失败：请检查网络')); };
  $('#tKo').onclick = () => speak('연습이 완벽을 만든다.', 'ko');
  $('#exp').onclick = () => { $('#bk').value = btoa(unescape(encodeURIComponent(JSON.stringify(S)))); $('#bk').select(); toast('已导出，复制这段文字即可'); };
  $('#imp').onclick = () => { try { const s = JSON.parse(decodeURIComponent(escape(atob($('#bk').value.trim())))); if (!s.prog) throw 0; localStorage.setItem(KEY, JSON.stringify(s)); S = load(); toast('导入成功'); } catch (e) { toast('导入失败：文字不完整'); } };
  if ($('#syGo')) $('#syGo').onclick = async () => { const t = $('#syTok').value.trim(); if (!t) { toast('请先粘贴令牌'); return; } $('#syGo').disabled = true; $('#syGo').textContent = '正在连接…'; try { await syncConnect(t); toast('同步已开启 ✓'); } catch (e) { SY = {}; saveSY(); toast('连接失败：' + e.message); } settings(); };
  if ($('#syNow')) $('#syNow').onclick = async () => { $('#syNow').textContent = '同步中…'; await syncNow(false); settings(); };
  if ($('#syOff')) $('#syOff').onclick = () => { if (confirm('断开后这台设备不再同步（进度还在本机，GitHub 上的也不会删）。确定吗？')) { SY = {}; saveSY(); settings(); } };
  $('#reset').onclick = () => { if (confirm('确定清空所有学习进度吗？此操作不能撤销。')) { S.prog = {}; S.log = {}; save(); toast('已清空'); } };
}

/* ========== 多设备同步：进度存到用户自己 GitHub 的私密 Gist ========== */
const SK = 'vb1sync', GH = 'https://api.github.com', SFILE = 'vocab-progress.json';
let SY = (() => { try { return JSON.parse(localStorage.getItem(SK)) || {}; } catch (e) { return {}; } })(); // 令牌单独存，不进“导出”
function saveSY() { try { localStorage.setItem(SK, JSON.stringify(SY)); } catch (e) {} }
async function gh(path, opt) {
  const r = await fetch(GH + path, Object.assign({ cache: 'no-store' }, opt, { headers: { Authorization: 'Bearer ' + SY.token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' } }));
  if (!r.ok) throw new Error(r.status === 401 ? '令牌无效或已过期，请重新生成' : r.status === 404 ? '找不到同步文件，或令牌没有勾选 gist 权限' : r.status === 403 ? 'GitHub 拒绝访问（令牌权限不够或请求太频繁）' : 'GitHub 返回错误 ' + r.status);
  return r.json();
}
function packS() { return { v: 1, prog: S.prog, log: S.log, fav: S.fav, favDel: S.favDel, rv: S.rv, pref: { daily: S.set.daily, daysBy: S.set.daysBy, at: S.set.at || 0 } }; }
function mergeIn(R) { // 合并另一台设备的进度：每个词取最近一次学习的记录
  let ch = false;
  for (const [w, p] of Object.entries(R.prog || {})) { const l = S.prog[w]; if (!l || (p.last || 0) > (l.last || 0)) { S.prog[w] = p; ch = true; } }
  for (const [d, v] of Object.entries(R.log || {})) { const l = S.log[d] || { n: 0, r: 0 }, m = { n: Math.max(l.n || 0, v.n || 0), r: Math.max(l.r || 0, v.r || 0) }; if (!S.log[d] || m.n !== l.n || m.r !== l.r) { S.log[d] = m; ch = true; } }
  for (const [k, t] of Object.entries(R.favDel || {})) if ((S.favDel[k] || 0) < t) { S.favDel[k] = t; ch = true; }
  for (const [k, f] of Object.entries(R.fav || {})) if (!S.fav[k] && (f.at || 0) > (S.favDel[k] || 0)) { S.fav[k] = f; ch = true; }
  for (const k of Object.keys(S.fav)) if ((S.favDel[k] || 0) > (S.fav[k].at || 0)) { delete S.fav[k]; ch = true; }
  if (R.rv && R.rv.date === S.rv.date) for (const k in R.rv.done || {}) if (!S.rv.done[k]) { S.rv.done[k] = 1; ch = true; }
  if (R.pref && (R.pref.at || 0) > (S.set.at || 0)) { S.set.daily = R.pref.daily || S.set.daily; S.set.daysBy = R.pref.daysBy || S.set.daysBy; S.set.at = R.pref.at; ch = true; }
  return ch;
}
let syTimer = 0, syBusy = false, syAgain = false;
function syncSoon() { if (!SY.gist) return; clearTimeout(syTimer); syTimer = setTimeout(() => syncNow(), 4000); }
async function syncNow(loud) {
  if (!SY.token || !SY.gist) return;
  if (syBusy) { syAgain = true; return; }
  syBusy = true; clearTimeout(syTimer);
  try {
    const g = await gh('/gists/' + SY.gist), f = g.files && g.files[SFILE]; let R = {}, raw = '';
    if (f) { raw = f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content; try { R = JSON.parse(raw || '{}'); } catch (e) {} }
    const changed = mergeIn(R); if (changed) saveLocal();
    const out = JSON.stringify(packS());
    if (out !== raw) await gh('/gists/' + SY.gist, { method: 'PATCH', body: JSON.stringify({ files: { [SFILE]: { content: out } } }) });
    SY.at = Date.now(); SY.err = ''; saveSY();
    if (loud) toast(changed ? '已同步，载入了其他设备的进度' : '已同步');
    const h = location.hash || '#/';
    if (changed && IDX && (h === '#/' || h.startsWith('#/unit') || h.startsWith('#/list'))) route();
  } catch (e) { SY.err = e.message + '（' + new Date().toLocaleTimeString() + '）'; saveSY(); if (loud) toast('同步失败：' + e.message); }
  syBusy = false;
  if (syAgain) { syAgain = false; syncSoon(); }
}
async function syncConnect(token) {
  SY = { token }; // 先找已有的同步文件（另一台设备建的），没有就新建一个私密 Gist
  let g = null;
  for (let page = 1; page <= 5 && !g; page++) { const list = await gh(`/gists?per_page=100&page=${page}`); g = list.find(x => x.files && x.files[SFILE]); if (list.length < 100) break; }
  if (!g) g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: '单词之间 · 背单词进度（自动同步，请勿删除）', public: false, files: { [SFILE]: { content: JSON.stringify(packS()) } } }) });
  SY.gist = g.id; saveSY();
  await syncNow(false);
  if (SY.err) throw new Error(SY.err);
}
document.addEventListener('visibilitychange', () => { if (!SY.gist) return; if (document.visibilityState === 'visible') syncNow(); else if (syTimer) syncNow(); });

/* ========== 路由与全局事件 ========== */
const NAV = []; // 自己的返回栈：从哪儿来回哪儿去
function go(h) { if (h === (location.hash || '#/')) return route(); NAV.push(location.hash || '#/'); location.hash = h; }
window.go = go;
async function route() {
  hidePop(); window.scrollTo(0, 0);
  const h = location.hash || '#/';
  if (!h.startsWith('#/learn') && !h.startsWith('#/review')) removeAnswer();
  if (h.startsWith('#/learn')) return learn();
  if (h.startsWith('#/review')) return review();
  if (h.startsWith('#/list')) return list(h.includes('q=1'));
  if (h.startsWith('#/w/')) return wordPage(decodeURIComponent(h.slice(4)));
  if (h.startsWith('#/set')) return settings();
  if (h.startsWith('#/unit/')) return unitPage(+h.slice(7));
  if (h.startsWith('#/find')) { const fm = h.match(/q=([^&]*)/); return find(fm ? decodeURIComponent(fm[1]) : null); }
  // 书里的二维码：?book=ielts&u=24（放在 # 前面，微信等扫码器会丢掉 # 后的内容）；旧版 #/?book=… 仍兼容
  const qs = location.search + '&' + h;
  const m = qs.match(/[?&]book=(\w+)/);
  if (m && BOOKS[m[1]]) {
    await switchBook(m[1]);
    const u = qs.match(/[?&]u=(\d+)/), it = u && IDX.days.find(d => d.d === +u[1]);
    if (it) { S.set.daysBy[bookId()] = [it.d]; save(); toast(`已切换到 ${BOOK().short} · 单元 ${unitLabel(it)}`); }
    history.replaceState(null, '', location.pathname + '#/');
  }
  curWord = null; return home();
}
document.addEventListener('click', e => {
  const fv = e.target.closest('[data-fav]'); if (fv) { e.stopPropagation(); toggleFav(fv); return; }
  const sb = e.target.closest('[data-say]'); if (sb) { e.stopPropagation(); speak(sb.dataset.say, sb.dataset.lang, sb.dataset.rate ? +sb.dataset.rate : undefined); return; }
  const fd = e.target.closest('[data-find]'); if (fd) { hidePop(); go('#/find?q=' + encodeURIComponent(fd.dataset.find)); return; }
  const op = e.target.closest('[data-open]'); if (op) { hidePop(); go('#/w/' + encodeURIComponent(op.dataset.open)); return; }
  const te = e.target.closest('.t[data-en]'); if (te && !te.closest('.blur')) { hidePop(); te.classList.add('act'); onTokenEn(te); speak(te.dataset.en, 'en'); return; }
  const tk = e.target.closest('.t[data-ko]'); if (tk && !tk.closest('.blur')) { hidePop(); tk.classList.add('act'); onTokenKo(tk); speak(tk.dataset.ko.replace(/[^\p{L}\p{N}]/gu, ''), 'ko'); return; }
  const bl = e.target.closest('.blur'); if (bl) { bl.classList.remove('blur'); return; }
  if (!e.target.closest('#pop')) hidePop();
});
$('#backBtn').onclick = () => { if (NAV.length) history.back(); else { location.hash = '#/'; } };
$('#setBtn').onclick = () => go('#/set');
$('#findBtn').onclick = () => go('#/find');
window.addEventListener('hashchange', () => { if (NAV.length && NAV[NAV.length - 1] === (location.hash || '#/')) NAV.pop(); route(); });
loadIndex().then(() => { route(); syncNow(); }).catch(e => { $('#view').innerHTML = `<div class="card">加载失败：${esc(e.message)}</div>`; });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
