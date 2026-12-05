/* Hybrid Bootloader: Guest Mode (no password, no backend, no tracking) + Optional Sign-In Sync */
window.FAHREN_ACCOUNT_READY = (async () => {
  try {
    if (localStorage.getItem('gd-theme') === 'dark') document.body.classList.add('dark');
  } catch {}

  const $ = (s) => document.querySelector(s);
  const gate = $('#auth-gate');
  const appRoot = $('#app-root');
  const gateMsg = $('#gate-message');
  const status = $('#account-status');
  const apiBase = 'https://ajrdeeugsvokjwntpuap.supabase.co/functions/v1/s-v4';
  const tokenKey = 'fahren-online-session:' + apiBase;

  let user = null;
  let pending = null;
  let timer = null;
  let chain = Promise.resolve();
  let failed = false;
  let lastServerUpdatedAt = '';
  let lastRemoteCheck = 0;

  function getToken() {
    try { return localStorage.getItem(tokenKey) || sessionStorage.getItem(tokenKey); } catch { return null; }
  }
  function setToken(t) {
    try { localStorage.setItem(tokenKey, t); } catch {}
    try { sessionStorage.setItem(tokenKey, t); } catch {}
  }
  function clearToken() {
    try { localStorage.removeItem(tokenKey); } catch {}
    try { sessionStorage.removeItem(tokenKey); } catch {}
  }

  async function api(path, data) {
    const token = getToken();
    const r = await fetch(apiBase + '/api/' + path, {
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}),
    });
    const body = await r.json();
    if (!r.ok) throw Error(body.error || 'حصل خطأ في الطلب.');
    return body;
  }

  function applyGuestUi() {
    window.FAHREN_GUEST_MODE = true;
    window.FAHREN_AUTHENTICATED = true;
    window.FAHREN_USER_ROLE = 'guest';
    window.FAHREN_INITIAL_STATE = null;
    const hide = (sel) => { const el = $(sel); if (el) el.hidden = true; };
    const show = (sel) => { const el = $(sel); if (el) el.hidden = false; };
    hide('.account-bar');
    hide('#account-user');
    hide('#account-signout');
    hide('#account-retry');
    hide('#admin-open');
    hide('#export');
    hide('#import');
    hide('#reset');
    show('#account-signin');
    if (gate) gate.hidden = true;
    if (appRoot) appRoot.hidden = false;
  }

  function drain() {
    clearTimeout(timer);
    if (!pending || !user) return chain;
    const progress = pending;
    pending = null;
    chain = chain.catch(() => {}).then(async () => {
      try {
        const res = await api('progress', { progress });
        if (res?.updated_at) lastServerUpdatedAt = res.updated_at;
        failed = false;
        if (status) status.textContent = 'تقدمك اتحفظ في حسابك';
      } catch (e) {
        failed = true;
        if (!pending) pending = progress;
        if (status) status.textContent = 'التقدم محفوظ هنا؛ مزامنة الحساب محتاجة إعادة محاولة';
        throw e;
      }
    });
    return chain;
  }

  function flushKeepalive() {
    if (!user) return;
    const dirtyKey = window.FAHREN_STORAGE_KEY + '-pending';
    let payload = pending;
    if (!payload && localStorage.getItem(dirtyKey) === 'yes') {
      try { payload = JSON.parse(localStorage.getItem(window.FAHREN_STORAGE_KEY) || 'null'); } catch {}
    }
    if (!payload) return;
    const token = getToken();
    if (!token) return;
    clearTimeout(timer);
    pending = null;
    try {
      fetch(apiBase + '/api/progress', {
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

  async function checkRemoteUpdate() {
    if (!user || pending || failed) return;
    const dirtyKey = window.FAHREN_STORAGE_KEY + '-pending';
    if (localStorage.getItem(dirtyKey) === 'yes') return;
    const now = Date.now();
    if (now - lastRemoteCheck < 30000) return;
    lastRemoteCheck = now;
    try {
      const session = await api('session');
      if (session?.user && session.updated_at && session.progress && (!lastServerUpdatedAt || session.updated_at > lastServerUpdatedAt)) {
        lastServerUpdatedAt = session.updated_at;
        localStorage.setItem(window.FAHREN_STORAGE_KEY, JSON.stringify(session.progress));
        window.dispatchEvent(new CustomEvent('fahren-remote-sync', { detail: { progress: session.progress, updated_at: session.updated_at } }));
      }
    } catch {}
  }

  window.FAHREN_ACCOUNT = {
    get user() { return user; },
    save(progress) {
      if (!user) return;
      pending = structuredClone(progress);
      if (status) status.textContent = 'بيتحفظ في حسابك…';
      clearTimeout(timer);
      timer = setTimeout(() => drain().catch(() => {}), 500);
    },
    flush: drain,
  };

  const signInBtn = $('#account-signin');
  if (signInBtn) {
    signInBtn.onclick = () => {
      if (gateMsg) gateMsg.textContent = '';
      if (gate) gate.hidden = false;
      if (appRoot) appRoot.hidden = true;
      $('#gate-name')?.focus();
    };
  }
  const cancelBtn = $('#gate-cancel');
  if (cancelBtn) {
    cancelBtn.onclick = () => {
      if (gate) gate.hidden = true;
      if (appRoot) appRoot.hidden = false;
    };
  }

  const gateForm = $('#gate-form');
  if (gateForm) {
    gateForm.onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('#gate-submit');
      if (btn) btn.disabled = true;
      if (gateMsg) gateMsg.textContent = 'جاري التحقق…';
      try {
        const auth = await api('signin', {
          username: $('#gate-name').value.trim(),
          password: $('#gate-password').value,
        });
        setToken(auth.token);
        location.reload();
      } catch (err) {
        if (gateMsg) gateMsg.textContent = err.message || 'بيانات الدخول مش صح.';
        if (btn) btn.disabled = false;
      }
    };
  }

  const signOutBtn = $('#account-signout');
  if (signOutBtn) {
    signOutBtn.onclick = async () => {
      try {
        await drain();
        if (failed) throw Error('التقدم لسه ما اترفعش. جرب تاني قبل الخروج.');
        await api('signout', {});
        clearToken();
        try {
          if (window.FAHREN_STORAGE_KEY) {
            localStorage.removeItem(window.FAHREN_STORAGE_KEY);
            localStorage.removeItem(window.FAHREN_STORAGE_KEY + '-pending');
          }
        } catch {}
        location.reload();
      } catch (e) {
        if (status) status.textContent = e.message;
      }
    };
  }
  const retryBtn = $('#account-retry');
  if (retryBtn) retryBtn.onclick = () => drain().catch(() => {});

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function setupAdminUI() {
    const openBtn = $('#admin-open');
    const dlg = $('#admin-dialog');
    const closeBtn = $('#admin-close');
    const addForm = $('#admin-add-form');
    const msg = $('#admin-msg');
    const listEl = $('#admin-users-list');
    if (!openBtn || !dlg) return;
    openBtn.hidden = false;

    async function refreshUsers() {
      msg.textContent = 'جاري تحميل الحسابات…';
      try {
        const res = await api('admin/users');
        msg.textContent = '';
        const users = res.users || [];
        listEl.innerHTML = users.map((u) => {
          const isOwner = u.username.toLowerCase() === 'm';
          return `<div class="admin-user-row" data-uname="${esc(u.username)}">
            <div class="admin-user-info">
              <strong>${esc(u.username)}</strong>
              <span class="ver-badge">${u.role === 'admin' ? 'مسؤول' : 'حساب'}</span>
              <small>${u.updated_at ? 'آخر حفظ: ' + new Date(u.updated_at).toLocaleDateString('ar-EG') : 'لم يبدأ بعد'}</small>
            </div>
            <div class="admin-user-actions">
              <button type="button" class="quiet admin-pass-btn">تغيير الباسورد</button>
              ${isOwner ? '' : '<button type="button" class="quiet tb-danger admin-del-btn">حذف</button>'}
            </div>
          </div>`;
        }).join('');
      } catch (err) {
        msg.textContent = err.message;
      }
    }

    openBtn.onclick = () => { dlg.showModal(); refreshUsers(); };
    if (closeBtn) closeBtn.onclick = () => dlg.close();
    if (addForm) {
      addForm.onsubmit = async (e) => {
        e.preventDefault();
        msg.textContent = 'جاري إضافة الحساب…';
        try {
          await api('admin/users', {
            username: $('#admin-new-user').value.trim(),
            password: $('#admin-new-pass').value,
          });
          addForm.reset();
          msg.textContent = 'تمت إضافة الحساب بنجاح ✓';
          await refreshUsers();
        } catch (err) { msg.textContent = err.message; }
      };
    }
    if (listEl) {
      listEl.onclick = async (e) => {
        const row = e.target.closest('.admin-user-row');
        if (!row) return;
        const uname = row.dataset.uname;
        if (e.target.closest('.admin-pass-btn')) {
          const np = prompt(`اكتب كلمة السر الجديدة للحساب «${uname}» (4 حروف على الأقل):`);
          if (!np) return;
          try {
            await api('admin/users/password', { username: uname, password: np });
            msg.textContent = `تم تحديث باسورد «${uname}» ✓`;
          } catch (err) { msg.textContent = err.message; }
        } else if (e.target.closest('.admin-del-btn')) {
          if (!confirm(`متأكد إنك عايز تحذف الحساب «${uname}» بكل تقدمه؟`)) return;
          try {
            await api('admin/users/delete', { username: uname });
            msg.textContent = `تم حذف «${uname}» ✓`;
            await refreshUsers();
          } catch (err) { msg.textContent = err.message; }
        }
      };
    }
  }

  const tok = getToken();
  if (!tok) {
    applyGuestUi();
    return;
  }

  try {
    const session = await api('session');
    user = session.user;
    if (!user) {
      clearToken();
      applyGuestUi();
      return;
    }

    window.FAHREN_GUEST_MODE = false;
    window.FAHREN_AUTHENTICATED = true;
    window.FAHREN_USER_ROLE = user.role || 'user';
    if (session.updated_at) lastServerUpdatedAt = session.updated_at;
    window.FAHREN_STORAGE_KEY = 'fahren-study-site-v4-account-' + apiBase + '-' + user.id;

    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(window.FAHREN_STORAGE_KEY) || 'null'); } catch {}
    const dirtyKey = window.FAHREN_STORAGE_KEY + '-pending';
    const useLocal = localStorage.getItem(dirtyKey) === 'yes' && cached;
    window.FAHREN_INITIAL_STATE = useLocal ? cached : session.progress;
    if (window.FAHREN_INITIAL_STATE) localStorage.setItem(window.FAHREN_STORAGE_KEY, JSON.stringify(window.FAHREN_INITIAL_STATE));

    const origSave = window.FAHREN_ACCOUNT.save;
    window.FAHREN_ACCOUNT.save = (p) => { localStorage.setItem(dirtyKey, 'yes'); origSave(p); };
    const origFlush = window.FAHREN_ACCOUNT.flush;
    const clean = () => { if (!pending && !failed) localStorage.removeItem(dirtyKey); };
    window.FAHREN_ACCOUNT.flush = async () => { await origFlush(); clean(); };
    setInterval(() => { if (!pending && !failed) chain.then(clean).catch(() => {}); }, 2000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushKeepalive();
      else checkRemoteUpdate();
    });
    window.addEventListener('pagehide', flushKeepalive);
    window.addEventListener('focus', checkRemoteUpdate);

    if ($('.account-bar')) $('.account-bar').hidden = false;
    if ($('#account-signin')) $('#account-signin').hidden = true;
    if ($('#account-user')) { $('#account-user').textContent = user.name; $('#account-user').hidden = false; }
    if ($('#account-signout')) $('#account-signout').hidden = false;
    if ($('#account-retry')) $('#account-retry').hidden = false;
    if ($('#export')) $('#export').hidden = false;
    if ($('#import')) $('#import').hidden = false;
    if ($('#reset')) $('#reset').hidden = false;
    if (status) status.textContent = 'داخل بحسابك؛ تقدمك بيتحفظ تلقائيًا';
    if (useLocal) window.FAHREN_ACCOUNT.save(cached);
    if (user.role === 'admin') setupAdminUI();
    if (gate) gate.hidden = true;
    if (appRoot) appRoot.hidden = false;
  } catch {
    clearToken();
    applyGuestUi();
  }
})();
