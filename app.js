(() => {
  'use strict';

  const STORAGE_KEY = 'moto_250_review_state_v1';
  const LETTERS = ['1', '2', '3', '4'];
  const QUESTIONS = Array.isArray(window.QUESTION_BANK) ? window.QUESTION_BANK : [];
  const TOPICS = Array.isArray(window.TOPICS) ? window.TOPICS : [];
  const TOPIC_MAP = Object.fromEntries(TOPICS.map(t => [t.id, t]));
  const Q_MAP = Object.fromEntries(QUESTIONS.map(q => [q.id, q]));

  // ==================== STATE ====================
  function defaultState() {
    return {
      theme: 'light',
      sound: true,
      autoNext: false,
      autoDelayRight: 1,
      autoDelayWrong: 3,
      examAutoNext: false,
      examAutoDelay: 0.8,
      stats: {},       // stats[id] = { correct, wrong, lastResult, box }
      flagged: [],
      examHistory: [], // [{ date, label, total, correct, wrong, blank, score10, durationSec, passedText }]
      savedPractice: null,
      savedExam: null
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const p = JSON.parse(raw);
      return {
        theme: p.theme === 'dark' ? 'dark' : 'light',
        sound: p.sound !== false,
        autoNext: Boolean(p.autoNext),
        autoDelayRight: Number.isFinite(Number(p.autoDelayRight)) ? Math.max(0.3, Math.min(10, Number(p.autoDelayRight))) : 1,
        autoDelayWrong: Number.isFinite(Number(p.autoDelayWrong)) ? Math.max(0.3, Math.min(10, Number(p.autoDelayWrong))) : 3,
        examAutoNext: Boolean(p.examAutoNext),
        examAutoDelay: Number.isFinite(Number(p.examAutoDelay)) ? Math.max(0.5, Math.min(10, Number(p.examAutoDelay))) : 0.8,
        stats: p.stats && typeof p.stats === 'object' ? p.stats : {},
        flagged: Array.isArray(p.flagged) ? p.flagged : [],
        examHistory: Array.isArray(p.examHistory) ? p.examHistory : [],
        savedPractice: p.savedPractice || null,
        savedExam: p.savedExam || null
      };
    } catch {
      return defaultState();
    }
  }

  let state = loadState();
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }

  function getQStat(id) {
    if (!state.stats[id]) state.stats[id] = { correct: 0, wrong: 0, lastResult: null, box: 0 };
    return state.stats[id];
  }
  function isFlagged(id) { return state.flagged.includes(id); }
  function toggleFlag(id) {
    const i = state.flagged.indexOf(id);
    if (i === -1) state.flagged.push(id);
    else state.flagged.splice(i, 1);
    saveState();
    return i === -1;
  }
  function isMastered(id) {
    const s = state.stats[id];
    return Boolean(s && (s.box >= 3 || (s.lastResult === 'ok' && s.correct >= 1 && s.correct >= s.wrong)));
  }
  function isWrongCurrently(id) {
    const s = state.stats[id];
    return Boolean(s && s.lastResult === 'wrong');
  }
  function isSeen(id) {
    const s = state.stats[id];
    return Boolean(s && (s.correct > 0 || s.wrong > 0 || s.box > 0));
  }
  function recordAttempt(id, ok) {
    const s = getQStat(id);
    if (ok) {
      s.correct += 1;
      s.lastResult = 'ok';
      s.box = Math.min(3, Math.max(2, s.box + 1));
    } else {
      s.wrong += 1;
      s.lastResult = 'wrong';
      s.box = 1;
    }
    saveState();
  }

  // ==================== HELPERS ====================
  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function stripVN(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function formatDate(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
        ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    } catch { return ''; }
  }

  function prepareItem(q, shuffleOpt) {
    const pairs = q.options.map((text, idx) => ({ text, isAns: idx === q.answer }));
    const ordered = shuffleOpt ? shuffle(pairs) : pairs;
    return {
      id: q.id,
      origNum: q.origNum ?? q.id,
      topic: q.topic,
      q: q.q,
      img: q.img || null,
      options: ordered.map(p => p.text),
      answerIdx: ordered.findIndex(p => p.isAns),
      chosenIdx: null,
      flagged: false
    };
  }

  function filterByScope(scope) {
    if (scope === 'all') return QUESTIONS.slice();
    if (scope === 'with-img') return QUESTIONS.filter(q => Boolean(q.img));
    if (scope === 'wrong') return QUESTIONS.filter(q => isWrongCurrently(q.id));
    if (scope === 'flagged') return QUESTIONS.filter(q => isFlagged(q.id));
    if (scope === 'unseen') return QUESTIONS.filter(q => !isSeen(q.id));
    if (scope === 'weak') return QUESTIONS.filter(q => {
      const s = state.stats[q.id];
      return !s || s.box < 3 || s.lastResult === 'wrong';
    });
    return QUESTIONS.filter(q => q.topic === scope);
  }

  function renderMediaInto(container, imgPath, altText) {
    if (!container) return;
    if (!imgPath) {
      container.classList.add('hidden');
      container.innerHTML = '';
      return;
    }
    container.classList.remove('hidden');
    container.innerHTML = `<img src="${escapeHtml(imgPath)}" alt="${escapeHtml(altText || 'Hình minh họa câu hỏi')}" loading="lazy" />`;
    const imgEl = container.querySelector('img');
    if (imgEl) {
      imgEl.addEventListener('click', e => {
        e.stopPropagation();
        openLightbox(imgPath, altText);
      });
    }
  }

  // ==================== LIGHTBOX ====================
  function openLightbox(src, alt) {
    const lb = $('#imgLightbox');
    const img = $('#lightboxImg');
    img.src = src;
    img.alt = alt || 'Hình minh họa câu hỏi';
    lb.classList.remove('hidden');
  }
  function closeLightbox() {
    $('#imgLightbox').classList.add('hidden');
    $('#lightboxImg').src = '';
  }
  $('#lightboxCloseBtn').addEventListener('click', closeLightbox);
  $('#imgLightbox').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeLightbox();
  });

  // ==================== TOAST & MODAL ====================
  let toastTimer = null;
  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  let modalCallback = null;
  function showConfirm(title, body, okLabel, onOk) {
    $('#modalTitle').textContent = title;
    $('#modalBody').textContent = body;
    $('#modalOkBtn').textContent = okLabel || 'Xác nhận';
    modalCallback = onOk;
    $('#confirmModal').classList.remove('hidden');
  }
  function closeConfirm() {
    $('#confirmModal').classList.add('hidden');
    modalCallback = null;
  }
  $('#modalCancelBtn').addEventListener('click', closeConfirm);
  $('#modalOkBtn').addEventListener('click', () => {
    const cb = modalCallback;
    closeConfirm();
    if (cb) cb();
  });
  $('#confirmModal').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeConfirm();
  });

  // ==================== THEME & SOUND ====================
  function applyTheme() {
    if (state.theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
  }
  applyTheme();
  $('#themeToggle').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    saveState();
  });

  function applySoundUI() {
    $('#soundToggle')?.classList.toggle('muted', !state.sound);
  }
  applySoundUI();
  $('#soundToggle').addEventListener('click', () => {
    state.sound = !state.sound;
    applySoundUI();
    saveState();
    showToast(state.sound ? 'Đã bật âm thanh hiệu ứng.' : 'Đã tắt âm thanh hiệu ứng.');
    if (state.sound) playFeedbackSound(true);
  });

  let audioCtx = null;
  function playFeedbackSound(ok) {
    if (!state.sound) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;

      if (ok) {
        [523.25, 659.25].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + i * 0.085);
          gain.gain.setValueAtTime(0.0001, now + i * 0.085);
          gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.085 + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.085 + 0.24);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + i * 0.085);
          osc.stop(now + i * 0.085 + 0.26);
        });
      } else {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.18);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.24);
      }
    } catch {}
  }

  function spawnCorrectBurst(targetEl) {
    if (!targetEl) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = targetEl.getBoundingClientRect();
    const cx = rect.left + Math.min(rect.width - 28, rect.width * 0.88);
    const cy = rect.top + rect.height / 2;

    const layer = document.createElement('div');
    layer.className = 'burst-layer';
    const colors = ['#246a4e', '#46a37a', '#8b2635', '#d99b26', '#5bc295'];
    for (let i = 0; i < 14; i++) {
      const dot = document.createElement('span');
      dot.className = 'burst-dot';
      const angle = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.35;
      const dist = 36 + Math.random() * 44;
      dot.style.left = `${cx}px`;
      dot.style.top = `${cy}px`;
      dot.style.background = colors[i % colors.length];
      dot.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      dot.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      layer.appendChild(dot);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 700);
  }

  function replayClass(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  // ==================== POMODORO ====================
  let pomoRunning = false, pomoSeconds = 25 * 60, pomoInterval = null;
  function renderPomodoro() {
    $('#pomodoroLabel').textContent = formatTime(pomoSeconds);
    $('#pomodoroToggle').classList.toggle('running', pomoRunning);
  }
  $('#pomodoroToggle').addEventListener('click', () => {
    if (pomoRunning) {
      pomoRunning = false;
      clearInterval(pomoInterval);
      showToast('Đã tạm dừng đồng hồ tập trung.');
    } else {
      if (pomoSeconds <= 0) pomoSeconds = 25 * 60;
      pomoRunning = true;
      showToast('Bắt đầu phiên tập trung 25 phút.');
      pomoInterval = setInterval(() => {
        pomoSeconds -= 1;
        if (pomoSeconds <= 0) {
          pomoSeconds = 0;
          pomoRunning = false;
          clearInterval(pomoInterval);
          showToast('Hoàn thành 25 phút tập trung! Hãy nghỉ 5 phút nhé.');
        }
        renderPomodoro();
      }, 1000);
    }
    renderPomodoro();
  });

  // ==================== SAVE / RESUME ====================
  let pSession = null;
  let eSession = null;

  function persistPracticeSession() {
    if (!pSession) return;
    state.savedPractice = {
      items: pSession.items,
      idx: pSession.idx,
      right: pSession.right,
      wrong: pSession.wrong,
      streak: pSession.streak,
      maxStreak: pSession.maxStreak,
      elapsedSec: Math.floor((Date.now() - pSession.startedAt) / 1000),
      savedAt: new Date().toISOString()
    };
    saveState();
  }
  function clearSavedPractice() { state.savedPractice = null; saveState(); }

  function persistExamSession() {
    if (!eSession || eSession.finished) return;
    state.savedExam = {
      label: eSession.label,
      items: eSession.items,
      idx: eSession.idx,
      totalSec: eSession.totalSec,
      remainSec: eSession.remainSec,
      savedAt: new Date().toISOString()
    };
    saveState();
  }
  function clearSavedExam() { state.savedExam = null; saveState(); }

  function resumePracticeSession() {
    const saved = state.savedPractice;
    if (!saved || !Array.isArray(saved.items) || saved.items.length === 0) return;
    pSession = {
      items: saved.items,
      idx: Math.max(0, Math.min(saved.items.length - 1, saved.idx || 0)),
      right: saved.right || 0,
      wrong: saved.wrong || 0,
      streak: saved.streak || 0,
      maxStreak: saved.maxStreak || 0,
      startedAt: Date.now() - (saved.elapsedSec || 0) * 1000
    };
    switchView('practice');
    $('#practiceSetup').classList.add('hidden');
    $('#practiceSummary').classList.add('hidden');
    $('#practiceRunner').classList.remove('hidden');
    renderPracticeQuestion(false);
    showToast(`Tiếp tục phiên luyện ở câu ${pSession.idx + 1} / ${pSession.items.length}.`);
  }

  function resumeExamSession() {
    const saved = state.savedExam;
    if (!saved || !Array.isArray(saved.items) || saved.items.length === 0) return;
    if (eSession?.timerId) clearInterval(eSession.timerId);
    eSession = {
      label: saved.label || 'Bài thi thử',
      items: saved.items,
      idx: Math.max(0, Math.min(saved.items.length - 1, saved.idx || 0)),
      totalSec: saved.totalSec || 1140,
      remainSec: Math.max(1, saved.remainSec || 60),
      timerId: null,
      startedAt: Date.now(),
      reviewFilter: 'all',
      finished: false
    };
    switchView('exam');
    $('#examSetup').classList.add('hidden');
    $('#examResult').classList.add('hidden');
    $('#examRunner').classList.remove('hidden');
    $('#examLabelDisplay').textContent = eSession.label;
    startExamTimer();
    updateExamTimer();
    renderExamQuestion();
    renderExamGrid();
    showToast(`Tiếp tục bài thi ở câu ${eSession.idx + 1} / ${eSession.items.length}.`);
  }

  function renderResumeBanners() {
    const sp = state.savedPractice;
    const se = state.savedExam;
    const spAns = sp ? sp.items.filter(i => i.chosenIdx !== null).length : 0;
    const seAns = se ? se.items.filter(i => i.chosenIdx !== null).length : 0;

    const dashArea = $('#resumeArea');
    const cards = [];
    if (sp && sp.items?.length) {
      cards.push(`
        <div class="resume-card">
          <div class="resume-info">
            <strong>Phiên luyện tập đang dở</strong>
            <span>Đã trả lời ${spAns}/${sp.items.length} câu · Đang ở câu ${(sp.idx || 0) + 1}</span>
          </div>
          <div class="resume-actions">
            <button class="btn btn-primary btn-sm" id="dashResumePracticeBtn" type="button">Tiếp tục làm</button>
            <button class="btn btn-ghost btn-sm" id="dashDiscardPracticeBtn" type="button">Xóa</button>
          </div>
        </div>
      `);
    }
    if (se && se.items?.length) {
      cards.push(`
        <div class="resume-card">
          <div class="resume-info">
            <strong>Bài thi thử đang dở: ${escapeHtml(se.label)}</strong>
            <span>Đã chọn ${seAns}/${se.items.length} câu · Còn lại ${formatTime(se.remainSec)}</span>
          </div>
          <div class="resume-actions">
            <button class="btn btn-primary btn-sm" id="dashResumeExamBtn" type="button">Tiếp tục thi</button>
            <button class="btn btn-ghost btn-sm" id="dashDiscardExamBtn" type="button">Xóa</button>
          </div>
        </div>
      `);
    }
    dashArea.classList.toggle('hidden', cards.length === 0);
    dashArea.innerHTML = cards.join('');
    $('#dashResumePracticeBtn')?.addEventListener('click', resumePracticeSession);
    $('#dashDiscardPracticeBtn')?.addEventListener('click', () => { clearSavedPractice(); renderResumeBanners(); showToast('Đã xóa phiên luyện đang dở.'); });
    $('#dashResumeExamBtn')?.addEventListener('click', resumeExamSession);
    $('#dashDiscardExamBtn')?.addEventListener('click', () => { clearSavedExam(); renderResumeBanners(); showToast('Đã xóa bài thi đang dở.'); });

    const pBox = $('#practiceResumeBox');
    if (sp && sp.items?.length) {
      pBox.classList.remove('hidden');
      pBox.innerHTML = `
        <div class="resume-info">
          <strong>Bạn có phiên luyện đang lưu</strong>
          <span>Đã làm ${spAns}/${sp.items.length} câu · Đang ở câu ${(sp.idx || 0) + 1} · Đúng ${sp.right || 0}</span>
        </div>
        <div class="resume-actions">
          <button class="btn btn-primary btn-sm" id="pBoxResumeBtn" type="button">Tiếp tục làm</button>
          <button class="btn btn-ghost btn-sm" id="pBoxDiscardBtn" type="button">Bỏ phiên</button>
        </div>
      `;
      $('#pBoxResumeBtn').addEventListener('click', resumePracticeSession);
      $('#pBoxDiscardBtn').addEventListener('click', () => { clearSavedPractice(); renderResumeBanners(); showToast('Đã bỏ phiên luyện đã lưu.'); });
    } else {
      pBox.classList.add('hidden');
      pBox.innerHTML = '';
    }

    const eBox = $('#examResumeBox');
    if (se && se.items?.length) {
      eBox.classList.remove('hidden');
      eBox.innerHTML = `
        <div class="resume-info">
          <strong>Bạn có bài thi đang lưu: ${escapeHtml(se.label)}</strong>
          <span>Đã chọn ${seAns}/${se.items.length} câu · Còn lại ${formatTime(se.remainSec)}</span>
        </div>
        <div class="resume-actions">
          <button class="btn btn-primary btn-sm" id="eBoxResumeBtn" type="button">Tiếp tục thi</button>
          <button class="btn btn-ghost btn-sm" id="eBoxDiscardBtn" type="button">Bỏ bài dở</button>
        </div>
      `;
      $('#eBoxResumeBtn').addEventListener('click', resumeExamSession);
      $('#eBoxDiscardBtn').addEventListener('click', () => { clearSavedExam(); renderResumeBanners(); showToast('Đã xóa bài thi đang dở.'); });
    } else {
      eBox.classList.add('hidden');
      eBox.innerHTML = '';
    }
  }

  // ==================== NAVIGATION ====================
  let activeView = 'dashboard';
  function switchView(name) {
    if (name !== 'practice') cancelAutoNext();
    if (name !== 'exam') cancelExamAutoNext();
    activeView = name;
    $$('.view').forEach(v => v.classList.toggle('active', v.id === `view-${name}`));
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    if (name === 'dashboard') { renderDashboard(); renderResumeBanners(); }
    if (name === 'practice') { updatePracticeMatchInfo(); renderResumeBanners(); }
    if (name === 'exam') { updateExamSetupNote(); renderResumeBanners(); }
    if (name === 'flashcards') ensureFlashcardsReady();
    if (name === 'bank') renderBank();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  $$('.nav-btn').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  $('#brandHomeBtn').addEventListener('click', () => switchView('dashboard'));

  // ==================== DASHBOARD ====================
  function renderDashboard() {
    const total = QUESTIONS.length || 1;
    let seen = 0, mastered = 0, wrong = 0, sumOk = 0, sumWrong = 0, dueFlash = 0;

    for (const q of QUESTIONS) {
      const s = state.stats[q.id];
      if (isSeen(q.id)) seen += 1;
      if (isMastered(q.id)) mastered += 1;
      if (isWrongCurrently(q.id)) wrong += 1;
      if (s) { sumOk += s.correct || 0; sumWrong += s.wrong || 0; }
      if (!s || s.box < 3 || s.lastResult === 'wrong') dueFlash += 1;
    }

    const masteryPct = Math.round((mastered / total) * 100);
    const accuracy = (sumOk + sumWrong) > 0 ? Math.round((sumOk / (sumOk + sumWrong)) * 100) : 0;
    const circumference = 2 * Math.PI * 50;
    $('#masteryRingCircle').style.strokeDashoffset = String(circumference * (1 - masteryPct / 100));
    $('#masteryPct').textContent = `${masteryPct}%`;
    $('#statSeen').textContent = `${seen} / ${QUESTIONS.length}`;
    $('#statAccuracy').textContent = `${accuracy}%`;
    $('#statWrong').textContent = `${wrong} câu`;
    $('#statFlagged').textContent = `${state.flagged.length} câu`;

    $('#dashWrongCount').textContent = wrong;
    $('#dashFlagCount').textContent = state.flagged.length;
    $('#dashUnseenCount').textContent = QUESTIONS.length - seen;
    $('#dashFlashDue').textContent = dueFlash;

    $('#dashboardTopics').innerHTML = TOPICS.map(t => {
      const list = QUESTIONS.filter(q => q.topic === t.id);
      const tMastered = list.filter(q => isMastered(q.id)).length;
      const pct = list.length ? Math.round((tMastered / list.length) * 100) : 0;
      return `
        <article class="topic-card">
          <div class="topic-card-head">
            <div>
              <h3>${escapeHtml(t.name)}</h3>
              <p>${escapeHtml(t.desc)}</p>
            </div>
            <span class="topic-count">${list.length} câu</span>
          </div>
          <div class="topic-progress">
            <div class="topic-progress-meta">
              <span>Đã nắm vững ${tMastered}/${list.length}</span>
              <strong>${pct}%</strong>
            </div>
            <div class="bar-track"><div class="bar-fill ${pct >= 80 ? 'ok' : ''}" style="width:${pct}%"></div></div>
          </div>
          <div class="topic-card-actions">
            <button class="btn btn-primary btn-sm" data-action="practice-topic" data-topic="${t.id}" type="button">Luyện chương</button>
            <button class="btn btn-secondary btn-sm" data-action="flash-topic" data-topic="${t.id}" type="button">Thẻ nhớ</button>
          </div>
        </article>
      `;
    }).join('');

    $$('[data-action="practice-topic"]').forEach(btn => btn.addEventListener('click', () => {
      $('#practiceScope').value = btn.dataset.topic;
      $('#practiceCount').value = '999';
      startPracticeSession();
      switchView('practice');
    }));
    $$('[data-action="flash-topic"]').forEach(btn => btn.addEventListener('click', () => {
      $('#flashTopic').value = btn.dataset.topic;
      loadFlashDeck();
      switchView('flashcards');
    }));

    const histPanel = $('#examHistoryPanel');
    if (state.examHistory.length === 0) {
      histPanel.innerHTML = `<div class="empty-state">Chưa có bài thi thử nào. Hãy chọn mục <strong>Thi thử</strong> để làm đề chuẩn 25 câu đầu tiên.</div>`;
    } else {
      histPanel.innerHTML = `
        <div style="overflow-x:auto">
          <table class="history-table">
            <thead>
              <tr><th>Đề thi</th><th>Thời điểm</th><th>Số câu đúng</th><th>Thời gian làm</th><th>Kết quả</th></tr>
            </thead>
            <tbody>
              ${state.examHistory.slice(0, 10).map(h => `
                <tr>
                  <td><strong>${escapeHtml(h.label)}</strong></td>
                  <td>${escapeHtml(formatDate(h.date))}</td>
                  <td>${h.correct} / ${h.total}</td>
                  <td>${formatTime(h.durationSec)}</td>
                  <td><strong class="${h.passed ? 'text-ok' : 'text-wrong'}">${escapeHtml(h.passedText || `${Number(h.score10).toFixed(1)}đ`)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
  }

  $('#quickPracticeBtn').addEventListener('click', () => switchView('practice'));
  $('#quickExamBtn').addEventListener('click', () => switchView('exam'));
  $('#dashRetryWrongBtn').addEventListener('click', () => {
    if (filterByScope('wrong').length === 0) return showToast('Hiện chưa có câu nào trả lời sai. Tuyệt vời!');
    $('#practiceScope').value = 'wrong'; $('#practiceCount').value = '999';
    switchView('practice'); startPracticeSession();
  });
  $('#dashFlaggedBtn').addEventListener('click', () => {
    if (state.flagged.length === 0) return showToast('Bạn chưa đánh dấu câu hỏi nào.');
    $('#practiceScope').value = 'flagged'; $('#practiceCount').value = '999';
    switchView('practice'); startPracticeSession();
  });
  $('#dashUnseenBtn').addEventListener('click', () => {
    if (filterByScope('unseen').length === 0) return showToast('Bạn đã làm qua toàn bộ 250 câu hỏi!');
    $('#practiceScope').value = 'unseen'; $('#practiceCount').value = '25';
    switchView('practice'); startPracticeSession();
  });
  $('#dashFlashBtn').addEventListener('click', () => {
    $('#flashTopic').value = 'weak'; loadFlashDeck(); switchView('flashcards');
  });

  // Export / Import / Reset
  $('#exportProgressBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tien-do-mo-to-250-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất tệp tiến độ ôn tập.');
  });
  $('#importProgressInput').addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const p = JSON.parse(String(reader.result));
        if (!p || typeof p !== 'object') throw new Error('bad');
        state = {
          ...defaultState(),
          ...p,
          theme: p.theme === 'dark' ? 'dark' : 'light',
          sound: p.sound !== false,
          stats: p.stats && typeof p.stats === 'object' ? p.stats : {},
          flagged: Array.isArray(p.flagged) ? p.flagged : [],
          examHistory: Array.isArray(p.examHistory) ? p.examHistory : []
        };
        saveState();
        applyTheme();
        applySoundUI();
        syncAutoNextUI();
        syncExamAutoNextUI();
        renderDashboard();
        renderResumeBanners();
        showToast('Đã khôi phục tiến độ ôn tập thành công.');
      } catch {
        showToast('Tệp JSON không hợp lệ.');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });
  $('#resetProgressBtn').addEventListener('click', () => {
    showConfirm('Đặt lại toàn bộ tiến độ?', 'Thao tác này sẽ xóa thống kê đúng/sai, đánh dấu, phiên đang lưu và lịch sử thi thử.', 'Đặt lại ngay', () => {
      const { theme, sound } = state;
      state = defaultState();
      state.theme = theme;
      state.sound = sound;
      saveState();
      renderDashboard();
      renderResumeBanners();
      showToast('Đã đặt lại toàn bộ dữ liệu ôn tập.');
    });
  });

  // ==================== PRACTICE MODE ====================
  let autoNextTimer = null;

  function syncAutoNextUI() {
    $('#practiceAutoNext').checked = Boolean(state.autoNext);
    $('#practiceAutoDelayRight').value = String(state.autoDelayRight);
    $('#practiceAutoDelayWrong').value = String(state.autoDelayWrong);
    $('#practiceAutoDelayWrap').classList.toggle('disabled', !state.autoNext);
  }
  function cancelAutoNext() {
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
    $('#practiceAutoBarWrap')?.classList.add('hidden');
    const f = $('#practiceAutoBarFill');
    if (f) { f.style.animation = 'none'; f.classList.remove('is-ok', 'is-wrong'); }
  }
  function scheduleAutoNext(isCorrect) {
    cancelAutoNext();
    if (!state.autoNext || !pSession) return;
    const raw = isCorrect ? Number(state.autoDelayRight) : Number(state.autoDelayWrong);
    const delaySec = Math.max(0.3, Math.min(10, Number.isFinite(raw) ? raw : (isCorrect ? 1 : 3)));
    const w = $('#practiceAutoBarWrap'), f = $('#practiceAutoBarFill');
    if (w && f) {
      w.classList.remove('hidden');
      f.classList.toggle('is-ok', Boolean(isCorrect));
      f.classList.toggle('is-wrong', !isCorrect);
      f.style.animation = 'none';
      void f.offsetWidth;
      f.style.animation = `autoCountdown ${delaySec}s linear forwards`;
    }
    autoNextTimer = setTimeout(() => {
      autoNextTimer = null;
      if (!pSession || activeView !== 'practice' || $('#practiceRunner').classList.contains('hidden')) return;
      if (pSession.idx >= pSession.items.length - 1) finishPracticeSession();
      else { pSession.idx += 1; persistPracticeSession(); renderPracticeQuestion(); }
    }, delaySec * 1000);
  }
  $('#practiceAutoNext').addEventListener('change', () => {
    state.autoNext = $('#practiceAutoNext').checked;
    saveState(); syncAutoNextUI();
    if (!state.autoNext) cancelAutoNext();
  });
  $('#practiceAutoDelayRight').addEventListener('input', () => {
    const v = parseFloat($('#practiceAutoDelayRight').value);
    if (Number.isFinite(v)) { state.autoDelayRight = Math.max(0.3, Math.min(10, v)); saveState(); }
  });
  $('#practiceAutoDelayRight').addEventListener('blur', syncAutoNextUI);
  $('#practiceAutoDelayWrong').addEventListener('input', () => {
    const v = parseFloat($('#practiceAutoDelayWrong').value);
    if (Number.isFinite(v)) { state.autoDelayWrong = Math.max(0.3, Math.min(10, v)); saveState(); }
  });
  $('#practiceAutoDelayWrong').addEventListener('blur', syncAutoNextUI);

  function getPracticeRangePool() {
    let from = parseInt($('#practiceFrom').value, 10);
    let to = parseInt($('#practiceTo').value, 10);
    if (Number.isNaN(from)) from = 1;
    if (Number.isNaN(to)) to = QUESTIONS.length;
    from = Math.max(1, Math.min(QUESTIONS.length, from));
    to = Math.max(1, Math.min(QUESTIONS.length, to));
    if (from > to) [from, to] = [to, from];
    return QUESTIONS.filter(q => q.id >= from && q.id <= to);
  }

  function renderPracticeRangeChips() {
    const chunks = [[1, 50], [51, 100], [101, 150], [151, 200], [201, 250]];
    const curF = parseInt($('#practiceFrom').value, 10);
    const curT = parseInt($('#practiceTo').value, 10);
    $('#practiceRangeChips').innerHTML = chunks.map(([a, b]) =>
      `<button class="chip ${curF === a && curT === b ? 'active' : ''}" data-from="${a}" data-to="${b}" type="button">Câu ${a}–${b}</button>`
    ).join('');
    $$('#practiceRangeChips .chip').forEach(btn => btn.addEventListener('click', () => {
      $('#practiceFrom').value = btn.dataset.from;
      $('#practiceTo').value = btn.dataset.to;
      $('#practiceScope').value = 'range';
      $('#practiceCount').value = '999';
      renderPracticeRangeChips();
      updatePracticeMatchInfo();
    }));
  }

  function updatePracticeMatchInfo() {
    const scope = $('#practiceScope').value;
    const isRange = scope === 'range';
    $('#practiceRangeRow').classList.toggle('active', isRange);
    renderPracticeRangeChips();
    if (isRange) {
      const pool = getPracticeRangePool();
      const from = Math.min(parseInt($('#practiceFrom').value, 10) || 1, parseInt($('#practiceTo').value, 10) || 1);
      const to = Math.max(parseInt($('#practiceFrom').value, 10) || 1, parseInt($('#practiceTo').value, 10) || 1);
      $('#practiceRangeHint').textContent = `Đang áp dụng: ${pool.length} câu`;
      $('#practiceMatchInfo').textContent = `Sẵn sàng ${pool.length} câu (từ câu ${from} đến ${to})`;
      return;
    }
    $('#practiceRangeHint').textContent = 'Nhập số hoặc bấm nút bên dưới để luyện theo khoảng';
    const matches = filterByScope(scope).length;
    $('#practiceMatchInfo').textContent = matches > 0 ? `Có ${matches} câu phù hợp` : 'Không có câu nào khớp bộ lọc này';
  }

  $('#practiceScope').addEventListener('change', () => {
    if ($('#practiceScope').value === 'range') $('#practiceCount').value = '999';
    updatePracticeMatchInfo();
  });
  $('#practiceFrom').addEventListener('input', () => {
    $('#practiceScope').value = 'range'; $('#practiceCount').value = '999';
    renderPracticeRangeChips(); updatePracticeMatchInfo();
  });
  $('#practiceTo').addEventListener('input', () => {
    $('#practiceScope').value = 'range'; $('#practiceCount').value = '999';
    renderPracticeRangeChips(); updatePracticeMatchInfo();
  });

  function startPracticeSession(customList) {
    const shuffleQ = $('#practiceShuffleQ').checked;
    const shuffleOpt = $('#practiceShuffleOpt').checked;
    let pool;
    if (Array.isArray(customList)) {
      pool = customList.slice();
    } else {
      const scope = $('#practiceScope').value;
      const maxCount = parseInt($('#practiceCount').value, 10) || 25;
      pool = scope === 'range' ? getPracticeRangePool() : filterByScope(scope);
      if (pool.length === 0) return showToast('Không có câu hỏi nào trong phạm vi đã chọn.');
      if (shuffleQ) pool = shuffle(pool);
      pool = pool.slice(0, maxCount);
    }
    pSession = {
      items: pool.map(q => prepareItem(q, shuffleOpt)),
      idx: 0, right: 0, wrong: 0, streak: 0, maxStreak: 0, startedAt: Date.now()
    };
    $('#practiceSetup').classList.add('hidden');
    $('#practiceSummary').classList.add('hidden');
    $('#practiceRunner').classList.remove('hidden');
    persistPracticeSession();
    renderPracticeQuestion();
  }

  function renderPracticeQuestion(justAnswered = false) {
    if (!pSession) return;
    const item = pSession.items[pSession.idx];
    const total = pSession.items.length;
    const answered = item.chosenIdx !== null;

    $('#practiceCounter').textContent = `Câu ${pSession.idx + 1} / ${total}`;
    $('#practiceBarFill').style.width = `${Math.round(((pSession.idx + (answered ? 1 : 0)) / total) * 100)}%`;
    $('#practiceRightCount').textContent = `Đúng ${pSession.right}`;
    $('#practiceWrongCount').textContent = `Sai ${pSession.wrong}`;
    $('#practiceStreak').textContent = `Chuỗi ${pSession.streak}`;

    const topic = TOPIC_MAP[item.topic];
    $('#practiceTopicTag').textContent = topic ? topic.short : 'Lý thuyết';
    $('#practiceOrigId').textContent = `Câu #${item.id}`;
    $('#practiceStem').textContent = item.q;
    renderMediaInto($('#practiceMedia'), item.img, `Hình minh họa câu ${item.id}`);

    const bm = $('#practiceBookmarkBtn');
    const flagged = isFlagged(item.id);
    bm.classList.toggle('active', flagged);
    bm.querySelector('span').textContent = flagged ? 'Đã đánh dấu' : 'Đánh dấu';

    $('#practiceOptions').innerHTML = item.options.map((text, idx) => {
      let cls = 'opt-btn', icon = '';
      if (answered) {
        if (idx === item.answerIdx) {
          cls += ' correct' + (justAnswered ? ' anim-correct' : '');
          icon = '<span class="opt-status-icon" aria-hidden="true">✓</span>';
        } else if (idx === item.chosenIdx) {
          cls += ' wrong' + (justAnswered ? ' anim-wrong' : '');
          icon = '<span class="opt-status-icon" aria-hidden="true">✕</span>';
        }
      }
      return `
        <button class="${cls}" data-idx="${idx}" type="button" ${answered ? 'disabled' : ''}>
          <span class="opt-letter">${LETTERS[idx]}</span>
          <span>${escapeHtml(text)}</span>
          ${icon}
        </button>
      `;
    }).join('');

    if (!answered) {
      $$('#practiceOptions .opt-btn').forEach(btn => btn.addEventListener('click', () => choosePracticeOption(Number(btn.dataset.idx))));
    }

    const fb = $('#practiceFeedback');
    if (answered) {
      const ok = item.chosenIdx === item.answerIdx;
      fb.className = `feedback-banner ${ok ? 'ok' : 'wrong'}${justAnswered ? ' anim-in' : ''}`;
      fb.textContent = ok
        ? (pSession.streak >= 3 ? `Chính xác! Chuỗi đúng ${pSession.streak} câu liên tiếp.` : `Chính xác! Đáp án đúng là ý ${LETTERS[item.answerIdx]}.`)
        : `Chưa đúng. Đáp án đúng là ý ${LETTERS[item.answerIdx]}: ${item.options[item.answerIdx]}`;
      if (justAnswered) {
        const card = $('#practiceCard');
        card.classList.remove('card-flash-ok', 'card-flash-wrong');
        replayClass(card, ok ? 'card-flash-ok' : 'card-flash-wrong');
        replayClass(ok ? $('#practiceRightCount') : $('#practiceWrongCount'), 'anim-bump');
        if (ok) {
          replayClass($('#practiceStreak'), 'anim-bump');
          spawnCorrectBurst($(`#practiceOptions .opt-btn[data-idx="${item.answerIdx}"]`));
        }
        playFeedbackSound(ok);
      }
    } else {
      fb.className = 'feedback-banner hidden';
      $('#practiceCard').classList.remove('card-flash-ok', 'card-flash-wrong');
    }

    $('#practicePrevBtn').disabled = pSession.idx === 0;
    $('#practiceNextBtn').textContent = pSession.idx === total - 1 ? 'Xem kết quả →' : 'Câu tiếp theo →';
  }

  function choosePracticeOption(idx) {
    if (!pSession) return;
    const item = pSession.items[pSession.idx];
    if (idx >= item.options.length || item.chosenIdx !== null) return;
    item.chosenIdx = idx;
    const ok = idx === item.answerIdx;
    if (ok) {
      pSession.right += 1; pSession.streak += 1;
      if (pSession.streak > pSession.maxStreak) pSession.maxStreak = pSession.streak;
    } else { pSession.wrong += 1; pSession.streak = 0; }
    recordAttempt(item.id, ok);
    persistPracticeSession();
    renderPracticeQuestion(true);
    scheduleAutoNext(ok);
  }

  function finishPracticeSession() {
    if (!pSession) return;
    cancelAutoNext();
    clearSavedPractice();
    const total = pSession.items.length;
    const pct = total ? Math.round((pSession.right / total) * 100) : 0;
    const elapsed = Math.floor((Date.now() - pSession.startedAt) / 1000);

    $('#practiceRunner').classList.add('hidden');
    $('#practiceSummary').classList.remove('hidden');
    $('#practiceSummaryTitle').textContent = pct >= 84 ? 'Rất tốt! Đủ chuẩn đi thi' : pct >= 60 ? 'Hoàn thành phiên luyện tập' : 'Cần ôn thêm các câu sai';
    $('#practiceSummarySub').textContent = `Bạn đã trả lời đúng ${pSession.right} / ${total} câu hỏi.`;
    $('#pSumScore').textContent = `${pSession.right}/${total}`;
    $('#pSumPct').textContent = `${pct}%`;
    $('#pSumMaxStreak').textContent = pSession.maxStreak;
    $('#pSumTime').textContent = formatTime(elapsed);

    const wrongItems = pSession.items.filter(i => i.chosenIdx !== i.answerIdx);
    $('#pSumRetryWrongBtn').classList.toggle('hidden', wrongItems.length === 0);
    $('#practiceSummaryReview').innerHTML = wrongItems.length === 0
      ? `<div class="empty-state text-ok"><strong>Không có câu sai nào trong phiên này!</strong></div>`
      : wrongItems.map(item => `
        <div class="review-item is-wrong">
          <div class="review-item-head">
            <span class="tag tag-subtle">Câu #${item.id}</span>
            <span class="tag tag-wrong">Cần xem lại</span>
          </div>
          <div class="review-item-q">${escapeHtml(item.q)}</div>
          ${item.img ? `<div class="review-media"><img src="${escapeHtml(item.img)}" alt="Hình câu ${item.id}" data-zoom="${escapeHtml(item.img)}" /></div>` : ''}
          <div class="review-opts">
            ${item.chosenIdx !== null ? `<div class="review-opt r-wrong">Bạn chọn ${LETTERS[item.chosenIdx]}: ${escapeHtml(item.options[item.chosenIdx])}</div>` : ''}
            <div class="review-opt r-correct">Đáp án đúng ${LETTERS[item.answerIdx]}: ${escapeHtml(item.options[item.answerIdx])}</div>
          </div>
        </div>
      `).join('');
    $$('#practiceSummaryReview [data-zoom]').forEach(img => img.addEventListener('click', () => openLightbox(img.dataset.zoom)));
  }

  $('#startPracticeBtn').addEventListener('click', () => startPracticeSession());
  $('#practiceExitBtn').addEventListener('click', () => {
    cancelAutoNext(); persistPracticeSession();
    $('#practiceRunner').classList.add('hidden');
    $('#practiceSummary').classList.add('hidden');
    $('#practiceSetup').classList.remove('hidden');
    updatePracticeMatchInfo(); renderResumeBanners();
    showToast('Đã lưu phiên luyện. Lần sau vào bạn có thể làm tiếp!');
  });
  $('#practiceBookmarkBtn').addEventListener('click', () => {
    if (!pSession) return;
    const now = toggleFlag(pSession.items[pSession.idx].id);
    showToast(now ? 'Đã thêm vào danh sách đánh dấu.' : 'Đã bỏ đánh dấu câu này.');
    renderPracticeQuestion();
  });
  $('#practicePrevBtn').addEventListener('click', () => {
    if (!pSession || pSession.idx === 0) return;
    cancelAutoNext(); pSession.idx -= 1; persistPracticeSession(); renderPracticeQuestion();
  });
  $('#practiceNextBtn').addEventListener('click', () => {
    if (!pSession) return;
    cancelAutoNext();
    if (pSession.idx >= pSession.items.length - 1) finishPracticeSession();
    else { pSession.idx += 1; persistPracticeSession(); renderPracticeQuestion(); }
  });
  $('#pSumRetryWrongBtn').addEventListener('click', () => {
    if (!pSession) return;
    const list = pSession.items.filter(i => i.chosenIdx !== i.answerIdx).map(i => Q_MAP[i.id]).filter(Boolean);
    if (list.length) startPracticeSession(list);
  });
  $('#pSumNewBtn').addEventListener('click', () => {
    $('#practiceSummary').classList.add('hidden');
    $('#practiceSetup').classList.remove('hidden');
    updatePracticeMatchInfo();
  });
  $('#pSumDashBtn').addEventListener('click', () => switchView('dashboard'));

  // ==================== EXAM MODE ====================
  let examAutoNextTimer = null;

  function syncExamAutoNextUI() {
    $('#examAutoNext').checked = Boolean(state.examAutoNext);
    $('#examAutoDelay').value = String(state.examAutoDelay);
    $('#examAutoDelayWrap').classList.toggle('disabled', !state.examAutoNext);
  }
  function cancelExamAutoNext() {
    if (examAutoNextTimer) { clearTimeout(examAutoNextTimer); examAutoNextTimer = null; }
    $('#examAutoBarWrap')?.classList.add('hidden');
    const f = $('#examAutoBarFill');
    if (f) f.style.animation = 'none';
  }
  function scheduleExamAutoNext() {
    cancelExamAutoNext();
    if (!state.examAutoNext || !eSession || eSession.finished || eSession.idx >= eSession.items.length - 1) return;
    const delaySec = Math.max(0.5, Math.min(10, Number(state.examAutoDelay) || 0.8));
    const w = $('#examAutoBarWrap'), f = $('#examAutoBarFill');
    if (w && f) {
      w.classList.remove('hidden');
      f.style.animation = 'none';
      void f.offsetWidth;
      f.style.animation = `autoCountdown ${delaySec}s linear forwards`;
    }
    examAutoNextTimer = setTimeout(() => {
      examAutoNextTimer = null;
      if (!eSession || eSession.finished || activeView !== 'exam' || $('#examRunner').classList.contains('hidden')) return;
      if (eSession.idx < eSession.items.length - 1) {
        eSession.idx += 1; persistExamSession(); renderExamQuestion(); renderExamGrid();
      }
    }, delaySec * 1000);
  }
  $('#examAutoNext').addEventListener('change', () => {
    state.examAutoNext = $('#examAutoNext').checked;
    saveState(); syncExamAutoNextUI();
    if (!state.examAutoNext) cancelExamAutoNext();
  });
  $('#examAutoDelay').addEventListener('input', () => {
    const v = parseFloat($('#examAutoDelay').value);
    if (Number.isFinite(v)) { state.examAutoDelay = Math.max(0.5, Math.min(10, v)); saveState(); }
  });
  $('#examAutoDelay').addEventListener('blur', syncExamAutoNextUI);

  function chooseExamOption(idx) {
    if (!eSession || eSession.finished) return;
    const item = eSession.items[eSession.idx];
    if (idx >= item.options.length) return;
    item.chosenIdx = idx;
    persistExamSession(); renderExamQuestion(); renderExamGrid(); scheduleExamAutoNext();
  }

  function updateExamSetupNote() {
    const scope = $('#examScope').value;
    const maxLen = (scope === 'all' || scope === 'balanced') ? QUESTIONS.length : filterByScope(scope).length;
    const customInput = $('#examCustomCount');
    customInput.max = String(maxLen);
    const c = Math.max(5, Math.min(maxLen, parseInt(customInput.value, 10) || 25));
    $('#examSetupNote').textContent = c === 25
      ? '25 câu · Chuẩn đạt A1 ≥ 21/25 · A ≥ 23/25'
      : `${c} câu · Điểm đạt tham khảo ≥ ${Math.ceil(c * 0.84)}/${c} (84%)`;
  }
  $('#examScope').addEventListener('change', updateExamSetupNote);
  $('#examCustomCount').addEventListener('input', () => { $$('.preset-card').forEach(p => p.classList.remove('active')); updateExamSetupNote(); });
  $('#examCustomMins').addEventListener('input', () => { $$('.preset-card').forEach(p => p.classList.remove('active')); });
  $$('.preset-card').forEach(card => card.addEventListener('click', () => {
    $$('.preset-card').forEach(p => p.classList.remove('active'));
    card.classList.add('active');
    $('#examCustomCount').value = card.dataset.count;
    $('#examCustomMins').value = card.dataset.mins;
    updateExamSetupNote();
  }));

  function buildStandard25Exam(shuffleQ) {
    // Official-inspired distribution for 25-question motorcycle theory exam
    const quota = { ch1: 9, ch2: 1, ch3: 2, ch4: 7, ch5: 6 };
    const picked = [];
    for (const [tid, n] of Object.entries(quota)) {
      const pool = QUESTIONS.filter(q => q.topic === tid);
      const src = shuffleQ ? shuffle(pool) : pool;
      picked.push(...src.slice(0, n));
    }
    return shuffleQ ? shuffle(picked) : picked;
  }

  function buildBalancedPool(count, shuffleQ) {
    if (count === 25) return buildStandard25Exam(shuffleQ);
    const groups = TOPICS.map(t => {
      const arr = QUESTIONS.filter(q => q.topic === t.id);
      return shuffleQ ? shuffle(arr) : arr;
    });
    const out = [];
    let r = 0;
    while (out.length < count) {
      let added = false;
      for (const g of groups) {
        if (r < g.length && out.length < count) { out.push(g[r]); added = true; }
      }
      if (!added) break;
      r += 1;
    }
    return shuffleQ ? shuffle(out) : out;
  }

  function startExamTimer() {
    if (!eSession) return;
    if (eSession.timerId) clearInterval(eSession.timerId);
    eSession.timerId = setInterval(() => {
      eSession.remainSec -= 1;
      updateExamTimer();
      if (eSession.remainSec % 5 === 0) persistExamSession();
      if (eSession.remainSec <= 0) {
        clearInterval(eSession.timerId);
        eSession.timerId = null;
        showToast('Hết giờ làm bài! Hệ thống tự động nộp bài.');
        submitExam();
      }
    }, 1000);
  }

  function startExam() {
    const activePreset = $('.preset-card.active');
    const scope = $('#examScope').value;
    const shuffleQ = $('#examShuffleQ').checked;
    const shuffleOpt = $('#examShuffleOpt').checked;
    const base = (scope === 'all' || scope === 'balanced') ? QUESTIONS : filterByScope(scope);
    const count = Math.max(5, Math.min(base.length, parseInt($('#examCustomCount').value, 10) || 25));
    const mins = Math.max(1, Math.min(240, parseInt($('#examCustomMins').value, 10) || 19));

    const pool = scope === 'balanced'
      ? buildBalancedPool(count, shuffleQ)
      : (shuffleQ ? shuffle(base) : base.slice()).slice(0, count);
    if (pool.length === 0) return showToast('Không đủ câu hỏi trong phạm vi đã chọn.');

    const label = activePreset ? activePreset.dataset.label : `Đề tùy chỉnh (${pool.length} câu)`;
    const totalSec = mins * 60;
    if (eSession?.timerId) clearInterval(eSession.timerId);
    eSession = {
      label,
      items: pool.map(q => prepareItem(q, shuffleOpt)),
      idx: 0, totalSec, remainSec: totalSec, timerId: null, startedAt: Date.now(), reviewFilter: 'all', finished: false
    };
    $('#examSetup').classList.add('hidden');
    $('#examResult').classList.add('hidden');
    $('#examRunner').classList.remove('hidden');
    $('#examLabelDisplay').textContent = label;
    persistExamSession(); startExamTimer(); updateExamTimer(); renderExamQuestion(); renderExamGrid();
  }

  function updateExamTimer() {
    if (!eSession) return;
    const el = $('#examTimer');
    el.textContent = formatTime(eSession.remainSec);
    el.classList.toggle('warning', eSession.remainSec <= 180);
  }

  function renderExamGrid() {
    if (!eSession) return;
    let ans = 0, flg = 0;
    $('#examGrid').innerHTML = eSession.items.map((item, i) => {
      if (item.chosenIdx !== null) ans += 1;
      if (item.flagged) flg += 1;
      let cls = 'q-dot';
      if (i === eSession.idx) cls += ' current';
      else if (item.flagged) cls += ' flagged';
      else if (item.chosenIdx !== null) cls += ' done';
      return `<button class="${cls}" data-idx="${i}" type="button">${i + 1}</button>`;
    }).join('');
    $('#examAnsweredDisplay').textContent = `Đã trả lời ${ans} / ${eSession.items.length}`;
    $('#examFlaggedNote').textContent = `${flg} gắn cờ`;
    $$('#examGrid .q-dot').forEach(btn => btn.addEventListener('click', () => {
      cancelExamAutoNext(); eSession.idx = Number(btn.dataset.idx); persistExamSession(); renderExamQuestion(); renderExamGrid();
    }));
  }

  function renderExamQuestion() {
    if (!eSession) return;
    const item = eSession.items[eSession.idx];
    const total = eSession.items.length;
    $('#examQNumber').textContent = `Câu ${eSession.idx + 1} / ${total}`;
    const topic = TOPIC_MAP[item.topic];
    $('#examTopicTag').textContent = `${topic ? topic.short : 'Lý thuyết'} · Câu #${item.id}`;
    $('#examStem').textContent = item.q;
    renderMediaInto($('#examMedia'), item.img, `Hình minh họa câu ${item.id}`);

    const fb = $('#examFlagBtn');
    fb.classList.toggle('active', item.flagged);
    fb.querySelector('span').textContent = item.flagged ? 'Đã gắn cờ' : 'Xem lại sau';

    $('#examOptions').innerHTML = item.options.map((text, idx) => `
      <button class="opt-btn ${item.chosenIdx === idx ? 'selected' : ''}" data-idx="${idx}" type="button">
        <span class="opt-letter">${LETTERS[idx]}</span>
        <span>${escapeHtml(text)}</span>
      </button>
    `).join('');
    $$('#examOptions .opt-btn').forEach(btn => btn.addEventListener('click', () => chooseExamOption(Number(btn.dataset.idx))));
    $('#examPrevBtn').disabled = eSession.idx === 0;
    $('#examNextBtn').textContent = eSession.idx === total - 1 ? 'Nộp bài' : 'Câu tiếp →';
  }

  function requestSubmitExam() {
    if (!eSession) return;
    const blank = eSession.items.filter(i => i.chosenIdx === null).length;
    const msg = blank > 0 ? `Bạn còn ${blank} câu chưa trả lời. Bạn có chắc muốn nộp bài ngay không?` : 'Bạn đã trả lời toàn bộ câu hỏi. Nộp bài để xem kết quả?';
    showConfirm('Xác nhận nộp bài', msg, 'Nộp bài', submitExam);
  }

  function submitExam() {
    if (!eSession) return;
    cancelExamAutoNext();
    eSession.finished = true;
    clearSavedExam();
    if (eSession.timerId) { clearInterval(eSession.timerId); eSession.timerId = null; }

    const total = eSession.items.length;
    let right = 0, wrong = 0, blank = 0;
    const perTopic = {};
    for (const t of TOPICS) perTopic[t.id] = { name: t.short, ok: 0, total: 0 };

    for (const item of eSession.items) {
      if (perTopic[item.topic]) perTopic[item.topic].total += 1;
      if (item.chosenIdx === null) blank += 1;
      else if (item.chosenIdx === item.answerIdx) {
        right += 1;
        if (perTopic[item.topic]) perTopic[item.topic].ok += 1;
        recordAttempt(item.id, true);
      } else { wrong += 1; recordAttempt(item.id, false); }
    }

    const score10 = total ? (right / total) * 10 : 0;
    const durationSec = Math.max(1, eSession.totalSec - eSession.remainSec);
    let passed = false, passedText = '';
    if (total === 25) {
      if (right >= 23) { passed = true; passedText = 'Đạt A1 & A'; }
      else if (right >= 21) { passed = true; passedText = 'Đạt A1'; }
      else { passed = false; passedText = 'Chưa đạt'; }
    } else {
      const need = Math.ceil(total * 0.84);
      passed = right >= need;
      passedText = passed ? `Đạt (${right}/${total})` : `Chưa đạt`;
    }

    state.examHistory.unshift({
      date: new Date().toISOString(),
      label: eSession.label,
      total, correct: right, wrong, blank,
      score10: Number(score10.toFixed(2)),
      durationSec,
      passed,
      passedText
    });
    state.examHistory = state.examHistory.slice(0, 30);
    saveState();

    $('#examRunner').classList.add('hidden');
    $('#examResult').classList.remove('hidden');
    $('#examScoreMain').textContent = `${right}/${total}`;
    $('#examScoreSub').textContent = passedText;
    const circle = $('.score-circle');
    circle.style.borderColor = passed ? 'var(--ok)' : 'var(--wrong)';
    circle.style.background = passed ? 'var(--ok-soft)' : 'var(--wrong-soft)';
    $('#examScoreMain').style.color = passed ? 'var(--ok)' : 'var(--wrong)';

    $('#examGradeLabel').textContent = passed ? `Kết quả: ${passedText}` : 'Kết quả: Chưa đạt — cố thêm chút nữa!';
    $('#examResultSub').textContent = `${eSession.label} · Hoàn thành trong ${formatTime(durationSec)} · Lưu ý: thi thật không được sai câu điểm liệt.`;
    $('#examRightPill').textContent = `Đúng ${right}`;
    $('#examWrongPill').textContent = `Sai ${wrong}`;
    $('#examBlankPill').textContent = `Bỏ trống ${blank}`;
    $('#examTimeUsedPill').textContent = formatTime(durationSec);

    $('#examTopicBreakdown').innerHTML = Object.values(perTopic).filter(p => p.total > 0).map(p => `
      <div class="bd-item">
        <strong>${escapeHtml(p.name)}</strong>
        <span>Đúng ${p.ok}/${p.total} (${Math.round((p.ok / p.total) * 100)}%)</span>
      </div>
    `).join('');

    $('#examRetryWrongBtn').classList.toggle('hidden', wrong + blank === 0);
    eSession.reviewFilter = 'all';
    $$('#examReviewFilters .chip').forEach(c => c.classList.toggle('active', c.dataset.filter === 'all'));
    renderExamReview();
  }

  function renderExamReview() {
    if (!eSession) return;
    const f = eSession.reviewFilter;
    const filtered = eSession.items.map((item, i) => ({ item, num: i + 1 })).filter(({ item }) => {
      if (f === 'wrong') return item.chosenIdx !== null && item.chosenIdx !== item.answerIdx;
      if (f === 'blank') return item.chosenIdx === null;
      if (f === 'correct') return item.chosenIdx === item.answerIdx;
      if (f === 'flagged') return item.flagged;
      return true;
    });
    if (filtered.length === 0) {
      $('#examReviewList').innerHTML = `<div class="empty-state">Không có câu hỏi nào thuộc bộ lọc này.</div>`;
      return;
    }
    $('#examReviewList').innerHTML = filtered.map(({ item, num }) => {
      const isOk = item.chosenIdx === item.answerIdx;
      const isBlank = item.chosenIdx === null;
      const cls = isBlank ? 'is-blank' : isOk ? 'is-ok' : 'is-wrong';
      const badge = isBlank ? `<span class="tag tag-subtle">Bỏ trống</span>` : isOk ? `<span class="tag tag-ok">Đúng</span>` : `<span class="tag tag-wrong">Sai</span>`;
      return `
        <div class="review-item ${cls}">
          <div class="review-item-head">
            <span><strong>Câu ${num}</strong> · Câu gốc #${item.id}${item.flagged ? ' · Đã gắn cờ' : ''}</span>
            ${badge}
          </div>
          <div class="review-item-q">${escapeHtml(item.q)}</div>
          ${item.img ? `<div class="review-media"><img src="${escapeHtml(item.img)}" alt="Hình câu ${item.id}" data-zoom="${escapeHtml(item.img)}" /></div>` : ''}
          <div class="review-opts">
            ${item.options.map((text, idx) => {
              let oCls = 'review-opt';
              if (idx === item.answerIdx) oCls += ' r-correct';
              else if (idx === item.chosenIdx && !isOk) oCls += ' r-wrong';
              return `<div class="${oCls}">${LETTERS[idx]}. ${escapeHtml(text)}</div>`;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');
    $$('#examReviewList [data-zoom]').forEach(img => img.addEventListener('click', () => openLightbox(img.dataset.zoom)));
  }

  $('#startExamBtn').addEventListener('click', startExam);
  $('#examSaveExitBtn').addEventListener('click', () => {
    if (!eSession) return;
    cancelExamAutoNext(); persistExamSession();
    if (eSession.timerId) { clearInterval(eSession.timerId); eSession.timerId = null; }
    $('#examRunner').classList.add('hidden');
    $('#examSetup').classList.remove('hidden');
    renderResumeBanners();
    showToast('Đã tạm dừng & lưu bài thi. Lần sau vào bạn có thể thi tiếp!');
  });
  $('#examSubmitBtn').addEventListener('click', requestSubmitExam);
  $('#examPrevBtn').addEventListener('click', () => {
    if (!eSession || eSession.idx === 0) return;
    cancelExamAutoNext(); eSession.idx -= 1; persistExamSession(); renderExamQuestion(); renderExamGrid();
  });
  $('#examNextBtn').addEventListener('click', () => {
    if (!eSession) return;
    cancelExamAutoNext();
    if (eSession.idx >= eSession.items.length - 1) requestSubmitExam();
    else { eSession.idx += 1; persistExamSession(); renderExamQuestion(); renderExamGrid(); }
  });
  $('#examClearChoiceBtn').addEventListener('click', () => {
    if (!eSession) return;
    cancelExamAutoNext(); eSession.items[eSession.idx].chosenIdx = null; persistExamSession(); renderExamQuestion(); renderExamGrid();
  });
  $('#examFlagBtn').addEventListener('click', () => {
    if (!eSession) return;
    eSession.items[eSession.idx].flagged = !eSession.items[eSession.idx].flagged;
    persistExamSession(); renderExamQuestion(); renderExamGrid();
  });
  $$('#examReviewFilters .chip').forEach(chip => chip.addEventListener('click', () => {
    if (!eSession) return;
    eSession.reviewFilter = chip.dataset.filter;
    $$('#examReviewFilters .chip').forEach(c => c.classList.toggle('active', c === chip));
    renderExamReview();
  }));
  $('#examRetryWrongBtn').addEventListener('click', () => {
    if (!eSession) return;
    const list = eSession.items.filter(i => i.chosenIdx !== i.answerIdx).map(i => Q_MAP[i.id]).filter(Boolean);
    if (list.length) { switchView('practice'); startPracticeSession(list); }
  });
  $('#examNewBtn').addEventListener('click', () => {
    $('#examResult').classList.add('hidden');
    $('#examSetup').classList.remove('hidden');
  });

  // ==================== FLASHCARDS ====================
  let flashDeck = [], flashIdx = 0;
  function loadFlashDeck() {
    flashDeck = filterByScope($('#flashTopic').value);
    flashIdx = 0;
    renderFlashcard();
  }
  function ensureFlashcardsReady() {
    if (flashDeck.length === 0) loadFlashDeck();
    else renderFlashcard();
  }
  function renderFlashcard() {
    $('#flashcard').classList.remove('flipped');
    if (flashDeck.length === 0) {
      $('#flashCounter').textContent = '0 / 0';
      $('#flashTopicTag').textContent = 'Trống';
      $('#flashOrigId').textContent = '';
      $('#flashQuestion').textContent = 'Không có thẻ nhớ nào trong bộ lọc này.';
      renderMediaInto($('#flashMedia'), null);
      $('#flashAnswer').textContent = '';
      $('#flashAllOptions').innerHTML = '';
      return;
    }
    if (flashIdx >= flashDeck.length) flashIdx = 0;
    if (flashIdx < 0) flashIdx = flashDeck.length - 1;
    const q = flashDeck[flashIdx];
    const topic = TOPIC_MAP[q.topic];
    const s = state.stats[q.id];
    const boxText = !s || s.box === 0 ? 'Mới' : s.box === 1 ? 'Chưa nhớ' : s.box === 2 ? 'Nhớ mang máng' : 'Đã thuộc';

    $('#flashCounter').textContent = `${flashIdx + 1} / ${flashDeck.length}`;
    $('#flashTopicTag').textContent = topic ? topic.short : 'Lý thuyết';
    $('#flashOrigId').textContent = `Câu #${q.id}`;
    $('#flashQuestion').textContent = q.q;
    renderMediaInto($('#flashMedia'), q.img, `Hình minh họa câu ${q.id}`);
    $('#flashBoxLabel').textContent = boxText;
    $('#flashAnswer').textContent = `${LETTERS[q.answer]}. ${q.options[q.answer]}`;
    $('#flashAllOptions').innerHTML = q.options.map((opt, idx) =>
      `<div class="${idx === q.answer ? 'is-ans' : ''}">${LETTERS[idx]}. ${escapeHtml(opt)}</div>`
    ).join('');
  }
  function flipFlashcard() { if (flashDeck.length) $('#flashcard').classList.toggle('flipped'); }
  function rateFlashcard(rate) {
    if (!flashDeck.length) return;
    const q = flashDeck[flashIdx];
    const s = getQStat(q.id);
    if (rate === 'again') { s.box = 1; s.lastResult = 'wrong'; showToast('Đã đưa vào nhóm cần ôn lại.'); }
    else if (rate === 'hard') { s.box = 2; showToast('Đã đánh dấu nhớ mang máng.'); }
    else { s.box = 3; s.lastResult = 'ok'; showToast('Đã đánh dấu thuộc bài!'); }
    saveState(); flashIdx += 1; renderFlashcard();
  }
  $('#flashTopic').addEventListener('change', loadFlashDeck);
  $('#flashShuffleBtn').addEventListener('click', () => { flashDeck = shuffle(flashDeck); flashIdx = 0; renderFlashcard(); showToast('Đã trộn ngẫu nhiên bộ thẻ.'); });
  $('#flashcard').addEventListener('click', flipFlashcard);
  $('#flashPrevBtn').addEventListener('click', () => { flashIdx -= 1; renderFlashcard(); });
  $('#flashNextBtn').addEventListener('click', () => { flashIdx += 1; renderFlashcard(); });
  $$('.rate-btn').forEach(btn => btn.addEventListener('click', () => rateFlashcard(btn.dataset.rate)));

  // ==================== QUESTION BANK ====================
  function getFilteredBank() {
    const query = stripVN($('#bankSearch').value.trim());
    const topic = $('#bankTopicFilter').value;
    const status = $('#bankStatusFilter').value;
    return QUESTIONS.filter(q => {
      if (topic !== 'all' && q.topic !== topic) return false;
      if (status === 'with-img' && !q.img) return false;
      if (status === 'wrong' && !isWrongCurrently(q.id)) return false;
      if (status === 'flagged' && !isFlagged(q.id)) return false;
      if (status === 'mastered' && !isMastered(q.id)) return false;
      if (status === 'unseen' && isSeen(q.id)) return false;
      if (query) {
        const hay = stripVN(`cau ${q.id} ` + q.q + ' ' + q.options.join(' '));
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function renderBank() {
    const list = getFilteredBank();
    const showAns = $('#bankShowAnswers').checked;
    $('#bankMetaLine').textContent = `Hiển thị ${list.length} / ${QUESTIONS.length} câu`;
    if (list.length === 0) {
      $('#bankList').innerHTML = `<div class="panel empty-state">Không tìm thấy câu hỏi nào khớp với từ khóa và bộ lọc hiện tại.</div>`;
      return;
    }
    $('#bankList').innerHTML = list.map(q => {
      const topic = TOPIC_MAP[q.topic];
      const flagged = isFlagged(q.id);
      const wrong = isWrongCurrently(q.id);
      const mastered = isMastered(q.id);
      return `
        <article class="bank-card">
          <div class="bank-card-head">
            <div class="q-tags">
              <span class="tag tag-subtle">Câu ${q.id}</span>
              <span class="tag">${topic ? escapeHtml(topic.short) : ''}</span>
              ${q.img ? `<span class="tag tag-subtle">Có hình</span>` : ''}
              ${wrong ? `<span class="tag tag-wrong">Từng sai</span>` : ''}
              ${mastered && !wrong ? `<span class="tag tag-ok">Đã nắm</span>` : ''}
            </div>
            <button class="bookmark-btn ${flagged ? 'active' : ''}" data-bm-id="${q.id}" type="button">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
              </svg>
              <span>${flagged ? 'Đã đánh dấu' : 'Đánh dấu'}</span>
            </button>
          </div>
          <div class="bank-card-q">${escapeHtml(q.q)}</div>
          ${q.img ? `<div class="bank-media"><img src="${escapeHtml(q.img)}" alt="Hình minh họa câu ${q.id}" loading="lazy" data-zoom="${escapeHtml(q.img)}" /></div>` : ''}
          <div class="bank-opts">
            ${q.options.map((opt, idx) => `
              <div class="bank-opt ${showAns && idx === q.answer ? 'show-ans' : ''}">
                <strong>${LETTERS[idx]}.</strong> ${escapeHtml(opt)}
              </div>
            `).join('')}
          </div>
        </article>
      `;
    }).join('');

    $$('[data-bm-id]').forEach(btn => btn.addEventListener('click', () => { toggleFlag(Number(btn.dataset.bmId)); renderBank(); }));
    $$('#bankList [data-zoom]').forEach(img => img.addEventListener('click', () => openLightbox(img.dataset.zoom)));
  }

  $('#bankSearch').addEventListener('input', renderBank);
  $('#bankTopicFilter').addEventListener('change', renderBank);
  $('#bankStatusFilter').addEventListener('change', renderBank);
  $('#bankShowAnswers').addEventListener('change', renderBank);
  $('#bankPracticeFilteredBtn').addEventListener('click', () => {
    const list = getFilteredBank();
    if (!list.length) return showToast('Không có câu hỏi nào để luyện tập.');
    const shouldShuffle = $('#practiceShuffleQ').checked;
    switchView('practice');
    startPracticeSession(shouldShuffle ? shuffle(list) : list);
  });

  // ==================== KEYBOARD SHORTCUTS ====================
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!$('#imgLightbox').classList.contains('hidden')) return closeLightbox();
      if (!$('#confirmModal').classList.contains('hidden')) return closeConfirm();
    }
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const key = e.key.toLowerCase();
    const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };

    if (activeView === 'practice' && !$('#practiceRunner').classList.contains('hidden') && pSession) {
      if (key in idxMap) choosePracticeOption(idxMap[key]);
      else if (key === 'enter' || e.key === 'ArrowRight') {
        if (pSession.items[pSession.idx].chosenIdx !== null || e.key === 'ArrowRight') $('#practiceNextBtn').click();
      } else if (e.key === 'ArrowLeft') $('#practicePrevBtn').click();
      else if (key === 'f') $('#practiceBookmarkBtn').click();
      return;
    }

    if (activeView === 'exam' && !$('#examRunner').classList.contains('hidden') && eSession) {
      if (key in idxMap) chooseExamOption(idxMap[key]);
      else if (e.key === 'ArrowRight' && eSession.idx < eSession.items.length - 1) {
        cancelExamAutoNext(); eSession.idx += 1; persistExamSession(); renderExamQuestion(); renderExamGrid();
      } else if (e.key === 'ArrowLeft' && eSession.idx > 0) {
        cancelExamAutoNext(); eSession.idx -= 1; persistExamSession(); renderExamQuestion(); renderExamGrid();
      } else if (key === 'f') $('#examFlagBtn').click();
      return;
    }

    if (activeView === 'flashcards') {
      if (e.code === 'Space') { e.preventDefault(); flipFlashcard(); }
      else if (e.key === 'ArrowRight') $('#flashNextBtn').click();
      else if (e.key === 'ArrowLeft') $('#flashPrevBtn').click();
      else if (key === '1') rateFlashcard('again');
      else if (key === '2') rateFlashcard('hard');
      else if (key === '3') rateFlashcard('good');
    }
  });

  // ==================== AUTO-SAVE ON LEAVE ====================
  window.addEventListener('beforeunload', () => {
    if (pSession && !$('#practiceRunner').classList.contains('hidden')) persistPracticeSession();
    if (eSession && !eSession.finished && !$('#examRunner').classList.contains('hidden')) persistExamSession();
  });

  // ==================== INIT ====================
  syncAutoNextUI();
  syncExamAutoNextUI();
  renderDashboard();
  renderResumeBanners();
  updatePracticeMatchInfo();
  updateExamSetupNote();
})();
