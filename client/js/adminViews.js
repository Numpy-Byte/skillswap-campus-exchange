window.AdminViews = {
  sections: [
    ['overview', '1. Overview'],
    ['users', '2. Users'],
    ['listings', '3. Listings'],
    ['exchanges', '4. Exchanges'],
    ['issues', '5. Issues & Disputes'],
    ['credits', '6. Credit Ledger'],
    ['settings', '7. Audit & Settings'],
  ],

  shell(active, bodyHtml, ledgerOk = true) {
    return `
      <section class="admin-banner">
        <div>
          <span class="eyebrow" style="color:#b9e7d6">CAMPUS ADMINISTRATION</span>
          <h1 style="margin:0;font-size:26px;font-weight:800">Governance &amp; Operations</h1>
          <p style="margin:4px 0 0;color:#cfe1f7;font-size:14px">Manage verified campus users, marketplace moderation, disputes, and the atomic credit ledger.</p>
        </div>
        <div class="flex">
          <span class="badge ${ledgerOk ? 'badge-emerald' : 'badge-red'}">${ledgerOk ? '✓ SR-1 Ledger Healthy' : '⚠ Ledger Anomaly'}</span>
          <button class="btn btn-secondary btn-sm" onclick="App.go('home')">Student View</button>
        </div>
      </section>
      <div class="admin-layout">
        <aside class="admin-sidebar">
          ${AdminViews.sections.map(([k, lbl]) => `
            <button class="admin-nav-btn ${active === k ? 'active' : ''}" onclick="App.go('admin/${k}')">${lbl}</button>`).join('')}
        </aside>
        <div class="stack">${bodyHtml}</div>
      </div>`;
  },

  async render(section = 'overview') {
    if (App.state.user?.role !== 'admin') { UI.toast('Admin access required.', 'error'); return App.go('home'); }
    App.setMain(AdminViews.shell(section, `<div class="card empty-state">Loading admin ${UI.esc(section)}...</div>`));
    try {
      if (section === 'overview') return await AdminViews.renderOverview();
      if (section === 'users') return await AdminViews.renderUsers();
      if (section === 'listings') return await AdminViews.renderListings();
      if (section === 'exchanges') return await AdminViews.renderExchanges();
      if (section === 'issues') return await AdminViews.renderIssues();
      if (section === 'credits') return await AdminViews.renderCredits();
      if (section === 'settings') return await AdminViews.renderSettings();
      return await AdminViews.renderOverview();
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  async renderOverview() {
    const [d, issuesData] = await Promise.all([
      API.get('/api/admin/overview'),
      API.get('/api/admin/issues?status=open'),
    ]);
    const ledgerOk = d.ledgerHealth?.consistent !== false;
    const openIssues = issuesData.issues || [];
    const recentAudit = d.recentAuditLogs || [];

    const body = `
      <div class="grid grid-4">
        <div class="card"><span class="kpi-label">Total Users</span><div class="kpi-num">${d.users?.total ?? 0}</div><div class="kpi-sub">${d.users?.verified ?? 0} verified &middot; ${d.users?.suspended ?? 0} suspended</div></div>
        <div class="card"><span class="kpi-label">Active Listings</span><div class="kpi-num">${d.listings?.active ?? 0}</div><div class="kpi-sub">${d.listings?.total ?? 0} total posted</div></div>
        <div class="card"><span class="kpi-label">Exchanges</span><div class="kpi-num">${d.exchanges?.completed ?? 0}</div><div class="kpi-sub">${d.exchanges?.active ?? 0} active &middot; ${d.exchanges?.pending ?? 0} pending</div></div>
        <div class="card"><span class="kpi-label">Open Issues</span><div class="kpi-num" style="color:${(d.issues?.open ?? 0) > 0 ? 'var(--red-600)' : 'var(--emerald-700)'}">${d.issues?.open ?? 0}</div><div class="kpi-sub">${d.issues?.in_review ?? 0} in review &middot; ${d.issues?.resolved ?? 0} resolved</div></div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="flex-between mb-2">
            <h3 style="margin:0;color:var(--navy-900)">Recent Open Disputes</h3>
            <a href="#admin/issues" class="text-sm">Manage all &rsaquo;</a>
          </div>
          ${openIssues.length ? openIssues.slice(0, 6).map(i => `
            <div class="summary-row">
              <div><strong>${UI.esc(i.issue_code)}</strong> &middot; ${UI.esc(i.category)}<div class="text-xs text-muted">${UI.esc(i.transaction_code)} &middot; ${UI.esc(i.reporter_name)}</div></div>
              ${UI.statusBadge(i.status)}
            </div>`).join('') : '<div class="text-sm text-muted">No open disputes.</div>'}
        </div>

        <div class="card">
          <div class="flex-between mb-2">
            <h3 style="margin:0;color:var(--navy-900)">Recent Audit Trail</h3>
            <a href="#admin/settings" class="text-sm">Full log &rsaquo;</a>
          </div>
          ${recentAudit.length ? recentAudit.slice(0, 6).map(a => `
            <div class="summary-row">
              <div><strong>${UI.esc(a.action)}</strong><div class="text-xs text-muted">${UI.esc(a.actor_email || 'system')} &middot; ${UI.fmtDateTime(a.created_at)}</div></div>
              <span class="badge badge-blue">${UI.esc(a.target_type)}</span>
            </div>`).join('') : '<div class="text-sm text-muted">No audit records yet.</div>'}
        </div>
      </div>`;
    App.setMain(AdminViews.shell('overview', body, ledgerOk));
  },

  async renderUsers() {
    const d = await API.get('/api/admin/users');
    const body = `
      <div class="card">
        <div class="flex-between mb-2">
          <h3 style="margin:0;color:var(--navy-900)">Campus Users (${d.users.length})</h3>
          <span class="text-xs text-muted">Suspend accounts, reactivate, or adjust credits</span>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>User</th><th>Department</th><th>Role</th><th>Status</th><th>Credits</th><th>Actions</th></tr></thead>
          <tbody>
            ${d.users.map(u => `
              <tr>
                <td>
                  <div class="flex">
                    <div class="avatar">${UI.initials(u.full_name)}</div>
                    <div><strong>${UI.esc(u.full_name)}</strong><div class="text-xs text-muted">${UI.esc(u.university_email)}</div></div>
                  </div>
                </td>
                <td>${UI.esc(u.department)}</td>
                <td><span class="badge ${u.role === 'admin' ? 'badge-navy' : 'badge-blue'}">${UI.esc(u.role)}</span></td>
                <td>${UI.statusBadge(u.account_status)} ${u.is_verified ? '' : '<span class="badge badge-amber">Unverified</span>'}</td>
                <td><strong>${u.credit_balance} cr</strong></td>
                <td class="flex" style="gap:6px;flex-wrap:wrap">
                  ${u.account_status === 'active'
                    ? `<button class="btn btn-danger-soft btn-sm" onclick="AdminViews.userStatusModal('${u.user_id}','suspended')">Suspend</button>`
                    : `<button class="btn btn-emerald btn-sm" onclick="AdminViews.userStatusModal('${u.user_id}','active')">Reactivate</button>`}
                  <button class="btn btn-secondary btn-sm" onclick="AdminViews.creditModal('${u.user_id}','${UI.esc(u.full_name)}')">Adjust cr</button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table></div>
      </div>`;
    App.setMain(AdminViews.shell('users', body));
  },

  userStatusModal(userId, status) {
    UI.openModal(`${status === 'suspended' ? 'Suspend' : 'Reactivate'} Account`, `
      <form id="us-form" class="stack">
        <div class="form-group"><label class="form-label">Audit reason</label><input class="input" name="reason" required placeholder="Policy violation / appeal approved" /></div>
        <button class="btn ${status === 'suspended' ? 'btn-danger' : 'btn-emerald'} btn-block" type="submit">Confirm</button>
      </form>`);
    document.getElementById('us-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await API.patch(`/api/admin/users/${userId}/status`, { status, reason: new FormData(e.target).get('reason') });
        UI.closeModal(); UI.toast('User status updated.'); AdminViews.render('users');
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },

  creditModal(userId, name) {
    UI.openModal(`Adjust Credits — ${name}`, `
      <form id="ca-form" class="stack">
        <div class="form-group"><label class="form-label">Delta amount (+ to grant, - to deduct)</label><input class="input" type="number" name="amount" required placeholder="25" /></div>
        <div class="form-group"><label class="form-label">Reason (logged in audit trail)</label><input class="input" name="reason" required placeholder="Campus volunteer bonus / dispute adjustment" /></div>
        <button class="btn btn-primary btn-block" type="submit">Apply Adjustment</button>
      </form>`);
    document.getElementById('ca-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      try {
        await API.post('/api/admin/credits/adjust', { userId, amount: parseInt(fd.amount, 10), reason: fd.reason });
        UI.closeModal(); UI.toast('Credits adjusted atomically.'); AdminViews.render('users');
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },

  async renderListings() {
    const d = await API.get('/api/admin/listings');
    const body = `
      <div class="card">
        <h3 style="margin:0 0 14px;color:var(--navy-900)">Marketplace Moderation (${d.listings.length})</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Listing</th><th>Owner</th><th>Type</th><th>Credits</th><th>Status</th><th>Moderation</th></tr></thead>
          <tbody>
            ${d.listings.map(l => `
              <tr>
                <td><strong>${UI.esc(l.title)}</strong><div class="text-xs text-muted">${UI.esc(l.category)}</div></td>
                <td>${UI.esc(l.owner_name)}</td>
                <td><span class="badge ${l.type === 'asset' ? 'badge-emerald' : 'badge-blue'}">${UI.esc(l.type)}</span></td>
                <td>${l.credit_value} cr</td>
                <td>${UI.statusBadge(l.status)}</td>
                <td class="flex" style="gap:6px">
                  ${l.status !== 'active' ? `<button class="btn btn-emerald btn-sm" onclick="AdminViews.modListing('${l.listing_id}','active')">Restore</button>` : ''}
                  ${l.status === 'active' ? `<button class="btn btn-secondary btn-sm" onclick="AdminViews.modListing('${l.listing_id}','hidden')">Hide</button>` : ''}
                  ${l.status !== 'removed' ? `<button class="btn btn-danger-soft btn-sm" onclick="AdminViews.modListing('${l.listing_id}','removed')">Remove</button>` : ''}
                </td>
              </tr>`).join('')}
          </tbody>
        </table></div>
      </div>`;
    App.setMain(AdminViews.shell('listings', body));
  },

  async modListing(id, status) {
    const reason = prompt(`Enter moderation reason for marking listing "${status}":`, 'Admin review');
    if (reason === null) return;
    try { await API.patch(`/api/admin/listings/${id}/status`, { status, reason }); UI.toast('Listing updated.'); AdminViews.render('listings'); }
    catch (err) { UI.toast(err.message, 'error'); }
  },

  async renderExchanges() {
    const d = await API.get('/api/admin/exchanges');
    const body = `
      <div class="card">
        <h3 style="margin:0 0 14px;color:var(--navy-900)">Campus Exchanges (${d.exchanges.length})</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Code</th><th>Listing</th><th>Owner &rarr; Borrower</th><th>Credits</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${d.exchanges.map(ex => `
              <tr>
                <td><strong>${UI.esc(ex.transaction_code)}</strong></td>
                <td>${UI.esc(ex.listing_title)}</td>
                <td>${UI.esc(ex.owner_name)} &rarr; ${UI.esc(ex.borrower_name)}</td>
                <td>${ex.credit_value} cr</td>
                <td>${UI.statusBadge(ex.status)} ${ex.is_flagged ? '<span class="badge badge-red">Flagged</span>' : ''}</td>
                <td><button class="btn btn-secondary btn-sm" onclick="App.go('exchange/${ex.request_id}')">Inspect</button></td>
              </tr>`).join('')}
          </tbody>
        </table></div>
      </div>`;
    App.setMain(AdminViews.shell('exchanges', body));
  },

  async renderIssues() {
    const d = await API.get('/api/admin/issues');
    const body = `
      <div class="card">
        <h3 style="margin:0 0 14px;color:var(--navy-900)">Issues &amp; Dispute Resolution (${d.issues.length})</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Issue</th><th>Exchange</th><th>Reporter</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${d.issues.map(i => `
              <tr>
                <td><strong>${UI.esc(i.issue_code)}</strong><div class="text-xs text-muted">${UI.esc(i.category)}: ${UI.esc(i.description.slice(0, 70))}</div></td>
                <td>${UI.esc(i.transaction_code)}<div class="text-xs text-muted">${UI.esc(i.listing_title)}</div></td>
                <td>${UI.esc(i.reporter_name)}</td>
                <td>${UI.statusBadge(i.status)}</td>
                <td><button class="btn btn-primary btn-sm" onclick="AdminViews.resolveIssueModal('${i.issue_id}','${UI.esc(i.issue_code)}')">Resolve</button></td>
              </tr>`).join('') || '<tr><td colspan="5" class="text-muted">No reported issues.</td></tr>'}
          </tbody>
        </table></div>
      </div>`;
    App.setMain(AdminViews.shell('issues', body));
  },

  resolveIssueModal(issueId, code) {
    UI.openModal(`Resolve Dispute ${code}`, `
      <form id="ri-form" class="stack">
        <div class="form-group">
          <label class="form-label">New Status</label>
          <select class="select" name="status"><option value="resolved">Resolved</option><option value="in_review">In Review</option><option value="rejected">Rejected</option></select>
        </div>
        <div class="form-group">
          <label class="form-label">Escrow Credit Action</label>
          <select class="select" name="creditAction">
            <option value="none">No credit movement</option>
            <option value="release_to_owner">Release held credits to Owner</option>
            <option value="refund_to_borrower">Refund held credits to Borrower</option>
          </select>
        </div>
        <div class="form-group"><label class="form-label">Resolution summary</label><textarea class="textarea" name="resolutionSummary" required placeholder="Outcome shared with both students..."></textarea></div>
        <button class="btn btn-emerald btn-block" type="submit">Save Resolution</button>
      </form>`);
    document.getElementById('ri-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await API.patch(`/api/admin/issues/${issueId}`, Object.fromEntries(new FormData(e.target)));
        UI.closeModal(); UI.toast('Dispute updated.'); AdminViews.render('issues');
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },

  async renderCredits() {
    const d = await API.get('/api/admin/credits/ledger');
    const healthy = d.reconciliation?.consistent !== false;
    const body = `
      <div class="card">
        <div class="flex-between mb-2">
          <h3 style="margin:0;color:var(--navy-900)">Immutable Campus Credit Ledger</h3>
          <span class="badge ${healthy ? 'badge-emerald' : 'badge-red'}">
            ${healthy ? '✓ SR-1 Verified: 0 Discrepancies' : `⚠ ${d.reconciliation?.discrepancyCount} Discrepancies`}
          </span>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Date</th><th>Student</th><th>Type</th><th>Description</th><th>Amount</th><th>Balance After</th></tr></thead>
          <tbody>
            ${d.transactions.map(t => `
              <tr>
                <td>${UI.fmtDateTime(t.created_at)}</td>
                <td><strong>${UI.esc(t.full_name)}</strong></td>
                <td><span class="badge badge-blue">${UI.esc(t.type)}</span></td>
                <td>${UI.esc(t.description)}</td>
                <td style="font-weight:800;color:${t.amount >= 0 ? 'var(--emerald-700)' : 'var(--red-600)'}">${t.amount > 0 ? '+' : ''}${t.amount} cr</td>
                <td><strong>${t.balance_after} cr</strong></td>
              </tr>`).join('')}
          </tbody>
        </table></div>
      </div>`;
    App.setMain(AdminViews.shell('credits', body, healthy));
  },

  async renderSettings() {
    const [sData, aData] = await Promise.all([API.get('/api/admin/settings'), API.get('/api/admin/audit-logs')]);
    const s = sData.settings || {};
    const domains = Array.isArray(s.approved_domains) ? s.approved_domains.join(', ') : 'northbridge.edu, iub.edu.bd';
    const body = `
      <div class="card">
        <h3 style="margin:0 0 14px;color:var(--navy-900)">Platform Policies &amp; Settings</h3>
        <form id="admin-settings-form" class="grid grid-2">
          <div class="form-group">
            <label class="form-label">Approved university email domains</label>
            <input class="input" name="approved_domains" value="${UI.esc(domains)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Welcome credits for new students</label>
            <input class="input" type="number" name="welcome_credits" value="${UI.esc(s.welcome_credits ?? 120)}" />
          </div>
          <div style="grid-column:1/-1"><button class="btn btn-primary" type="submit">Save platform settings</button></div>
        </form>
      </div>
      <div class="card">
        <h3 style="margin:0 0 14px;color:var(--navy-900)">Audit Trail (${aData.logs.length})</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Target</th><th>Reason</th></tr></thead>
          <tbody>
            ${aData.logs.map(l => `
              <tr>
                <td>${UI.fmtDateTime(l.created_at)}</td>
                <td>${UI.esc(l.actor_email || 'system')}</td>
                <td><span class="badge badge-blue">${UI.esc(l.action)}</span></td>
                <td>${UI.esc(l.target_type)}</td>
                <td class="text-muted">${UI.esc(l.reason || '—')}</td>
              </tr>`).join('')}
          </tbody>
        </table></div>
      </div>`;
    App.setMain(AdminViews.shell('settings', body));
    document.getElementById('admin-settings-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      try {
        await API.patch('/api/admin/settings', {
          approved_domains: fd.approved_domains.split(',').map(x => x.trim()).filter(Boolean),
          welcome_credits: parseInt(fd.welcome_credits, 10),
        });
        UI.toast('Platform settings saved.');
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },
};
