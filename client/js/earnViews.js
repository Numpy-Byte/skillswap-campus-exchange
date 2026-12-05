window.EarnViews = {
  state: { tab: 'activities', q: '', category: 'all', type: 'all' },

  formatRuleSummary(a) {
    if (a.participation_type === 'one_time') return 'One-time reward (1 completion max)';
    const parts = ['Repeatable'];
    if (a.max_completions) parts.push(`max ${a.max_completions}x`);
    if (a.period_limit_count && a.period_limit_unit) parts.push(`${a.period_limit_count} per ${a.period_limit_unit}`);
    if (a.cooldown_hours > 0) parts.push(`${a.cooldown_hours}h cooldown`);
    return parts.join(' · ');
  },

  async render(param = '', query = {}) {
    if (param && param !== 'submissions') {
      return EarnViews.renderDetail(param);
    }
    if (param === 'submissions') EarnViews.state.tab = 'submissions';
    if (query.tab) EarnViews.state.tab = query.tab;

    App.setMain(`<div class="empty-state">Loading Earn Credits activities...</div>`);
    try {
      const s = EarnViews.state;
      const qs = new URLSearchParams();
      if (s.q) qs.set('q', s.q);
      if (s.category && s.category !== 'all') qs.set('category', s.category);
      if (s.type && s.type !== 'all') qs.set('type', s.type);

      const [actData, subData] = await Promise.all([
        API.get(`/api/earn/activities?${qs.toString()}`),
        s.tab === 'submissions' ? API.get('/api/earn/submissions') : Promise.resolve({ submissions: [] }),
      ]);

      if (App.state.user && actData.creditBalance !== undefined) {
        App.state.user.creditBalance = actData.creditBalance;
        App.renderTopbar();
      }

      const activities = actData.activities || [];
      const categories = actData.categories || [];
      const recentEarned = actData.recentEarned || [];
      const sum = actData.summary || { total_earned: 0, completed_count: 0, pending_count: 0 };

      App.setMain(`
        <div class="page-header flex-between">
          <div>
            <span class="eyebrow emerald">CAMPUS REWARDS &amp; ENGAGEMENT</span>
            <h1 class="page-title">Earn Credits</h1>
            <p class="page-subtitle">Complete approved courses, volunteering, workshops, and challenges to earn campus credits.</p>
          </div>
          <button class="btn btn-secondary" onclick="App.go('profile/credits')">View Credit History &rarr;</button>
        </div>

        <section class="grid grid-4 mb-3">
          <div class="card kpi-card">
            <span class="kpi-label">Available Balance</span>
            <div class="kpi-num emerald">${actData.creditBalance ?? 0}</div>
            <div class="kpi-sub">campus credits ready to spend</div>
          </div>
          <div class="card kpi-card">
            <span class="kpi-label">Earned from Activities</span>
            <div class="kpi-num">${sum.total_earned ?? 0}</div>
            <div class="kpi-sub">total credits rewarded</div>
          </div>
          <div class="card kpi-card">
            <span class="kpi-label">Completed</span>
            <div class="kpi-num">${sum.completed_count ?? 0}</div>
            <div class="kpi-sub">approved activity submissions</div>
          </div>
          <div class="card kpi-card">
            <span class="kpi-label">Pending Review</span>
            <div class="kpi-num" style="color:var(--amber-700)">${sum.pending_count ?? 0}</div>
            <div class="kpi-sub">awaiting admin verification</div>
          </div>
        </section>

        <div class="flex-between mb-2">
          <div class="filter-chips">
            <button class="filter-chip ${s.tab === 'activities' ? 'active' : ''}" onclick="EarnViews.setTab('activities')">Available Activities (${activities.length})</button>
            <button class="filter-chip ${s.tab === 'submissions' ? 'active' : ''}" onclick="EarnViews.setTab('submissions')">My Submissions</button>
          </div>
        </div>

        <div class="split-main">
          <div>
            ${s.tab === 'activities' ? EarnViews.renderActivitiesTab(activities, categories) : EarnViews.renderSubmissionsTab(subData.submissions || [])}
          </div>

          <aside class="stack">
            <div class="card">
              <div class="flex-between mb-2">
                <h3 style="margin:0;color:var(--navy-900);font-size:16px">Recently Earned Credits</h3>
                <a href="#profile/credits" class="text-xs">All history &rsaquo;</a>
              </div>
              ${recentEarned.length ? recentEarned.map(r => `
                <div class="summary-row">
                  <div>
                    <div style="font-weight:700;color:var(--navy-900);font-size:13.5px">${UI.esc(r.activity_title || r.description)}</div>
                    <div class="text-xs text-muted">${UI.fmtShortDate(r.created_at)} ${r.submission_code ? `&middot; ${UI.esc(r.submission_code)}` : ''}</div>
                  </div>
                  <span class="earn-reward-pill">+${r.amount} cr</span>
                </div>`).join('') : '<div class="text-sm text-muted">Complete an activity and get admin approval to earn your first reward!</div>'}
            </div>

            <div class="card" style="background:var(--surface-tint);border-color:var(--blue-border)">
              <span class="eyebrow">HOW IT WORKS</span>
              <div class="stack-sm text-sm text-sec">
                <div><strong>1. Choose an activity</strong> &mdash; Check requirements, deadlines, and remaining attempts.</div>
                <div><strong>2. Complete &amp; submit proof</strong> &mdash; Upload a certificate, screenshot, or summary.</div>
                <div><strong>3. Admin verification</strong> &mdash; Once approved, credits are added atomically to your balance and Credit History.</div>
              </div>
            </div>
          </aside>
        </div>
      `);

      const searchForm = document.getElementById('earn-search-form');
      if (searchForm) {
        searchForm.onsubmit = (e) => {
          e.preventDefault();
          EarnViews.state.q = searchForm.q.value.trim();
          EarnViews.state.type = searchForm.type.value;
          EarnViews.render();
        };
      }
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  renderActivitiesTab(activities, categories) {
    const s = EarnViews.state;
    return `
      <div class="card mb-2">
        <form id="earn-search-form" class="flex" style="flex-wrap:wrap">
          <input class="input" name="q" placeholder="Search courses, workshops, volunteering..." value="${UI.esc(s.q)}" style="flex:1;min-width:200px" />
          <select class="input" name="type" style="width:auto;min-width:150px">
            <option value="all" ${s.type === 'all' ? 'selected' : ''}>All Types</option>
            <option value="one_time" ${s.type === 'one_time' ? 'selected' : ''}>One-Time Only</option>
            <option value="repeatable" ${s.type === 'repeatable' ? 'selected' : ''}>Repeatable</option>
          </select>
          <button class="btn btn-primary" type="submit">Filter</button>
          ${(s.q || s.category !== 'all' || s.type !== 'all') ? `<button class="btn btn-secondary" type="button" onclick="EarnViews.resetFilters()">Reset</button>` : ''}
        </form>
        <div class="filter-chips mt-2">
          <button class="filter-chip ${s.category === 'all' ? 'active' : ''}" onclick="EarnViews.setCategory('all')">All Categories</button>
          ${categories.map(c => `<button class="filter-chip ${s.category === c ? 'active' : ''}" onclick="EarnViews.setCategory('${UI.esc(c)}')">${UI.esc(c)}</button>`).join('')}
        </div>
      </div>

      <div class="grid grid-2">
        ${activities.length ? activities.map(a => {
          const attemptsLabel = a.remainingAttempts === null ? 'Unlimited attempts' : `${a.remainingAttempts} attempt${a.remainingAttempts === 1 ? '' : 's'} left`;
          const rejectedNote = a.studentStatus === 'rejected' && a.latestSubmission?.rejection_reason
            ? `<div class="card-sm" style="background:var(--red-soft);border:1px solid var(--red-border);color:var(--red-600);font-size:12.5px"><strong>Rejected:</strong> ${UI.esc(a.latestSubmission.rejection_reason)}</div>`
            : '';
          return `
            <div class="card card-hover earn-card">
              <div>
                <div class="flex-between mb-1">
                  <span class="badge badge-blue">${UI.esc(a.category)}</span>
                  <span class="earn-reward-pill">+${a.credit_reward} credits</span>
                </div>
                <div class="earn-card-top mt-1">
                  <div class="earn-thumb">
                    ${a.image_url ? `<img src="${UI.esc(a.image_url)}" alt="${UI.esc(a.title)}" />` : UI.earnActivitySvg(a.category, a.title)}
                  </div>
                  <div style="min-width:0;flex:1">
                    <h3 style="margin:0 0 4px;font-size:16px;color:var(--navy-900)">${UI.esc(a.title)}</h3>
                    <div class="text-xs text-muted">${UI.esc(EarnViews.formatRuleSummary(a))}</div>
                  </div>
                </div>
                <p class="text-sm text-sec mt-2" style="margin-bottom:10px">${UI.esc(a.description.slice(0, 140))}${a.description.length > 140 ? '...' : ''}</p>
                ${rejectedNote}
              </div>

              <div>
                <div class="flex-between text-xs text-muted mb-2">
                  <span>${UI.statusBadge(a.studentStatus)} &middot; ${UI.esc(attemptsLabel)}</span>
                  ${a.deadline_at ? `<span>Due ${UI.fmtShortDate(a.deadline_at)}</span>` : '<span>Open</span>'}
                </div>
                <div class="flex" style="justify-content:space-between">
                  <button class="btn btn-secondary btn-sm" onclick="App.go('earn/${a.activity_id}')">Details</button>
                  ${a.eligible
                    ? `<button class="btn btn-emerald btn-sm" onclick="EarnViews.openSubmitModal('${a.activity_id}')">${a.studentStatus === 'rejected' ? 'Resubmit Evidence' : (a.studentStatus === 'in_progress' ? 'Submit Evidence' : 'Participate & Submit')}</button>`
                    : `<span class="text-xs text-muted">${UI.esc(a.reason || 'Unavailable')}</span>`}
                </div>
              </div>
            </div>`;
        }).join('') : '<div class="card empty-state" style="grid-column:1/-1">No earning activities match your current filters.</div>'}
      </div>`;
  },

  renderSubmissionsTab(submissions) {
    return `
      <div class="card">
        <h3 style="margin:0 0 14px;color:var(--navy-900)">My Activity Submissions</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Code</th><th>Activity</th><th>Reward</th><th>Status</th><th>Submitted</th><th>Action</th></tr></thead>
          <tbody>
            ${submissions.map(sub => `
              <tr>
                <td><strong>${UI.esc(sub.submission_code)}</strong></td>
                <td>
                  <div style="font-weight:700;color:var(--navy-900)">${UI.esc(sub.activity_title)}</div>
                  <div class="text-xs text-muted">${UI.esc(sub.category)}</div>
                  ${sub.rejection_reason ? `<div class="text-xs" style="color:var(--red-600);margin-top:3px">Reason: ${UI.esc(sub.rejection_reason)}</div>` : ''}
                </td>
                <td><strong>${sub.credits_awarded > 0 ? `+${sub.credits_awarded}` : sub.credit_reward} cr</strong></td>
                <td>${UI.statusBadge(sub.status)}</td>
                <td>${UI.fmtDateTime(sub.submitted_at || sub.created_at)}</td>
                <td><button class="btn btn-secondary btn-sm" onclick="App.go('earn/${sub.activity_id}')">View</button></td>
              </tr>`).join('') || '<tr><td colspan="6" class="text-muted">You have not submitted any activities yet.</td></tr>'}
          </tbody>
        </table></div>
      </div>`;
  },

  async renderDetail(activityId) {
    App.setMain(`<div class="empty-state">Loading activity details...</div>`);
    try {
      const data = await API.get(`/api/earn/activities/${activityId}`);
      const a = data.activity;
      const subs = data.submissions || [];

      App.setMain(`
        <div class="mb-2"><a href="#earn" class="text-sm">&larr; Back to Earn Credits</a></div>
        <div class="split-main">
          <div class="stack">
            <div class="card">
              <div class="flex-between mb-2">
                <div class="flex">
                  <span class="badge badge-blue">${UI.esc(a.category)}</span>
                  <span class="badge badge-gray">${a.participation_type === 'one_time' ? 'One-Time' : 'Repeatable'}</span>
                  ${UI.statusBadge(a.studentStatus)}
                </div>
                <span class="earn-reward-pill">+${a.credit_reward} credits</span>
              </div>
              <h1 class="page-title" style="font-size:24px">${UI.esc(a.title)}</h1>
              <p class="text-sec mt-2">${UI.esc(a.description)}</p>
              ${a.instructions ? `
                <div class="card-sm mt-2" style="background:var(--surface-alt);border:1px solid var(--border)">
                  <div style="font-weight:800;color:var(--navy-900);margin-bottom:6px">Instructions</div>
                  <div class="text-sm text-sec" style="white-space:pre-line">${UI.esc(a.instructions)}</div>
                </div>` : ''}
              <div class="card-sm mt-2" style="background:var(--blue-soft);border:1px solid var(--blue-border)">
                <div style="font-weight:800;color:var(--navy-900);margin-bottom:4px">Evidence Requirements</div>
                <div class="text-sm text-sec">${UI.esc(a.evidence_instructions || 'Submit a description or supporting proof.')}</div>
              </div>
            </div>

            <div class="card">
              <h3 style="margin:0 0 12px;color:var(--navy-900)">Your Submission History</h3>
              ${subs.length ? subs.map(s => `
                <div class="card-sm mb-1" style="border:1px solid var(--border);background:var(--surface-alt)">
                  <div class="flex-between">
                    <strong>${UI.esc(s.submission_code)}</strong>
                    ${UI.statusBadge(s.status)}
                  </div>
                  <div class="text-sm text-sec mt-1">${UI.esc(s.evidence_text || 'Started (awaiting evidence submission)')}</div>
                  ${s.evidence_url ? `<div class="mt-1"><a href="${UI.esc(s.evidence_url)}" target="_blank" class="text-xs">View uploaded proof (${UI.esc(s.evidence_file_name || 'file')}) &nearr;</a></div>` : ''}
                  ${s.rejection_reason ? `<div class="text-xs mt-1" style="color:var(--red-600)"><strong>Rejection reason:</strong> ${UI.esc(s.rejection_reason)}</div>` : ''}
                  <div class="text-xs text-muted mt-1">${UI.fmtDateTime(s.submitted_at || s.created_at)} ${s.credits_awarded > 0 ? `&middot; Awarded +${s.credits_awarded} cr` : ''}</div>
                </div>`).join('') : '<div class="text-sm text-muted">No submissions yet for this activity.</div>'}
            </div>
          </div>

          <aside class="stack">
            <div class="card">
              <h3 style="margin:0 0 12px;color:var(--navy-900)">Participation Rules</h3>
              <div class="summary-row"><span class="text-sec">Reward</span><strong>+${a.credit_reward} credits</strong></div>
              <div class="summary-row"><span class="text-sec">Type</span><strong>${a.participation_type === 'one_time' ? 'One-Time' : 'Repeatable'}</strong></div>
              <div class="summary-row"><span class="text-sec">Completions</span><strong>${a.approvedCount} ${a.max_completions ? `/ ${a.max_completions}` : 'completed'}</strong></div>
              ${a.period_limit_count ? `<div class="summary-row"><span class="text-sec">Period Limit</span><strong>${a.period_limit_count} per ${UI.esc(a.period_limit_unit)}</strong></div>` : ''}
              ${a.cooldown_hours > 0 ? `<div class="summary-row"><span class="text-sec">Cooldown</span><strong>${a.cooldown_hours} hours</strong></div>` : ''}
              <div class="summary-row"><span class="text-sec">Deadline</span><strong>${a.deadline_at ? UI.fmtDate(a.deadline_at) : 'No deadline'}</strong></div>

              <div class="mt-3 stack-sm">
                ${a.eligible ? `
                  ${a.studentStatus === 'not_started' ? `<button class="btn btn-secondary" onclick="EarnViews.startActivity('${a.activity_id}')">Mark as In Progress</button>` : ''}
                  <button class="btn btn-emerald" onclick="EarnViews.openSubmitModal('${a.activity_id}')">${a.studentStatus === 'rejected' ? 'Resubmit Evidence' : 'Submit Evidence for Review'}</button>
                ` : `<div class="card-sm text-sm" style="background:var(--surface-alt);border:1px solid var(--border);color:var(--text-secondary)">${UI.esc(a.reason || 'Not currently eligible.')}</div>`}
              </div>
            </div>
          </aside>
        </div>
      `);
    } catch (err) { UI.toast(err.message, 'error'); App.go('earn'); }
  },

  async startActivity(activityId) {
    try {
      const res = await API.post(`/api/earn/activities/${activityId}/participate`, {});
      UI.toast(res.message || 'Activity started!');
      EarnViews.renderDetail(activityId);
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  async openSubmitModal(activityId) {
    try {
      const data = await API.get(`/api/earn/activities/${activityId}`);
      const a = data.activity;
      UI.openModal(`Submit Evidence — ${a.title}`, `
        <form id="earn-submit-form" class="stack">
          <div class="card-sm" style="background:var(--blue-soft);border:1px solid var(--blue-border)">
            <div class="flex-between">
              <strong style="color:var(--navy-900)">Reward upon approval:</strong>
              <span class="earn-reward-pill">+${a.credit_reward} credits</span>
            </div>
            <div class="text-xs text-sec mt-1">${UI.esc(a.evidence_instructions || 'Provide proof of completion.')}</div>
          </div>
          <div>
            <label class="form-label">Completion Summary / Notes ${a.evidence_required ? '*' : '(optional)'}</label>
            <textarea class="input" name="evidenceText" rows="4" placeholder="Describe what you completed, include course/event details or verification link..."></textarea>
          </div>
          <div>
            <label class="form-label">Upload Proof (JPG, PNG, or PDF, max 10 MB)</label>
            <input class="input" type="file" name="evidenceFile" accept=".jpg,.jpeg,.png,.pdf" />
          </div>
          <p class="text-xs text-muted" style="margin:0">Credits are awarded only after an administrator reviews and approves your submission.</p>
          <div class="flex" style="justify-content:flex-end">
            <button class="btn btn-secondary" type="button" onclick="UI.closeModal()">Cancel</button>
            <button class="btn btn-emerald" type="submit">Submit for Review</button>
          </div>
        </form>
      `);
      document.getElementById('earn-submit-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await API.post(`/api/earn/activities/${activityId}/submit`, fd);
          UI.closeModal();
          UI.toast(res.message || 'Submitted for review!');
          await App.refreshMe();
          EarnViews.render();
        } catch (err) { UI.toast(err.message, 'error'); }
      };
    } catch (err) { UI.toast(err.message, 'error'); }
  },

  setTab(tab) { EarnViews.state.tab = tab; EarnViews.render(); },
  setCategory(cat) { EarnViews.state.category = cat; EarnViews.render(); },
  resetFilters() { EarnViews.state.q = ''; EarnViews.state.category = 'all'; EarnViews.state.type = 'all'; EarnViews.render(); },
};
