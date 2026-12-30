/* =========================================================
   terminal.js — 终端输出 + 输入框 + 补全
   ========================================================= */
const outEl = () => document.getElementById('termOut');
const inputEl = () => document.getElementById('cmdInput');
const compEl = () => document.getElementById('completion');

export function print(text, cls='info'){
  const el = outEl();
  if (!el) return;
  const lines = String(text).split('\n');
  for (const ln of lines){
    const d = document.createElement('div');
    d.className = 'ln ' + cls;
    d.innerHTML = ln;
    el.appendChild(d);
  }
  el.scrollTop = el.scrollHeight;
}

export function printCmd(cmd){
  print('&gt; ' + escapeHtml(cmd), 'cmd');
}

export function escapeHtml(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

export function clearTerminal(){
  outEl().innerHTML = '';
}

/* ---------------- 补全 ---------------- */
let compItems = [];
let compIndex = -1;

export function showCompletion(items, onPick){
  compItems = items; compIndex = -1;
  const el = compEl();
  if (!items.length){ el.classList.remove('show'); return; }
  el.innerHTML = items.map((it, i) =>
    `<div class="cpItem" data-i="${i}">${escapeHtml(it.cmd)}<small>${it.desc||''}</small></div>`
  ).join('');
  el.classList.add('show');
  el.querySelectorAll('.cpItem').forEach(node => {
    node.addEventListener('mousedown', e => {
      e.preventDefault();
      const i = Number(node.dataset.i);
      onPick && onPick(items[i]);
      hideCompletion();
    });
  });
}

export function hideCompletion(){ compEl().classList.remove('show'); }

export function completionOpen(){ return compEl().classList.contains('show'); }

export function navCompletion(dir){
  if (!compItems.length) return false;
  compIndex = (compIndex + dir + compItems.length) % compItems.length;
  const el = compEl();
  el.querySelectorAll('.cpItem').forEach((n,i) => n.classList.toggle('sel', i===compIndex));
  const node = el.querySelector('.cpItem.sel');
  if (node) node.scrollIntoView({ block:'nearest' });
  return true;
}

export function pickCompletion(onPick){
  if (compIndex < 0 || compIndex >= compItems.length) return false;
  onPick && onPick(compItems[compIndex]);
  hideCompletion();
  return true;
}

export function getInput(){ return inputEl().value; }
export function setInput(v){ inputEl().value = v; }
export function focusInput(){ try{ inputEl().focus(); }catch(e){} }

export function positionCompletionAtInput(){
  const el = compEl();
  const inp = inputEl();
  if (!el || !inp) return;
  const r = inp.getBoundingClientRect();
  el.style.left = (r.left - 10) + 'px';
  el.style.bottom = (window.innerHeight - r.top + 4) + 'px';
}