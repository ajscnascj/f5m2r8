/* Open Practice Bootloader: no login, no backend nodes, no progress tracking */
window.FAHREN_AUTHENTICATED = true;
window.FAHREN_USER_ROLE = 'guest';
window.FAHREN_STORAGE_KEY = 'fahren-ephemeral';
window.FAHREN_INITIAL_STATE = null;
window.FAHREN_ACCOUNT = {
  get user() { return null; },
  save() {},
  flush: async () => {},
};
window.FAHREN_ACCOUNT_READY = (async () => {
  const hide = (sel) => {
    const el = document.querySelector(sel);
    if (el) el.hidden = true;
  };
  hide('#auth-gate');
  hide('.account-bar');
  hide('#account-user');
  hide('#admin-open');
  hide('#account-signout');
  hide('#account-retry');
  hide('#export');
  hide('#import');
  hide('#reset');
  const root = document.querySelector('#app-root');
  if (root) root.hidden = false;
})();
