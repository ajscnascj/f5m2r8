/* Apple-Inspired UI for «على مهلك» — shares s-v4 accounts, gd_progress, and question catalog */
(async () => {
  'use strict';

  const API_BASE = 'https://ajrdeeugsvokjwntpuap.supabase.co/functions/v1/s-v4';
  const TOKEN_KEY = 'fahren-online-session:' + API_BASE;
  const $ = (s) => document.querySelector(s);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );

  // Theme & Accent bootstrap
  try {
    if (localStorage.getItem('gd-theme') === 'dark') document.body.classList.add('dark');
  } catch {}
  function applyAccent(themeName, customHex) {
    const t = ['teal', 'blue', 'indigo', 'emerald', 'amber', 'rose', 'custom'].includes(themeName) ? themeName : 'blue';
    document.documentElement.dataset.accent = t;
    if (customHex && /^#[0-9a-f]{6}$/i.test(customHex)) {
      document.documentElement.style.setProperty('--custom-accent', customHex);
      if ($('#custom-accent-input')) $('#custom-accent-input').value = customHex;
      const customEl = $('.ap-swatch-custom');
      if (customEl) customEl.style.setProperty('--swatch-color', customHex);
    }
    for (const sw of document.querySelectorAll('.ap-swatch[data-accent-pick]')) {
      sw.classList.toggle('active', sw.dataset.accentPick === t);
    }
  }
  try {
    applyAccent(localStorage.getItem('gd-accent-theme') || 'blue', localStorage.getItem('gd-accent-custom') || '#087e75');
  } catch {}

  // Wait briefly if deferred data scripts are still initializing
  const DATA = window.STUDY_DATA;
  const META = window.SITE_META || { questions: {} };
  if (!DATA || !Array.isArray(DATA.questions)) {
    $('#questions-host').innerHTML = '<div class="ap-empty">تعذّر تحميل بيانات الأسئلة. تأكد من الاتصال وأعد المحاولة.</div>';
    return;
  }

  const Q = DATA.questions.map((q) => ({ ...q, ...META.questions[q.id]?.study_overrides }));
  const byId = new Map(Q.map((q) => [q.id, q]));
  const byQid = new Map();
  for (const q of Q) if (!byQid.has(q.question_id) || q.curated) byQid.set(q.question_id, q);

  const lesson = (q) => META.questions[q.id] || {};
  const sceneSource = (q) => (Object.hasOwn(lesson(q), 'display_scene') ? lesson(q).display_scene : q.scene);
  const screenshotSource = (q) => (Object.hasOwn(lesson(q), 'display_screenshot') ? lesson(q).display_screenshot : q.screenshot);
  const hasImageChoices = (q) => !!q.image_options || q.options.some((o) => !!window.STUDY_VISUAL_OPTIONS?.[o]);
  const countOptions = (q) => (q.image_options || q.options).length;
  const hasTeaching = (q) => lesson(q).teaching !== 'source_key_only';

  // --- Shared s-v4 Account & Sync Layer ---
  let user = null;
  let guestMode = true;
  let storageKey = '';
  let pending = null;
  let saveTimer = null;
  let saveChain = Promise.resolve();
  let saveFailed = false;
  let lastServerUpdatedAt = '';
  let lastRemoteCheck = 0;
  let initialServerProgress = null;

  const getToken = () => {
    try { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
  };
  const setToken = (t) => {
    try { localStorage.setItem(TOKEN_KEY, t); } catch {}
    try { sessionStorage.setItem(TOKEN_KEY, t); } catch {}
  };
  const clearToken = () => {
    try { localStorage.removeItem(TOKEN_KEY); } catch {}
    try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
  };

  async function api(path, data) {
    const token = getToken();
    const res = await fetch(API_BASE + '/api/' + path, {
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Error(body.error || 'حصل خطأ في الطلب.');
    return body;
  }

  function updateAccountPill() {
    const pill = $('#account-btn');
    const lbl = $('#account-btn-label');
    if (user) {
      pill.classList.add('is-signed-in');
      lbl.textContent = user.name;
      $('#acc-guest-view').hidden = true;
      $('#acc-user-view').hidden = false;
      $('#acc-username').textContent = user.name;
      $('#acc-role').textContent = user.role === 'admin' ? 'مسؤول' : 'حساب';
      $('#acc-admin-open').hidden = user.role !== 'admin';
    } else {
      pill.classList.remove('is-signed-in');
      lbl.textContent = 'تسجيل الدخول';
      $('#acc-guest-view').hidden = false;
      $('#acc-user-view').hidden = true;
    }
  }

  async function initSession() {
    const tok = getToken();
    if (!tok) {
      guestMode = true;
      updateAccountPill();
      return;
    }
    try {
      const session = await api('session');
      if (!session?.user) {
        clearToken();
        guestMode = true;
        updateAccountPill();
        return;
      }
      user = session.user;
      guestMode = false;
      if (session.updated_at) lastServerUpdatedAt = session.updated_at;
      storageKey = 'fahren-study-site-v4-account-' + API_BASE + '-' + user.id;
      let cached = null;
      try { cached = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch {}
      const dirtyKey = storageKey + '-pending';
      const useLocal = localStorage.getItem(dirtyKey) === 'yes' && cached;
      initialServerProgress = useLocal ? cached : session.progress;
      if (initialServerProgress) {
        try { localStorage.setItem(storageKey, JSON.stringify(initialServerProgress)); } catch {}
      }
      updateAccountPill();
      if (useLocal) queueCloudSave(cached);
    } catch {
      guestMode = true;
      updateAccountPill();
    }
  }

  function drainCloudSave() {
    clearTimeout(saveTimer);
    if (!pending || !user || guestMode) return saveChain;
    const progress = pending;
    pending = null;
    const dirtyKey = storageKey + '-pending';
    saveChain = saveChain.catch(() => {}).then(async () => {
      try {
        const res = await api('progress', { progress });
        if (res?.updated_at) lastServerUpdatedAt = res.updated_at;
        saveFailed = false;
        try { localStorage.removeItem(dirtyKey); } catch {}
        if ($('#acc-sync-state')) $('#acc-sync-state').textContent = 'متزامن مع السحابة ✓';
      } catch {
        saveFailed = true;
        if (!pending) pending = progress;
        if ($('#acc-sync-state')) $('#acc-sync-state').textContent = 'تعذّر الرفع — محفوظ محليًا';
      }
    });
    return saveChain;
  }

  function queueCloudSave(compacted) {
    if (!user || guestMode) return;
    const dirtyKey = storageKey + '-pending';
    try { localStorage.setItem(dirtyKey, 'yes'); } catch {}
    pending = structuredClone(compacted);
    if ($('#acc-sync-state')) $('#acc-sync-state').textContent = 'جاري المزامنة…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => drainCloudSave().catch(() => {}), 500);
  }

  function flushKeepalive() {
    if (!user || guestMode) return;
    const dirtyKey = storageKey + '-pending';
    let payload = pending;
    if (!payload && localStorage.getItem(dirtyKey) === 'yes') {
      try { payload = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch {}
    }
    const token = getToken();
    if (!payload || !token) return;
    clearTimeout(saveTimer);
    pending = null;
    try {
      fetch(API_BASE + '/api/progress', {
        method: 'POST',
        keepalive: true,
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ progress: payload, client_updated_at: lastServerUpdatedAt || undefined }),
      }).then((r) => (r.ok ? r.json() : null)).then((res) => {
        if (res?.updated_at) {
          lastServerUpdatedAt = res.updated_at;
          localStorage.removeItem(dirtyKey);
        }
      }).catch(() => {});
    } catch {}
  }

  await initSession();

  // --- Progress Schema (100% compatible with V3/V4 gd_progress) ---
  const names = { sure: 'متأكد', hesitant: 'متردد', guessed: 'خمنت', partial: 'خمنت جزئيًا' };
  const fresh = () => ({
    version: 3,
    theme: document.body.classList.contains('dark') ? 'dark' : 'light',
    mode: 'training',
    defaultAnswers: 'solve',
    highlights: true,
    focus: true,
    shuffleQuestions: false,
    shuffleOptions: false,
    onboarded: true,
    lastPosition: null,
    revealSelected: [],
    chosen: [...DATA.default_ids],
    treeChosen: [...DATA.default_ids],
    browse: { section: '', topic: '', availability: '' },
    records: {},
    exam: { answers: {}, scope: [], finished: false },
    videoWidth: 62,
    videoSpeed: 1,
    accentTheme: (()=>{try{return localStorage.getItem('gd-accent-theme')||'blue';}catch{return 'blue';}})(),
    accentCustom: (()=>{try{return localStorage.getItem('gd-accent-custom')||'#087e75';}catch{return '#087e75';}})(),
  });
  const blankRecord = () => ({ attempts: [], confidences: {}, note: '', manual: false, streak: 0, due: 0, everWrong: false });

  function cleanRecord(raw, q) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return blankRecord();
    const r = { ...blankRecord(), ...raw };
    r.attempts = (Array.isArray(raw.attempts) ? raw.attempts : [])
      .filter((a) => a && typeof a.correct === 'boolean')
      .map((a) => ({
        ...a,
        selected: (Array.isArray(a.selected) ? a.selected : []).filter((i) => Number.isInteger(i) && i >= 0 && i < countOptions(q)),
        numeric: String(a.numeric ?? ''),
        at: Number.isFinite(a.at) ? a.at : 0,
        assisted: !!a.assisted,
      }))
      .slice(-100);
    r.confidences = Object.fromEntries(
      Object.entries(raw.confidences || {}).filter(
        ([i, v]) => /^\d+$/.test(i) && Number(i) < (q.numeric_answer != null ? 1 : countOptions(q)) && Object.hasOwn(names, v)
      )
    );
    r.everWrong = !!raw.everWrong || r.attempts.some((a) => !a.correct);
    r.manual = !!raw.manual;
    r.note = String(raw.note || '');
    r.due = Number.isFinite(raw.due) ? raw.due : 0;
    r.streak = Number.isFinite(raw.streak) ? raw.streak : 0;
    return r;
  }

  function migrate(s) {
    const n = { ...fresh(), theme: s.theme === 'dark' ? 'dark' : 'light', highlights: s.highlights ?? true, focus: s.focus ?? true };
    n.defaultAnswers = ['solve', 'all', 'selected'].includes(s.defaultAnswers) ? s.defaultAnswers : 'solve';
    if (s.version === 3) {
      Object.assign(n, s);
      n.records = {};
      n.chosen = (s.chosen || []).filter((id) => byId.has(id));
      n.treeChosen = (s.treeChosen || n.chosen).filter((id) => byId.has(id));
      n.revealSelected = (s.revealSelected || []).filter((id) => byId.has(id));
    }
    for (const q of Q) {
      const raw = s.records?.[q.id];
      if (!raw) continue;
      n.records[q.id] = cleanRecord(raw, q);
    }
    n.browse = { ...fresh().browse, ...n.browse };
    n.exam ||= { answers: {}, scope: [], finished: false };
    n.exam.scope = (n.exam.scope || []).filter((id) => byId.has(id) && byId.get(id).gradeable);
    return n;
  }

  let state = !guestMode && initialServerProgress?.version === 3 ? migrate(initialServerProgress) : fresh();
  if (state.theme === 'dark') document.body.classList.add('dark');
  applyAccent(state.accentTheme, state.accentCustom);

  let query = '';
  let kind = 'all';
  let treeQuery = '';
  let reviewing = !!state.lastPosition?.reviewing;
  let reviewTopics = false;
  let focusId = state.lastPosition?.focusId || null;
  let page = Number.isInteger(state.lastPosition?.page) ? state.lastPosition.page : 0;
  let comparison = null;
  let comparisonAnswers = false;
  let lastSavedJson = '';
  let examTimerId = null;
  let activeQid = null;
  let lastOptionPos = null;
  let toastTimer = null;
  const PAGE_SIZE = 20;
  const shuffleSeed = Math.floor(Math.random() * 1e9);
  const runtime = new Map();
  const retrying = new Set();
  for (const q of Q) if (state.records[q.id]?.lastDisplayHidden) retrying.add(q.id);

  const isEmptyRecord = (r) =>
    !r || ((!r.attempts || !r.attempts.length) && !r.manual && !r.note && !r.everWrong && !Object.keys(r.confidences || {}).length && !r.hideAnswers && !r.lastDisplayHidden);

  const compactState = (s) => {
    const recs = {};
    for (const [k, v] of Object.entries(s.records || {})) if (!isEmptyRecord(v)) recs[k] = v;
    return { ...s, records: recs };
  };

  const peekRec = (q) => state.records[typeof q === 'string' ? q : q.id] || null;
  const rec = (q) => {
    const id = typeof q === 'string' ? q : q.id;
    const r = (state.records[id] ||= blankRecord());
    r.everWrong = !!r.everWrong || r.attempts.some((a) => a.correct === false);
    return r;
  };
  const latest = (q) => peekRec(q)?.attempts?.at(-1);
  const showingAttempt = (q) => (retrying.has(q.id) ? null : latest(q));
  const exam = () => state.mode === 'exam';
  const rt = (q) => {
    if (!runtime.has(q.id)) runtime.set(q.id, { hide: !!peekRec(q)?.hideAnswers, reveal: false, hint: 0, evidence: false, related: false, assisted: false, draft: null });
    return runtime.get(q.id);
  };
  const hasUnsure = (q) => Object.values(peekRec(q)?.confidences || {}).some((v) => v && v !== 'sure');
  const wrongCount = (q) => (peekRec(q)?.attempts || []).filter((a) => a.correct === false).length;
  const isMastered = (q) => !!latest(q)?.correct && !hasUnsure(q) && (peekRec(q)?.streak || 0) >= 2;
  const weak = (q) => { const r = peekRec(q), a = latest(q); return !!r?.manual || !!(a && (!a.correct || a.assisted || hasUnsure(q))); };
  const due = (q) => weak(q) || !!(latest(q) && (peekRec(q)?.due || 0) <= Date.now());
  const revealed = (q) => (exam() ? state.exam.finished : !rt(q).hide && (rt(q).reveal || state.defaultAnswers === 'all' || (state.defaultAnswers === 'selected' && state.revealSelected.includes(q.id))));
  const feedback = (q) => (exam() ? state.exam.finished : revealed(q) || !!showingAttempt(q));

  function draft(q) {
    if (exam()) return (state.exam.answers[q.id] ||= { selected: [], numeric: '', unsure: [], confidences: {}, note: '', saved: false });
    const u = rt(q);
    if (!u.draft) {
      const a = showingAttempt(q);
      const prevUnsure = a ? Object.entries(peekRec(q)?.confidences || {}).filter(([, v]) => v && v !== 'sure').map(([k]) => Number(k)) : [];
      u.draft = { selected: [...(a?.selected || [])], numeric: a?.numeric ?? '', unsure: prevUnsure };
    }
    return u.draft;
  }

  function isUnsure(q, i) {
    const graded = (!exam() && !!showingAttempt(q)) || (exam() && state.exam.finished);
    if (graded) return Boolean(peekRec(q)?.confidences?.[i] && peekRec(q).confidences[i] !== 'sure');
    return Boolean(draft(q).unsure?.includes(i));
  }

  function toast(msg) {
    const t = $('#ap-toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  function save() {
    if (guestMode) return;
    try {
      const compacted = compactState(state);
      const serialized = JSON.stringify(compacted);
      if (serialized === lastSavedJson) return;
      lastSavedJson = serialized;
      localStorage.setItem(storageKey, serialized);
      queueCloudSave(compacted);
    } catch {}
  }

  function normalizeNumber(v) {
    const s = String(v ?? '').trim().replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٫,،]/g, '.');
    return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s) && Number.isFinite(Number(s)) ? String(Number(s)) : '';
  }
  function answered(q, d) { return q.numeric_answer != null ? normalizeNumber(d.numeric) !== '' : d.selected.length > 0; }
  function score(q, d) {
    if (!q.gradeable) return null;
    if (q.numeric_answer != null) return normalizeNumber(d.numeric) === normalizeNumber(q.numeric_answer);
    const a = [...d.selected].sort((x, y) => x - y), b = [...q.correct_option_indices].sort((x, y) => x - y);
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }
  function updateSchedule(q) {
    const r = rec(q), a = latest(q);
    if (!a) return;
    const certain = !hasUnsure(q);
    if (!a.correct) { r.streak = 0; r.due = Date.now(); }
    else if (a.assisted || !certain) { r.streak = 0; r.due = Date.now() + 600000; }
    else { r.due = a.at + [1, 3, 7, 14, 30][Math.min(r.streak || 0, 4)] * 86400000; }
  }
  function recordAttempt(q, d, assisted) {
    const r = rec(q), old = latest(q);
    const dueForStreak = !r.due || Date.now() >= r.due || Date.now() - (old?.at || 0) >= 12 * 3600000;
    if (old?.correct && !old.assisted && !Object.values(r.confidences || {}).some((x) => x && x !== 'sure') && dueForStreak) r.streak++;
    const a = { at: Date.now(), selected: [...d.selected], numeric: d.numeric, correct: score(q, d), assisted: !!assisted };
    if (a.correct === null) return;
    const totalOpts = q.numeric_answer != null ? 1 : countOptions(q), unsureSet = new Set(d.unsure || []);
    r.everWrong = r.everWrong || a.correct === false;
    r.confidences = Object.fromEntries(Array.from({ length: totalOpts }, (_, i) => [i, unsureSet.has(i) ? 'hesitant' : 'sure']));
    r.note = ''; r.lastDisplayHidden = false; r.hideAnswers = false;
    r.attempts.push(a); if (r.attempts.length > 100) r.attempts.shift();
    retrying.delete(q.id); rt(q).hide = false; updateSchedule(q);
  }

  function fold(text) {
    return String(text).normalize('NFKC').replace(/[\u064b-\u065f\u0670ـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).toLowerCase();
  }
  function matches(text, needle) {
    const hay = fold(text);
    return fold(needle).trim().split(/\s+/).every((w) => hay.includes(w));
  }
  function hashStr(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  function filtered() {
    let ids = new Set(exam() ? state.exam.scope : state.chosen);
    if (reviewing && !exam()) {
      const seeds = Q.filter(due);
      ids = new Set(seeds.map((q) => q.id));
      if (reviewTopics) for (const q of seeds) for (const r of q.related) { const o = byQid.get(r.id); if (o) ids.add(o.id); }
    }
    const b = state.browse;
    const list = Q.filter(
      (q) =>
        ids.has(q.id) &&
        (!b.section || String(q.section_order) === b.section) &&
        (!b.topic || q.topic_id === b.topic) &&
        (!b.availability ||
          (b.availability === 'unanswered' && !latest(q)) ||
          (b.availability === 'unsure' && hasUnsure(q)) ||
          (b.availability === 'hard' && wrongCount(q) >= 2) ||
          (b.availability === 'ready' && q.gradeable) ||
          (b.availability === 'review' && !q.gradeable) ||
          (b.availability === 'teaching' && hasTeaching(q)) ||
          (b.availability === 'wrong' && !!peekRec(q)?.everWrong)) &&
        matches(`${q.text} ${q.question_id} ${q.section} ${q.subsection} ${exam() ? '' : q.summary}`, query) &&
        (kind === 'all' || (kind === 'video' && q.video) || (kind === 'plain' && !q.video) || (kind === 'images' && hasImageChoices(q)) || (kind === 'numeric' && q.numeric_answer != null))
    );
    if (reviewing && !exam()) {
      list.sort((a, b2) => (weak(b2) ? 1 : 0) - (weak(a) ? 1 : 0) || (peekRec(a)?.due || 0) - (peekRec(b2)?.due || 0));
    } else if (state.shuffleQuestions && !exam()) {
      list.sort((a, b2) => hashStr(shuffleSeed + ':' + a.id) - hashStr(shuffleSeed + ':' + b2.id));
    }
    return list;
  }

  // Icons & Video Presets
  const VIDEO_PRESETS = [{ w: 48, label: 'صغير' }, { w: 62, label: 'متوسط' }, { w: 84, label: 'كبير' }, { w: 100, label: 'كامل' }];
  const normVideoWidth = (w) => { const n = Number(w); if (!Number.isFinite(n) || n <= 0) return 62; if (n <= 55) return 48; if (n <= 74) return 62; if (n <= 92) return 84; return 100; };
  const curVideoWidth = () => normVideoWidth(state.videoWidth);
  const curVideoSpeed = () => { const s = Number(state.videoSpeed); return [1, 0.75, 0.5].includes(s) ? s : 1; };

  const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z"/></svg>';
  const ICON_BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/></svg>';
  const ICON_FWD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M13 17l5-5-5-5M6 17l5-5-5-5"/></svg>';
  const ICON_RESTART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5"/></svg>';
  const ICON_ZOOM = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M20 20l-3.5-3.5M11 8v6M8 11h6"/></svg>';

  function mark(q, text, force = false) {
    if (!state.highlights || (!force && !feedback(q))) return esc(text);
    const pairs = (q.learning?.keywords || []).flatMap((ws, n) => ws.map((w) => ({ w, n }))).filter((x) => x.w).sort((a, b) => b.w.length - a.w.length);
    if (!pairs.length) return esc(text);
    const re = new RegExp(pairs.map((p) => p.w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
    let out = '', pos = 0;
    for (const m of String(text).matchAll(re)) {
      out += esc(String(text).slice(pos, m.index));
      const p = pairs.find((x) => x.w === m[0]);
      out += `<mark class="kw${p.n % 3}">${esc(m[0])}</mark>`;
      pos = m.index + m[0].length;
    }
    return out + esc(String(text).slice(pos));
  }

  function zoomAttrs(src, alt, region) {
    return `role="button" tabindex="0" data-zoom="${esc(src)}" data-alt="${esc(alt)}" ${region != null ? `data-region="${region}"` : ''}`;
  }

  function renderMedia(q) {
    if (q.video && q.local_video) {
      const vw = curVideoWidth(), spd = curVideoSpeed(), sc = sceneSource(q);
      return `<div class="ap-media-card">
        <div class="ap-video-stage"><video controls playsinline preload="none" ${sc ? `poster="${esc(sc)}"` : ''} data-video="${esc(q.id)}" aria-label="فيديو ${esc(q.question_id)}"><source src="${esc(q.local_video)}" type="video/mp4"></video></div>
        <div class="ap-video-dock" role="toolbar" aria-label="أدوات الفيديو">
          <div class="ap-vid-transport">
            <button type="button" class="ap-vid-btn is-play" data-action="vid-play" aria-pressed="false">${ICON_PLAY}<span>تشغيل</span></button>
            <div class="ap-vid-group">
              <button type="button" class="ap-vid-btn" data-action="vid-back">${ICON_BACK}<span>2ث</span></button>
              <button type="button" class="ap-vid-btn" data-action="vid-restart">${ICON_RESTART}<span>إعادة</span></button>
              <button type="button" class="ap-vid-btn" data-action="vid-fwd"><span>2ث</span>${ICON_FWD}</button>
            </div>
            <button type="button" class="ap-vid-btn" data-action="vid-speed">${spd}x</button>
          </div>
          <div class="ap-vid-size-group">${VIDEO_PRESETS.map((p) => `<button type="button" class="ap-vid-size-btn ${vw === p.w ? 'active' : ''}" data-action="vid-size" data-width="${p.w}">${p.label}</button>`).join('')}</div>
        </div>
        ${sc ? `<details class="ap-scene-details"><summary>صورة نهاية المشهد — اضغط للتكبير</summary><div class="ap-photo-wrap" ${zoomAttrs(sc, 'نهاية مشهد ' + q.question_id)}><img src="${esc(sc)}" alt="نهاية المشهد" loading="lazy"><span class="ap-zoom-badge">${ICON_ZOOM}<span>تكبير</span></span></div></details>` : ''}
      </div>`;
    }
    const src = sceneSource(q);
    if (!src) return '';
    return `<figure class="ap-media-card">
      <div class="ap-photo-stage" ${zoomAttrs(src, 'صورة السؤال ' + q.question_id)}>
        <img src="${esc(src)}" alt="صورة السؤال ${esc(q.question_id)}" loading="lazy">
        <span class="ap-zoom-badge">${ICON_ZOOM}<span>تكبير</span></span>
      </div>
      <figcaption class="ap-photo-caption"><span>${lesson(q).scene_origin === 'published_reference' ? 'صورة مرجعية' : 'صورة السؤال'}</span><span>اضغط للتكبير</span></figcaption>
    </figure>`;
  }

  function renderChoice(q, i, force = false) {
    if (q.image_options) {
      const o = q.image_options[i];
      if (lesson(q).image_options_layout === 'individual') {
        return `<span class="ap-visual-choice" ${zoomAttrs(o.src, o.alt)}><img src="${esc(o.src)}" alt="${esc(o.alt)}" loading="lazy"><span class="ap-choice-pip">${ICON_ZOOM}</span></span><span>الصورة ${i + 1}</span>`;
      }
      return `<span class="ap-image-strip" ${zoomAttrs(o.src, o.alt, i)}><img src="${esc(o.src)}" style="left:-${(2 - i) * 100}%" alt="${esc(o.alt)}" loading="lazy"><span class="ap-choice-pip">${ICON_ZOOM}</span></span><span>الصورة ${i + 1}</span>`;
    }
    const src = window.STUDY_VISUAL_OPTIONS?.[q.options[i]];
    if (src) return `<span class="ap-visual-choice" ${zoomAttrs(src, 'الاختيار ' + (i + 1))}><img src="${esc(src)}" alt="الاختيار ${i + 1}" loading="lazy"><span class="ap-choice-pip">${ICON_ZOOM}</span></span>`;
    return mark(q, q.options[i], force);
  }

  function renderOptions(q) {
    const d = draft(q), show = feedback(q), a = exam() ? (state.exam.finished ? { ...d, correct: score(q, d) } : null) : showingAttempt(q);
    const locked = exam() ? state.exam.finished : !!a;
    if (q.numeric_answer != null) {
      const unsure = isUnsure(q, 0);
      return `<div class="ap-numeric-row"><input class="ap-numeric-input numeric" inputmode="numeric" value="${esc(d.numeric)}" ${locked ? 'disabled' : ''} aria-label="الإجابة الرقمية"><span>${esc(q.numeric_unit)}</span><button type="button" class="ap-unsure-btn ${unsure ? 'active' : ''}" data-unsure-index="0">مش متأكد؟</button></div>${show ? `<p class="ap-key-inset">الإجابة المعتمدة: <strong>${esc(q.numeric_answer)}</strong> ${esc(q.numeric_unit)}</p>` : ''}`;
    }
    const n = countOptions(q);
    if (!n) return '<p class="ap-empty">اختيارات هذا السؤال غير مكتملة.</p>';
    const order = Array.from({ length: n }, (_, i) => i);
    if (state.shuffleOptions && !q.image_options && !hasImageChoices(q)) {
      order.sort((x, y) => hashStr(shuffleSeed + ':' + q.id + ':' + x) - hashStr(shuffleSeed + ':' + q.id + ':' + y));
    }
    return `<div class="ap-options">${order.map((i) => {
      const checked = d.selected.includes(i);
      const right = q.correct_option_indices.includes(i);
      const unsure = isUnsure(q, i);
      const cls = show && q.gradeable ? (right ? 'correct' + (a && !checked ? ' missed' : '') : a && checked ? 'incorrect' : '') : checked ? 'selected' : '';
      const badge = show && q.gradeable && right ? (a && !checked ? '✓ فاتتك' : '✓ صح') : show && a && checked && !right ? '✕ خطأ' : '';
      return `<div class="ap-option ${cls}">
        <label class="ap-option-main">
          <input type="checkbox" class="answer-check" data-index="${i}" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''}>
          <span class="ap-option-text">${renderChoice(q, i)}</span>
        </label>
        <div class="ap-option-side">
          ${badge ? `<span class="ap-pill ${right ? 'is-good' : 'is-warn'}">${badge}</span>` : ''}
          <button type="button" class="ap-unsure-btn ${unsure ? 'active' : ''}" data-unsure-index="${i}">مش متأكد؟</button>
        </div>
      </div>`;
    }).join('')}</div>`;
  }

  const prose = (text) => esc(text).replace(/(?:\d+(?:[.,]\d+)?\s*[+×÷=−]\s*)+\d+(?:[.,]\d+)?/g, (f) => `<bdi dir="ltr">${f}</bdi>`);

  function nativeSourceMarker(q) {
    const gaps = lesson(q).source_resolution?.original_capture_gaps || [];
    if (!gaps.length) return '';
    const cat = lesson(q).source_resolution?.category;
    const labels = {
      wording_discrepancy: 'الصياغة العربية الرسمية المصحّحة لسه مش متاحة؛ الظاهر للمذاكرة توضيح مستقل.',
      numeric_mapping_and_capture_evidence: 'الإجابة متاحة للمذاكرة؛ الناقص لقطة التصحيح الأصلية.',
      missing_or_misbound_media: 'الناقص لقطة أصلية مطابقة للموقف أو للتصحيح الرمادي.',
      incomplete_image_choices: 'الناقص صورة أو ترتيب الاختيار الأصلي والتصحيح الرمادي.',
      no_official_gray_correction: 'الناقص لقطة التصحيح الرمادي الرسمية.',
    };
    return `<details class="ap-source-gap"><summary>«دليل المصدر ناقص»</summary><p>${esc(labels[cat] || 'في جزء من الدليل الأصلي لسه ناقص.')}</p></details>`;
  }

  function sourceRepairNote(q) {
    const r = lesson(q).source_resolution;
    if (!r) return '';
    const orig = DATA.questions.find((x) => x.id === q.id);
    const ch = r.study_overrides || {};
    const wording = Object.hasOwn(ch, 'text') || Object.hasOwn(ch, 'options');
    const title = r.status === 'ready_with_labeled_reference_choices' ? 'صور اختيارات مرجعية مكتملة' : wording ? 'صياغة موضّحة للمذاكرة' : r.status === 'ready_with_labeled_reference_media' ? 'صورة مرجعية لنفس السؤال' : 'ملاحظة مراجعة المصدر';
    return `<details class="ap-source-note"><summary>${title}</summary><p>${esc(r.notice)}</p>${wording && orig ? `<p><strong>النص الأصلي:</strong> ${esc(orig.text)}</p>` : ''}${r.sources?.length ? `<p>${r.sources.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">مرجع ${i + 1}</a>`).join(' · ')}</p>` : ''}</details>`;
  }

  function renderCard(q) {
    const u = rt(q), d = draft(q), a = showingAttempt(q), allow = !exam() || state.exam.finished;
    const wc = wrongCount(q), vw = curVideoWidth();
    const statusPill = isMastered(q) ? '<span class="ap-pill is-good">متقن ✓</span>' : wc >= 2 ? `<span class="ap-pill is-warn">أخطأت ${wc}×</span>` : peekRec(q)?.everWrong ? '<span class="ap-pill is-warn">أخطأت فيه سابقًا</span>' : '';
    const subPrompt = lesson(q).display_sub_prompt || q.sub_prompt;

    let feedbackHtml = '';
    if (feedback(q) && q.gradeable) {
      const reasons = [];
      if (a) {
        if (q.numeric_answer != null && !a.correct) reasons.push(`إجابتك ${a.numeric || 'فارغة'}؛ الصحيح ${q.numeric_answer} ${q.numeric_unit}.`);
        else for (let i = 0; i < countOptions(q); i++) {
          const c = a.selected.includes(i), r = q.correct_option_indices.includes(i);
          if ((c && !r) || (!c && r)) {
            const label = hasImageChoices(q) ? `الصورة ${i + 1}` : `«${q.options[i]}»`;
            reasons.push(`${c ? 'اخترت زيادة' : 'فاتك'} ${label}${q.learning?.reasons?.[i] ? ': ' + q.learning.reasons[i] : '.'}`);
          }
        }
      }
      feedbackHtml = `<div class="ap-feedback ${a && !a.correct ? 'is-wrong' : ''}">
        <strong>${a ? (a.correct ? '✓ إجابة صحيحة' : 'خلّينا نفهم اللي فاتك') : 'الإجابات ظاهرة للمراجعة'}</strong>
        ${a?.assisted ? '<p style="margin:4px 0 0;font-size:.82rem">دي محاولة بمساعدة؛ جرّبها تاني من غير كشف الحل عشان تثبّت الفكرة.</p>' : ''}
        ${!a ? '<p style="margin:4px 0 0;font-size:.82rem">كشف الحل مش بيتحسب إجابة صح منك.</p>' : ''}
        ${reasons.length ? `<ul>${reasons.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      </div>
      ${q.learning?.explanation ? `<div class="ap-explanation"><h4>الفكرة ببساطة</h4><p>${prose(q.learning.explanation)}</p>${q.learning.logic ? `<p class="ap-logic-line">${prose(q.learning.logic)}</p>` : ''}${q.learning.law ? `<a href="https://www.gesetze-im-internet.de/stvo_2013/${esc(q.learning.law)}" target="_blank" rel="noopener">مرجع القاعدة — StVO</a>` : ''}</div>` : ''}`;
    }

    const unsureCount = a ? Object.values(peekRec(q)?.confidences || {}).filter((v) => v && v !== 'sure').length : 0;
    const evSrc = screenshotSource(q);
    return `<article class="ap-card ${u.evidence && allow ? 'has-evidence' : ''}" data-id="${esc(q.id)}" id="q-${esc(q.id)}">
      <div class="ap-card-head">
        <span class="ap-breadcrumb">القسم ${q.section_order} · ${esc(q.section)} / ${esc(q.subsection)}</span>
        <div class="ap-meta-pills">
          <span class="ap-pill">${q.numeric_answer != null ? 'رقمي' : hasImageChoices(q) ? 'صور' : q.video ? 'فيديو' : 'نصي'}</span>
          <span class="ap-pill is-code">${esc(q.question_id)}</span>
          ${statusPill}
          ${!exam() ? `<label class="ap-select-reveal"><input type="checkbox" class="select-reveal" ${state.revealSelected.includes(q.id) ? 'checked' : ''}> حدده لكشف الإجابة</label>` : ''}
        </div>
      </div>
      <h2 class="ap-q-title">${mark(q, q.text || q.neutral_title)}</h2>
      ${nativeSourceMarker(q)}
      ${sourceRepairNote(q)}
      ${!exam() && (q.learning?.key || q.learning?.hint) ? `<div class="ap-support-row">${q.learning?.key ? '<button type="button" class="ap-nudge-btn" data-action="nudge">محتاج زقة</button>' : ''}${q.learning?.hint ? '<button type="button" class="ap-secondary-btn" data-action="hint">تاخد فكرة الأول</button>' : ''}</div>` : ''}
      ${allow && q.learning?.key && (u.hint === 3 || feedback(q)) ? `<div class="ap-key-inset"><strong>${hasTeaching(q) ? 'المغزى: ' : 'تذكير: '}</strong>${mark(q, q.learning.key)}</div>` : ''}
      ${!exam() && u.hint > 0 && u.hint < 3 ? `<div class="ap-key-inset"><strong>${u.hint === 1 ? 'خد بالك من دي: ' : 'طرف الخيط: '}</strong>${esc(u.hint === 1 ? q.learning.hint : q.learning.recall || q.learning.hint)} <button type="button" class="ap-link-btn" data-action="hint">${u.hint === 1 ? 'زقّة كمان' : 'وريني المغزى'}</button></div>` : ''}
      <div class="ap-study-grid ${q.video ? 'with-video' : ''} ${vw >= 75 ? 'video-large' : ''}" style="--video-width:${vw}%;--video-max-width:${vw}%">
        ${renderMedia(q)}
        <div>
          ${subPrompt ? `<p class="ap-sub-prompt">${esc(subPrompt)}</p>` : ''}
          ${renderOptions(q)}
          <div class="ap-actions">
            ${!q.gradeable ? '<span class="ap-pill is-warn">بيانات الحل غير مكتملة</span>' : exam() ? (state.exam.finished ? '' : `<button type="button" class="ap-primary-btn" data-action="exam-save">${d.saved ? 'تم التثبيت ✓' : 'تثبيت الإجابة'}</button>`) : a ? `<button type="button" class="ap-primary-btn" data-action="next-q">السؤال التالي ←</button><button type="button" class="ap-secondary-btn" data-action="retry">جرّب تاني</button>` : '<button type="button" class="ap-primary-btn" data-action="grade">تحقق من إجابتي</button>'}
            ${!exam() ? `<button type="button" class="ap-secondary-btn" data-action="reveal">${revealed(q) ? 'إخفاء الحل' : 'كشف الحل'}</button>` : ''}
          </div>
          ${unsureCount ? `<p class="ap-key-inset" style="margin-top:10px">معلّم «مش متأكد؟» على ${unsureCount} اختيار — السؤال ده هيفضل في «راجع يا موكوس» لحد ما تثبّته.</p>` : ''}
          ${feedbackHtml}
          ${a ? `<details class="ap-note-box"><summary>ملاحظة شخصية</summary><textarea class="confidence-note" placeholder="اكتب ملاحظتك هنا…">${esc(peekRec(q)?.note || '')}</textarea></details>` : ''}
        </div>
      </div>
      ${allow ? `<div class="ap-tools-row">
        ${evSrc ? `<button type="button" class="ap-tool-chip ${u.evidence ? 'active' : ''}" data-action="evidence">${u.evidence ? 'إغلاق لقطة المصدر' : 'لقطة المصدر'}</button>` : ''}
        ${q.related?.length ? '<button type="button" class="ap-tool-chip" data-action="related">سؤال شبيه… إيه الفرق؟</button>' : ''}
        <button type="button" class="ap-tool-chip ${peekRec(q)?.manual ? 'active' : ''}" data-action="manual">${peekRec(q)?.manual ? '✓ مضاف لـ«راجع يا موكوس»' : 'ضيفه لـ«راجع يا موكوس»'}</button>
      </div>` : ''}
      ${u.evidence && allow && evSrc ? `<div class="ap-evidence-box"><img src="${esc(evSrc)}" alt="لقطة المصدر" loading="lazy" ${zoomAttrs(evSrc, 'لقطة السؤال ' + q.question_id)}></div>` : ''}
      ${u.related && allow && q.related?.length ? `<div class="ap-evidence-box">${q.related.map((r) => { const o = byQid.get(r.id); return `<div style="margin-bottom:8px"><strong>${esc(r.rule)}</strong> (${Math.round(r.score * 100)}%) — ${esc(o?.text || r.id)} <button type="button" class="ap-link-btn" data-action="compare" data-target="${esc(o?.id)}">قارن السؤالين جنب بعض</button></div>`; }).join('')}</div>` : ''}
    </article>`;
  }

  const sections = Array.from(new Set(Q.map((q) => q.section_order))).map((n) => ({
    n,
    name: Q.find((q) => q.section_order === n).section,
    subs: Array.from(new Set(Q.filter((q) => q.section_order === n).map((q) => q.topic_id))).map((t) => ({
      id: t,
      name: Q.find((q) => q.topic_id === t).subsection,
      qs: Q.filter((q) => q.topic_id === t),
    })),
  }));

  function renderSidebar() {
    const scope = Q.filter((q) => state.chosen.includes(q.id));
    const solved = scope.filter((q) => latest(q)).length;
    const clean = scope.filter((q) => latest(q) && !peekRec(q)?.everWrong).length;
    const wrong = scope.filter((q) => peekRec(q)?.everWrong).length;
    const mastered = scope.filter(isMastered).length;
    const dueCount = Q.filter(due).length;
    const pct = scope.length ? Math.round((solved / scope.length) * 100) : 0;

    $('#ring-pct').textContent = pct + '%';
    $('#ring-fill').style.strokeDashoffset = String(213.6 * (1 - pct / 100));
    $('#ring-title').textContent = `${solved} من ${scope.length} سؤال`;
    $('#ring-sub').textContent = guestMode ? 'وضع التصفح بدون حفظ' : `حساب ${user.name} · متزامن`;
    $('#stat-clean').textContent = clean;
    $('#stat-wrong').textContent = wrong;
    $('#stat-mastered').textContent = mastered;

    const db = $('#due-badge');
    db.textContent = dueCount;
    db.hidden = dueCount === 0;

    $('#sections-list').innerHTML = sections.map((s) => {
      const allS = s.subs.flatMap((x) => x.qs);
      const doneS = allS.filter((q) => latest(q)).length;
      const sp = allS.length ? Math.round((doneS / allS.length) * 100) : 0;
      const isAct = state.browse.section === String(s.n);
      return `<div>
        <button type="button" class="ap-sec-btn ${isAct ? 'active' : ''}" data-sec="${s.n}">
          <div class="ap-sec-top"><span>${s.n}. ${esc(s.name)}</span><small>${doneS}/${allS.length}</small></div>
          <div class="ap-sec-bar"><span style="width:${sp}%"></span></div>
        </button>
        ${isAct ? `<select class="ap-sub-select" data-sub-select="${s.n}"><option value="">كل المواضيع الفرعية</option>${s.subs.map((sub) => `<option value="${esc(sub.id)}" ${state.browse.topic === sub.id ? 'selected' : ''}>${esc(sub.name)} (${sub.qs.length})</option>`).join('')}</select>` : ''}
      </div>`;
    }).join('');
  }

  function render() {
    document.body.classList.toggle('dark', state.theme === 'dark');
    try { localStorage.setItem('gd-theme', state.theme); } catch {}
    $('#view-toggle').classList.toggle('active', state.focus);
    $('#view-toggle').textContent = state.focus ? 'تركيز ✓' : 'قائمة';

    $('#mode-training').classList.toggle('active', !reviewing && !exam());
    $('#mode-review').classList.toggle('active', reviewing && !exam());
    $('#mode-exam').classList.toggle('active', exam());

    $('#pref-highlights').checked = !!state.highlights;
    $('#pref-shuffle-q').checked = !!state.shuffleQuestions;
    $('#pref-shuffle-o').checked = !!state.shuffleOptions;
    $('#pref-reveal').value = state.defaultAnswers;

    renderSidebar();

    const list = filtered();
    if (!list.some((q) => q.id === focusId)) focusId = list[0]?.id || null;
    page = Math.min(page, Math.max(0, Math.ceil(list.length / PAGE_SIZE) - 1));
    state.lastPosition = { focusId, page, reviewing };

    const activeSecObj = sections.find((s) => String(s.n) === state.browse.section);
    $('#stage-title').textContent = exam() ? 'الاختبار التجريبي' : reviewing ? 'راجع يا موكوس — نثبّت اللي فاتك' : activeSecObj ? activeSecObj.name : 'كل الأقسام';
    $('#stage-count').textContent = `${list.length} سؤال`;
    const hasFilters = !!(query || kind !== 'all' || state.browse.section || state.browse.topic || state.browse.availability);
    $('#reset-filters-btn').hidden = !hasFilters;

    const revBanner = $('#review-banner');
    revBanner.hidden = !reviewing || exam();
    if (!revBanner.hidden) {
      revBanner.innerHTML = `<div><strong>راجع يا موكوس:</strong> ${Q.filter(due).length} سؤال مستحق الآن</div><button type="button" class="ap-secondary-btn" id="toggle-rev-topics">${reviewTopics ? 'المستحقة فقط' : '+ الأسئلة الشبيهة'}</button>`;
    }

    const exBanner = $('#exam-banner');
    exBanner.hidden = !exam();
    if (!exBanner.hidden) {
      const savedCnt = state.exam.scope.filter((id) => state.exam.answers[id]?.saved).length;
      if (state.exam.finished) {
        const rightCnt = state.exam.scope.filter((id) => score(byId.get(id), state.exam.answers[id] || { selected: [], numeric: '' })).length;
        const bySec = new Map();
        for (const id of state.exam.scope) {
          const q = byId.get(id), ans = state.exam.answers[id] || { selected: [], numeric: '' };
          if (!score(q, ans)) bySec.set(q.section, (bySec.get(q.section) || 0) + 1);
        }
        const breakdown = bySec.size ? `<ul class="ap-exam-breakdown">${[...bySec.entries()].sort((x, y) => y[1] - x[1]).map(([sec, c]) => `<li>${esc(sec)}: <strong>${c}</strong></li>`).join('')}</ul>` : '';
        exBanner.innerHTML = `<div><strong>النتيجة:</strong> ${rightCnt} / ${state.exam.scope.length} (${Math.round((rightCnt / Math.max(1, state.exam.scope.length)) * 100)}%)${breakdown}</div><button type="button" class="ap-primary-btn" id="new-exam-btn">اختبار جديد</button>`;
      } else {
        exBanner.innerHTML = `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><strong>${state.exam.simulated ? 'محاكاة امتحان 30 سؤال:' : 'الاختبار التجريبي:'}</strong> <span>ثبتّ ${savedCnt} من ${state.exam.scope.length}</span><span id="ap-exam-timer" class="ap-exam-timer" hidden></span></div><button type="button" class="ap-primary-btn" id="finish-exam-btn">إنهاء وإظهار النتيجة</button>`;
      }
    }
    syncExamTimer();

    const positions = new Map([...document.querySelectorAll('video[data-video]')].map((v) => [v.dataset.video, v.currentTime]));
    const visible = state.focus ? list.filter((q) => q.id === focusId) : list.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    $('#questions-host').innerHTML = visible.length ? visible.map(renderCard).join('') : '<div class="ap-empty">لا توجد أسئلة مطابقة للفلاتر الحالية.</div>';
    for (const v of document.querySelectorAll('video[data-video]')) {
      v.playbackRate = curVideoSpeed();
      const t = positions.get(v.dataset.video);
      if (t) v.addEventListener('loadedmetadata', () => { v.currentTime = t; }, { once: true });
    }

    const stepper = $('#stepper-nav');
    if (!list.length) { stepper.hidden = true; }
    else if (state.focus) {
      stepper.hidden = false;
      const idx = Math.max(0, list.findIndex((q) => q.id === focusId));
      $('#step-label').textContent = `${idx + 1} / ${list.length}`;
      $('#step-bar').style.width = `${Math.round(((idx + 1) / list.length) * 100)}%`;
      $('#step-prev').disabled = idx <= 0;
      $('#step-next').disabled = idx >= list.length - 1;
    } else {
      const totalPages = Math.ceil(list.length / PAGE_SIZE);
      stepper.hidden = totalPages <= 1;
      $('#step-label').textContent = `صفحة ${page + 1} / ${totalPages}`;
      $('#step-bar').style.width = `${Math.round(((page + 1) / totalPages) * 100)}%`;
      $('#step-prev').disabled = page <= 0;
      $('#step-next').disabled = page >= totalPages - 1;
    }
  }

  function syncExamTimer() {
    const el = $('#ap-exam-timer');
    clearInterval(examTimerId); examTimerId = null;
    if (!el || !exam() || !state.exam.simulated || state.exam.finished || !state.exam.startedAt) { if (el) el.hidden = true; return; }
    const update = () => {
      const rem = Math.max(0, (state.exam.durationSec || 2700) - Math.floor((Date.now() - state.exam.startedAt) / 1000));
      const mm = String(Math.floor(rem / 60)).padStart(2, '0'), ss = String(rem % 60).padStart(2, '0');
      el.hidden = false;
      el.textContent = `${mm}:${ss}`;
      if (rem === 0) { clearInterval(examTimerId); examTimerId = null; toast('انتهى وقت المحاكاة — يمكنك إنهاء الامتحان الآن.'); }
    };
    update();
    examTimerId = setInterval(update, 1000);
  }

  function replaceCard(q) {
    const el = document.getElementById('q-' + q.id);
    if (el) {
      const oldVid = el.querySelector('video[data-video]');
      const t = oldVid ? oldVid.currentTime : 0, wasPlaying = oldVid ? !oldVid.paused : false;
      el.outerHTML = renderCard(q);
      const newVid = document.getElementById('q-' + q.id)?.querySelector('video[data-video]');
      if (newVid) {
        newVid.playbackRate = curVideoSpeed();
        if (t) newVid.addEventListener('loadedmetadata', () => { newVid.currentTime = t; if (wasPlaying) newVid.play().catch(() => {}); }, { once: true });
      }
    }
    renderSidebar();
    save();
  }

  // --- Lightbox (True Enlargement) ---
  let zoom = { scale: 1, base: 0, region: null, natW: 0, natH: 0 };
  function computeZoomBase() {
    const stage = $('#lb-stage');
    if (!stage) return;
    const sw = Math.max(280, stage.clientWidth - 36);
    const sh = Math.max(240, stage.clientHeight - 36);
    const aspect = zoom.region != null ? 1.72 : zoom.natW / Math.max(1, zoom.natH);
    const maxNat = zoom.region != null ? 1400 : Math.max(zoom.natW * 2.6, 1100);
    zoom.base = Math.round(Math.min(sw, sh * aspect, maxNat));
  }
  function setZoom(percent, anchor) {
    const stage = $('#lb-stage'), old = zoom.scale;
    zoom.scale = Math.max(1, Math.min(4, percent / 100));
    const rect = stage.getBoundingClientRect();
    const rx = anchor ? anchor.x - rect.left : stage.clientWidth / 2;
    const ry = anchor ? anchor.y - rect.top : stage.clientHeight / 2;
    const cx = (stage.scrollLeft + rx) / old, cy = (stage.scrollTop + ry) / old;
    const el = $('#lb-content').firstElementChild;
    if (el) {
      el.style.width = Math.round(zoom.base * zoom.scale) + 'px';
      if (zoom.region != null) el.style.height = Math.round((zoom.base * zoom.scale) / 1.72) + 'px';
    }
    const pct = Math.round(zoom.scale * 100);
    $('#lb-range').value = String(pct);
    $('#lb-value').textContent = pct + '%';
    stage.classList.toggle('is-zoomed', zoom.scale > 1.02);
    for (const pb of document.querySelectorAll('.ap-lb-preset')) pb.classList.toggle('active', Math.abs(Number(pb.dataset.zoomPreset) - pct) < 8);
    stage.scrollLeft = Math.max(0, cx * zoom.scale - rx);
    stage.scrollTop = Math.max(0, cy * zoom.scale - ry);
  }
  function openZoom(src, alt, region) {
    zoom = { scale: 1, base: 0, region: region == null ? null : Number(region), natW: 0, natH: 0 };
    const content = $('#lb-content');
    content.innerHTML = zoom.region == null
      ? `<img src="${esc(src)}" alt="${esc(alt)}" draggable="false">`
      : `<div class="ap-image-strip"><img src="${esc(src)}" style="left:-${(2 - zoom.region) * 100}%" alt="${esc(alt)}" draggable="false"></div>`;
    $('#lb-title').textContent = alt;
    $('#image-dialog').showModal();
    const img = content.querySelector('img');
    const fit = () => {
      zoom.natW = img.naturalWidth || 800;
      zoom.natH = img.naturalHeight || 500;
      computeZoomBase();
      setZoom(zoom.region == null && zoom.base < 720 ? 150 : 100);
      $('#lb-stage').scrollTo(0, 0);
    };
    if (img.complete && img.naturalWidth) fit();
    else img.addEventListener('load', fit, { once: true });
  }

  let lbDrag = null;
  $('#lb-stage').addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    lbDrag = { x: e.clientX, y: e.clientY, left: $('#lb-stage').scrollLeft, top: $('#lb-stage').scrollTop, moved: false, inContent: !!e.target.closest('#lb-content') };
    $('#lb-stage').setPointerCapture(e.pointerId);
    $('#lb-stage').classList.add('dragging');
    e.preventDefault();
  });
  $('#lb-stage').addEventListener('pointermove', (e) => {
    if (!lbDrag) return;
    const dx = e.clientX - lbDrag.x, dy = e.clientY - lbDrag.y;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) lbDrag.moved = true;
    $('#lb-stage').scrollLeft = lbDrag.left - dx;
    $('#lb-stage').scrollTop = lbDrag.top - dy;
  });
  $('#lb-stage').addEventListener('pointerup', (e) => {
    if (!lbDrag) return;
    const wasClick = !lbDrag.moved && lbDrag.inContent;
    lbDrag = null;
    $('#lb-stage').classList.remove('dragging');
    if (wasClick) setZoom(zoom.scale > 1.2 ? 100 : 200, { x: e.clientX, y: e.clientY });
  });
  $('#lb-stage').addEventListener('pointercancel', () => { lbDrag = null; $('#lb-stage').classList.remove('dragging'); });
  $('#lb-stage').addEventListener('wheel', (e) => { e.preventDefault(); setZoom(zoom.scale * 100 + (e.deltaY < 0 ? 25 : -25), { x: e.clientX, y: e.clientY }); }, { passive: false });
  $('#lb-in').onclick = () => setZoom(zoom.scale * 100 + 25);
  $('#lb-out').onclick = () => setZoom(zoom.scale * 100 - 25);
  $('#lb-range').oninput = (e) => setZoom(Number(e.target.value));
  $('#lb-close').onclick = () => $('#image-dialog').close();
  $('#image-dialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  for (const pb of document.querySelectorAll('.ap-lb-preset')) pb.onclick = () => setZoom(Number(pb.dataset.zoomPreset));

  // --- Event Wiring ---
  function closeSidebar() { $('#sidebar').classList.remove('open'); $('#sidebar-scrim').hidden = true; $('#sidebar-toggle').setAttribute('aria-expanded', 'false'); }
  $('#sidebar-toggle').onclick = () => { const open = $('#sidebar').classList.toggle('open'); $('#sidebar-scrim').hidden = !open; $('#sidebar-toggle').setAttribute('aria-expanded', String(open)); };
  $('#sidebar-close').onclick = closeSidebar;
  $('#sidebar-scrim').onclick = closeSidebar;

  $('#theme-toggle').onclick = () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; render(); save(); };
  $('#view-toggle').onclick = () => { state.focus = !state.focus; render(); save(); };
  $('#mode-training').onclick = () => { state.mode = 'training'; reviewing = false; render(); save(); };
  $('#mode-review').onclick = () => { state.mode = 'training'; reviewing = true; render(); save(); };
  $('#mode-exam').onclick = () => {
    const scope = filtered().filter((q) => q.gradeable).map((q) => q.id);
    if (!scope.length) { toast('لا توجد أسئلة قابلة للتصحيح في العرض الحالي.'); return; }
    state.exam = { scope, answers: {}, finished: false };
    state.mode = 'exam'; reviewing = false; page = 0; render(); save();
  };
  function pickRandom(arr, n) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); }
  $('#start-sim-exam').onclick = () => {
    const g = Q.filter((q) => q.gradeable);
    const basic = pickRandom(g.filter((q) => String(q.question_id).startsWith('1.')), 20);
    const add = pickRandom(g.filter((q) => String(q.question_id).startsWith('2.')), 10);
    const picked = [...basic, ...add].map((q) => q.id);
    if (!picked.length) { toast('لا توجد أسئلة كافية للمحاكاة.'); return; }
    state.exam = { scope: picked, answers: {}, finished: false, simulated: true, startedAt: Date.now(), durationSec: 45 * 60 };
    state.mode = 'exam'; reviewing = false; comparison = null; page = 0; $('#prefs-popover').hidden = true; render(); save();
    toast('بدأ امتحان محاكاة 30 سؤال (20 أساسي + 10 إضافي)');
  };

  $('#search-input').oninput = (e) => { query = e.target.value.trim(); $('#search-clear').hidden = !query; page = 0; render(); };
  $('#search-clear').onclick = () => { query = ''; $('#search-input').value = ''; $('#search-clear').hidden = true; page = 0; render(); };
  $('#reset-filters-btn').onclick = () => { query = ''; kind = 'all'; state.browse = { section: '', topic: '', availability: '' }; $('#search-input').value = ''; $('#search-clear').hidden = true; for (const c of document.querySelectorAll('#kind-chips .ap-chip')) c.classList.toggle('active', c.dataset.kind === 'all'); for (const c of document.querySelectorAll('#avail-chips .ap-chip')) c.classList.toggle('active', c.dataset.avail === ''); page = 0; render(); save(); };

  $('#kind-chips').onclick = (e) => { const b = e.target.closest('[data-kind]'); if (!b) return; kind = b.dataset.kind; for (const c of document.querySelectorAll('#kind-chips .ap-chip')) c.classList.toggle('active', c === b); page = 0; render(); };
  $('#avail-chips').onclick = (e) => { const b = e.target.closest('[data-avail]'); if (!b) return; state.browse.availability = b.dataset.avail; for (const c of document.querySelectorAll('#avail-chips .ap-chip')) c.classList.toggle('active', c === b); page = 0; render(); save(); };
  $('#sections-list').onclick = (e) => { const b = e.target.closest('[data-sec]'); if (!b) return; state.browse.section = state.browse.section === b.dataset.sec ? '' : b.dataset.sec; state.browse.topic = ''; page = 0; render(); save(); };
  $('#sections-list').onchange = (e) => { const sel = e.target.closest('[data-sub-select]'); if (!sel) return; state.browse.topic = sel.value; page = 0; render(); save(); };

  $('#prefs-btn').onclick = (e) => { e.stopPropagation(); const p = $('#prefs-popover'); p.hidden = !p.hidden; $('#prefs-btn').setAttribute('aria-expanded', String(!p.hidden)); };
  document.addEventListener('click', (e) => { if (!e.target.closest('.ap-popover-wrap')) { $('#prefs-popover').hidden = true; $('#prefs-btn').setAttribute('aria-expanded', 'false'); } });
  $('#pref-highlights').onchange = (e) => { state.highlights = e.target.checked; render(); save(); };
  $('#pref-shuffle-q').onchange = (e) => { state.shuffleQuestions = e.target.checked; render(); save(); };
  $('#pref-shuffle-o').onchange = (e) => { state.shuffleOptions = e.target.checked; render(); save(); };
  $('#pref-reveal').onchange = (e) => { state.defaultAnswers = e.target.value; render(); save(); };
  $('#pref-extra-avail').onchange = (e) => { state.browse.availability = e.target.value; page = 0; render(); save(); };

  // Footer Accent Color Palette
  for (const sw of document.querySelectorAll('.ap-swatch[data-accent-pick]')) {
    sw.addEventListener('click', () => {
      const pick = sw.dataset.accentPick;
      if (pick === 'custom') return;
      state.accentTheme = pick;
      try { localStorage.setItem('gd-accent-theme', pick); } catch {}
      applyAccent(pick, state.accentCustom);
      save();
    });
  }
  $('#custom-accent-input')?.addEventListener('input', (e) => {
    const hex = e.target.value;
    state.accentTheme = 'custom';
    state.accentCustom = hex;
    try { localStorage.setItem('gd-accent-theme', 'custom'); localStorage.setItem('gd-accent-custom', hex); } catch {}
    applyAccent('custom', hex);
    save();
  });

  function stepDelta(delta) {
    const list = filtered();
    if (state.focus) {
      const i = list.findIndex((q) => q.id === focusId);
      if (list[i + delta]) { focusId = list[i + delta].id; render(); save(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    } else {
      page = Math.max(0, page + delta);
      render(); save(); window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
  $('#step-prev').onclick = () => stepDelta(-1);
  $('#step-next').onclick = () => stepDelta(1);

  document.addEventListener('click', (e) => {
    const z = e.target.closest('[data-zoom]');
    if (z) { e.preventDefault(); openZoom(z.dataset.zoom, z.dataset.alt, z.dataset.region); return; }
    if (e.target.closest('#toggle-rev-topics')) { reviewTopics = !reviewTopics; page = 0; render(); return; }
    if (e.target.closest('#finish-exam-btn')) {
      for (const id of state.exam.scope) {
        const q = byId.get(id), d = state.exam.answers[id] || { selected: [], numeric: '', unsure: [], note: '' };
        if (!answered(q, d)) continue;
        recordAttempt(q, d, false); updateSchedule(q);
      }
      state.exam.finished = true; render(); save(); return;
    }
    if (e.target.closest('#new-exam-btn')) { $('#mode-exam').click(); return; }

    const ub = e.target.closest('[data-unsure-index]');
    if (ub) {
      const el = ub.closest('.ap-card'); if (!el) return;
      const q = byId.get(el.dataset.id), idx = Number(ub.dataset.unsureIndex), d = draft(q);
      const graded = (!exam() && !!showingAttempt(q)) || (exam() && state.exam.finished);
      if (graded) {
        const r = rec(q), cur = r.confidences?.[idx] && r.confidences[idx] !== 'sure';
        r.confidences = { ...(r.confidences || {}), [idx]: cur ? 'sure' : 'hesitant' };
        updateSchedule(q);
        replaceCard(q);
        return;
      }
      const on = d.unsure.includes(idx);
      d.unsure = on ? d.unsure.filter((x) => x !== idx) : [...d.unsure, idx];
      ub.classList.toggle('active', !on);
      save(); return;
    }

    const b = e.target.closest('[data-action]');
    if (!b) return;
    const el = b.closest('.ap-card'); if (!el) return;
    const q = byId.get(el.dataset.id), u = rt(q), d = draft(q), act = b.dataset.action;

    if (act === 'vid-play') { const v = el.querySelector('video[data-video]'); if (v) { if (v.paused) { v.playbackRate = curVideoSpeed(); v.play().catch(() => {}); } else v.pause(); } return; }
    if (act === 'vid-restart') { const v = el.querySelector('video[data-video]'); if (v) { v.currentTime = 0; v.playbackRate = curVideoSpeed(); v.play().catch(() => {}); } return; }
    if (act === 'vid-back') { const v = el.querySelector('video[data-video]'); if (v) v.currentTime = Math.max(0, (v.currentTime || 0) - 2); return; }
    if (act === 'vid-fwd') { const v = el.querySelector('video[data-video]'); if (v) v.currentTime = Math.min(v.duration || 999, (v.currentTime || 0) + 2); return; }
    if (act === 'vid-speed') {
      const speeds = [1, 0.75, 0.5], next = speeds[(speeds.indexOf(curVideoSpeed()) + 1) % speeds.length];
      state.videoSpeed = next;
      for (const v of document.querySelectorAll('video[data-video]')) v.playbackRate = next;
      for (const sb of document.querySelectorAll('[data-action="vid-speed"]')) sb.textContent = next + 'x';
      save(); toast('سرعة الفيديو: ' + next + 'x'); return;
    }
    if (act === 'vid-size') {
      const w = normVideoWidth(b.dataset.width);
      state.videoWidth = w;
      for (const g of document.querySelectorAll('.ap-study-grid.with-video')) { g.style.setProperty('--video-width', w + '%'); g.style.setProperty('--video-max-width', w + '%'); g.classList.toggle('video-large', w >= 75); }
      for (const sb of document.querySelectorAll('.ap-vid-size-btn')) sb.classList.toggle('active', Number(sb.dataset.width) === w);
      save(); return;
    }
    if (act === 'grade') { if (!answered(q, d)) { toast('اختر إجابتك أولًا.'); return; } recordAttempt(q, d, u.assisted || revealed(q)); u.hint = 0; replaceCard(q); return; }
    if (act === 'next-q') { stepDelta(1); return; }
    if (act === 'retry') { u.draft = { selected: [], numeric: '', unsure: [] }; u.hide = true; u.reveal = false; u.hint = 0; rec(q).lastDisplayHidden = true; retrying.add(q.id); replaceCard(q); return; }
    if (act === 'exam-save') { if (!answered(q, d)) { toast('أجب أولًا ثم ثبّت.'); return; } d.saved = true; replaceCard(q); return; }
    if (act === 'nudge') { u.hint = u.hint === 3 ? 0 : 3; if (u.hint === 3) u.assisted = true; replaceCard(q); return; }
    if (act === 'hint') { u.hint = u.hint >= 3 ? 0 : u.hint + 1; u.assisted = true; replaceCard(q); return; }
    if (act === 'reveal') { u.reveal = !revealed(q); u.hide = !u.reveal; if (u.reveal) u.assisted = true; replaceCard(q); return; }
    if (act === 'evidence') { u.evidence = !u.evidence; replaceCard(q); return; }
    if (act === 'related') { u.related = !u.related; replaceCard(q); return; }
    if (act === 'manual') { rec(q).manual = !rec(q).manual; replaceCard(q); return; }
    if (act === 'compare') {
      const other = byId.get(b.dataset.target); if (!other) return;
      const rule = q.related?.find((r) => r.id === other.question_id);
      comparison = { a: q.id, b: other.id, rule };
      comparisonAnswers = false;
      renderComparison();
      $('#comparison-area').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  function renderComparison() {
    const area = $('#comparison-area');
    if (!comparison || (exam() && !state.exam.finished)) { area.hidden = true; area.innerHTML = ''; return; }
    const a = byId.get(comparison.a), b = byId.get(comparison.b), r = comparison.rule || {};
    const mini = (q) => `<div class="ap-compare-card"><small>${esc(q.subsection)} · ${esc(q.question_id)}</small><h3>${mark(q, q.text, comparisonAnswers)}</h3>${renderMedia(q)}<div class="ap-options">${q.options.map((_, i) => `<div class="ap-option ${comparisonAnswers && q.correct_option_indices.includes(i) ? 'correct' : ''}"><span class="ap-option-text">${renderChoice(q, i, comparisonAnswers)}</span></div>`).join('')}</div>${comparisonAnswers && q.learning?.key ? `<div class="ap-key-inset">${mark(q, q.learning.key, true)}</div>` : ''}${comparisonAnswers && q.learning?.explanation ? `<p style="font-size:.86rem;margin-top:8px">${prose(q.learning.explanation)}</p>` : ''}</div>`;
    area.hidden = false;
    area.innerHTML = `<div class="ap-sheet-head"><strong>السؤالين جنب بعض${r.rule ? ' — ' + esc(r.rule) : ''}</strong><button type="button" class="ap-icon-btn" id="close-cmp">✕</button></div>${r.common ? `<p style="font-size:.86rem;margin:4px 0"><strong>وجه الشبه:</strong> ${esc(r.common)}</p>` : ''}${r.difference ? `<p style="font-size:.86rem;margin:4px 0"><strong>إيه اللي بيغيّر الإجابة؟</strong> ${esc(r.difference)}</p>` : ''}<div style="margin:10px 0"><button type="button" class="ap-secondary-btn" id="toggle-cmp-ans">${comparisonAnswers ? 'إخفاء التصحيح' : 'إظهار تصحيح السؤالين'}</button></div><div class="ap-compare-grid">${mini(a)}${mini(b)}</div>`;
    $('#close-cmp').onclick = () => { comparison = null; renderComparison(); };
    $('#toggle-cmp-ans').onclick = () => { comparisonAnswers = !comparisonAnswers; renderComparison(); };
  }

  document.addEventListener('change', (e) => {
    const card = e.target.closest('.ap-card'); if (!card) return;
    const q = byId.get(card.dataset.id), d = draft(q);
    if (e.target.matches('.answer-check')) {
      const i = Number(e.target.dataset.index);
      d.selected = e.target.checked ? [...new Set([...d.selected, i])] : d.selected.filter((x) => x !== i);
      e.target.closest('.ap-option').classList.toggle('selected', e.target.checked);
      save();
    } else if (e.target.matches('.select-reveal')) {
      state.revealSelected = e.target.checked ? [...new Set([...state.revealSelected, q.id])] : state.revealSelected.filter((x) => x !== q.id);
      if (e.target.checked && state.defaultAnswers === 'selected') rt(q).assisted = true;
      replaceCard(q);
    }
  });
  document.addEventListener('input', (e) => {
    const card = e.target.closest('.ap-card'); if (!card) return;
    const q = byId.get(card.dataset.id), d = draft(q);
    if (e.target.matches('.numeric')) { d.numeric = e.target.value; save(); }
    if (e.target.matches('.confidence-note')) { rec(q).note = e.target.value; save(); }
  });

  for (const ev of ['play', 'pause', 'ended']) {
    document.addEventListener(ev, (e) => {
      const v = e.target;
      if (!v?.matches?.('video[data-video]')) return;
      if (ev === 'play') v.playbackRate = curVideoSpeed();
      const btn = v.closest('.ap-media-card')?.querySelector('[data-action="vid-play"]');
      if (!btn) return;
      const playing = !v.paused && !v.ended;
      btn.innerHTML = playing ? ICON_PAUSE + '<span>إيقاف</span>' : ICON_PLAY + '<span>تشغيل</span>';
      btn.classList.toggle('is-playing', playing);
    }, true);
  }

  // --- Account, Admin, Tree & Shortcuts Sheets ---
  const accDlg = $('#account-dialog');
  $('#account-btn').onclick = () => accDlg.showModal();
  $('#acc-close').onclick = () => accDlg.close();
  accDlg.addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  $('#signin-form').onsubmit = async (e) => {
    e.preventDefault();
    $('#signin-submit').disabled = true;
    $('#signin-msg').textContent = 'جاري التحقق…';
    try {
      const auth = await api('signin', { username: $('#signin-user').value.trim(), password: $('#signin-pass').value });
      setToken(auth.token);
      location.reload();
    } catch (err) {
      $('#signin-msg').textContent = err.message || 'بيانات الدخول غير صحيحة.';
      $('#signin-submit').disabled = false;
    }
  };

  $('#acc-sync-now').onclick = async () => { await drainCloudSave(); toast('تمت المزامنة مع السحابة ✓'); };
  $('#acc-signout').onclick = async () => {
    try {
      await drainCloudSave();
      await api('signout', {});
      clearToken();
      if (storageKey) { localStorage.removeItem(storageKey); localStorage.removeItem(storageKey + '-pending'); }
      location.reload();
    } catch (err) { $('#acc-msg').textContent = err.message; }
  };
  $('#acc-export').onclick = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...state }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'fahren-apple-progress.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('#acc-import').onclick = () => $('#acc-import-file').click();
  $('#acc-import-file').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const incoming = JSON.parse(await file.text());
      if (incoming.version !== 3 || !incoming.records) throw Error();
      state = migrate(incoming); render(); save(); toast('تم استيراد التقدم ✓');
    } catch { toast('ملف غير صالح.'); }
    e.target.value = '';
  };
  $('#acc-reset').onclick = () => {
    if ($('#acc-reset').dataset.ok !== 'yes') { $('#acc-reset').dataset.ok = 'yes'; $('#acc-reset').textContent = 'اضغط تأكيد المسح'; return; }
    state = fresh(); render(); save(); $('#acc-reset').dataset.ok = ''; $('#acc-reset').textContent = 'مسح التقدم الحالي'; toast('تم مسح التقدم.');
  };

  const admDlg = $('#admin-dialog');
  async function refreshUsers() {
    $('#adm-msg').textContent = 'جاري التحميل…';
    try {
      const res = await api('admin/users');
      $('#adm-msg').textContent = '';
      $('#adm-users-list').innerHTML = (res.users || []).map((u) => `<div class="ap-admin-row" data-uname="${esc(u.username)}"><div><strong>${esc(u.username)}</strong> <span class="ap-pill">${u.role === 'admin' ? 'مسؤول' : 'حساب'}</span></div><div><button type="button" class="ap-secondary-btn adm-pw">تغيير السر</button>${u.username.toLowerCase() === 'm' ? '' : ' <button type="button" class="ap-danger-btn adm-del">حذف</button>'}</div></div>`).join('');
    } catch (err) { $('#adm-msg').textContent = err.message; }
  }
  $('#acc-admin-open').onclick = () => { accDlg.close(); admDlg.showModal(); refreshUsers(); };
  $('#adm-close').onclick = () => admDlg.close();
  $('#adm-add-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('admin/users', { username: $('#adm-new-user').value.trim(), password: $('#adm-new-pass').value });
      e.target.reset(); $('#adm-msg').textContent = 'تمت الإضافة ✓'; refreshUsers();
    } catch (err) { $('#adm-msg').textContent = err.message; }
  };
  $('#adm-users-list').onclick = async (e) => {
    const row = e.target.closest('.ap-admin-row'); if (!row) return;
    const uname = row.dataset.uname;
    if (e.target.closest('.adm-pw')) {
      const pw = prompt(`كلمة السر الجديدة للحساب «${uname}»:`);
      if (!pw) return;
      try { await api('admin/users/password', { username: uname, password: pw }); $('#adm-msg').textContent = 'تم التحديث ✓'; } catch (err) { $('#adm-msg').textContent = err.message; }
    } else if (e.target.closest('.adm-del')) {
      if (!confirm(`حذف «${uname}»؟`)) return;
      try { await api('admin/users/delete', { username: uname }); refreshUsers(); } catch (err) { $('#adm-msg').textContent = err.message; }
    }
  };

  // Tree picker (complete 1,169 catalog)
  const treeDlg = $('#tree-dialog');
  function renderTreeModal() {
    const chosen = new Set(state.treeChosen);
    const qNeed = fold(treeQuery);
    $('#tree-host').innerHTML = sections.map((s) => {
      const qs = s.subs.flatMap((x) => x.qs).filter((q) => !qNeed || fold(`${q.question_id} ${q.text} ${s.name}`).includes(qNeed));
      if (!qs.length) return '';
      return `<details ${qNeed ? 'open' : ''}><summary><input type="checkbox" data-tree-sec="${s.n}" ${qs.every((q) => chosen.has(q.id)) ? 'checked' : ''}><span>${s.n}. ${esc(s.name)} (${qs.length})</span></summary>${qs.map((q) => `<label class="ap-tree-q"><input type="checkbox" data-tree-q="${esc(q.id)}" ${chosen.has(q.id) ? 'checked' : ''}><span>${esc(q.question_id)} — ${esc(q.neutral_title || q.text)}${peekRec(q)?.everWrong ? ' <span class="ap-tree-wrong">• أخطأت فيه</span>' : ''}</span></label>`).join('')}</details>`;
    }).join('');
    $('#tree-status').textContent = `${state.treeChosen.length} سؤال محدد`;
  }
  $('#tree-open').onclick = () => { renderTreeModal(); treeDlg.showModal(); };
  $('#tree-close').onclick = () => treeDlg.close();
  $('#tree-search').oninput = (e) => { treeQuery = e.target.value; renderTreeModal(); };
  $('#tree-clear').onclick = () => { state.treeChosen = []; renderTreeModal(); };
  $('#tree-all').onchange = (e) => { state.treeChosen = e.target.checked ? Q.map((q) => q.id) : []; renderTreeModal(); };
  $('#tree-host').onchange = (e) => {
    const set = new Set(state.treeChosen);
    if (e.target.dataset.treeQ) { if (e.target.checked) set.add(e.target.dataset.treeQ); else set.delete(e.target.dataset.treeQ); }
    if (e.target.dataset.treeSec) { for (const q of Q.filter((x) => x.section_order === Number(e.target.dataset.treeSec))) { if (e.target.checked) set.add(q.id); else set.delete(q.id); } }
    state.treeChosen = [...set]; renderTreeModal();
  };
  $('#tree-apply').onclick = () => { state.chosen = [...state.treeChosen]; reviewing = false; page = 0; treeDlg.close(); render(); save(); };
  $('#tree-review-add').onclick = () => { for (const id of state.treeChosen) rec(id).manual = true; treeDlg.close(); render(); save(); toast('تمت الإضافة لـ«راجع يا موكوس» ✓'); };

  const scDlg = $('#shortcuts-dialog');
  $('#shortcuts-btn').onclick = () => scDlg.showModal();
  $('#sc-close').onclick = () => scDlg.close();

  function activeCardEl() {
    if (state.focus) return document.querySelector('#questions-host .ap-card');
    if (activeQid) { const el = document.querySelector(`#questions-host .ap-card[data-id="${CSS.escape(activeQid)}"]`); if (el) return el; }
    return document.querySelector('#questions-host .ap-card');
  }

  function jumpBy(pred, emptyMsg) {
    const list = filtered(); if (!list.length) return;
    const curId = state.focus ? focusId : activeCardEl()?.dataset.id;
    const start = Math.max(0, list.findIndex((q) => q.id === curId));
    let targetIdx = -1;
    for (let s = 1; s <= list.length; s++) { const idx = (start + s) % list.length; if (pred(list[idx])) { targetIdx = idx; break; } }
    if (targetIdx < 0) { toast(emptyMsg); return; }
    const target = list[targetIdx];
    if (state.focus) { focusId = target.id; render(); save(); }
    else { page = Math.floor(targetIdx / PAGE_SIZE); render(); save(); activeQid = target.id; document.getElementById('q-' + target.id)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  }

  document.addEventListener('keydown', (e) => {
    const imgDlg = $('#image-dialog');
    if (imgDlg?.open) {
      if (e.code === 'Equal' || e.code === 'NumpadAdd') { e.preventDefault(); $('#lb-in').click(); return; }
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') { e.preventDefault(); $('#lb-out').click(); return; }
      if (e.code === 'Digit0' || e.code === 'Numpad0') { e.preventDefault(); setZoom(100); return; }
      if (e.code === 'KeyZ') { e.preventDefault(); imgDlg.close(); return; }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches('input,textarea,select')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.code === 'Slash' && e.shiftKey) { e.preventDefault(); if (scDlg.open) scDlg.close(); else scDlg.showModal(); return; }
    if (document.querySelector('dialog[open]')) return;

    if (e.code === 'Slash') { e.preventDefault(); $('#search-input').focus(); $('#search-input').select(); return; }
    if (e.code === 'KeyD') { e.preventDefault(); $('#theme-toggle').click(); return; }
    if (e.code === 'KeyF') { e.preventDefault(); $('#view-toggle').click(); return; }
    if (e.code === 'KeyW') { e.preventDefault(); (reviewing ? $('#mode-training') : $('#mode-review')).click(); return; }
    if (e.code === 'KeyT') { e.preventDefault(); (exam() ? $('#mode-training') : $('#mode-exam')).click(); return; }
    if (e.code === 'KeyL') { e.preventDefault(); state.highlights = !state.highlights; render(); save(); return; }
    if (e.code === 'KeyX') { e.preventDefault(); $('#reset-filters-btn').click(); return; }
    if (e.code === 'KeyQ') { e.preventDefault(); $('#tree-open').click(); return; }
    if (e.key === 'Home') { e.preventDefault(); const list = filtered(); if (list.length) { focusId = list[0].id; page = 0; render(); save(); } return; }
    if (e.key === 'End') { e.preventDefault(); const list = filtered(); if (list.length) { focusId = list.at(-1).id; page = Math.max(0, Math.ceil(list.length / PAGE_SIZE) - 1); render(); save(); } return; }
    if (e.code === 'BracketRight') { e.preventDefault(); jumpBy((q) => (exam() ? !state.exam.answers[q.id]?.saved : !showingAttempt(q)), 'كل الأسئلة مجاوبة ✓'); return; }
    if (e.code === 'BracketLeft') { e.preventDefault(); jumpBy((q) => due(q) || !!peekRec(q)?.everWrong, 'مفيش أسئلة للمراجعة هنا ✓'); return; }
    if (e.key === 'ArrowLeft' || e.code === 'KeyN') { e.preventDefault(); stepDelta(1); return; }
    if (e.key === 'ArrowRight' || e.code === 'KeyP') { e.preventDefault(); stepDelta(-1); return; }

    const cardEl = activeCardEl();
    if (!cardEl) return;
    if (e.code === 'KeyJ' || e.code === 'KeyK') {
      e.preventDefault();
      const cards = [...document.querySelectorAll('#questions-host .ap-card')];
      const idx = cards.findIndex((c) => c.dataset.id === activeQid);
      const next = cards[Math.max(0, Math.min(cards.length - 1, (idx < 0 ? 0 : idx) + (e.code === 'KeyJ' ? 1 : -1)))];
      if (next) { activeQid = next.dataset.id; for (const c of cards) c.classList.toggle('kb-active', c === next); next.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
      return;
    }
    if (e.code === 'Space') { const v = cardEl.querySelector('video[data-video]'); if (v) { e.preventDefault(); if (v.paused) v.play().catch(() => {}); else v.pause(); } return; }
    if (e.code === 'KeyV') { cardEl.querySelector('[data-action="vid-restart"]')?.click(); return; }
    if (e.code === 'KeyB') { cardEl.querySelector('[data-action="vid-speed"]')?.click(); return; }
    if (e.code === 'Comma') { cardEl.querySelector('[data-action="vid-back"]')?.click(); return; }
    if (e.code === 'Period') { cardEl.querySelector('[data-action="vid-fwd"]')?.click(); return; }
    if (e.code === 'KeyZ') { const z = cardEl.querySelector('[data-zoom]'); if (z) { e.preventDefault(); z.click(); } return; }
    if (e.code === 'KeyO') { const det = cardEl.querySelector('.ap-note-box'); if (det) { e.preventDefault(); det.open = true; det.querySelector('textarea')?.focus(); } return; }
    if (e.code === 'KeyU') {
      e.preventDefault();
      const ubs = cardEl.querySelectorAll('[data-unsure-index]');
      if (lastOptionPos != null && ubs[lastOptionPos]) ubs[lastOptionPos].click();
      else ubs[0]?.click();
      return;
    }
    const num = /^Digit([1-4])$/.exec(e.code) || /^Numpad([1-4])$/.exec(e.code);
    if (num) {
      const pos = Number(num[1]) - 1;
      if (e.shiftKey) { e.preventDefault(); cardEl.querySelectorAll('[data-unsure-index]')[pos]?.click(); return; }
      const chks = cardEl.querySelectorAll('.answer-check');
      if (chks[pos] && !chks[pos].disabled) { e.preventDefault(); lastOptionPos = pos; chks[pos].click(); }
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); cardEl.querySelector('[data-action="next-q"], [data-action="grade"], [data-action="exam-save"]')?.click(); return; }
    const actMap = { KeyH: 'hint', KeyG: 'nudge', KeyA: 'reveal', KeyM: 'manual', KeyS: 'evidence', KeyC: 'related', KeyR: 'retry' };
    if (actMap[e.code]) { const btn = cardEl.querySelector(`[data-action="${actMap[e.code]}"]`); if (btn) { e.preventDefault(); btn.click(); } }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushKeepalive();
    else if (user && !guestMode && !pending && !saveFailed && Date.now() - lastRemoteCheck > 30000) {
      lastRemoteCheck = Date.now();
      api('session').then((s) => {
        if (s?.user && s.updated_at && s.progress && (!lastServerUpdatedAt || s.updated_at > lastServerUpdatedAt)) {
          lastServerUpdatedAt = s.updated_at;
          state = migrate(s.progress);
          render();
        }
      }).catch(() => {});
    }
  });
  window.addEventListener('pagehide', flushKeepalive);

  render();
})();
