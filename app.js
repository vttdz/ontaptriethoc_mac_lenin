(() => {
  'use strict';

  const STORAGE_KEY = 'triet_hoc_review_state_v1';
  const LETTERS = ['A', 'B', 'C', 'D'];
  const QUESTIONS = Array.isArray(window.QUESTION_BANK) ? window.QUESTION_BANK : [];
  const TOPICS = Array.isArray(window.TOPICS) ? window.TOPICS : [];
  const SETS = Array.isArray(window.QUESTION_SETS) ? window.QUESTION_SETS : [];
  const TOPIC_MAP = Object.fromEntries(TOPICS.map(t => [t.id, t]));
  const SET_MAP = Object.fromEntries(SETS.map(s => [s.id, s]));
  const Q_MAP = Object.fromEntries(QUESTIONS.map(q => [q.id, q]));

  function formatSourceLabel(q) {
    const s = SET_MAP[q.source];
    const num = q.origNum ?? q.id;
    return s ? `${s.short} · #${num}` : `Câu #${num}`;
  }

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
      activeSet: 'set150',
      // stats[id] = { correct: number, wrong: number, lastResult: 'ok'|'wrong'|null, box: 0|1|2|3 }
      stats: {},
      flagged: [],
      examHistory: [], // [{ setId, date, label, total, correct, wrong, blank, score10, durationSec }]
      savedPractice: { set150: null, set300: null },
      savedExam: { set150: null, set300: null }
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        sound: parsed.sound !== false,
        autoNext: Boolean(parsed.autoNext),
        autoDelayRight: Number.isFinite(Number(parsed.autoDelayRight))
          ? Math.max(0.3, Math.min(10, Number(parsed.autoDelayRight)))
          : (Number.isFinite(Number(parsed.autoDelay)) ? Math.max(0.3, Math.min(10, Number(parsed.autoDelay))) : 1),
        autoDelayWrong: Number.isFinite(Number(parsed.autoDelayWrong))
          ? Math.max(0.3, Math.min(10, Number(parsed.autoDelayWrong)))
          : 3,
        examAutoNext: Boolean(parsed.examAutoNext),
        examAutoDelay: Number.isFinite(Number(parsed.examAutoDelay))
          ? Math.max(0.5, Math.min(10, Number(parsed.examAutoDelay)))
          : 0.8,
        activeSet: parsed.activeSet === 'set300' ? 'set300' : 'set150',
        stats: parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {},
        flagged: Array.isArray(parsed.flagged) ? parsed.flagged : [],
        examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory : [],
        savedPractice: parsed.savedPractice && typeof parsed.savedPractice === 'object'
          ? { set150: parsed.savedPractice.set150 || null, set300: parsed.savedPractice.set300 || null }
          : { set150: null, set300: null },
        savedExam: parsed.savedExam && typeof parsed.savedExam === 'object'
          ? { set150: parsed.savedExam.set150 || null, set300: parsed.savedExam.set300 || null }
          : { set150: null, set300: null }
      };
    } catch {
      return defaultState();
    }
  }

  function activeQuestions() {
    return QUESTIONS.filter(q => q.source === state.activeSet);
  }

  function activeSetInfo() {
    return SET_MAP[state.activeSet] || { id: state.activeSet, short: 'Bộ câu hỏi', name: 'Bộ câu hỏi' };
  }

  function activeHistory() {
    return state.examHistory.filter(h => (h.setId || 'set150') === state.activeSet || h.setId === 'both');
  }

  let state = loadState();
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors silently
    }
  }

  function getQStat(id) {
    if (!state.stats[id]) {
      state.stats[id] = { correct: 0, wrong: 0, lastResult: null, box: 0 };
    }
    return state.stats[id];
  }

  function isFlagged(id) {
    return state.flagged.includes(id);
  }

  function toggleFlag(id) {
    const idx = state.flagged.indexOf(id);
    let nowFlagged;
    if (idx === -1) {
      state.flagged.push(id);
      nowFlagged = true;
    } else {
      state.flagged.splice(idx, 1);
      nowFlagged = false;
    }
    saveState();
    return nowFlagged;
  }

  function isMastered(id) {
    const s = state.stats[id];
    if (!s) return false;
    return s.box >= 3 || (s.lastResult === 'ok' && s.correct >= 1 && s.correct >= s.wrong);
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
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function formatDate(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
        ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function prepareItem(q, shuffleOpt) {
    const pairs = q.options.map((text, idx) => ({ text, isAns: idx === q.answer }));
    const ordered = shuffleOpt ? shuffle(pairs) : pairs;
    return {
      id: q.id,
      origNum: q.origNum ?? q.id,
      source: q.source || 'set150',
      topic: q.topic,
      q: q.q,
      options: ordered.map(p => p.text),
      answerIdx: ordered.findIndex(p => p.isAns),
      chosenIdx: null,
      flagged: false
    };
  }

  function filterByScope(scope) {
    const base = activeQuestions();
    if (scope === 'all') return base.slice();
    if (scope === 'wrong') return base.filter(q => isWrongCurrently(q.id));
    if (scope === 'flagged') return base.filter(q => isFlagged(q.id));
    if (scope === 'unseen') return base.filter(q => !isSeen(q.id));
    if (scope === 'weak') return base.filter(q => {
      const s = state.stats[q.id];
      return !s || s.box < 3 || s.lastResult === 'wrong';
    });
    return base.filter(q => q.topic === scope);
  }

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
    if (state.theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }
  applyTheme();
  $('#themeToggle').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    saveState();
  });

  function applySoundUI() {
    const btn = $('#soundToggle');
    if (btn) btn.classList.toggle('muted', !state.sound);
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
        // Gentle rising two-note chime
        const notes = [523.25, 659.25];
        notes.forEach((freq, i) => {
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
        // Soft low two-tone miss sound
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
    } catch {
      // Ignore audio errors on restricted devices
    }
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
    const count = 14;
    for (let i = 0; i < count; i++) {
      const dot = document.createElement('span');
      dot.className = 'burst-dot';
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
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

  // ==================== POMODORO TIMER ====================
  let pomoRunning = false;
  let pomoSeconds = 25 * 60;
  let pomoInterval = null;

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

  // ==================== SET SWITCHER (150 vs 300) ====================
  function updateSetTabs() {
    $$('.set-tab').forEach(tab => {
      const isActive = tab.dataset.set === state.activeSet;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', String(isActive));
    });
    const list = activeQuestions();
    const info = activeSetInfo();
    const customInput = $('#examCustomCount');
    if (customInput) {
      customInput.max = String(list.length);
      if (parseInt(customInput.value, 10) > list.length) {
        customInput.value = String(list.length);
      }
    }
    const q150 = QUESTIONS.filter(q => q.source === 'set150');
    const q300 = QUESTIONS.filter(q => q.source === 'set300');
    const m150 = q150.filter(q => isMastered(q.id)).length;
    const m300 = q300.filter(q => isMastered(q.id)).length;
    $('#setTabMeta150').textContent = m150 > 0 ? `${m150}/${q150.length} vững` : `${q150.length} câu`;
    $('#setTabMeta300').textContent = m300 > 0 ? `${m300}/${q300.length} vững` : `${q300.length} câu`;

    $('#heroTitle').textContent = `${info.name} — Triết học Mác - Lênin`;
    $('#heroSub').textContent = state.activeSet === 'set150'
      ? 'Phần 1 gồm 150 câu trích từ đề thi. Chọn tab bên cạnh bất kỳ lúc nào để chuyển sang Phần 2 (Bộ 300 câu chuẩn).'
      : 'Phần 2 gồm 299 câu hợp lệ từ Bộ 300 câu chuẩn (bỏ qua Câu 298 do thiếu đáp án D trong file gốc). Tiến độ theo dõi riêng biệt với Bộ 150 câu.';
    $('#bankTitle').textContent = `Ngân hàng ${info.short}`;
    $('#bankSub').textContent = `Tìm kiếm trong ${list.length} câu hỏi của ${info.name} (không phân biệt dấu tiếng Việt).`;
  }

  function persistPracticeSession() {
    if (!pSession) return;
    const elapsedSec = Math.floor((Date.now() - pSession.startedAt) / 1000);
    state.savedPractice[state.activeSet] = {
      items: pSession.items,
      idx: pSession.idx,
      right: pSession.right,
      wrong: pSession.wrong,
      streak: pSession.streak,
      maxStreak: pSession.maxStreak,
      elapsedSec,
      savedAt: new Date().toISOString()
    };
    saveState();
  }

  function clearSavedPractice(setId = state.activeSet) {
    state.savedPractice[setId] = null;
    saveState();
  }

  function persistExamSession() {
    if (!eSession || eSession.finished) return;
    state.savedExam[state.activeSet] = {
      label: eSession.label,
      items: eSession.items,
      idx: eSession.idx,
      setId: eSession.setId || state.activeSet,
      totalSec: eSession.totalSec,
      remainSec: eSession.remainSec,
      savedAt: new Date().toISOString()
    };
    saveState();
  }

  function clearSavedExam(setId = state.activeSet) {
    state.savedExam[setId] = null;
    saveState();
  }

  function resumePracticeSession() {
    const saved = state.savedPractice[state.activeSet];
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
    const saved = state.savedExam[state.activeSet];
    if (!saved || !Array.isArray(saved.items) || saved.items.length === 0) return;
    if (eSession?.timerId) clearInterval(eSession.timerId);
    eSession = {
      label: saved.label || 'Bài thi thử',
      setId: saved.setId || state.activeSet,
      items: saved.items,
      idx: Math.max(0, Math.min(saved.items.length - 1, saved.idx || 0)),
      totalSec: saved.totalSec || 900,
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
    const sp = state.savedPractice[state.activeSet];
    const se = state.savedExam[state.activeSet];
    const spAnswered = sp ? sp.items.filter(i => i.chosenIdx !== null).length : 0;
    const seAnswered = se ? se.items.filter(i => i.chosenIdx !== null).length : 0;

    // Dashboard area
    const dashArea = $('#resumeArea');
    const cards = [];
    if (sp && Array.isArray(sp.items) && sp.items.length > 0) {
      cards.push(`
        <div class="resume-card">
          <div class="resume-info">
            <strong>Phiên luyện tập đang dở (${activeSetInfo().short})</strong>
            <span>Đã trả lời ${spAnswered}/${sp.items.length} câu · Đang ở câu ${(sp.idx || 0) + 1}</span>
          </div>
          <div class="resume-actions">
            <button class="btn btn-primary btn-sm" id="dashResumePracticeBtn" type="button">Tiếp tục làm</button>
            <button class="btn btn-ghost btn-sm" id="dashDiscardPracticeBtn" type="button">Xóa</button>
          </div>
        </div>
      `);
    }
    if (se && Array.isArray(se.items) && se.items.length > 0) {
      cards.push(`
        <div class="resume-card">
          <div class="resume-info">
            <strong>Bài thi thử đang dở: ${escapeHtml(se.label)}</strong>
            <span>Đã chọn ${seAnswered}/${se.items.length} câu · Còn lại ${formatTime(se.remainSec)}</span>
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
    $('#dashDiscardPracticeBtn')?.addEventListener('click', () => {
      clearSavedPractice();
      renderResumeBanners();
      showToast('Đã xóa phiên luyện đang dở.');
    });
    $('#dashResumeExamBtn')?.addEventListener('click', resumeExamSession);
    $('#dashDiscardExamBtn')?.addEventListener('click', () => {
      clearSavedExam();
      renderResumeBanners();
      showToast('Đã xóa bài thi đang dở.');
    });

    // Practice setup inline banner
    const pBox = $('#practiceResumeBox');
    if (sp && Array.isArray(sp.items) && sp.items.length > 0) {
      pBox.classList.remove('hidden');
      pBox.innerHTML = `
        <div class="resume-info">
          <strong>Bạn có phiên luyện đang lưu</strong>
          <span>Đã làm ${spAnswered}/${sp.items.length} câu · Đang ở câu ${(sp.idx || 0) + 1} · Đúng ${sp.right || 0}</span>
        </div>
        <div class="resume-actions">
          <button class="btn btn-primary btn-sm" id="pBoxResumeBtn" type="button">Tiếp tục làm</button>
          <button class="btn btn-ghost btn-sm" id="pBoxDiscardBtn" type="button">Bỏ phiên</button>
        </div>
      `;
      $('#pBoxResumeBtn').addEventListener('click', resumePracticeSession);
      $('#pBoxDiscardBtn').addEventListener('click', () => {
        clearSavedPractice();
        renderResumeBanners();
        showToast('Đã bỏ phiên luyện đã lưu.');
      });
    } else {
      pBox.classList.add('hidden');
      pBox.innerHTML = '';
    }

    // Exam setup inline banner
    const eBox = $('#examResumeBox');
    if (se && Array.isArray(se.items) && se.items.length > 0) {
      eBox.classList.remove('hidden');
      eBox.innerHTML = `
        <div class="resume-info">
          <strong>Bạn có bài thi đang lưu: ${escapeHtml(se.label)}</strong>
          <span>Đã chọn ${seAnswered}/${se.items.length} câu · Còn lại ${formatTime(se.remainSec)}</span>
        </div>
        <div class="resume-actions">
          <button class="btn btn-primary btn-sm" id="eBoxResumeBtn" type="button">Tiếp tục thi</button>
          <button class="btn btn-ghost btn-sm" id="eBoxDiscardBtn" type="button">Bỏ bài dở</button>
        </div>
      `;
      $('#eBoxResumeBtn').addEventListener('click', resumeExamSession);
      $('#eBoxDiscardBtn').addEventListener('click', () => {
        clearSavedExam();
        renderResumeBanners();
        showToast('Đã xóa bài thi đang dở.');
      });
    } else {
      eBox.classList.add('hidden');
      eBox.innerHTML = '';
    }
  }

  function applySetSwitch(targetSet) {
    if (targetSet === state.activeSet) return;
    cancelAutoNext();
    cancelExamAutoNext();
    // Save any active in-progress session before switching
    if (pSession && !$('#practiceRunner').classList.contains('hidden')) {
      persistPracticeSession();
    }
    if (eSession && !eSession.finished && !$('#examRunner').classList.contains('hidden')) {
      persistExamSession();
    }
    if (eSession?.timerId) {
      clearInterval(eSession.timerId);
      eSession.timerId = null;
    }
    eSession = null;
    pSession = null;
    $('#practiceRunner').classList.add('hidden');
    $('#practiceSummary').classList.add('hidden');
    $('#practiceSetup').classList.remove('hidden');
    $('#examRunner').classList.add('hidden');
    $('#examResult').classList.add('hidden');
    $('#examSetup').classList.remove('hidden');

    state.activeSet = targetSet;
    saveState();
    flashDeck = [];
    flashIdx = 0;

    updateSetTabs();
    renderDashboard();
    renderResumeBanners();
    updatePracticeMatchInfo();
    updateExamSetupNote();
    if (activeView === 'flashcards') loadFlashDeck();
    if (activeView === 'bank') renderBank();
    showToast(`Đã chuyển sang ${activeSetInfo().name}.`);
  }

  $$('.set-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      applySetSwitch(tab.dataset.set);
    });
  });

  // ==================== NAVIGATION ====================
  let activeView = 'dashboard';
  function switchView(name) {
    if (name !== 'practice') cancelAutoNext();
    if (name !== 'exam') cancelExamAutoNext();
    activeView = name;
    $$('.view').forEach(v => v.classList.toggle('active', v.id === `view-${name}`));
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    if (name === 'dashboard') {
      renderDashboard();
      renderResumeBanners();
    }
    if (name === 'practice') {
      updatePracticeMatchInfo();
      renderResumeBanners();
    }
    if (name === 'exam') {
      renderResumeBanners();
    }
    if (name === 'flashcards') ensureFlashcardsReady();
    if (name === 'bank') renderBank();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $$('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  $('#brandHomeBtn').addEventListener('click', () => switchView('dashboard'));

  // ==================== DASHBOARD ====================
  function renderDashboard() {
    updateSetTabs();
    const list = activeQuestions();
    const total = list.length || 1;
    let seen = 0, mastered = 0, wrong = 0, flaggedCount = 0, sumOk = 0, sumWrong = 0, dueFlash = 0;

    for (const q of list) {
      const s = state.stats[q.id];
      if (isSeen(q.id)) seen += 1;
      if (isMastered(q.id)) mastered += 1;
      if (isWrongCurrently(q.id)) wrong += 1;
      if (isFlagged(q.id)) flaggedCount += 1;
      if (s) {
        sumOk += s.correct || 0;
        sumWrong += s.wrong || 0;
      }
      if (!s || s.box < 3 || s.lastResult === 'wrong') dueFlash += 1;
    }

    const masteryPct = Math.round((mastered / total) * 100);
    const accuracy = (sumOk + sumWrong) > 0 ? Math.round((sumOk / (sumOk + sumWrong)) * 100) : 0;
    const circumference = 2 * Math.PI * 50; // 314.16
    const offset = circumference * (1 - masteryPct / 100);

    $('#masteryRingCircle').style.strokeDashoffset = String(offset);
    $('#masteryPct').textContent = `${masteryPct}%`;
    $('#statSeen').textContent = `${seen} / ${list.length}`;
    $('#statAccuracy').textContent = `${accuracy}%`;
    $('#statWrong').textContent = `${wrong} câu`;
    $('#statFlagged').textContent = `${flaggedCount} câu`;

    $('#dashWrongCount').textContent = wrong;
    $('#dashFlagCount').textContent = flaggedCount;
    $('#dashUnseenCount').textContent = list.length - seen;
    $('#dashFlashDue').textContent = dueFlash;

    // Topic cards
    const topicsHtml = TOPICS.map(t => {
      const tList = list.filter(q => q.topic === t.id);
      const tMastered = tList.filter(q => isMastered(q.id)).length;
      const pct = tList.length ? Math.round((tMastered / tList.length) * 100) : 0;
      return `
        <article class="topic-card">
          <div class="topic-card-head">
            <div>
              <h3>${escapeHtml(t.name)}</h3>
              <p>${escapeHtml(t.desc)}</p>
            </div>
            <span class="topic-count">${tList.length} câu</span>
          </div>
          <div class="topic-progress">
            <div class="topic-progress-meta">
              <span>Đã nắm vững ${tMastered}/${tList.length}</span>
              <strong>${pct}%</strong>
            </div>
            <div class="bar-track"><div class="bar-fill ${pct >= 80 ? 'ok' : ''}" style="width:${pct}%"></div></div>
          </div>
          <div class="topic-card-actions">
            <button class="btn btn-primary btn-sm" data-action="practice-topic" data-topic="${t.id}" type="button">Luyện chủ đề</button>
            <button class="btn btn-secondary btn-sm" data-action="flash-topic" data-topic="${t.id}" type="button">Thẻ nhớ</button>
          </div>
        </article>
      `;
    }).join('');
    $('#dashboardTopics').innerHTML = topicsHtml;

    $$('[data-action="practice-topic"]').forEach(btn => {
      btn.addEventListener('click', () => {
        $('#practiceScope').value = btn.dataset.topic;
        $('#practiceCount').value = '999';
        startPracticeSession();
        switchView('practice');
      });
    });
    $$('[data-action="flash-topic"]').forEach(btn => {
      btn.addEventListener('click', () => {
        $('#flashTopic').value = btn.dataset.topic;
        loadFlashDeck();
        switchView('flashcards');
      });
    });

    // Exam history (scoped to active set)
    const histPanel = $('#examHistoryPanel');
    const hist = activeHistory();
    if (hist.length === 0) {
      histPanel.innerHTML = `<div class="empty-state">Chưa có bài thi thử nào trong <strong>${escapeHtml(activeSetInfo().short)}</strong>. Hãy chọn mục <strong>Thi thử</strong> để làm đề đầu tiên.</div>`;
    } else {
      const rows = hist.slice(0, 10).map(h => `
        <tr>
          <td><strong>${escapeHtml(h.label)}</strong></td>
          <td>${escapeHtml(formatDate(h.date))}</td>
          <td>${h.correct} / ${h.total}</td>
          <td>${formatTime(h.durationSec)}</td>
          <td><strong class="${h.score10 >= 8 ? 'text-ok' : h.score10 < 5 ? 'text-wrong' : ''}">${Number(h.score10).toFixed(2)}</strong></td>
        </tr>
      `).join('');
      histPanel.innerHTML = `
        <div style="overflow-x:auto">
          <table class="history-table">
            <thead>
              <tr>
                <th>Đề thi</th>
                <th>Thời điểm</th>
                <th>Số câu đúng</th>
                <th>Thời gian làm</th>
                <th>Điểm hệ 10</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }
  }

  $('#quickPracticeBtn').addEventListener('click', () => switchView('practice'));
  $('#quickExamBtn').addEventListener('click', () => switchView('exam'));

  $('#dashRetryWrongBtn').addEventListener('click', () => {
    const list = filterByScope('wrong');
    if (list.length === 0) return showToast('Hiện chưa có câu nào trả lời sai. Tuyệt vời!');
    $('#practiceScope').value = 'wrong';
    $('#practiceCount').value = '999';
    switchView('practice');
    startPracticeSession();
  });

  $('#dashFlaggedBtn').addEventListener('click', () => {
    const list = filterByScope('flagged');
    if (list.length === 0) return showToast('Bạn chưa đánh dấu câu hỏi nào trong bộ này.');
    $('#practiceScope').value = 'flagged';
    $('#practiceCount').value = '999';
    switchView('practice');
    startPracticeSession();
  });

  $('#dashUnseenBtn').addEventListener('click', () => {
    const list = filterByScope('unseen');
    if (list.length === 0) return showToast(`Bạn đã làm qua toàn bộ ${activeQuestions().length} câu hỏi trong bộ này!`);
    $('#practiceScope').value = 'unseen';
    $('#practiceCount').value = '20';
    switchView('practice');
    startPracticeSession();
  });

  $('#dashFlashBtn').addEventListener('click', () => {
    $('#flashTopic').value = 'weak';
    loadFlashDeck();
    switchView('flashcards');
  });

  // Export / Import / Reset
  $('#exportProgressBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tien-do-triet-hoc-${new Date().toISOString().slice(0, 10)}.json`;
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
        const imported = JSON.parse(String(reader.result));
        if (!imported || typeof imported !== 'object') throw new Error('bad');
        state = {
          theme: imported.theme === 'dark' ? 'dark' : 'light',
          sound: imported.sound !== false,
          activeSet: imported.activeSet === 'set300' ? 'set300' : 'set150',
          stats: imported.stats && typeof imported.stats === 'object' ? imported.stats : {},
          flagged: Array.isArray(imported.flagged) ? imported.flagged : [],
          examHistory: Array.isArray(imported.examHistory) ? imported.examHistory : [],
          savedPractice: imported.savedPractice && typeof imported.savedPractice === 'object'
            ? { set150: imported.savedPractice.set150 || null, set300: imported.savedPractice.set300 || null }
            : { set150: null, set300: null },
          savedExam: imported.savedExam && typeof imported.savedExam === 'object'
            ? { set150: imported.savedExam.set150 || null, set300: imported.savedExam.set300 || null }
            : { set150: null, set300: null }
        };
        saveState();
        applyTheme();
        applySoundUI();
        renderDashboard();
        renderResumeBanners();
        showToast('Đã khôi phục tiến độ ôn tập thành công.');
      } catch {
        showToast('Tệp JSON không hợp lệ. Vui lòng chọn tệp đã xuất trước đó.');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  $('#resetProgressBtn').addEventListener('click', () => {
    showConfirm(
      'Đặt lại toàn bộ tiến độ?',
      'Thao tác này sẽ xóa thống kê đúng/sai, danh sách đánh dấu, phiên đang lưu và lịch sử thi thử trên trình duyệt này.',
      'Đặt lại ngay',
      () => {
        const currentTheme = state.theme;
        const currentSound = state.sound;
        state = defaultState();
        state.theme = currentTheme;
        state.sound = currentSound;
        saveState();
        renderDashboard();
        renderResumeBanners();
        showToast('Đã đặt lại toàn bộ dữ liệu ôn tập.');
      }
    );
  });

  // ==================== PRACTICE MODE ====================
  let pSession = null; // { items, idx, right, wrong, streak, maxStreak, startedAt }
  let autoNextTimer = null;

  function syncAutoNextUI() {
    const chk = $('#practiceAutoNext');
    const inpRight = $('#practiceAutoDelayRight');
    const inpWrong = $('#practiceAutoDelayWrong');
    const wrap = $('#practiceAutoDelayWrap');
    if (chk) chk.checked = Boolean(state.autoNext);
    if (inpRight) inpRight.value = String(state.autoDelayRight);
    if (inpWrong) inpWrong.value = String(state.autoDelayWrong);
    if (wrap) wrap.classList.toggle('disabled', !state.autoNext);
  }

  function cancelAutoNext() {
    if (autoNextTimer) {
      clearTimeout(autoNextTimer);
      autoNextTimer = null;
    }
    const barWrap = $('#practiceAutoBarWrap');
    const barFill = $('#practiceAutoBarFill');
    if (barWrap) barWrap.classList.add('hidden');
    if (barFill) {
      barFill.style.animation = 'none';
      barFill.classList.remove('is-ok', 'is-wrong');
    }
  }

  function scheduleAutoNext(isCorrect) {
    cancelAutoNext();
    if (!state.autoNext || !pSession) return;
    const rawDelay = isCorrect ? Number(state.autoDelayRight) : Number(state.autoDelayWrong);
    const delaySec = Math.max(0.3, Math.min(10, Number.isFinite(rawDelay) ? rawDelay : (isCorrect ? 1 : 3)));
    const barWrap = $('#practiceAutoBarWrap');
    const barFill = $('#practiceAutoBarFill');
    if (barWrap && barFill) {
      barWrap.classList.remove('hidden');
      barFill.classList.toggle('is-ok', Boolean(isCorrect));
      barFill.classList.toggle('is-wrong', !isCorrect);
      barFill.style.animation = 'none';
      void barFill.offsetWidth;
      barFill.style.animation = `autoCountdown ${delaySec}s linear forwards`;
    }
    autoNextTimer = setTimeout(() => {
      autoNextTimer = null;
      if (!pSession || activeView !== 'practice' || $('#practiceRunner').classList.contains('hidden')) return;
      if (pSession.idx >= pSession.items.length - 1) finishPracticeSession();
      else {
        pSession.idx += 1;
        persistPracticeSession();
        renderPracticeQuestion();
      }
    }, delaySec * 1000);
  }

  $('#practiceAutoNext').addEventListener('change', () => {
    state.autoNext = $('#practiceAutoNext').checked;
    saveState();
    syncAutoNextUI();
    if (!state.autoNext) cancelAutoNext();
  });

  $('#practiceAutoDelayRight').addEventListener('input', () => {
    const val = parseFloat($('#practiceAutoDelayRight').value);
    if (Number.isFinite(val)) {
      state.autoDelayRight = Math.max(0.3, Math.min(10, val));
      saveState();
    }
  });
  $('#practiceAutoDelayRight').addEventListener('blur', syncAutoNextUI);

  $('#practiceAutoDelayWrong').addEventListener('input', () => {
    const val = parseFloat($('#practiceAutoDelayWrong').value);
    if (Number.isFinite(val)) {
      state.autoDelayWrong = Math.max(0.3, Math.min(10, val));
      saveState();
    }
  });
  $('#practiceAutoDelayWrong').addEventListener('blur', syncAutoNextUI);

  function getPracticeRangeBounds() {
    const list = activeQuestions();
    const nums = list.map(q => q.origNum ?? q.id);
    return {
      min: nums.length ? Math.min(...nums) : 1,
      max: nums.length ? Math.max(...nums) : 150
    };
  }

  function getPracticeRangePool() {
    const { min, max } = getPracticeRangeBounds();
    let from = parseInt($('#practiceFrom').value, 10);
    let to = parseInt($('#practiceTo').value, 10);
    if (Number.isNaN(from)) from = min;
    if (Number.isNaN(to)) to = max;
    from = Math.max(min, Math.min(max, from));
    to = Math.max(min, Math.min(max, to));
    if (from > to) [from, to] = [to, from];
    return activeQuestions().filter(q => {
      const n = q.origNum ?? q.id;
      return n >= from && n <= to;
    });
  }

  function renderPracticeRangeChips() {
    const { min, max } = getPracticeRangeBounds();
    $('#practiceFrom').min = String(min);
    $('#practiceFrom').max = String(max);
    $('#practiceTo').min = String(min);
    $('#practiceTo').max = String(max);

    if (parseInt($('#practiceTo').value, 10) > max) $('#practiceTo').value = String(max);
    if (parseInt($('#practiceFrom').value, 10) > max) $('#practiceFrom').value = String(min);

    const chunks = [];
    for (let start = 1; start <= max; start += 50) {
      const end = Math.min(max, start + 49);
      chunks.push([start, end]);
    }

    const curFrom = parseInt($('#practiceFrom').value, 10);
    const curTo = parseInt($('#practiceTo').value, 10);

    $('#practiceRangeChips').innerHTML = chunks.map(([a, b]) => `
      <button class="chip ${curFrom === a && curTo === b ? 'active' : ''}" data-from="${a}" data-to="${b}" type="button">Câu ${a}–${b}</button>
    `).join('');

    $$('#practiceRangeChips .chip').forEach(btn => {
      btn.addEventListener('click', () => {
        $('#practiceFrom').value = btn.dataset.from;
        $('#practiceTo').value = btn.dataset.to;
        $('#practiceScope').value = 'range';
        $('#practiceCount').value = '999';
        renderPracticeRangeChips();
        updatePracticeMatchInfo();
      });
    });
  }

  function updatePracticeMatchInfo() {
    const scope = $('#practiceScope').value;
    const isRange = scope === 'range';
    $('#practiceRangeRow').classList.remove('hidden');
    $('#practiceRangeRow').classList.toggle('active', isRange);
    renderPracticeRangeChips();

    if (isRange) {
      const pool = getPracticeRangePool();
      const from = Math.min(parseInt($('#practiceFrom').value, 10) || 1, parseInt($('#practiceTo').value, 10) || 1);
      const to = Math.max(parseInt($('#practiceFrom').value, 10) || 1, parseInt($('#practiceTo').value, 10) || 1);
      $('#practiceRangeHint').textContent = `Đang áp dụng: ${pool.length} câu`;
      $('#practiceMatchInfo').textContent = pool.length > 0
        ? `Sẵn sàng ${pool.length} câu (từ câu ${from} đến ${to} · ${activeSetInfo().short})`
        : 'Không có câu nào trong khoảng này';
      return;
    }
    $('#practiceRangeHint').textContent = 'Nhập số hoặc bấm nút bên dưới để luyện theo khoảng';
    const matches = filterByScope(scope).length;
    $('#practiceMatchInfo').textContent = matches > 0
      ? `Có ${matches} câu phù hợp (${activeSetInfo().short})`
      : 'Không có câu nào khớp bộ lọc này';
  }
  $('#practiceScope').addEventListener('change', () => {
    if ($('#practiceScope').value === 'range') {
      $('#practiceCount').value = '999';
    }
    updatePracticeMatchInfo();
  });
  $('#practiceFrom').addEventListener('input', () => {
    $('#practiceScope').value = 'range';
    $('#practiceCount').value = '999';
    renderPracticeRangeChips();
    updatePracticeMatchInfo();
  });
  $('#practiceTo').addEventListener('input', () => {
    $('#practiceScope').value = 'range';
    $('#practiceCount').value = '999';
    renderPracticeRangeChips();
    updatePracticeMatchInfo();
  });

  function startPracticeSession(customList) {
    const shuffleQ = $('#practiceShuffleQ').checked;
    const shuffleOpt = $('#practiceShuffleOpt').checked;
    let pool;
    if (Array.isArray(customList)) {
      pool = customList.slice();
    } else {
      const scope = $('#practiceScope').value;
      const maxCount = parseInt($('#practiceCount').value, 10) || 20;
      pool = scope === 'range' ? getPracticeRangePool() : filterByScope(scope);
      if (pool.length === 0) {
        showToast('Không có câu hỏi nào trong phạm vi đã chọn.');
        return;
      }
      if (shuffleQ) pool = shuffle(pool);
      pool = pool.slice(0, maxCount);
    }

    pSession = {
      items: pool.map(q => prepareItem(q, shuffleOpt)),
      idx: 0,
      right: 0,
      wrong: 0,
      streak: 0,
      maxStreak: 0,
      startedAt: Date.now()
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
    $('#practiceTopicTag').textContent = topic ? topic.short : 'Triết học';
    $('#practiceOrigId').textContent = formatSourceLabel(item);
    $('#practiceStem').textContent = item.q;

    const bm = $('#practiceBookmarkBtn');
    const flagged = isFlagged(item.id);
    bm.classList.toggle('active', flagged);
    bm.querySelector('span').textContent = flagged ? 'Đã đánh dấu' : 'Đánh dấu';

    const optsHtml = item.options.map((text, idx) => {
      let cls = 'opt-btn';
      let icon = '';
      if (answered) {
        if (idx === item.answerIdx) {
          cls += ' correct';
          if (justAnswered) cls += ' anim-correct';
          icon = '<span class="opt-status-icon" aria-hidden="true">✓</span>';
        } else if (idx === item.chosenIdx) {
          cls += ' wrong';
          if (justAnswered) cls += ' anim-wrong';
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
    $('#practiceOptions').innerHTML = optsHtml;

    if (!answered) {
      $$('#practiceOptions .opt-btn').forEach(btn => {
        btn.addEventListener('click', () => choosePracticeOption(Number(btn.dataset.idx)));
      });
    }

    const fb = $('#practiceFeedback');
    if (answered) {
      const ok = item.chosenIdx === item.answerIdx;
      fb.className = `feedback-banner ${ok ? 'ok' : 'wrong'}${justAnswered ? ' anim-in' : ''}`;
      fb.textContent = ok
        ? (pSession.streak >= 3 ? `Chính xác! Chuỗi đúng ${pSession.streak} câu liên tiếp.` : `Chính xác! Đáp án đúng là ${LETTERS[item.answerIdx]}.`)
        : `Chưa đúng. Đáp án đúng là ${LETTERS[item.answerIdx]}: ${item.options[item.answerIdx]}`;

      if (justAnswered) {
        const card = $('#practiceCard');
        card.classList.remove('card-flash-ok', 'card-flash-wrong');
        replayClass(card, ok ? 'card-flash-ok' : 'card-flash-wrong');
        replayClass(ok ? $('#practiceRightCount') : $('#practiceWrongCount'), 'anim-bump');
        if (ok) {
          replayClass($('#practiceStreak'), 'anim-bump');
          const correctBtn = $(`#practiceOptions .opt-btn[data-idx="${item.answerIdx}"]`);
          spawnCorrectBurst(correctBtn);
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
    if (item.chosenIdx !== null) return;
    item.chosenIdx = idx;
    const ok = idx === item.answerIdx;
    if (ok) {
      pSession.right += 1;
      pSession.streak += 1;
      if (pSession.streak > pSession.maxStreak) pSession.maxStreak = pSession.streak;
    } else {
      pSession.wrong += 1;
      pSession.streak = 0;
    }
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

    $('#practiceSummaryTitle').textContent = pct >= 80
      ? 'Kết quả rất tốt!'
      : pct >= 50
        ? 'Hoàn thành phiên luyện tập'
        : 'Cần củng cố thêm chủ đề này';
    $('#practiceSummarySub').textContent = `Bạn đã trả lời đúng ${pSession.right} trên tổng số ${total} câu hỏi.`;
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
            <span class="tag tag-subtle">${escapeHtml(formatSourceLabel(item))}</span>
            <span class="tag tag-wrong">Cần xem lại</span>
          </div>
          <div class="review-item-q">${escapeHtml(item.q)}</div>
          <div class="review-opts">
            ${item.chosenIdx !== null ? `<div class="review-opt r-wrong">Bạn chọn ${LETTERS[item.chosenIdx]}: ${escapeHtml(item.options[item.chosenIdx])}</div>` : ''}
            <div class="review-opt r-correct">Đáp án đúng ${LETTERS[item.answerIdx]}: ${escapeHtml(item.options[item.answerIdx])}</div>
          </div>
        </div>
      `).join('');
  }

  $('#startPracticeBtn').addEventListener('click', () => startPracticeSession());
  $('#practiceExitBtn').addEventListener('click', () => {
    cancelAutoNext();
    persistPracticeSession();
    $('#practiceRunner').classList.add('hidden');
    $('#practiceSummary').classList.add('hidden');
    $('#practiceSetup').classList.remove('hidden');
    updatePracticeMatchInfo();
    renderResumeBanners();
    showToast('Đã lưu phiên luyện. Lần sau vào bạn có thể làm tiếp!');
  });
  $('#practiceBookmarkBtn').addEventListener('click', () => {
    if (!pSession) return;
    const item = pSession.items[pSession.idx];
    const now = toggleFlag(item.id);
    showToast(now ? 'Đã thêm vào danh sách đánh dấu.' : 'Đã bỏ đánh dấu câu này.');
    renderPracticeQuestion();
  });
  $('#practicePrevBtn').addEventListener('click', () => {
    if (!pSession || pSession.idx === 0) return;
    cancelAutoNext();
    pSession.idx -= 1;
    persistPracticeSession();
    renderPracticeQuestion();
  });
  $('#practiceNextBtn').addEventListener('click', () => {
    if (!pSession) return;
    cancelAutoNext();
    if (pSession.idx >= pSession.items.length - 1) finishPracticeSession();
    else {
      pSession.idx += 1;
      persistPracticeSession();
      renderPracticeQuestion();
    }
  });
  $('#pSumRetryWrongBtn').addEventListener('click', () => {
    if (!pSession) return;
    const wrongOriginals = pSession.items
      .filter(i => i.chosenIdx !== i.answerIdx)
      .map(i => Q_MAP[i.id])
      .filter(Boolean);
    if (wrongOriginals.length > 0) startPracticeSession(wrongOriginals);
  });
  $('#pSumNewBtn').addEventListener('click', () => {
    $('#practiceSummary').classList.add('hidden');
    $('#practiceSetup').classList.remove('hidden');
    updatePracticeMatchInfo();
  });
  $('#pSumDashBtn').addEventListener('click', () => switchView('dashboard'));

  // ==================== EXAM MODE ====================
  let eSession = null; // { label, items, idx, totalSec, remainSec, timerId, startedAt, reviewFilter }
  let examAutoNextTimer = null;

  function syncExamAutoNextUI() {
    const chk = $('#examAutoNext');
    const inp = $('#examAutoDelay');
    const wrap = $('#examAutoDelayWrap');
    if (chk) chk.checked = Boolean(state.examAutoNext);
    if (inp) inp.value = String(state.examAutoDelay);
    if (wrap) wrap.classList.toggle('disabled', !state.examAutoNext);
  }

  function cancelExamAutoNext() {
    if (examAutoNextTimer) {
      clearTimeout(examAutoNextTimer);
      examAutoNextTimer = null;
    }
    const barWrap = $('#examAutoBarWrap');
    const barFill = $('#examAutoBarFill');
    if (barWrap) barWrap.classList.add('hidden');
    if (barFill) barFill.style.animation = 'none';
  }

  function scheduleExamAutoNext() {
    cancelExamAutoNext();
    if (!state.examAutoNext || !eSession || eSession.finished) return;
    // Do not auto-submit on the last question
    if (eSession.idx >= eSession.items.length - 1) return;
    const delaySec = Math.max(0.5, Math.min(10, Number(state.examAutoDelay) || 0.8));
    const barWrap = $('#examAutoBarWrap');
    const barFill = $('#examAutoBarFill');
    if (barWrap && barFill) {
      barWrap.classList.remove('hidden');
      barFill.style.animation = 'none';
      void barFill.offsetWidth;
      barFill.style.animation = `autoCountdown ${delaySec}s linear forwards`;
    }
    examAutoNextTimer = setTimeout(() => {
      examAutoNextTimer = null;
      if (!eSession || eSession.finished || activeView !== 'exam' || $('#examRunner').classList.contains('hidden')) return;
      if (eSession.idx < eSession.items.length - 1) {
        eSession.idx += 1;
        persistExamSession();
        renderExamQuestion();
        renderExamGrid();
      }
    }, delaySec * 1000);
  }

  $('#examAutoNext').addEventListener('change', () => {
    state.examAutoNext = $('#examAutoNext').checked;
    saveState();
    syncExamAutoNextUI();
    if (!state.examAutoNext) cancelExamAutoNext();
  });

  $('#examAutoDelay').addEventListener('input', () => {
    const val = parseFloat($('#examAutoDelay').value);
    if (Number.isFinite(val)) {
      state.examAutoDelay = Math.max(0.5, Math.min(10, val));
      saveState();
    }
  });
  $('#examAutoDelay').addEventListener('blur', syncExamAutoNextUI);

  function chooseExamOption(idx) {
    if (!eSession || eSession.finished) return;
    eSession.items[eSession.idx].chosenIdx = idx;
    persistExamSession();
    renderExamQuestion();
    renderExamGrid();
    scheduleExamAutoNext();
  }

  function getExamSourcePool(sourceMode) {
    if (sourceMode === 'both' || sourceMode === 'both-balanced') return QUESTIONS.slice();
    return activeQuestions();
  }

  function updateExamSetupNote() {
    const sourceMode = $('#examSource')?.value || 'current';
    const scope = $('#examScope')?.value || 'all';
    const base = getExamSourcePool(sourceMode);
    const filtered = (scope === 'all' || scope === 'balanced') ? base : base.filter(q => q.topic === scope);
    const maxLen = filtered.length || 1;
    const customInput = $('#examCustomCount');
    if (customInput) customInput.max = String(maxLen);
    const c = Math.max(5, Math.min(maxLen, parseInt(customInput?.value, 10) || 20));
    const perQ = (10 / c).toFixed(2).replace('.', ',');
    const sourceLabel = sourceMode === 'both'
      ? `Cả 2 bộ (${filtered.length} câu)`
      : sourceMode === 'both-balanced'
        ? `Cân bằng 50/50 cả 2 bộ (${filtered.length} câu)`
        : `${activeSetInfo().short} (${filtered.length} câu)`;
    $('#examSetupNote').textContent = `${sourceLabel} · Mỗi câu đúng tương đương ${perQ} điểm (thang 10).`;
  }
  $('#examSource').addEventListener('change', updateExamSetupNote);
  $('#examScope').addEventListener('change', updateExamSetupNote);
  $('#examCustomCount').addEventListener('input', () => {
    $$('.preset-card').forEach(p => p.classList.remove('active'));
    updateExamSetupNote();
  });
  $('#examCustomMins').addEventListener('input', () => {
    $$('.preset-card').forEach(p => p.classList.remove('active'));
  });

  $$('.preset-card').forEach(card => {
    card.addEventListener('click', () => {
      $$('.preset-card').forEach(p => p.classList.remove('active'));
      card.classList.add('active');
      $('#examCustomCount').value = card.dataset.count;
      $('#examCustomMins').value = card.dataset.mins;
      updateExamSetupNote();
    });
  });

  function buildBalancedPool(base, count, shuffleQ) {
    const groups = TOPICS.map(t => {
      const items = base.filter(q => q.topic === t.id);
      return shuffleQ ? shuffle(items) : items;
    });
    const result = [];
    let round = 0;
    while (result.length < count) {
      let added = false;
      for (const g of groups) {
        if (round < g.length && result.length < count) {
          result.push(g[round]);
          added = true;
        }
      }
      if (!added) break;
      round += 1;
    }
    return shuffleQ ? shuffle(result) : result;
  }

  function buildTwoSetBalancedPool(count, scope, shuffleQ) {
    const filterTopic = arr => (scope === 'all' || scope === 'balanced') ? arr : arr.filter(q => q.topic === scope);
    let p150 = filterTopic(QUESTIONS.filter(q => q.source === 'set150'));
    let p300 = filterTopic(QUESTIONS.filter(q => q.source === 'set300'));
    if (scope === 'balanced') {
      p150 = buildBalancedPool(p150, p150.length, shuffleQ);
      p300 = buildBalancedPool(p300, p300.length, shuffleQ);
    } else if (shuffleQ) {
      p150 = shuffle(p150);
      p300 = shuffle(p300);
    }

    const half1 = Math.ceil(count / 2);
    const half2 = count - half1;
    let take1 = Math.min(half1, p150.length);
    let take2 = Math.min(half2, p300.length);
    // Fill shortfall from the other set if one set has fewer questions
    if (take1 < half1) take2 = Math.min(p300.length, count - take1);
    if (take2 < half2) take1 = Math.min(p150.length, count - take2);

    const combined = [...p150.slice(0, take1), ...p300.slice(0, take2)];
    return shuffleQ ? shuffle(combined) : combined;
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
    const sourceMode = $('#examSource')?.value || 'current';
    const scope = $('#examScope').value;
    const shuffleQ = $('#examShuffleQ').checked;
    const shuffleOpt = $('#examShuffleOpt').checked;

    const sourceBase = getExamSourcePool(sourceMode);
    const filteredBase = (scope === 'all' || scope === 'balanced') ? sourceBase : sourceBase.filter(q => q.topic === scope);
    const maxLen = filteredBase.length;
    const count = Math.max(5, Math.min(maxLen, parseInt($('#examCustomCount').value, 10) || 20));
    const mins = Math.max(1, Math.min(240, parseInt($('#examCustomMins').value, 10) || 15));

    let pool;
    if (sourceMode === 'both-balanced') {
      pool = buildTwoSetBalancedPool(count, scope, shuffleQ);
    } else if (scope === 'balanced') {
      pool = buildBalancedPool(sourceBase, count, shuffleQ);
    } else {
      pool = (shuffleQ ? shuffle(filteredBase) : filteredBase.slice()).slice(0, count);
    }
    if (pool.length === 0) return showToast('Không đủ câu hỏi trong phạm vi đã chọn.');

    const isCombined = sourceMode === 'both' || sourceMode === 'both-balanced';
    const baseLabel = activePreset ? activePreset.dataset.label : `Đề tùy chỉnh (${pool.length} câu)`;
    const label = isCombined
      ? `${baseLabel} · Cả 2 bộ`
      : baseLabel;
    const totalSec = mins * 60;

    if (eSession?.timerId) clearInterval(eSession.timerId);
    eSession = {
      label,
      setId: isCombined ? 'both' : state.activeSet,
      items: pool.map(q => prepareItem(q, shuffleOpt)),
      idx: 0,
      totalSec,
      remainSec: totalSec,
      timerId: null,
      startedAt: Date.now(),
      reviewFilter: 'all',
      finished: false
    };

    $('#examSetup').classList.add('hidden');
    $('#examResult').classList.add('hidden');
    $('#examRunner').classList.remove('hidden');
    $('#examLabelDisplay').textContent = label;

    persistExamSession();
    startExamTimer();
    updateExamTimer();
    renderExamQuestion();
    renderExamGrid();
  }

  function updateExamTimer() {
    if (!eSession) return;
    const el = $('#examTimer');
    el.textContent = formatTime(eSession.remainSec);
    el.classList.toggle('warning', eSession.remainSec <= 300);
  }

  function renderExamGrid() {
    if (!eSession) return;
    let answeredCount = 0;
    let flaggedCount = 0;
    const html = eSession.items.map((item, i) => {
      if (item.chosenIdx !== null) answeredCount += 1;
      if (item.flagged) flaggedCount += 1;
      let cls = 'q-dot';
      if (i === eSession.idx) cls += ' current';
      else if (item.flagged) cls += ' flagged';
      else if (item.chosenIdx !== null) cls += ' done';
      return `<button class="${cls}" data-idx="${i}" type="button" aria-label="Tới câu ${i + 1}">${i + 1}</button>`;
    }).join('');
    $('#examGrid').innerHTML = html;
    $('#examAnsweredDisplay').textContent = `Đã trả lời ${answeredCount} / ${eSession.items.length}`;
    $('#examFlaggedNote').textContent = `${flaggedCount} gắn cờ`;

    $$('#examGrid .q-dot').forEach(btn => {
      btn.addEventListener('click', () => {
        cancelExamAutoNext();
        eSession.idx = Number(btn.dataset.idx);
        persistExamSession();
        renderExamQuestion();
        renderExamGrid();
      });
    });
  }

  function renderExamQuestion() {
    if (!eSession) return;
    const item = eSession.items[eSession.idx];
    const total = eSession.items.length;

    $('#examQNumber').textContent = `Câu ${eSession.idx + 1} / ${total}`;
    const topic = TOPIC_MAP[item.topic];
    $('#examTopicTag').textContent = `${topic ? topic.short : 'Triết học'} · ${formatSourceLabel(item)}`;
    $('#examStem').textContent = item.q;

    const fb = $('#examFlagBtn');
    fb.classList.toggle('active', item.flagged);
    fb.querySelector('span').textContent = item.flagged ? 'Đã gắn cờ' : 'Xem lại sau';

    $('#examOptions').innerHTML = item.options.map((text, idx) => `
      <button class="opt-btn ${item.chosenIdx === idx ? 'selected' : ''}" data-idx="${idx}" type="button">
        <span class="opt-letter">${LETTERS[idx]}</span>
        <span>${escapeHtml(text)}</span>
      </button>
    `).join('');

    $$('#examOptions .opt-btn').forEach(btn => {
      btn.addEventListener('click', () => chooseExamOption(Number(btn.dataset.idx)));
    });

    $('#examPrevBtn').disabled = eSession.idx === 0;
    $('#examNextBtn').textContent = eSession.idx === total - 1 ? 'Nộp bài' : 'Câu tiếp →';
  }

  function requestSubmitExam() {
    if (!eSession) return;
    const blank = eSession.items.filter(i => i.chosenIdx === null).length;
    const msg = blank > 0
      ? `Bạn còn ${blank} câu chưa trả lời. Bạn có chắc muốn nộp bài ngay không?`
      : 'Bạn đã trả lời toàn bộ câu hỏi. Nộp bài để xem điểm ngay?';
    showConfirm('Xác nhận nộp bài', msg, 'Nộp bài', submitExam);
  }

  function submitExam() {
    if (!eSession) return;
    cancelExamAutoNext();
    eSession.finished = true;
    clearSavedExam();
    if (eSession.timerId) {
      clearInterval(eSession.timerId);
      eSession.timerId = null;
    }

    const total = eSession.items.length;
    let right = 0, wrong = 0, blank = 0;
    const perTopic = {};
    for (const t of TOPICS) perTopic[t.id] = { name: t.short, ok: 0, total: 0 };

    for (const item of eSession.items) {
      if (perTopic[item.topic]) perTopic[item.topic].total += 1;
      if (item.chosenIdx === null) {
        blank += 1;
      } else if (item.chosenIdx === item.answerIdx) {
        right += 1;
        if (perTopic[item.topic]) perTopic[item.topic].ok += 1;
        recordAttempt(item.id, true);
      } else {
        wrong += 1;
        recordAttempt(item.id, false);
      }
    }

    const score10 = total ? (right / total) * 10 : 0;
    const durationSec = Math.max(1, eSession.totalSec - eSession.remainSec);

    state.examHistory.unshift({
      setId: eSession.setId || state.activeSet,
      date: new Date().toISOString(),
      label: eSession.label,
      total,
      correct: right,
      wrong,
      blank,
      score10: Number(score10.toFixed(2)),
      durationSec
    });
    state.examHistory = state.examHistory.slice(0, 30);
    saveState();

    $('#examRunner').classList.add('hidden');
    $('#examResult').classList.remove('hidden');

    $('#examScore10').textContent = score10.toFixed(1);
    let gradeLabel = 'Cần ôn tập thêm';
    if (score10 >= 9) gradeLabel = 'Xuất sắc';
    else if (score10 >= 8) gradeLabel = 'Giỏi';
    else if (score10 >= 6.5) gradeLabel = 'Khá';
    else if (score10 >= 5) gradeLabel = 'Đạt';
    $('#examGradeLabel').textContent = `Xếp loại: ${gradeLabel}`;
    $('#examResultSub').textContent = `${eSession.label} · Hoàn thành trong ${formatTime(durationSec)}`;
    $('#examRightPill').textContent = `Đúng ${right}`;
    $('#examWrongPill').textContent = `Sai ${wrong}`;
    $('#examBlankPill').textContent = `Bỏ trống ${blank}`;
    $('#examTimeUsedPill').textContent = formatTime(durationSec);

    $('#examTopicBreakdown').innerHTML = Object.values(perTopic)
      .filter(p => p.total > 0)
      .map(p => `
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
      const badge = isBlank
        ? `<span class="tag tag-subtle">Bỏ trống</span>`
        : isOk
          ? `<span class="tag tag-ok">Đúng</span>`
          : `<span class="tag tag-wrong">Sai</span>`;
      return `
        <div class="review-item ${cls}">
          <div class="review-item-head">
            <span><strong>Câu ${num}</strong> · ${escapeHtml(formatSourceLabel(item))}${item.flagged ? ' · Đã gắn cờ' : ''}</span>
            ${badge}
          </div>
          <div class="review-item-q">${escapeHtml(item.q)}</div>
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
  }

  $('#startExamBtn').addEventListener('click', startExam);
  $('#examSaveExitBtn').addEventListener('click', () => {
    if (!eSession) return;
    cancelExamAutoNext();
    persistExamSession();
    if (eSession.timerId) {
      clearInterval(eSession.timerId);
      eSession.timerId = null;
    }
    $('#examRunner').classList.add('hidden');
    $('#examSetup').classList.remove('hidden');
    renderResumeBanners();
    showToast('Đã tạm dừng & lưu bài thi. Lần sau vào bạn có thể thi tiếp!');
  });
  $('#examSubmitBtn').addEventListener('click', requestSubmitExam);
  $('#examPrevBtn').addEventListener('click', () => {
    if (!eSession || eSession.idx === 0) return;
    cancelExamAutoNext();
    eSession.idx -= 1;
    persistExamSession();
    renderExamQuestion();
    renderExamGrid();
  });
  $('#examNextBtn').addEventListener('click', () => {
    if (!eSession) return;
    cancelExamAutoNext();
    if (eSession.idx >= eSession.items.length - 1) requestSubmitExam();
    else {
      eSession.idx += 1;
      persistExamSession();
      renderExamQuestion();
      renderExamGrid();
    }
  });
  $('#examClearChoiceBtn').addEventListener('click', () => {
    if (!eSession) return;
    cancelExamAutoNext();
    eSession.items[eSession.idx].chosenIdx = null;
    persistExamSession();
    renderExamQuestion();
    renderExamGrid();
  });
  $('#examFlagBtn').addEventListener('click', () => {
    if (!eSession) return;
    eSession.items[eSession.idx].flagged = !eSession.items[eSession.idx].flagged;
    persistExamSession();
    renderExamQuestion();
    renderExamGrid();
  });
  $$('#examReviewFilters .chip').forEach(chip => {
    chip.addEventListener('click', () => {
      if (!eSession) return;
      eSession.reviewFilter = chip.dataset.filter;
      $$('#examReviewFilters .chip').forEach(c => c.classList.toggle('active', c === chip));
      renderExamReview();
    });
  });
  $('#examRetryWrongBtn').addEventListener('click', () => {
    if (!eSession) return;
    const list = eSession.items
      .filter(i => i.chosenIdx !== i.answerIdx)
      .map(i => Q_MAP[i.id])
      .filter(Boolean);
    if (list.length > 0) {
      switchView('practice');
      startPracticeSession(list);
    }
  });
  $('#examNewBtn').addEventListener('click', () => {
    $('#examResult').classList.add('hidden');
    $('#examSetup').classList.remove('hidden');
  });

  // ==================== FLASHCARDS ====================
  let flashDeck = [];
  let flashIdx = 0;

  function loadFlashDeck() {
    const scope = $('#flashTopic').value;
    flashDeck = filterByScope(scope);
    flashIdx = 0;
    renderFlashcard();
  }

  function ensureFlashcardsReady() {
    if (flashDeck.length === 0) loadFlashDeck();
    else renderFlashcard();
  }

  function renderFlashcard() {
    const card = $('#flashcard');
    card.classList.remove('flipped');
    if (flashDeck.length === 0) {
      $('#flashCounter').textContent = '0 / 0';
      $('#flashTopicTag').textContent = 'Trống';
      $('#flashOrigId').textContent = '';
      $('#flashQuestion').textContent = 'Không có thẻ nhớ nào trong bộ lọc này.';
      $('#flashAnswer').textContent = '';
      $('#flashAllOptions').innerHTML = '';
      return;
    }
    if (flashIdx >= flashDeck.length) flashIdx = 0;
    if (flashIdx < 0) flashIdx = flashDeck.length - 1;

    const q = flashDeck[flashIdx];
    const topic = TOPIC_MAP[q.topic];
    const s = state.stats[q.id];
    const boxText = !s || s.box === 0
      ? 'Mới'
      : s.box === 1
        ? 'Chưa nhớ'
        : s.box === 2
          ? 'Nhớ mang máng'
          : 'Đã thuộc';

    $('#flashCounter').textContent = `${flashIdx + 1} / ${flashDeck.length}`;
    $('#flashTopicTag').textContent = topic ? topic.short : 'Triết học';
    $('#flashOrigId').textContent = formatSourceLabel(q);
    $('#flashQuestion').textContent = q.q;
    $('#flashBoxLabel').textContent = boxText;
    $('#flashAnswer').textContent = `${LETTERS[q.answer]}. ${q.options[q.answer]}`;
    $('#flashAllOptions').innerHTML = q.options.map((opt, idx) =>
      `<div class="${idx === q.answer ? 'is-ans' : ''}">${LETTERS[idx]}. ${escapeHtml(opt)}</div>`
    ).join('');
  }

  function flipFlashcard() {
    if (flashDeck.length === 0) return;
    $('#flashcard').classList.toggle('flipped');
  }

  function rateFlashcard(rate) {
    if (flashDeck.length === 0) return;
    const q = flashDeck[flashIdx];
    const s = getQStat(q.id);
    if (rate === 'again') {
      s.box = 1;
      s.lastResult = 'wrong';
      showToast('Đã đưa vào nhóm cần ôn lại.');
    } else if (rate === 'hard') {
      s.box = 2;
      showToast('Đã đánh dấu nhớ mang máng.');
    } else {
      s.box = 3;
      s.lastResult = 'ok';
      showToast('Đã đánh dấu thuộc bài!');
    }
    saveState();
    flashIdx += 1;
    renderFlashcard();
  }

  $('#flashTopic').addEventListener('change', loadFlashDeck);
  $('#flashShuffleBtn').addEventListener('click', () => {
    flashDeck = shuffle(flashDeck);
    flashIdx = 0;
    renderFlashcard();
    showToast('Đã trộn ngẫu nhiên bộ thẻ.');
  });
  $('#flashcard').addEventListener('click', flipFlashcard);
  $('#flashPrevBtn').addEventListener('click', () => {
    flashIdx -= 1;
    renderFlashcard();
  });
  $('#flashNextBtn').addEventListener('click', () => {
    flashIdx += 1;
    renderFlashcard();
  });
  $$('.rate-btn').forEach(btn => {
    btn.addEventListener('click', () => rateFlashcard(btn.dataset.rate));
  });

  // ==================== QUESTION BANK ====================
  function getFilteredBank() {
    const query = stripVN($('#bankSearch').value.trim());
    const topic = $('#bankTopicFilter').value;
    const status = $('#bankStatusFilter').value;

    return activeQuestions().filter(q => {
      if (topic !== 'all' && q.topic !== topic) return false;
      if (status === 'wrong' && !isWrongCurrently(q.id)) return false;
      if (status === 'flagged' && !isFlagged(q.id)) return false;
      if (status === 'mastered' && !isMastered(q.id)) return false;
      if (status === 'unseen' && isSeen(q.id)) return false;
      if (query) {
        const hay = stripVN(q.q + ' ' + q.options.join(' '));
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function renderBank() {
    const list = getFilteredBank();
    const totalSet = activeQuestions().length;
    const showAns = $('#bankShowAnswers').checked;
    $('#bankMetaLine').textContent = `Hiển thị ${list.length} / ${totalSet} câu (${activeSetInfo().short})`;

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
              <span class="tag tag-subtle">${escapeHtml(formatSourceLabel(q))}</span>
              <span class="tag">${topic ? escapeHtml(topic.short) : ''}</span>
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

    $$('[data-bm-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.bmId);
        toggleFlag(id);
        renderBank();
      });
    });
  }

  $('#bankSearch').addEventListener('input', renderBank);
  $('#bankTopicFilter').addEventListener('change', renderBank);
  $('#bankStatusFilter').addEventListener('change', renderBank);
  $('#bankShowAnswers').addEventListener('change', renderBank);
  $('#bankPracticeFilteredBtn').addEventListener('click', () => {
    const list = getFilteredBank();
    if (list.length === 0) return showToast('Không có câu hỏi nào để luyện tập.');
    const shouldShuffle = $('#practiceShuffleQ').checked;
    switchView('practice');
    startPracticeSession(shouldShuffle ? shuffle(list) : list);
  });

  // ==================== KEYBOARD SHORTCUTS ====================
  document.addEventListener('keydown', e => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!$('#confirmModal').classList.contains('hidden')) {
      if (e.key === 'Escape') closeConfirm();
      return;
    }

    const key = e.key.toLowerCase();

    // Practice shortcuts
    if (activeView === 'practice' && !$('#practiceRunner').classList.contains('hidden') && pSession) {
      const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
      if (key in idxMap) {
        choosePracticeOption(idxMap[key]);
      } else if (key === 'enter' || e.key === 'ArrowRight') {
        if (pSession.items[pSession.idx].chosenIdx !== null || e.key === 'ArrowRight') {
          $('#practiceNextBtn').click();
        }
      } else if (e.key === 'ArrowLeft') {
        $('#practicePrevBtn').click();
      } else if (key === 'f') {
        $('#practiceBookmarkBtn').click();
      }
      return;
    }

    // Exam shortcuts
    if (activeView === 'exam' && !$('#examRunner').classList.contains('hidden') && eSession) {
      const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
      if (key in idxMap) {
        chooseExamOption(idxMap[key]);
      } else if (e.key === 'ArrowRight') {
        if (eSession.idx < eSession.items.length - 1) {
          cancelExamAutoNext();
          eSession.idx += 1;
          persistExamSession();
          renderExamQuestion();
          renderExamGrid();
        }
      } else if (e.key === 'ArrowLeft') {
        if (eSession.idx > 0) {
          cancelExamAutoNext();
          eSession.idx -= 1;
          persistExamSession();
          renderExamQuestion();
          renderExamGrid();
        }
      } else if (key === 'f') {
        $('#examFlagBtn').click();
      }
      return;
    }

    // Flashcard shortcuts
    if (activeView === 'flashcards') {
      if (e.code === 'Space') {
        e.preventDefault();
        flipFlashcard();
      } else if (e.key === 'ArrowRight') {
        $('#flashNextBtn').click();
      } else if (e.key === 'ArrowLeft') {
        $('#flashPrevBtn').click();
      } else if (key === '1') {
        rateFlashcard('again');
      } else if (key === '2') {
        rateFlashcard('hard');
      } else if (key === '3') {
        rateFlashcard('good');
      }
    }
  });

  // ==================== AUTO-SAVE ON LEAVE ====================
  window.addEventListener('beforeunload', () => {
    if (pSession && !$('#practiceRunner').classList.contains('hidden')) {
      persistPracticeSession();
    }
    if (eSession && !eSession.finished && !$('#examRunner').classList.contains('hidden')) {
      persistExamSession();
    }
  });

  // ==================== INIT ====================
  syncAutoNextUI();
  syncExamAutoNextUI();
  renderDashboard();
  renderResumeBanners();
  updatePracticeMatchInfo();
  updateExamSetupNote();
})();
