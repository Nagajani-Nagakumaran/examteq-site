import { shuffle } from './js/core/random.mjs';
import { buildFlashcardPool } from './js/core/times-tables.mjs';

(function(){
  'use strict';
  const $  = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  const yr = $('#yr'); if (yr) yr.textContent = new Date().getFullYear();

  // Build table chips
  const tablesEl = $('#tables');
  for (let n=1;n<=12;n++){
    const id='t'+n;
    const inp=document.createElement('input'); inp.type='checkbox'; inp.id=id; inp.value=String(n);
    const lab=document.createElement('label'); lab.htmlFor=id; lab.textContent=n+'×';
    tablesEl.append(inp,lab);
  }
  // quick selects
  const qs = {
    all:   () => $$('#tables input').forEach(x => x.checked = true),
    none:  () => $$('#tables input').forEach(x => x.checked = false),
    evens: () => $$('#tables input').forEach(x => x.checked = Number(x.value)%2===0),
    odds:  () => $$('#tables input').forEach(x => x.checked = Number(x.value)%2===1),
  };
  ['all','none','evens','odds'].forEach(id => { const b = $('#'+id); if (b) b.onclick = qs[id]; });

  // Allow only supported URL presets; never interpolate untrusted values into selectors.
  const params = new URLSearchParams(location.search);
  const presetTables = new Set((params.get('tables') || '').split(',')
    .filter(value => /^(?:[1-9]|1[0-2])$/.test(value)));
  const presetOp = params.get('op');
  const presetOrder = params.get('order');
  $$('#tables input').forEach(input => { input.checked = presetTables.has(input.value); });
  if (['mul', 'div', 'mix'].includes(presetOp)) $('#op-' + presetOp).checked = true;
  if (['sequential', 'random'].includes(presetOrder)) {
    $(presetOrder === 'sequential' ? '#o-seq' : '#o-rand').checked = true;
  }

  // Default select 1–3 if none
  if (!$$('#tables input:checked').length) {
    $$('#tables input').forEach(x => { x.checked = Number(x.value) <= 3; });
  }

  // State
  const state = { pool:[], idx:0, showAns:false };

  function buildPool(){
    const selected = $$('#tables input:checked').map(x=>Number(x.value));
    const op = (document.querySelector('input[name="op"]:checked')||{value:'mix'}).value;
    const order = (document.querySelector('input[name="order"]:checked')||{value:'sequential'}).value;
    return buildFlashcardPool(selected, op, order);
  }

  const card = $('#card');
  const controls = [card, $('#prev'), $('#next'), $('#shuffle')];

  function render(){
    const empty = state.pool.length === 0;
    controls.forEach(control => { control.disabled = empty; });
    if (empty) {
      $('#fc-text').textContent = 'No cards. Choose tables and press Rebuild.';
      $('#meta').textContent = 'Card 0/0';
      $('#msg').textContent = '';
      $('#announcement').textContent = $('#fc-text').textContent;
      return;
    }
    const item = state.pool[state.idx];
    $('#fc-text').textContent = state.showAns ? item.back : item.front;
    $('#meta').textContent = `Card ${state.idx+1}/${state.pool.length}`;
    $('#msg').textContent = state.showAns ? 'Answer shown' : '';
    $('#announcement').textContent = `${$('#meta').textContent}. ${state.showAns ? 'Answer' : 'Question'}: ${$('#fc-text').textContent}`;
  }

  function rebuild(){
    state.pool = buildPool();
    state.idx = 0;
    state.showAns = false;
    render();
  }

  function flip(){
    if (!state.pool.length) return;
    state.showAns = !state.showAns;
    render();
  }

  function move(step){
    if (!state.pool.length) return;
    state.idx = (state.idx + step + state.pool.length) % state.pool.length;
    state.showAns = false;
    render();
  }

  card.addEventListener('click', flip);
  $('#prev').addEventListener('click', () => move(-1));
  $('#next').addEventListener('click', () => move(1));
  $('#shuffle').addEventListener('click', () => {
    if (!state.pool.length) return;
    shuffle(state.pool);
    state.idx = 0;
    state.showAns = false;
    render();
  });
  $('#restart').addEventListener('click', rebuild);
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !state.pool.length) return;
    // Native buttons handle Space/Enter; form controls retain their own arrow keys.
    if (e.target !== card && e.target?.closest?.('input, select, textarea, button, a, [contenteditable], [role="button"]')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      move(e.key === 'ArrowLeft' ? -1 : 1);
    } else if (e.key === ' ' && e.target !== card && !e.repeat) {
      e.preventDefault();
      flip();
    }
  });

  // A horizontal, single-finger swipe changes cards; vertical gestures scroll.
  let start = null;
  card.addEventListener('touchstart', e => {
    const touch = e.touches[0];
    start = e.touches.length === 1 ? { id: touch.identifier, x: touch.clientX, y: touch.clientY } : null;
  }, { passive: true });
  card.addEventListener('touchcancel', () => { start = null; }, { passive: true });
  card.addEventListener('touchend', e => {
    const origin = start;
    start = null;
    if (!origin || e.touches.length || !state.pool.length) return;
    const touch = Array.from(e.changedTouches).find(item => item.identifier === origin.id);
    if (!touch) return;
    const dx = touch.clientX - origin.x;
    const dy = touch.clientY - origin.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return;
    if (!e.cancelable) return;
    e.preventDefault(); // Suppress the synthetic click so a swipe does not also flip.
    move(dx > 0 ? -1 : 1);
  }, { passive: false });

  rebuild();
})();
