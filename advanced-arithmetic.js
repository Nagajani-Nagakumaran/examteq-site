import { createArithmeticGenerator } from './js/core/advanced-arithmetic.mjs';
import { remainingSeconds, scorePercentage, certificateEligible } from './js/core/assessment.mjs';

(() => {
  const $  = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  // Controls
  const nameEl   = $('#studentName');
  const modeEl   = $('#mode');                 // << uses your Mode selector
  const qCountEl = $('#questionCount');
  const minsEl   = $('#minutes');
  const startBtn = $('#startBtn');
  const timerEl  = $('#timer');

  // Quiz / Results / Cert
  const quizEl   = $('#quiz');
  const qListEl  = $('#qList');
  const submitBtn= $('#submitBtn');
  const restartBtn = $('#restartBtn');
  const resultEl = $('#result');
  const scoreLine= $('#scoreLine');
  const detailLine= $('#detailLine');
  const certUnlock = $('#certUnlock');
  const showCertBtn= $('#showCertBtn');

  const certSection = $('#certificate');
  const certSvg     = $('#certSvg');
  const certName    = $('#certName');
  const certScore   = $('#certScore');
  const certDate    = $('#certDate');
  const printBtn    = $('#printCertBtn');
  const dlPngBtn    = $('#downloadPngBtn');
  const closeCertBtn= $('#closeCertBtn');

  $('#yr').textContent = new Date().getFullYear();

  // Config
  const PASS_PCT     = 80;
  const { generatePaper } = createArithmeticGenerator();
  const LETTERS      = ['A','B','C','D','E'];

  // State
  let questions = []; // [{expr, val, options?: number[]}]
  let deadline = 0;
  let activeMode = null;
  let activeName = null;
  let canDownload = false;
  let timerId   = null;
  let finished  = false;

  function renderQuestions(mode){
    qListEl.innerHTML = '';
    questions.forEach((q, idx) => {
      const li = document.createElement('li');
      li.className = 'q';

      if (mode === 'mcq'){
        const optsHtml = q.options.map((opt, oi) => `
          <label>
            <input type="radio" name="q${idx}" value="${opt}" data-i="${idx}" />
            <span class="opt-badge">${LETTERS[oi]}</span>
            <span>${opt}</span>
          </label>
        `).join('');
        // find letter of correct option
        const correctIndex = q.options.findIndex(v => v === q.val);
        const correctLetter = LETTERS[Math.max(0, correctIndex)];

        li.innerHTML = `
          <div class="expr">${q.expr}</div>
          <div class="opts">${optsHtml}</div>
          <div class="ans" id="ans-${idx}">
            <span class="tag">Correct:</span> <b>${correctLetter}. ${q.val}</b>
          </div>
        `;
      } else {
        li.innerHTML = `
          <div class="expr">${q.expr}</div>
          <div style="display:flex; align-items:center; gap:.5rem;">
            <input type="number" inputmode="numeric" pattern="[0-9]*" data-i="${idx}" placeholder="Answer" />
          </div>
          <div class="ans" id="ans-${idx}">
            <span class="tag">Answer:</span> <b>${q.val}</b>
          </div>
        `;
      }
      qListEl.appendChild(li);
    });
  }

  function setControlsLocked(locked){
    [nameEl, modeEl, qCountEl, minsEl, startBtn].forEach(el => { el.disabled = locked; });
  }

  function startTimer(mins){
    stopTimer();
    deadline = Date.now() + mins * 60_000;
    timerId = setInterval(tick, 1000);
    tick();
  }
  function stopTimer(){ if (timerId !== null){ clearInterval(timerId); timerId = null; } }

  function tick(){
    const remaining = remainingSeconds(deadline, Date.now());
    const m = Math.floor(remaining/60);
    const s = remaining%60;
    timerEl.textContent = `⏱ ${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    if (remaining === 0) mark();
  }

  function collectUserAnswers(mode){
    const vals = [];
    if (mode === 'mcq'){
      questions.forEach((_, i) => {
        const chosen = $(`input[name="q${i}"]:checked`);
        vals[i] = chosen ? Number(chosen.value) : null;
      });
    } else {
      $$('input[data-i]').forEach(inp => {
        const v = inp.value.trim();
        vals[Number(inp.dataset.i)] = (v === '') ? null : Number(v);
      });
    }
    return vals;
  }

  function mark(){
    if (finished || !activeMode || questions.length === 0) return;
    finished = true;
    stopTimer();
    setControlsLocked(false);
    submitBtn.disabled = true;
    const mode = activeMode;
    const ua = collectUserAnswers(mode);
    let correct = 0;

    $$('li.q').forEach((li, i) => {
      const ansEl = li.querySelector(`#ans-${i}`);
      li.classList.remove('correct', 'wrong');

      let isRight = false;

      if (mode === 'mcq'){
        const radios = Array.from(li.querySelectorAll(`input[name="q${i}"]`));
        radios.forEach(r => r.disabled = true);          // lock
        isRight = ua[i] === questions[i].val;
      } else {
        const inp = li.querySelector('input[data-i]');
        if (inp) inp.disabled = true;                    // lock
        isRight = ua[i] === questions[i].val;
      }

      if (isRight) { li.classList.add('correct'); correct++; }
      else         { li.classList.add('wrong'); }

      ansEl.style.display = 'block';
    });

    const total = questions.length;
    const pct   = scorePercentage(correct, total);
    scoreLine.textContent  = `Score: ${correct} / ${total}  (${pct}%)`;
    detailLine.textContent = (mode === 'mcq')
      ? `Correct option (A–E) is shown under each question.`
      : `Correct integer answer is shown under each question.`;

    resultEl.classList.remove('hidden');
    canDownload = certificateEligible(correct, total, total, PASS_PCT);
    if (canDownload) { certUnlock.classList.remove('hidden'); }
    else                 { certUnlock.classList.add('hidden'); }

    fillCertificate(activeName, pct, correct, total);
  }

  function fillCertificate(name, pct, correct, total){
    certName.textContent  = name;
    certScore.textContent = `Score: ${pct}% (${correct} / ${total})`;
    const d = new Date();
    const fmt = d.toLocaleDateString(undefined, { year:'numeric', month:'long', day:'numeric' });
    certDate.textContent  = `Dated: ${fmt}`;
  }

  function showCertificate(){
    if (!canDownload) return;
    certSection.classList.remove('hidden');
    certSection.scrollIntoView({ behavior:'smooth', block:'center' });
  }
  function closeCertificate(){ certSection.classList.add('hidden'); }

  async function downloadPng(){
    if (!canDownload) return;
    const filename = activeName.replace(/\s+/g,'_');
    const xml = new XMLSerializer().serializeToString(certSvg);
    const svgBlob = new Blob([xml], {type: 'image/svg+xml;charset=utf-8'});
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });

    const canvas = document.createElement('canvas');
    canvas.width = 3508; canvas.height = 2480;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);

    canvas.toBlob(blob => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ExamTeq-Certificate-${filename}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    }, 'image/png');
  }
  function printCertificate(){ if (canDownload) window.print(); }

  // ---------- Events ----------
  startBtn.addEventListener('click', () => {
    const n    = Number(qCountEl.value);
    const mins = Number(minsEl.value);
    const mode = modeEl.value; // 'mcq' | 'fill'
    if (activeMode && !finished) return;
    if (![10, 12, 15, 20].includes(n) || ![5, 7, 10, 12].includes(mins) ||
        !['mcq', 'fill'].includes(mode)) return;

    // reset UI
    resultEl.classList.add('hidden');
    certUnlock.classList.add('hidden');
    certSection.classList.add('hidden');
    finished = false;
    canDownload = false;
    activeMode = mode;
    activeName = nameEl.value || 'Student';
    submitBtn.disabled = false;
    setControlsLocked(true);

    questions = generatePaper(n, mode);
    renderQuestions(mode);
    quizEl.classList.remove('hidden');
    startTimer(mins);
  });

  submitBtn.addEventListener('click', () => {
    if (finished || !activeMode) return;
    tick(); // refresh the displayed time, including delayed callbacks
    mark();
  });

  restartBtn.addEventListener('click', () => {
    stopTimer();
    resultEl.classList.add('hidden');
    certUnlock.classList.add('hidden');
    certSection.classList.add('hidden');
    timerEl.textContent = '⏱ –:–';
    qListEl.innerHTML = '';
    quizEl.classList.add('hidden');
    finished = false;
    questions = [];
    deadline = 0;
    activeMode = null;
    activeName = null;
    canDownload = false;
    submitBtn.disabled = true;
    setControlsLocked(false);
  });

  showCertBtn.addEventListener('click', showCertificate);
  closeCertBtn.addEventListener('click', closeCertificate);
  printBtn.addEventListener('click', printCertificate);
  dlPngBtn.addEventListener('click', downloadPng);
})();
