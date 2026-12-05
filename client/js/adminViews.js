window.AdminViews = {
  sections: [
    ['overview', '1. Overview'],
    ['users', '2. Users'],
    ['listings', '3. Listings'],
    ['exchanges', '4. Exchanges'],
    ['issues', '5. Issues & Disputes'],
    ['credits', '6. Credit Ledger'],
    ['earn', '7. Earn Credits'],
    ['settings', '8. Audit & Settings'],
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
      if (section === 'earn') return await AdminViews.renderEarn();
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
                <td><span class="badge ${t.type === 'Earned' ? 'badge-emerald' : (t.type === 'Hold' ? 'badge-amber' : 'badge-blue')}">${UI.esc(t.type)}</span></td>
                <td>${UI.esc(t.description)} ${t.submission_code ? `(${UI.esc(t.submission_code)})` : ''}</td>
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

  earnSubTab: 'submissions',
  earnSubFilter: 'pending_review',
  _activitiesMap: {},

  openActivityModalById(id) {
    return AdminViews.openActivityModal(AdminViews._activitiesMap[id] || null);
  },

  async renderEarn() {
    const [actsData, subsData] = await Promise.all([
      API.get('/api/admin/earn/activities'),
      API.get(`/api/admin/earn/submissions?status=${encodeURIComponent(AdminViews.earnSubFilter)}`),
    ]);
    const activities = actsData.activities || [];
    AdminViews._activitiesMap = Object.fromEntries(activities.map(a => [a.activity_id, a]));
    const submissions = subsData.submissions || [];
    const pendingTotal = activities.reduce((acc, a) => acc + (a.pending_count || 0), 0);

    const body = `
      <div class="card">
        <div class="flex-between mb-2">
          <div>
            <h3 style="margin:0;color:var(--navy-900)">Earn Credits Management</h3>
            <span class="text-xs text-muted">Create activities, configure reward rules, and review student evidence submissions</span>
          </div>
          <button class="btn btn-emerald btn-sm" onclick="AdminViews.openActivityModal()">+ Create Activity</button>
        </div>

        <div class="filter-chips mb-2">
          <button class="filter-chip ${AdminViews.earnSubTab === 'submissions' ? 'active' : ''}" onclick="AdminViews.earnSubTab='submissions';AdminViews.renderEarn()">
            Submissions Queue ${pendingTotal ? `<span class="badge badge-amber" style="margin-left:4px">${pendingTotal}</span>` : ''}
          </button>
          <button class="filter-chip ${AdminViews.earnSubTab === 'activities' ? 'active' : ''}" onclick="AdminViews.earnSubTab='activities';AdminViews.renderEarn()">
            Activities (${activities.length})
          </button>
        </div>

        ${AdminViews.earnSubTab === 'submissions' ? `
          <div class="flex mb-2">
            <select class="input" style="max-width:220px" onchange="AdminViews.earnSubFilter=this.value;AdminViews.renderEarn()">
              <option value="pending_review" ${AdminViews.earnSubFilter === 'pending_review' ? 'selected' : ''}>Pending Review</option>
              <option value="approved" ${AdminViews.earnSubFilter === 'approved' ? 'selected' : ''}>Approved</option>
              <option value="rejected" ${AdminViews.earnSubFilter === 'rejected' ? 'selected' : ''}>Rejected</option>
              <option value="in_progress" ${AdminViews.earnSubFilter === 'in_progress' ? 'selected' : ''}>In Progress</option>
              <option value="all" ${AdminViews.earnSubFilter === 'all' ? 'selected' : ''}>All Submissions</option>
            </select>
          </div>
          <div class="table-wrap"><table>
            <thead><tr><th>Code</th><th>Student</th><th>Activity</th><th>Evidence</th><th>Reward</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${submissions.map(s => `
                <tr>
                  <td><strong>${UI.esc(s.submission_code)}</strong></td>
                  <td>
                    <div style="font-weight:700">${UI.esc(s.student_name)}</div>
                    <div class="text-xs text-muted">${UI.esc(s.student_email)}</div>
                  </td>
                  <td>
                    <div style="font-weight:700">${UI.esc(s.activity_title)}</div>
                    <div class="text-xs text-muted">${UI.esc(s.category)} &middot; ${s.participation_type === 'one_time' ? 'One-Time' : 'Repeatable'}</div>
                  </td>
                  <td style="max-width:260px">
                    <div class="text-xs text-sec">${UI.esc((s.evidence_text || '—').slice(0, 110))}${(s.evidence_text || '').length > 110 ? '...' : ''}</div>
                    ${s.evidence_url ? `<a href="${UI.esc(s.evidence_url)}" target="_blank" class="text-xs">View file (${UI.esc(s.evidence_file_name || 'attachment')}) &nearr;</a>` : ''}
                    ${s.rejection_reason ? `<div class="text-xs" style="color:var(--red-600)">Rejected: ${UI.esc(s.rejection_reason)}</div>` : ''}
                  </td>
                  <td><strong>+${s.credit_reward} cr</strong></td>
                  <td>${UI.statusBadge(s.status)}</td>
                  <td>
                    ${s.status === 'pending_review' ? `
                      <div class="flex">
                        <button class="btn btn-emerald btn-sm" onclick="AdminViews.approveSubmission('${s.submission_id}')">Approve</button>
                        <button class="btn btn-danger btn-sm" onclick="AdminViews.rejectSubmission('${s.submission_id}', '${UI.esc(s.submission_code)}')">Reject</button>
                      </div>` : `<span class="text-xs text-muted">${s.reviewer_name ? `By ${UI.esc(s.reviewer_name)}` : '—'}</span>`}
                  </td>
                </tr>`).join('') || '<tr><td colspan="7" class="text-muted">No submissions found for this filter.</td></tr>'}
            </tbody>
          </table></div>
        ` : `
          <div class="table-wrap"><table>
            <thead><tr><th>Activity</th><th>Category</th><th>Reward</th><th>Type &amp; Limits</th><th>Pending / Approved</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${activities.map(a => `
                <tr>
                  <td><strong>${UI.esc(a.title)}</strong><div class="text-xs text-muted">${a.deadline_at ? `Due ${UI.fmtDate(a.deadline_at)}` : 'No deadline'}</div></td>
                  <td>${UI.esc(a.category)}</td>
                  <td><strong>+${a.credit_reward} cr</strong></td>
                  <td class="text-xs">
                    ${a.participation_type === 'one_time' ? 'One-Time' : `Repeatable${a.max_completions ? ` (max ${a.max_completions})` : ''}${a.period_limit_count ? ` · ${a.period_limit_count}/${a.period_limit_unit}` : ''}${a.cooldown_hours ? ` · ${a.cooldown_hours}h cd` : ''}`}
                  </td>
                  <td><span class="badge badge-amber">${a.pending_count} pending</span> <span class="badge badge-emerald">${a.approved_count} approved</span></td>
                  <td>${UI.statusBadge(a.status)}</td>
                  <td>
                    <div class="flex">
                      <button class="btn btn-secondary btn-sm" onclick="AdminViews.openActivityModalById('${a.activity_id}')">Edit</button>
                      ${a.status !== 'published' ? `<button class="btn btn-emerald btn-sm" onclick="AdminViews.setActivityStatus('${a.activity_id}','published')">Publish</button>` : `<button class="btn btn-secondary btn-sm" onclick="AdminViews.setActivityStatus('${a.activity_id}','inactive')">Deactivate</button>`}
                      ${a.status !== 'archived' ? `<button class="btn btn-danger btn-sm" onclick="AdminViews.setActivityStatus('${a.activity_id}','archived')">Archive</button>` : ''}
                    </div>
                  </td>
                </tr>`).join('') || '<tr><td colspan="7" class="text-muted">No activities created yet.</td></tr>'}
            </tbody>
          </table></div>
        `}
      </div>`;
    App.setMain(AdminViews.shell('earn', body));
  },

  openActivityModal(act = null) {
    const isEdit = Boolean(act);
    const pType = act?.participation_type || 'one_time';
    UI.openModal(isEdit ? `Edit Activity — ${act.title}` : 'Create Earn Credits Activity', `
      <form id="admin-activity-form" class="stack">
        <div class="grid grid-2">
          <div>
            <label class="form-label">Activity Title *</label>
            <input class="input" name="title" required value="${UI.esc(act?.title || '')}" placeholder="e.g., Python Fundamentals Course" />
          </div>
          <div>
            <label class="form-label">Category *</label>
            <input class="input" name="category" required value="${UI.esc(act?.category || 'Online Courses')}" placeholder="Online Courses, Campus Volunteering..." />
          </div>
        </div>
        <div>
          <label class="form-label">Description *</label>
          <textarea class="input" name="description" rows="3" required>${UI.esc(act?.description || '')}</textarea>
        </div>
        <div>
          <label class="form-label">Step-by-step Instructions</label>
          <textarea class="input" name="instructions" rows="3">${UI.esc(act?.instructions || '')}</textarea>
        </div>
        <div class="grid grid-3">
          <div>
            <label class="form-label">Credit Reward *</label>
            <input class="input" type="number" name="creditReward" min="1" max="5000" required value="${act?.credit_reward || 20}" />
          </div>
          <div>
            <label class="form-label">Participation Type</label>
            <select class="input" name="participationType" id="act-ptype">
              <option value="one_time" ${pType === 'one_time' ? 'selected' : ''}>One-Time</option>
              <option value="repeatable" ${pType === 'repeatable' ? 'selected' : ''}>Repeatable</option>
            </select>
          </div>
          <div>
            <label class="form-label">Status</label>
            <select class="input" name="status">
              <option value="published" ${(act?.status || 'published') === 'published' ? 'selected' : ''}>Published</option>
              <option value="draft" ${act?.status === 'draft' ? 'selected' : ''}>Draft</option>
              <option value="inactive" ${act?.status === 'inactive' ? 'selected' : ''}>Inactive</option>
            </select>
          </div>
        </div>
        <div id="repeat-rules" class="grid grid-3 ${pType === 'one_time' ? 'hidden' : ''}">
          <div>
            <label class="form-label">Max Completions</label>
            <input class="input" type="number" name="maxCompletions" min="1" value="${act?.max_completions ?? ''}" placeholder="Unlimited" />
          </div>
          <div>
            <label class="form-label">Period Limit Count</label>
            <input class="input" type="number" name="periodLimitCount" min="1" value="${act?.period_limit_count ?? ''}" placeholder="e.g. 1" />
          </div>
          <div>
            <label class="form-label">Period Unit</label>
            <select class="input" name="periodLimitUnit">
              <option value="">None</option>
              <option value="day" ${act?.period_limit_unit === 'day' ? 'selected' : ''}>Per Day</option>
              <option value="week" ${act?.period_limit_unit === 'week' ? 'selected' : ''}>Per Week</option>
              <option value="month" ${act?.period_limit_unit === 'month' ? 'selected' : ''}>Per Month</option>
            </select>
          </div>
          <div>
            <label class="form-label">Cooldown (Hours)</label>
            <input class="input" type="number" name="cooldownHours" min="0" value="${act?.cooldown_hours ?? 0}" />
          </div>
        </div>
        <div class="grid grid-2">
          <div>
            <label class="form-label">Deadline (optional)</label>
            <input class="input" type="date" name="deadlineAt" value="${act?.deadline_at ? String(act.deadline_at).slice(0, 10) : ''}" />
          </div>
          <div>
            <label class="form-label">Activity Image (optional)</label>
            <input class="input" type="file" name="image" accept=".jpg,.jpeg,.png" />
          </div>
        </div>
        <label class="flex text-sm"><input type="checkbox" name="evidenceRequired" ${act ? (act.evidence_required ? 'checked' : '') : 'checked'} /> Require completion evidence from students</label>
        <div>
          <label class="form-label">Evidence Instructions</label>
          <input class="input" name="evidenceInstructions" value="${UI.esc(act?.evidence_instructions || 'Upload a certificate, screenshot, or photo and add a brief summary.')}" />
        </div>
        <div class="flex" style="justify-content:flex-end">
          <button class="btn btn-secondary" type="button" onclick="UI.closeModal()">Cancel</button>
          <button class="btn btn-emerald" type="submit">${isEdit ? 'Save Changes' : 'Create Activity'}</button>
        </div>
      </form>
    `);
    const pSel = document.getElementById('act-ptype');
    pSel.onchange = () => document.getElementById('repeat-rules').classList.toggle('hidden', pSel.value === 'one_time');
    document.getElementById('admin-activity-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const fd = new FormData(f);
      fd.set('evidenceRequired', f.evidenceRequired.checked ? 'true' : 'false');
      try {
        if (isEdit) await API.patch(`/api/admin/earn/activities/${act.activity_id}`, fd);
        else await API.post('/api/admin/earn/activities', fd);
        UI.closeModal();
        UI.toast(isEdit ? 'Activity updated.' : 'Activity created.');
        AdminViews.earnSubTab = 'activities';
        AdminViews.renderEarn();
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },

  async setActivityStatus(id, status) {
    try {
      await API.patch(`/api/admin/earn/activities/${id}/status`, { status });
      UI.toast(`Activity updated to ${status}.`);
      AdminViews.renderEarn();
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  async approveSubmission(id) {
    try {
      const res = await API.post(`/api/admin/earn/submissions/${id}/approve`, {});
      UI.toast(res.message || 'Approved and credits awarded!');
      await App.refreshMe();
      AdminViews.renderEarn();
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  rejectSubmission(id, code) {
    UI.openModal(`Reject Submission ${code}`, `
      <form id="reject-sub-form" class="stack">
        <div>
          <label class="form-label">Rejection Reason (min 5 chars) *</label>
          <textarea class="input" name="rejectionReason" rows="3" required minlength="5" placeholder="Explain what was missing or needs correction so the student can resubmit..."></textarea>
        </div>
        <div class="flex" style="justify-content:flex-end">
          <button class="btn btn-secondary" type="button" onclick="UI.closeModal()">Cancel</button>
          <button class="btn btn-danger" type="submit">Reject Submission</button>
        </div>
      </form>
    `);
    document.getElementById('reject-sub-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await API.post(`/api/admin/earn/submissions/${id}/reject`, { rejectionReason: e.target.rejectionReason.value });
        UI.closeModal();
        UI.toast('Submission rejected.');
        AdminViews.renderEarn();
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  },
};
