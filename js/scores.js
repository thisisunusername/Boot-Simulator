/* =========================================================
   scores.js — 本地成绩存档（Cookie + localStorage 双写）
   目的：通关后把「耗时 / 分数 / 评级 / 错误统计 / 时间戳」存下来，
        下次打开网页（或换个对话框）还能看到历史成绩。

   存储策略：
     · Cookie：主存档（同域自由访问，跨设备保留在浏览器里）
     · localStorage：镜像一份，Cookie 被浏览器清掉时兜底
     · 只保留最近 MAX_RECORDS 条，避免 Cookie 超 4KB
   ========================================================= */

const SCORE_KEY = 'androidboot_scores_v1';
const MAX_RECORDS = 12;

/* ---------- Cookie 工具 ---------- */
function readCookie(name){
  try {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  } catch (e) { return null; }
}
function writeCookie(name, val, days){
  try {
    const d = new Date(Date.now() + (days || 3650) * 86400000).toUTCString();
    document.cookie = name + '=' + encodeURIComponent(val) + '; expires=' + d + '; path=/';
  } catch (e) {}
}

/* ---------- 读 ---------- */
export function loadScores(){
  let raw = null;
  try { raw = localStorage.getItem(SCORE_KEY); } catch (e) {}
  if (!raw) raw = readCookie(SCORE_KEY);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(x => x && typeof x.score === 'number').slice(0, MAX_RECORDS);
  } catch (e) { return []; }
}

/* ---------- 写 ---------- */
export function saveScores(list){
  const raw = JSON.stringify(list.slice(0, MAX_RECORDS));
  try { localStorage.setItem(SCORE_KEY, raw); } catch (e) {}
  writeCookie(SCORE_KEY, raw, 3650);
}

/* ---------- 追加一条成绩 ----------
   rec = { score, grade, rankWord, durMs, wrongCmds, orderSkips, hintsUsed, pct } */
export function addScore(rec){
  const list = loadScores();
  list.unshift({
    score: Math.round(rec.score),
    grade: rec.grade || 'D',
    rankWord: rec.rankWord || '',
    durMs: Math.round(rec.durMs || 0),
    wrongCmds: rec.wrongCmds | 0,
    orderSkips: rec.orderSkips | 0,
    hintsUsed: rec.hintsUsed | 0,
    pct: Math.round(rec.pct || 100),
    mode: rec.mode === 'hard' ? 'hard' : 'normal',
    faultCount: rec.faultCount | 0,
    ts: Date.now()
  });
  saveScores(list);
  return list;
}

/* ---------- 清空 ---------- */
export function clearScores(){
  try { localStorage.removeItem(SCORE_KEY); } catch (e) {}
  writeCookie(SCORE_KEY, '', -1);
  return [];
}

/* ---------- 格式化 ---------- */
export function fmtDur(ms){
  const s = Math.max(0, Math.floor((ms || 0) / 1000));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s/3600)}:${mm.slice(-2)}:${ss}` : `${mm}:${ss}`;
}

export function fmtDate(ts){
  try {
    const d = new Date(ts);
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  } catch (e) { return ''; }
}

/* ---------- 统计：最高分 / 最好评级 ---------- */
export function bestScore(){
  const list = loadScores();
  if (!list.length) return null;
  return list.reduce((a, b) => (b.score > a.score ? b : a), list[0]);
}