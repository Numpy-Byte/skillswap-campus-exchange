window.StudentViews = {
  // ==================== SCREEN 01: AUTH (SPLIT SCREEN) ====================
  renderAuth(mode = 'login', query = {}) {
    const isReg = mode === 'register';
    const isForgot = mode === 'forgot';
    const isReset = mode === 'reset';
    const isVerify = mode === 'verify';

    let rightCard = '';
    if (isVerify) {
      rightCard = `
        <span class="eyebrow">EMAIL VERIFICATION</span>
        <h2>Verify university account</h2>
        <p class="text-sec text-sm mb-2">Confirming your campus email token...</p>
        <div id="verify-status" class="info-callout">Verifying token...</div>
        <button class="btn btn-primary btn-block mt-2" onclick="App.go('login')">Go to Sign In</button>`;
    } else if (isForgot) {
      rightCard = `
        <span class="eyebrow">ACCOUNT RECOVERY</span>
        <h2>Reset your password</h2>
        <p class="text-sec text-sm mb-2">Enter your verified university email to receive a one-time reset link.</p>
        <form id="forgot-form" class="stack">
          <div class="form-group">
            <label class="form-label">University email</label>
            <input class="input" name="universityEmail" type="email" required placeholder="amina.rahman@northbridge.edu" />
          </div>
          <button class="btn btn-primary btn-block" type="submit">Send reset link</button>
        </form>
        <div id="forgot-result" class="mt-2"></div>
        <button class="btn btn-secondary btn-block mt-2" onclick="App.go('login')">Back to Sign In</button>`;
    } else if (isReset) {
      rightCard = `
        <span class="eyebrow">SET NEW PASSWORD</span>
        <h2>Choose a new password</h2>
        <p class="text-sec text-sm mb-2">Use at least 8 characters with letters and numbers.</p>
        <form id="reset-form" class="stack">
          <input type="hidden" name="token" value="${UI.esc(query.token || '')}" />
          <div class="form-group">
            <label class="form-label">New password</label>
            <input class="input" name="newPassword" type="password" required minlength="8" placeholder="NewCampus2026!" />
          </div>
          <button class="btn btn-primary btn-block" type="submit">Update password</button>
        </form>`;
    } else if (isReg) {
      rightCard = `
        <span class="eyebrow">STUDENT ACCESS</span>
        <h2>Create a student account</h2>
        <p class="text-sec text-sm mb-2">Use your verified university email to join and receive 120 welcome credits.</p>
        <form id="register-form" class="stack">
          <div class="form-group">
            <label class="form-label">Full name</label>
            <input class="input" name="fullName" required placeholder="Amina Rahman" />
          </div>
          <div class="form-group">
            <label class="form-label">University email</label>
            <input class="input" name="universityEmail" type="email" required placeholder="you@northbridge.edu" />
          </div>
          <div class="form-group">
            <label class="form-label">Department</label>
            <input class="input" name="department" required placeholder="Computer Science" />
          </div>
          <div class="form-group">
            <label class="form-label">Password</label>
            <input class="input" name="password" type="password" required minlength="8" placeholder="Min 8 chars, letters & numbers" />
          </div>
          <button class="btn btn-primary btn-block" type="submit">Create student account</button>
        </form>
        <div id="register-result" class="mt-2"></div>
        <div class="auth-divider">Already have an account?</div>
        <button class="btn btn-secondary btn-block" onclick="App.go('login')">Log in to your account</button>`;
    } else {
      rightCard = `
        <span class="eyebrow">STUDENT ACCESS</span>
        <h2>Welcome to SkillSwap</h2>
        <p class="text-sec text-sm mb-2">Sign in with your university account to continue.</p>
        <form id="login-form" class="stack">
          <div class="form-group">
            <label class="form-label">University email</label>
            <input class="input" id="login-email" name="universityEmail" type="email" required placeholder="amina.rahman@northbridge.edu" />
          </div>
          <div class="form-group">
            <div class="flex-between">
              <label class="form-label">Password</label>
              <a href="#forgot" class="text-xs">Forgot password?</a>
            </div>
            <input class="input" id="login-pass" name="password" type="password" required placeholder="••••••••••••" />
          </div>
          <button class="btn btn-primary btn-block" type="submit">Log in to your account</button>
        </form>
        <div class="auth-divider">New to campus exchange?</div>
        <button class="btn btn-secondary btn-block" onclick="App.go('register')">Create a student account</button>
        <p class="text-xs text-muted mt-1" style="text-align:center">Use your verified university email to join.</p>
        <div class="demo-box">
          <strong>Quick Demo Access:</strong>
          <div class="demo-fill-row">
            <button type="button" class="btn btn-soft btn-sm" onclick="StudentViews.fillDemo('amina.rahman@northbridge.edu','Campus2026!')">Fill Student (Amina)</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="StudentViews.fillDemo('daniel.kim@northbridge.edu','Campus2026!')">Fill Student (Daniel)</button>
            <button type="button" class="btn btn-emerald btn-sm" onclick="StudentViews.fillDemo('admin@northbridge.edu','Campus2026!')">Fill Admin</button>
          </div>
        </div>`;
    }

    const html = `
      <div class="auth-split">
        <section class="auth-hero">
          <div class="auth-hero-brand">
            <div class="brand-mark">SS</div>
            <div class="brand-text">
              <span class="brand-name">SkillSwap</span>
              <span class="brand-sub">CAMPUS EXCHANGE</span>
            </div>
          </div>
          <div style="margin: 40px 0">
            <div class="auth-hero-pill">VERIFIED UNIVERSITY NETWORK</div>
            <h1>Your campus,<br/>shared smarter.</h1>
            <p class="lead">Borrow what you need. Share what you know. Trade study tools, lab gear, and 1:1 tutoring with campus credits.</p>
          </div>
          <div class="auth-feature-box">
            <div class="tag">A student-powered exchange</div>
            <h3>Built for campus life.</h3>
            <p>A trusted place to exchange useful things and practical skills with your community—protected by verified university emails and an atomic credit ledger.</p>
          </div>
        </section>
        <section class="auth-panel">
          <div class="auth-card">${rightCard}</div>
        </section>
      </div>`;

    App.setMain(html, true);

    if (isVerify && query.token) {
      API.get(`/api/auth/verify-email/${encodeURIComponent(query.token)}`)
        .then(r => { document.getElementById('verify-status').innerHTML = `<span style="color:var(--emerald-700);font-weight:700">✓ ${UI.esc(r.message)}</span>`; })
        .catch(e => { document.getElementById('verify-status').innerHTML = `<span style="color:var(--red-600);font-weight:700">${UI.esc(e.message)}</span>`; });
    }
    const lf = document.getElementById('login-form');
    if (lf) lf.onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(lf));
      try {
        const res = await API.post('/api/auth/login', fd);
        App.state.user = res.user;
        const first = (res.user.fullName || 'Student').split(' ')[0];
        UI.toast(`Welcome back, ${first}!`);
        App.go(res.user.role === 'admin' ? 'admin' : 'home');
      } catch (err) { UI.toast(err.message, 'error'); }
    };
    const rf = document.getElementById('register-form');
    if (rf) rf.onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(rf));
      try {
        const res = await API.post('/api/auth/register', { ...fd, acceptedTerms: true });
        UI.toast('Student account created!');
        const verifyHash = res.devVerificationToken ? `#verify-email?token=${encodeURIComponent(res.devVerificationToken)}` : '';
        document.getElementById('register-result').innerHTML = `
          <div class="emerald-callout">
            ${UI.esc(res.message)}
            ${verifyHash ? `<div class="mt-1"><a href="${verifyHash}">Click here to verify your email now →</a></div>` : ''}
          </div>`;
      } catch (err) { UI.toast(err.message, 'error'); }
    };
    const ff = document.getElementById('forgot-form');
    if (ff) ff.onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(ff));
      try {
        const res = await API.post('/api/auth/forgot-password', fd);
        const resetHash = res.devResetToken ? `#reset-password?token=${encodeURIComponent(res.devResetToken)}` : '';
        document.getElementById('forgot-result').innerHTML = `
          <div class="info-callout">
            ${UI.esc(res.message)}
            ${resetHash ? `<div class="mt-1"><a href="${resetHash}">Open password reset link →</a></div>` : ''}
          </div>`;
      } catch (err) { UI.toast(err.message, 'error'); }
    };
    const rsf = document.getElementById('reset-form');
    if (rsf) rsf.onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(rsf));
      try {
        const res = await API.post('/api/auth/reset-password', fd);
        UI.toast(res.message);
        App.go('login');
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },

  fillDemo(email, pass) {
    const e = document.getElementById('login-email');
    const p = document.getElementById('login-pass');
    if (e) e.value = email;
    if (p) p.value = pass;
  },

  // ==================== SCREEN 02: HOME DASHBOARD ====================
  async renderHome() {
    App.setMain(`<div class="empty-state">Loading your campus dashboard...</div>`);
    try {
      const data = await API.get('/api/dashboard');
      const u = App.state.user;
      if (u) {
        u.creditBalance = data.creditBalance;
        App.renderTopbar();
      }
      const firstName = data.greetingName || (u?.fullName || 'Student').split(' ')[0];

      App.setMain(`
        <div class="page-header">
          <span class="eyebrow muted">${UI.todayEyebrow()}</span>
          <h1 class="page-title">Welcome back, ${UI.esc(firstName)}</h1>
          <p class="page-subtitle">Your campus exchange at a glance</p>
        </div>

        <section class="hero-banner">
          <div>
            <h2>Make campus life a little easier.</h2>
            <p>Find a study partner, borrow a tool, or share something useful with verified students across campus.</p>
          </div>
          <button class="hero-cta" onclick="App.go('browse')">Explore listings →</button>
        </section>

        <section class="grid grid-2 mb-3">
          <div class="card kpi-card card-hover" style="cursor:pointer" onclick="App.go('browse')">
            <div class="flex-between">
              <span class="kpi-label">Available listings</span>
              <span class="badge badge-blue">Campus Live</span>
            </div>
            <div class="kpi-num">${data.availableListings ?? 0}</div>
            <div class="kpi-sub">assets &amp; skills shared across campus</div>
          </div>
          <div class="card kpi-card card-hover" style="cursor:pointer" onclick="App.go('profile')">
            <div class="flex-between">
              <span class="kpi-label">Your credit balance</span>
              <span class="badge badge-emerald">Ready to use</span>
            </div>
            <div class="kpi-num emerald">${data.creditBalance ?? 0}</div>
            <div class="kpi-sub">campus credits ready to use</div>
          </div>
        </section>

        <section class="mb-3">
          <h3 style="margin:0 0 12px;color:var(--navy-900);font-size:16px">Quick actions</h3>
          <div class="grid grid-4">
            <button class="quick-action" onclick="App.go('browse')">
              <div class="qa-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>
              </div>
              <div>
                <div style="font-weight:800;color:var(--navy-900)">Browse</div>
                <div class="text-xs text-muted">Explore campus tools &amp; skills</div>
              </div>
            </button>
            <button class="quick-action" onclick="App.go('create')">
              <div class="qa-icon emerald">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 5v14M5 12h14"/></svg>
              </div>
              <div>
                <div style="font-weight:800;color:var(--navy-900)">Post listing</div>
                <div class="text-xs text-muted">Share an asset or study skill</div>
              </div>
            </button>
            <button class="quick-action" onclick="App.go('requests')">
              <div class="qa-icon navy">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/></svg>
              </div>
              <div>
                <div style="font-weight:800;color:var(--navy-900)">Requests ${data.pendingIncoming ? `<span class="badge badge-amber" style="margin-left:4px">${data.pendingIncoming} new</span>` : ''}</div>
                <div class="text-xs text-muted">Track pickups &amp; handovers</div>
              </div>
            </button>
            <button class="quick-action" onclick="App.go('earn')">
              <div class="qa-icon emerald">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
              </div>
              <div>
                <div style="font-weight:800;color:var(--navy-900)">Earn Credits</div>
                <div class="text-xs text-muted">Courses, volunteering &amp; more</div>
              </div>
            </button>
          </div>
        </section>

        <section class="card">
          <div class="flex-between mb-2">
            <div>
              <h3 style="margin:0;color:var(--navy-900);font-size:17px">Recent activity</h3>
              <span class="text-xs text-muted">Latest updates on your campus exchanges</span>
            </div>
            <a href="#requests" class="text-sm">View all activity &rsaquo;</a>
          </div>
          ${data.recentActivity.length ? data.recentActivity.map(a => `
            <div class="activity-row" onclick="App.go('exchange/${a.request_id}')">
              <div class="flex">
                <div class="avatar md ${a.status === 'complete' ? 'emerald' : ''}">${UI.initials(a.listing_title)}</div>
                <div>
                  <div style="font-weight:700;color:var(--navy-900)">${UI.esc(a.listing_title)}</div>
                  <div class="text-xs text-muted">
                    ${a.borrower_id === u.userId ? `Owner: ${UI.esc(a.owner_name)}` : `Borrower: ${UI.esc(a.borrower_name)}`}
                    &nbsp;&middot;&nbsp; ${UI.fmtShortDate(a.updated_at)}
                    &nbsp;&middot;&nbsp; ${a.credit_value} credits
                  </div>
                </div>
              </div>
              <div class="flex">
                ${UI.statusBadge(a.status)}
                <span class="text-muted" style="font-size:18px">&rsaquo;</span>
              </div>
            </div>`).join('') : '<div class="empty-state">No recent exchange activity yet. Explore listings to get started!</div>'}
        </section>`);
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  // ==================== SCREEN 03 & 04: BROWSE & SEARCH RESULTS ====================
  async renderBrowse(query = {}) {
    const type = query.type || '';
    const q = query.q || '';
    const category = query.category || '';
    const availability = query.availability || '';
    const subject = query.subject || '';
    const sort = query.sort || 'recent';
    const showFilters = Boolean(q || category || availability || subject || query.filters === '1');

    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    if (availability) params.set('availability', availability);
    if (subject) params.set('subject', subject);
    if (sort) params.set('sort', sort);

    App.setMain(`<div class="empty-state">Loading campus marketplace...</div>`);
    try {
      const data = await API.get(`/api/listings?${params.toString()}`);
      const cardsHtml = data.listings.length ? data.listings.map(l => `
        <article class="card listing-card card-hover">
          <div class="listing-visual ${l.type === 'skill' ? 'skill-bg' : ''}">
            ${l.photo_url ? `<img src="${UI.esc(l.photo_url)}" alt="${UI.esc(l.title)}" />` : UI.listingVisualSvg(l.title, l.category, l.type)}
            <span class="badge ${l.type === 'asset' ? 'badge-emerald' : 'badge-blue'} float-badge">${l.type === 'asset' ? 'Asset' : 'Skill'}</span>
            ${l.owner_verified ? `<span class="badge badge-emerald float-verified">✓ Campus verified</span>` : ''}
          </div>
          <div class="listing-content">
            <h3 class="listing-title">${UI.esc(l.title)}</h3>
            <div class="text-sm text-sec">${UI.esc(l.category)} &middot; ${UI.esc(l.tagline || l.subject || l.availability)}</div>
            <div class="text-xs text-muted">Available near ${UI.esc(l.campus || 'North Campus')}</div>
            <div class="listing-footer">
              <div>
                <div class="credit-price">${l.credit_value} credits${l.pricing_unit === 'session' ? ' <span class="text-xs text-muted">/ session</span>' : ''}</div>
                <div class="credit-unit">campus credits</div>
              </div>
              <button class="btn btn-primary btn-sm" onclick="App.go('listing/${l.listing_id}')">View</button>
            </div>
          </div>
        </article>`).join('') : `<div class="card empty-state" style="grid-column:1/-1">No listings match your current search or filters.</div>`;

      const headingEyebrow = q ? 'EXPLORE THE MARKETPLACE' : 'CAMPUS MARKETPLACE';
      const headingTitle = q ? 'Search results' : 'Browse assets & skills';
      const headingSub = q ? 'Refine your search to find the right campus match.' : 'Useful things and real student expertise, shared close to you.';

      App.setMain(`
        <div class="page-header">
          <span class="eyebrow">${headingEyebrow}</span>
          <h1 class="page-title">${headingTitle}</h1>
          <p class="page-subtitle">${headingSub}</p>
        </div>

        <form id="search-top-form" class="search-bar mb-2">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>
          <input name="q" value="${UI.esc(q)}" placeholder="Tools, study help, Arduino, Python..." />
          <button class="btn btn-primary" type="submit">Search</button>
        </form>

        <div class="flex-between mb-3">
          <div class="segmented">
            <button type="button" class="seg-btn ${!type ? 'active' : ''}" onclick="StudentViews.browseFilter({type:''})">All</button>
            <button type="button" class="seg-btn ${type === 'asset' ? 'active' : ''}" onclick="StudentViews.browseFilter({type:'asset'})">Assets</button>
            <button type="button" class="seg-btn ${type === 'skill' ? 'active' : ''}" onclick="StudentViews.browseFilter({type:'skill'})">Skills</button>
          </div>
          <div class="flex">
            <button type="button" class="btn btn-secondary btn-sm" onclick="StudentViews.browseFilter({filters:'${showFilters ? '0' : '1'}'})">
              ${showFilters ? 'Hide Filters' : 'Filters'}
            </button>
            <select class="select" style="width:auto;padding:7px 12px;font-size:13px" onchange="StudentViews.browseFilter({sort:this.value})">
              <option value="recent" ${sort === 'recent' ? 'selected' : ''}>Sort: Recently added</option>
              <option value="credits_asc" ${sort === 'credits_asc' ? 'selected' : ''}>Credits: Low to High</option>
              <option value="credits_desc" ${sort === 'credits_desc' ? 'selected' : ''}>Credits: High to Low</option>
            </select>
          </div>
        </div>

        <div class="${showFilters ? 'split-sidebar' : ''}">
          ${showFilters ? `
            <aside class="card">
              <h3 style="margin:0 0 14px;color:var(--navy-900);font-size:16px">Filters</h3>
              <form id="filter-sidebar-form" class="stack">
                <div class="form-group">
                  <label class="form-label">Category</label>
                  <select class="select" name="category">
                    <option value="">All categories</option>
                    ${(data.categories || []).map(c => `<option value="${UI.esc(c)}" ${category === c ? 'selected' : ''}>${UI.esc(c)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Availability</label>
                  <input class="input" name="availability" value="${UI.esc(availability)}" placeholder="Any time (e.g. Weekdays)" />
                </div>
                <div class="form-group">
                  <label class="form-label">Subject</label>
                  <input class="input" name="subject" value="${UI.esc(subject)}" placeholder="All subjects (e.g. Python)" />
                </div>
                <button class="btn btn-primary btn-block" type="submit">Apply filters</button>
                <button class="btn btn-secondary btn-block btn-sm" type="button" onclick="App.go('browse')">Reset all</button>
              </form>
            </aside>` : ''}
          <div>
            <div class="flex-between mb-2">
              <div style="font-weight:700;color:var(--navy-900)">
                ${q ? `${data.listings.length} results for &ldquo;${UI.esc(q)}&rdquo;` : `Available near campus`}
                <span class="text-sm text-muted" style="font-weight:500"> &nbsp;&middot;&nbsp; ${data.listings.length} listings</span>
              </div>
            </div>
            <div class="grid ${showFilters ? 'grid-2' : 'grid-3'}">${cardsHtml}</div>
          </div>
        </div>`);

      StudentViews._lastBrowseQuery = { type, q, category, availability, subject, sort, filters: showFilters ? '1' : '0' };
      document.getElementById('search-top-form').onsubmit = (e) => {
        e.preventDefault();
        const val = new FormData(e.target).get('q');
        StudentViews.browseFilter({ q: val, filters: '1' });
      };
      const fsf = document.getElementById('filter-sidebar-form');
      if (fsf) fsf.onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(fsf));
        StudentViews.browseFilter({ ...fd, filters: '1' });
      };
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  browseFilter(patch) {
    const next = { ...(StudentViews._lastBrowseQuery || {}), ...patch };
    const qs = new URLSearchParams();
    Object.entries(next).forEach(([k, v]) => { if (v) qs.set(k, v); });
    App.go(`browse?${qs.toString()}`);
  },

  // ==================== SCREEN 05: LISTING DETAIL ====================
  async renderListingDetail(listingId) {
    App.setMain(`<div class="empty-state">Loading listing...</div>`);
    try {
      const data = await API.get(`/api/listings/${listingId}`);
      const l = data.listing;
      const isOwner = data.isOwner;
      const currentBalance = data.currentBalance ?? App.state.user?.creditBalance ?? 0;
      const balanceAfter = data.projectedBalance ?? (currentBalance - l.credit_value);

      App.setMain(`
        <div class="mb-2"><a href="#browse" class="text-sm">&larr; Back to marketplace</a></div>
        <div class="page-header">
          <span class="eyebrow">MARKETPLACE LISTING</span>
          <h1 class="page-title">${UI.esc(l.title)}</h1>
          <p class="page-subtitle">${UI.esc(l.tagline || `A practical campus ${l.type} ready for exchange.`)}</p>
        </div>

        <div class="split-main">
          <div class="card">
            <div class="detail-visual">
              ${l.photo_url ? `<img src="${UI.esc(l.photo_url)}" alt="${UI.esc(l.title)}" />` : UI.listingVisualSvg(l.title, l.category, l.type)}
            </div>
            <div class="flex mb-2" style="flex-wrap:wrap">
              <span class="badge ${l.type === 'asset' ? 'badge-emerald' : 'badge-blue'}">${l.type.toUpperCase()}</span>
              ${l.owner_verified ? `<span class="badge badge-emerald">✓ CAMPUS VERIFIED</span>` : ''}
              <span class="text-sm text-muted">${UI.esc(l.category)} &middot; ${UI.esc(l.campus || 'North Campus')}</span>
            </div>

            <div class="owner-strip mb-3">
              <div class="avatar md">${UI.initials(l.owner_name)}</div>
              <div>
                <div style="font-weight:800;color:var(--navy-900)">Owned by ${UI.esc(l.owner_name)}</div>
                <div class="text-xs text-muted">${UI.esc(l.owner_department)} &middot; Verified student</div>
              </div>
            </div>

            <h3 style="margin:0 0 8px;color:var(--navy-900);font-size:16px">About this listing</h3>
            <p class="text-sec" style="margin:0 0 20px;white-space:pre-line">${UI.esc(l.description)}</p>

            <div class="grid grid-2">
              <div class="card-sm" style="background:var(--surface-alt);border:1px solid var(--border)">
                <div class="text-xs text-muted" style="font-weight:700">AVAILABILITY</div>
                <div style="font-weight:700;color:var(--navy-900);margin-top:4px">${UI.esc(l.availability)}</div>
              </div>
              <div class="card-sm" style="background:var(--surface-alt);border:1px solid var(--border)">
                <div class="text-xs text-muted" style="font-weight:700">PICKUP LOCATION</div>
                <div style="font-weight:700;color:var(--navy-900);margin-top:4px">${UI.esc(l.pickup_location)}</div>
              </div>
            </div>
          </div>

          <aside class="card" style="position:sticky;top:92px">
            <span class="eyebrow muted">EXCHANGE VALUE</span>
            <div style="font-size:32px;font-weight:800;color:var(--navy-900);line-height:1.1">
              ${l.credit_value} <span style="font-size:16px;font-weight:700;color:var(--text-secondary)">campus credits</span>
            </div>
            <div class="text-xs text-muted mb-2">${l.pricing_unit === 'session' ? 'Per 1:1 session' : 'Per borrow exchange'}</div>

            ${isOwner ? `
              <div class="info-callout mb-2">This is your active campus listing.</div>
              <div class="stack-sm">
                <button class="btn btn-primary btn-block" onclick="App.go('edit/${l.listing_id}')">Edit listing details</button>
                <button class="btn btn-danger-soft btn-block" onclick="StudentViews.deleteListing('${l.listing_id}')">Remove listing</button>
              </div>
            ` : `
              <div class="summary-row">
                <span class="text-sec">Your current balance</span>
                <strong>${currentBalance} credits</strong>
              </div>
              <div class="summary-row mb-2">
                <span class="text-sec">Balance after request</span>
                <strong style="color:${balanceAfter >= 0 ? 'var(--emerald-700)' : 'var(--red-600)'}">${balanceAfter} credits</strong>
              </div>
              ${!data.isAvailable ? `<div class="info-callout mb-2">Currently borrowed or unavailable right now.</div>` : ''}
              <button class="btn btn-primary btn-block" ${(!data.isAvailable || balanceAfter < 0) ? 'disabled' : ''} onclick="App.go('request/${l.listing_id}')">
                ${l.type === 'skill' ? 'Request this session' : 'Request this item'}
              </button>
              ${balanceAfter < 0
                ? `<p class="text-xs mt-1" style="color:var(--red-600);text-align:center">Insufficient campus credits for this exchange.</p>`
                : `<p class="text-xs text-muted mt-1" style="text-align:center">Your credits are only held once the owner accepts.</p>`}
            `}
          </aside>
        </div>`);
    } catch (err) { UI.toast(err.message, 'error'); App.go('browse'); }
  },

  // ==================== SCREEN 06: DEDICATED REQUEST AN EXCHANGE ====================
  async renderRequestForm(listingId) {
    App.setMain(`<div class="empty-state">Preparing exchange request...</div>`);
    try {
      const data = await API.get(`/api/listings/${listingId}`);
      const l = data.listing;
      const currentBalance = data.currentBalance ?? App.state.user?.creditBalance ?? 0;
      const balanceAfter = currentBalance - l.credit_value;
      const d1 = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const d2 = new Date(Date.now() + 86400000 * 4).toISOString().slice(0, 10);

      App.setMain(`
        <div class="mb-2"><a href="#listing/${l.listing_id}" class="text-sm">&larr; Back to listing</a></div>
        <div class="page-header">
          <span class="eyebrow">REQUEST AN EXCHANGE</span>
          <h1 class="page-title">Request ${UI.esc(l.title)}</h1>
          <p class="page-subtitle">Send a short note and choose when you need the ${l.type}.</p>
        </div>

        <form id="exchange-request-form" class="split-main">
          <div class="card stack">
            <div class="owner-strip">
              <div class="avatar md emerald">${UI.initials(l.title)}</div>
              <div>
                <div class="text-xs text-muted" style="font-weight:800;letter-spacing:0.08em">REQUESTING</div>
                <div style="font-weight:800;color:var(--navy-900);font-size:16px">${UI.esc(l.title)}</div>
                <div class="text-xs text-sec">${l.credit_value} campus credits &middot; ${l.type === 'asset' ? 'Asset' : 'Skill'} &middot; Owner: ${UI.esc(l.owner_name)}</div>
              </div>
            </div>

            <div class="grid grid-2">
              <div class="form-group">
                <label class="form-label">Requested date</label>
                <input class="input" type="date" name="requestedDate" value="${d1}" required />
              </div>
              <div class="form-group">
                <label class="form-label">Pickup time</label>
                <input class="input" name="pickupTime" value="10:00 AM" required />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">Duration / return date</label>
              <input class="input" type="date" name="returnDate" value="${d2}" required />
            </div>
            <div class="form-group">
              <label class="form-label">Message to owner</label>
              <textarea class="textarea" name="message" required placeholder="I need this item for a coursework project. Please confirm availability and let me know a convenient pickup time."></textarea>
            </div>
          </div>

          <aside class="card stack" style="position:sticky;top:92px">
            <h3 style="margin:0;color:var(--navy-900);font-size:17px">Exchange summary</h3>
            <div>
              <div class="summary-row">
                <span class="text-sec">Request cost</span>
                <strong>${l.credit_value} credits</strong>
              </div>
              <div class="summary-row">
                <span class="text-sec">Current balance</span>
                <strong>${currentBalance} credits</strong>
              </div>
              <div class="summary-row">
                <span class="text-sec">Balance after request</span>
                <strong style="color:${balanceAfter >= 0 ? 'var(--emerald-700)' : 'var(--red-600)'};font-size:16px">${balanceAfter} credits</strong>
              </div>
            </div>
            <div class="info-callout">
              Your credits are only held once the owner accepts your request.
            </div>
            <button class="btn btn-primary btn-block" type="submit" ${balanceAfter < 0 ? 'disabled' : ''}>Send request</button>
            <p class="text-xs text-muted" style="margin:0;text-align:center">It will appear in My Requests after submission.</p>
          </aside>
        </form>`);

      document.getElementById('exchange-request-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        try {
          const res = await API.post('/api/exchanges', { listingId: l.listing_id, ...fd });
          UI.toast('Exchange request sent!');
          App.go(`exchange/${res.exchange.request_id}`);
        } catch (err) { UI.toast(err.message, 'error'); }
      };
    } catch (err) { UI.toast(err.message, 'error'); App.go('browse'); }
  },

  // ==================== SCREEN 07: CREATE / EDIT LISTING ====================
  async renderListingForm(editId = null) {
    let l = { type: 'asset', title: '', tagline: '', category: 'Electronics', subject: '', availability: 'Weekdays · 10 AM–4 PM', pickup_location: 'Engineering Hall', campus: 'North Campus', credit_value: 15, pricing_unit: 'item', description: '', photo_url: '' };
    if (editId) {
      try { l = (await API.get(`/api/listings/${editId}`)).listing; } catch (err) { UI.toast(err.message, 'error'); return App.go('browse'); }
    }

    App.setMain(`
      <div class="page-header">
        <span class="eyebrow">SHARE WITH YOUR COMMUNITY</span>
        <h1 class="page-title">${editId ? 'Edit listing' : 'Create a listing'}</h1>
        <p class="page-subtitle">Add the details students need to make a confident request.</p>
      </div>

      <form id="listing-form" class="split-main">
        <div class="card stack">
          <div class="form-group">
            <label class="form-label">What are you sharing?</label>
            <input type="hidden" name="type" id="lf-type" value="${UI.esc(l.type)}" />
            <div class="type-toggle">
              <button type="button" class="type-option ${l.type === 'asset' ? 'active' : ''}" id="opt-asset" onclick="StudentViews.selectListingType('asset')">
                <div style="font-weight:800;color:var(--navy-900)">Asset</div>
                <div class="text-xs text-muted">Physical tools, kits, textbooks, calculators</div>
              </button>
              <button type="button" class="type-option ${l.type === 'skill' ? 'active' : ''}" id="opt-skill" onclick="StudentViews.selectListingType('skill')">
                <div style="font-weight:800;color:var(--navy-900)">Skill</div>
                <div class="text-xs text-muted">1:1 tutoring, debugging, design feedback</div>
              </button>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Title</label>
            <input class="input" name="title" required value="${UI.esc(l.title)}" placeholder="Arduino Uno Kit" />
          </div>

          <div class="grid grid-2">
            <div class="form-group">
              <label class="form-label">Category / subject</label>
              <input class="input" name="category" required value="${UI.esc(l.category)}" placeholder="Electronics" />
            </div>
            <div class="form-group">
              <label class="form-label">Credit value (campus credits)</label>
              <input class="input" name="creditValue" type="number" min="1" max="5000" required value="${l.credit_value}" />
            </div>
          </div>

          <div class="grid grid-2">
            <div class="form-group">
              <label class="form-label">Availability</label>
              <input class="input" name="availability" required value="${UI.esc(l.availability)}" placeholder="Weekdays · 10 AM–4 PM" />
            </div>
            <div class="form-group">
              <label class="form-label">Pickup location</label>
              <input class="input" name="pickupLocation" required value="${UI.esc(l.pickup_location)}" placeholder="Engineering Hall" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Short highlight</label>
            <input class="input" name="tagline" value="${UI.esc(l.tagline)}" placeholder="Includes board, USB cable and starter components" />
          </div>

          <div class="form-group">
            <label class="form-label">Description</label>
            <textarea class="textarea" name="description" required placeholder="Describe the item, what is included, and any pickup or return conditions.">${UI.esc(l.description)}</textarea>
          </div>
          <input type="hidden" name="campus" value="${UI.esc(l.campus || 'North Campus')}" />
          <input type="hidden" name="subject" value="${UI.esc(l.subject || l.category)}" />
        </div>

        <aside class="card stack" style="position:sticky;top:92px">
          <h3 style="margin:0;color:var(--navy-900);font-size:16px">Listing photo</h3>
          <div class="dropzone" id="photo-dropzone" onclick="document.getElementById('lf-photo').click()">
            <div id="photo-preview-wrap">
              ${l.photo_url ? `<img src="${UI.esc(l.photo_url)}" alt="Preview" />` : `<div class="badge badge-blue mb-1">ADD PHOTO</div>`}
            </div>
            <div style="font-weight:700;color:var(--navy-900)">Drop a photo here</div>
            <div class="text-xs text-muted mt-1">or choose a file from your device<br/>JPG or PNG &middot; up to 10 MB</div>
            <input type="file" id="lf-photo" name="photo" accept="image/png,image/jpeg,image/webp" class="hidden" />
          </div>

          <div class="emerald-callout">✓ Your campus email is verified</div>
          <button class="btn btn-primary btn-block" type="submit">${editId ? 'Save listing changes' : 'Publish listing'}</button>
          <p class="text-xs text-muted" style="margin:0;text-align:center">You can edit listing details later.</p>
        </aside>
      </form>`);

    const fileInput = document.getElementById('lf-photo');
    fileInput.onchange = () => {
      const f = fileInput.files[0];
      if (!f) return;
      const url = URL.createObjectURL(f);
      document.getElementById('photo-preview-wrap').innerHTML = `<img src="${url}" alt="Selected photo" />`;
    };
    const dz = document.getElementById('photo-dropzone');
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('dragover'); };
    dz.ondragleave = () => dz.classList.remove('dragover');
    dz.ondrop = (e) => {
      e.preventDefault(); dz.classList.remove('dragover');
      if (e.dataTransfer.files.length) {
        fileInput.files = e.dataTransfer.files;
        fileInput.dispatchEvent(new Event('change'));
      }
    };

    document.getElementById('listing-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = editId
          ? await API.patch(`/api/listings/${editId}`, fd)
          : await API.post('/api/listings', fd);
        UI.toast(editId ? 'Listing updated!' : 'Listing published to campus marketplace!');
        App.go(`listing/${res.listing.listing_id}`);
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },

  selectListingType(t) {
    document.getElementById('lf-type').value = t;
    document.getElementById('opt-asset').classList.toggle('active', t === 'asset');
    document.getElementById('opt-skill').classList.toggle('active', t === 'skill');
  },

  async deleteListing(id) {
    if (!confirm('Remove this listing from the campus marketplace?')) return;
    try { await API.del(`/api/listings/${id}`); UI.toast('Listing removed.'); App.go('browse'); }
    catch (err) { UI.toast(err.message, 'error'); }
  },

  // ==================== SCREEN 08: MY REQUESTS ====================
  async renderRequests(query = {}) {
    const status = query.status || 'all';
    App.setMain(`<div class="empty-state">Loading your exchanges...</div>`);
    try {
      const data = await API.get(`/api/exchanges?status=${encodeURIComponent(status)}`);
      const counts = data.counts || {};
      const statuses = ['all', 'pending', 'accepted', 'borrowed', 'returned', 'complete', 'declined', 'cancelled'];
      const me = App.state.user;

      App.setMain(`
        <div class="page-header flex-between">
          <div>
            <span class="eyebrow">YOUR EXCHANGES</span>
            <h1 class="page-title">My Requests</h1>
            <p class="page-subtitle">Track requests, pickups, and completed campus exchanges.</p>
          </div>
          <button class="btn btn-primary" onclick="App.go('browse')">+ Request new item</button>
        </div>

        <div class="filter-pills mb-3">
          ${statuses.map(s => {
            const c = counts[s] || 0;
            const label = s.charAt(0).toUpperCase() + s.slice(1);
            return `<button class="filter-pill ${status === s ? 'active' : ''}" onclick="App.go('requests?status=${s}')">${label} <span style="opacity:.75;margin-left:3px">${c}</span></button>`;
          }).join('')}
        </div>

        <div class="stack">
          ${data.exchanges.length ? data.exchanges.map(ex => {
            const isBorrower = ex.borrower_id === me.userId;
            return `
              <div class="card request-row-card card-hover">
                <div class="flex" style="min-width:260px">
                  <div class="avatar md ${ex.status === 'complete' ? 'emerald' : ''}">${UI.initials(ex.listing_title)}</div>
                  <div>
                    <div style="font-weight:800;color:var(--navy-900);font-size:16px">${UI.esc(ex.listing_title)}</div>
                    <div class="text-xs text-muted">
                      ${isBorrower ? `Request sent &middot; Owner: ${UI.esc(ex.owner_name)}` : `Incoming request &middot; Borrower: ${UI.esc(ex.borrower_name)}`}
                      &nbsp;&middot;&nbsp; ${UI.esc(ex.transaction_code)} &middot; Due ${UI.fmtShortDate(ex.return_date)}
                    </div>
                  </div>
                </div>
                <div class="flex" style="gap:18px">
                  ${UI.statusBadge(ex.status)}
                  <div style="text-align:right">
                    <div style="font-weight:800;color:var(--navy-900)">${ex.credit_value} credits</div>
                    <div class="text-xs text-muted">Exchange value</div>
                  </div>
                  <button class="btn btn-secondary btn-sm" onclick="App.go('exchange/${ex.request_id}')">Details</button>
                </div>
              </div>`;
          }).join('') : `<div class="card empty-state">No exchanges in this category yet.</div>`}
        </div>`);
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  // ==================== SCREEN 09: EXCHANGE TRACKING ====================
  async renderExchangeDetail(requestId) {
    App.setMain(`<div class="empty-state">Loading exchange tracking...</div>`);
    try {
      const [data, msgData] = await Promise.all([
        API.get(`/api/exchanges/${requestId}`),
        API.get(`/api/exchanges/${requestId}/messages`),
      ]);
      const ex = data.exchange;
      const messages = msgData.messages || [];
      const creditEntries = data.creditHistory || [];
      const me = App.state.user;
      const isOwner = ex.owner_id === me.userId;
      const isBorrower = ex.borrower_id === me.userId;

      const steps = [
        { key: 'pending', label: 'Requested', date: ex.created_at },
        { key: 'accepted', label: 'Accepted', date: ex.accepted_at },
        { key: 'borrowed', label: 'Borrowed', date: ex.borrowed_at },
        { key: 'returned', label: 'Returned', date: ex.returned_at },
        { key: 'complete', label: 'Complete', date: ex.completed_at },
      ];
      const order = ['pending', 'accepted', 'borrowed', 'returned', 'complete'];
      const currIdx = order.indexOf(ex.status);

      const actions = [];
      if (isOwner && ex.status === 'pending') {
        actions.push(`<button class="btn btn-emerald" onclick="StudentViews.exAction('${ex.request_id}','accept')">Accept &amp; Hold Credits</button>`);
        actions.push(`<button class="btn btn-danger-soft" onclick="StudentViews.declinePrompt('${ex.request_id}')">Decline</button>`);
      }
      if (isOwner && ex.status === 'accepted') {
        actions.push(`<button class="btn btn-primary" onclick="StudentViews.exAction('${ex.request_id}','pickup')">Confirm Handover (Borrowed)</button>`);
      }
      if (isBorrower && ex.status === 'borrowed') {
        actions.push(`<button class="btn btn-primary" onclick="StudentViews.exAction('${ex.request_id}','mark-returned')">Mark returned</button>`);
      }
      if (isOwner && ex.status === 'returned') {
        actions.push(`<button class="btn btn-emerald" onclick="StudentViews.exAction('${ex.request_id}','confirm-return')">Confirm Return &amp; Release Credits</button>`);
      }
      if (isBorrower && ['pending', 'accepted'].includes(ex.status)) {
        actions.push(`<button class="btn btn-secondary" onclick="StudentViews.exAction('${ex.request_id}','cancel')">Cancel request</button>`);
      }
      actions.push(`<button class="btn btn-danger-soft btn-sm" onclick="StudentViews.issueModal('${ex.request_id}')">Report an issue</button>`);

      App.setMain(`
        <div class="mb-2"><a href="#requests" class="text-sm">&larr; Back to My Requests</a></div>
        <div class="page-header flex-between">
          <div>
            <span class="eyebrow">EXCHANGE TRACKING</span>
            <h1 class="page-title">${UI.esc(ex.listing_title)}</h1>
            <p class="page-subtitle">Transaction ID: <strong>${UI.esc(ex.transaction_code)}</strong> &middot; Created ${UI.fmtDate(ex.created_at)}</p>
          </div>
          ${UI.statusBadge(ex.status)}
        </div>

        <section class="card mb-3">
          <div class="flex-between">
            <h3 style="margin:0;color:var(--navy-900);font-size:16px">Exchange timeline</h3>
            ${ex.decline_reason ? `<span class="badge badge-red">Declined: ${UI.esc(ex.decline_reason)}</span>` : ''}
          </div>
          <div class="timeline">
            ${steps.map((st, idx) => {
              const cls = currIdx > idx ? 'done' : (currIdx === idx ? 'current' : '');
              return `
                <div class="tl-step ${cls}">
                  <div class="tl-dot">${currIdx > idx ? '✓' : (idx + 1)}</div>
                  <div class="tl-label">${st.label}</div>
                  <div class="tl-date">${UI.fmtShortDate(st.date)}</div>
                </div>`;
            }).join('')}
          </div>
        </section>

        <div class="split-main">
          <div class="stack">
            <div class="card">
              <h3 style="margin:0 0 14px;color:var(--navy-900);font-size:16px">People in this exchange</h3>
              <div class="grid grid-2">
                <div class="owner-strip">
                  <div class="avatar md">${UI.initials(ex.owner_name)}</div>
                  <div>
                    <div style="font-weight:800;color:var(--navy-900)">${UI.esc(ex.owner_name)}</div>
                    <div class="text-xs text-muted">Owner &middot; ${UI.esc(ex.owner_department)}</div>
                  </div>
                </div>
                <div class="owner-strip">
                  <div class="avatar md emerald">${UI.initials(ex.borrower_name)}</div>
                  <div>
                    <div style="font-weight:800;color:var(--navy-900)">${UI.esc(ex.borrower_name)}</div>
                    <div class="text-xs text-muted">Borrower &middot; ${UI.esc(ex.borrower_department)}</div>
                  </div>
                </div>
              </div>
            </div>

            <div class="card">
              <h3 style="margin:0 0 12px;color:var(--navy-900);font-size:16px">Messages</h3>
              <div class="chat-box" id="chat-box">
                ${messages.length ? messages.map(m => `
                  <div class="chat-msg ${m.sender_id === me.userId ? 'mine' : ''}">
                    <div class="text-xs text-muted" style="font-weight:700;margin-bottom:3px">${UI.esc(m.sender_name)} &middot; ${UI.fmtDateTime(m.sent_at)}</div>
                    <div>${UI.esc(m.body)}</div>
                  </div>`).join('') : '<div class="text-sm text-muted">No messages yet. Coordinate pickup details below.</div>'}
              </div>
              <form id="chat-form" class="flex mt-2">
                <input class="input" name="body" required placeholder="Message ${isOwner ? 'borrower' : 'owner'} about pickup or return..." />
                <button class="btn btn-primary" type="submit">Send</button>
              </form>
            </div>
          </div>

          <aside class="stack">
            <div class="card">
              <h3 style="margin:0 0 12px;color:var(--navy-900);font-size:16px">Exchange summary</h3>
              <div class="summary-row"><span class="text-sec">Item</span><strong>${UI.esc(ex.listing_title)}</strong></div>
              <div class="summary-row"><span class="text-sec">Credits</span><strong>${ex.credit_value} campus credits</strong></div>
              <div class="summary-row"><span class="text-sec">Pickup</span><strong>${UI.fmtShortDate(ex.requested_date)} &middot; ${UI.esc(ex.pickup_time)}</strong></div>
              <div class="summary-row"><span class="text-sec">Return by</span><strong>${UI.fmtDate(ex.return_date)}</strong></div>
              <div class="summary-row"><span class="text-sec">Location</span><strong>${UI.esc(ex.pickup_location)}</strong></div>
              <div class="stack-sm mt-2">${actions.join('')}</div>
            </div>

            ${creditEntries.length ? `
              <div class="card">
                <h3 style="margin:0 0 10px;color:var(--navy-900);font-size:15px">Credit ledger events</h3>
                ${creditEntries.map(c => `
                  <div class="summary-row text-xs">
                    <span><strong>${UI.esc(c.type)}</strong> &middot; ${UI.esc(c.description)}</span>
                    <strong style="color:${c.amount >= 0 ? 'var(--emerald-700)' : 'var(--red-600)'}">${c.amount > 0 ? '+' : ''}${c.amount} cr</strong>
                  </div>`).join('')}
              </div>` : ''}
          </aside>
        </div>`);

      const cb = document.getElementById('chat-box');
      if (cb) cb.scrollTop = cb.scrollHeight;
      document.getElementById('chat-form').onsubmit = async (e) => {
        e.preventDefault();
        const body = new FormData(e.target).get('body');
        try {
          await API.post(`/api/exchanges/${ex.request_id}/messages`, { body });
          StudentViews.renderExchangeDetail(ex.request_id);
        } catch (err) { UI.toast(err.message, 'error'); }
      };
    } catch (err) { UI.toast(err.message, 'error'); App.go('requests'); }
  },

  async exAction(id, action, payload = {}) {
    try {
      await API.post(`/api/exchanges/${id}/${action}`, payload);
      UI.toast('Exchange status updated!');
      await App.refreshMe();
      StudentViews.renderExchangeDetail(id);
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  declinePrompt(id) {
    UI.openModal('Decline Exchange Request', `
      <form id="decline-form" class="stack">
        <div class="form-group">
          <label class="form-label">Reason (optional)</label>
          <input class="input" name="reason" placeholder="Not available on those dates" />
        </div>
        <button class="btn btn-danger btn-block" type="submit">Confirm Decline</button>
      </form>`);
    document.getElementById('decline-form').onsubmit = async (e) => {
      e.preventDefault();
      const reason = new FormData(e.target).get('reason');
      UI.closeModal();
      await StudentViews.exAction(id, 'decline', { reason });
    };
  },

  issueModal(requestId) {
    UI.openModal('Report an Exchange Issue', `
      <form id="issue-form" class="stack">
        <div class="form-group">
          <label class="form-label">Issue category</label>
          <select class="select" name="category" required>
            <option>Late return</option>
            <option>Item damaged</option>
            <option>No-show at pickup</option>
            <option>Misrepresented listing</option>
            <option>Other dispute</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Description</label>
          <textarea class="textarea" name="description" required placeholder="Describe what happened so a campus administrator can review..."></textarea>
        </div>
        <button class="btn btn-danger btn-block" type="submit">Submit report to Admin</button>
      </form>`);
    document.getElementById('issue-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      try {
        await API.post(`/api/exchanges/${requestId}/issues`, fd);
        UI.closeModal();
        UI.toast('Issue reported to Campus Administration.');
        StudentViews.renderExchangeDetail(requestId);
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },

  // ==================== SCREEN 10: PROFILE & CREDITS ====================
  async renderProfile(sub = '') {
    App.setMain(`<div class="empty-state">Loading your campus profile...</div>`);
    try {
      const data = await API.get('/api/profile');
      const u = data.profile;
      App.state.user = { ...App.state.user, ...u };
      App.renderTopbar();

      let subPanel = '';
      if (sub === 'listings') {
        const ml = await API.get('/api/listings/mine');
        subPanel = `
          <div class="card mt-3">
            <div class="flex-between mb-2">
              <h3 style="margin:0;color:var(--navy-900)">My Listings (${ml.listings.length})</h3>
              <button class="btn btn-primary btn-sm" onclick="App.go('create')">+ Post Listing</button>
            </div>
            <div class="table-wrap"><table>
              <thead><tr><th>Title</th><th>Type</th><th>Credits</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                ${ml.listings.map(l => `
                  <tr>
                    <td><strong>${UI.esc(l.title)}</strong></td>
                    <td>${UI.esc(l.type)}</td>
                    <td>${l.credit_value} cr</td>
                    <td>${UI.statusBadge(l.status)}</td>
                    <td>
                      <button class="btn btn-secondary btn-sm" onclick="App.go('edit/${l.listing_id}')">Edit</button>
                      <button class="btn btn-danger-soft btn-sm" onclick="StudentViews.deleteListing('${l.listing_id}')">Delete</button>
                    </td>
                  </tr>`).join('') || '<tr><td colspan="5" class="text-muted">You have no listings yet.</td></tr>'}
              </tbody>
            </table></div>
          </div>`;
      } else if (sub === 'credits') {
        const ch = await API.get('/api/profile/credits');
        subPanel = `
          <div class="card mt-3">
            <div class="flex-between mb-2">
              <h3 style="margin:0;color:var(--navy-900)">Credit History</h3>
              <span class="badge badge-emerald">Held in Escrow: ${ch.heldCredits} cr</span>
            </div>
            <div class="table-wrap"><table>
              <thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Amount</th><th>Balance After</th></tr></thead>
              <tbody>
                ${ch.transactions.map(t => `
                  <tr>
                    <td>${UI.fmtDateTime(t.created_at)}</td>
                    <td><span class="badge ${t.type === 'Earned' ? 'badge-emerald' : (t.type === 'Hold' ? 'badge-amber' : 'badge-blue')}">${UI.esc(t.type)}</span></td>
                    <td>${UI.esc(t.description)} ${t.transaction_code ? `(${UI.esc(t.transaction_code)})` : (t.submission_code ? `(${UI.esc(t.submission_code)})` : '')}</td>
                    <td style="font-weight:800;color:${t.amount >= 0 ? 'var(--emerald-700)' : 'var(--red-600)'}">${t.amount > 0 ? '+' : ''}${t.amount}</td>
                    <td><strong>${t.balance_after} cr</strong></td>
                  </tr>`).join('') || '<tr><td colspan="5" class="text-muted">No credit transactions yet.</td></tr>'}
              </tbody>
            </table></div>
          </div>`;
      } else if (sub === 'settings') {
        subPanel = `
          <div class="card mt-3">
            <h3 style="margin:0 0 14px;color:var(--navy-900)">Notification &amp; Privacy Settings</h3>
            <form id="settings-form" class="stack" style="max-width:460px">
              <label class="flex"><input type="checkbox" name="notifyEmail" ${u.notifyEmail ? 'checked' : ''} /> Receive email notifications for exchange updates</label>
              <label class="flex"><input type="checkbox" name="notifyInApp" ${u.notifyInApp ? 'checked' : ''} /> Show in-app notification alerts</label>
              <label class="flex"><input type="checkbox" name="showDepartment" ${u.showDepartment ? 'checked' : ''} /> Display my department on public listings</label>
              <button class="btn btn-primary" type="submit" style="width:fit-content">Save preferences</button>
            </form>
          </div>`;
      }

      App.setMain(`
        <div class="page-header">
          <span class="eyebrow">YOUR CAMPUS ACCOUNT</span>
          <h1 class="page-title">Profile &amp; credits</h1>
          <p class="page-subtitle">Manage your student profile and exchange activity.</p>
        </div>

        <section class="card mb-3">
          <div class="flex-between">
            <div class="flex" style="gap:18px">
              <div class="avatar lg">${UI.initials(u.fullName)}</div>
              <div>
                <div class="flex" style="gap:10px;flex-wrap:wrap">
                  <h2 style="margin:0;font-size:22px;color:var(--navy-900)">${UI.esc(u.fullName)}</h2>
                  ${u.isVerified ? `<span class="badge badge-emerald">✓ Campus verified</span>` : ''}
                </div>
                <div class="text-sec text-sm mt-1">${UI.esc(u.department)} &middot; ${UI.esc(u.university)}</div>
                <div class="text-xs text-muted">Member since ${UI.fmtDate(u.memberSince)}</div>
              </div>
            </div>
            <button class="btn btn-secondary" onclick="StudentViews.editProfileModal()">Edit profile</button>
          </div>
        </section>

        <section class="grid grid-3 mb-3">
          <div class="card">
            <span class="kpi-label">Credit balance</span>
            <div class="kpi-num emerald">${u.creditBalance}</div>
            <div class="kpi-sub">campus credits available</div>
          </div>
          <div class="card">
            <span class="kpi-label">Active listings</span>
            <div class="kpi-num">${u.activeListings ?? 0}</div>
            <div class="kpi-sub">items &amp; skills shared</div>
          </div>
          <div class="card">
            <span class="kpi-label">Completed exchanges</span>
            <div class="kpi-num">${u.completedExchanges ?? 0}</div>
            <div class="kpi-sub">successful campus exchanges</div>
          </div>
        </section>

        <div class="split-main">
          <div class="card">
            <h3 style="margin:0 0 14px;color:var(--navy-900);font-size:17px">Account options</h3>
            <div class="stack-sm">
              <button class="account-option" onclick="App.go('profile/listings')">
                <div class="flex"><div class="opt-num">1</div><div><div style="font-weight:800;color:var(--navy-900)">My Listings</div><div class="text-xs text-muted">Manage your shared assets and skills</div></div></div>
                <span class="text-muted" style="font-size:20px">&rsaquo;</span>
              </button>
              <button class="account-option" onclick="App.go('profile/credits')">
                <div class="flex"><div class="opt-num">2</div><div><div style="font-weight:800;color:var(--navy-900)">Credit History</div><div class="text-xs text-muted">See credits earned, held, and spent</div></div></div>
                <span class="text-muted" style="font-size:20px">&rsaquo;</span>
              </button>
              <button class="account-option" onclick="App.go('profile/settings')">
                <div class="flex"><div class="opt-num">3</div><div><div style="font-weight:800;color:var(--navy-900)">Settings</div><div class="text-xs text-muted">Notifications, privacy and account</div></div></div>
                <span class="text-muted" style="font-size:20px">&rsaquo;</span>
              </button>
            </div>
          </div>

          <div class="stack">
            <div class="credit-highlight-card">
              <span class="eyebrow" style="color:#b9e7d6">YOUR CAMPUS CREDITS</span>
              <div class="big-num">${u.creditBalance}</div>
              <div style="color:#cfe1f7;font-size:14px;margin-bottom:14px">available balance</div>
              <p style="margin:0 0 18px;font-size:13.5px;color:#e8f7f1">Use credits to borrow an item or book a 1:1 skill session with verified peers.</p>
              <button class="btn btn-secondary btn-sm" onclick="App.go('profile/credits')">Credit activity &rsaquo;</button>
            </div>
            <button class="btn btn-danger-soft btn-block" onclick="App.logout()">Log out</button>
          </div>
        </div>
        ${subPanel}`);

      const sf = document.getElementById('settings-form');
      if (sf) sf.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await API.patch('/api/profile/settings', {
            notifyEmail: sf.notifyEmail.checked,
            notifyInApp: sf.notifyInApp.checked,
            showDepartment: sf.showDepartment.checked,
          });
          UI.toast('Preferences saved!');
        } catch (err) { UI.toast(err.message, 'error'); }
      };
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  editProfileModal() {
    const u = App.state.user;
    UI.openModal('Edit Profile', `
      <form id="edit-prof-form" class="stack">
        <div class="form-group"><label class="form-label">Full name</label><input class="input" name="fullName" value="${UI.esc(u.fullName)}" required /></div>
        <div class="form-group"><label class="form-label">Department</label><input class="input" name="department" value="${UI.esc(u.department)}" required /></div>
        <div class="form-group"><label class="form-label">University</label><input class="input" name="university" value="${UI.esc(u.university)}" required /></div>
        <button class="btn btn-primary btn-block" type="submit">Save profile</button>
      </form>`);
    document.getElementById('edit-prof-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await API.patch('/api/profile', Object.fromEntries(new FormData(e.target)));
        UI.closeModal();
        UI.toast('Profile updated!');
        StudentViews.renderProfile();
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },
};
