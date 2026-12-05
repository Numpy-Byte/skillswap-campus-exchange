window.App = {
  state: { user: null, unreadNotifications: 0 },

  go(hash) { window.location.hash = '#' + hash; },

  setMain(html, authMode = false) {
    const main = document.getElementById('main-content');
    main.className = authMode ? 'main-content auth-mode' : 'main-content';
    main.innerHTML = html;
    document.getElementById('topbar').classList.toggle('hidden', authMode || !App.state.user);
  },

  renderTopbar() {
    const u = App.state.user;
    const tb = document.getElementById('topbar');
    if (!u) { tb.classList.add('hidden'); return; }
    const route = (window.location.hash || '#home').slice(1).split(/[/?]/)[0];
    const fullName = u.fullName || u.full_name || 'Student';
    const first = fullName.split(' ')[0];
    const credits = u.creditBalance ?? u.credit_balance ?? 0;

    tb.classList.remove('hidden');
    tb.innerHTML = `
      <div class="topbar-inner">
        <div class="brand" onclick="App.go('home')">
          <div class="brand-mark">SS</div>
          <div class="brand-text">
            <span class="brand-name">SkillSwap</span>
            <span class="brand-sub">CAMPUS EXCHANGE</span>
          </div>
        </div>
        <nav class="nav-links">
          <button class="nav-link ${route === 'home' ? 'active' : ''}" onclick="App.go('home')">Home</button>
          <button class="nav-link ${['browse','listing','request'].includes(route) ? 'active' : ''}" onclick="App.go('browse')">Browse</button>
          <button class="nav-link ${['create','edit'].includes(route) ? 'active' : ''}" onclick="App.go('create')">Post Listing</button>
          <button class="nav-link ${['requests','exchange'].includes(route) ? 'active' : ''}" onclick="App.go('requests')">My Requests</button>
          <button class="nav-link ${route === 'profile' ? 'active' : ''}" onclick="App.go('profile')">Profile</button>
          <button class="nav-link ${route === 'earn' ? 'active' : ''}" onclick="App.go('earn')">Earn Credits</button>
          ${u.role === 'admin' ? `<button class="nav-link admin-link ${route === 'admin' ? 'active' : ''}" onclick="App.go('admin')">Admin</button>` : ''}
        </nav>
        <div class="topbar-right">
          <button class="credit-pill" onclick="App.go('profile/credits')" title="View credit history">
            <span>●</span> ${credits} credits
          </button>
          <button class="icon-btn" onclick="App.openNotifications()" title="Notifications">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
            ${App.state.unreadNotifications > 0 ? `<span class="notif-badge">${App.state.unreadNotifications}</span>` : ''}
          </button>
          <div class="user-chip" onclick="App.go('profile')">
            <div class="avatar">${UI.initials(fullName)}</div>
            <span class="user-chip-name">${UI.esc(first)}</span>
          </div>
        </div>
      </div>`;
  },

  async openNotifications() {
    try {
      const data = await API.get('/api/profile/notifications');
      UI.openModal('Campus Notifications', `
        <div class="stack-sm">
          ${data.notifications.length ? data.notifications.map(n => `
            <div class="card-sm" style="background:${n.is_read ? 'var(--surface-alt)' : 'var(--blue-soft)'};border:1px solid var(--border)">
              <div style="font-weight:700;color:var(--navy-900)">${UI.esc(n.title)}</div>
              <div class="text-sm text-sec">${UI.esc(n.body)}</div>
              <div class="text-xs text-muted mt-1">${UI.fmtDateTime(n.created_at)}</div>
            </div>`).join('') : '<div class="empty-state">You are all caught up!</div>'}
          ${data.notifications.length ? `<button class="btn btn-secondary btn-sm mt-1" onclick="App.markAllRead()">Mark all as read</button>` : ''}
        </div>`);
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  async markAllRead() {
    try {
      await API.patch('/api/profile/notifications/read-all');
      App.state.unreadNotifications = 0;
      App.renderTopbar();
      UI.closeModal();
      UI.toast('Notifications marked as read.');
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  async refreshMe() {
    try {
      const d = await API.get('/api/auth/me');
      App.state.user = d.user;
      App.state.unreadNotifications = d.unreadNotifications || 0;
      App.renderTopbar();
    } catch { App.state.user = null; }
  },

  async logout() {
    try { await API.post('/api/auth/logout'); } catch {}
    App.state.user = null;
    UI.toast('Logged out.');
    App.go('login');
  },

  async route() {
    const raw = (window.location.hash || '#home').slice(1);
    const [pathPart, queryPart] = raw.split('?');
    const parts = pathPart.split('/').filter(Boolean);
    const page = parts[0] || 'home';
    const param = parts[1] || '';
    const query = Object.fromEntries(new URLSearchParams(queryPart || ''));

    const publicPages = ['login', 'register', 'forgot', 'reset', 'reset-password', 'verify', 'verify-email'];
    if (!App.state.user && !publicPages.includes(page)) {
      return StudentViews.renderAuth('login', query);
    }
    if (publicPages.includes(page)) {
      if (App.state.user && ['login', 'register'].includes(page)) return App.go('home');
      const normalized = page === 'verify-email' ? 'verify' : (page === 'reset-password' ? 'reset' : page);
      return StudentViews.renderAuth(normalized, query);
    }

    App.renderTopbar();
    if (page === 'home') return StudentViews.renderHome();
    if (page === 'browse') return StudentViews.renderBrowse(query);
    if (page === 'listing' && param) return StudentViews.renderListingDetail(param);
    if (page === 'request' && param) return StudentViews.renderRequestForm(param);
    if (page === 'create') return StudentViews.renderListingForm(null);
    if (page === 'edit' && param) return StudentViews.renderListingForm(param);
    if (page === 'requests') return StudentViews.renderRequests(query);
    if (page === 'exchange' && param) return StudentViews.renderExchangeDetail(param);
    if (page === 'profile') return StudentViews.renderProfile(param);
    if (page === 'earn') return EarnViews.render(param, query);
    if (page === 'admin') return AdminViews.render(param || 'overview');
    return StudentViews.renderHome();
  },

  async init() {
    await App.refreshMe();
    window.addEventListener('hashchange', () => App.route());
    await App.route();
  },
};

window.addEventListener('DOMContentLoaded', () => App.init());
