window.UI = {
  esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  initials(name) {
    return String(name || 'SS').trim().split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase() || 'SS';
  },
  fmtDate(d) {
    return d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
  },
  fmtShortDate(d) {
    return d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—';
  },
  fmtDateTime(d) {
    return d ? new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  },
  todayEyebrow() {
    return new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase();
  },
  statusBadge(s) {
    const map = {
      active: 'badge-emerald', complete: 'badge-emerald', completed: 'badge-emerald', approved: 'badge-emerald', published: 'badge-emerald', resolved: 'badge-emerald', verified: 'badge-emerald',
      accepted: 'badge-blue', borrowed: 'badge-blue', in_progress: 'badge-blue',
      pending: 'badge-amber', pending_review: 'badge-amber', returned: 'badge-amber', in_review: 'badge-amber', hidden: 'badge-amber', inactive: 'badge-amber',
      open: 'badge-red', declined: 'badge-red', removed: 'badge-red', suspended: 'badge-red', rejected: 'badge-red',
      cancelled: 'badge-gray', paused: 'badge-gray', not_started: 'badge-gray', draft: 'badge-gray', archived: 'badge-gray',
    };
    const label = String(s || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    return `<span class="badge ${map[s] || 'badge-gray'}">${UI.esc(label)}</span>`;
  },
  earnActivitySvg(category = '', title = '') {
    const t = `${category} ${title}`.toLowerCase();
    if (t.includes('course') || t.includes('python') || t.includes('mooc')) {
      return `<svg width="64" height="64" viewBox="0 0 84 84" fill="none"><rect x="12" y="18" width="60" height="48" rx="12" fill="#102b55"/><path d="M24 34l18-8 18 8-18 8-18-8z" fill="#1768d2"/><path d="M30 40v11c0 3 5.4 6 12 6s12-3 12-6V40" stroke="#10a77a" stroke-width="3" stroke-linecap="round"/><circle cx="60" cy="46" r="3" fill="#b9e7d6"/></svg>`;
    }
    if (t.includes('volunteer')) {
      return `<svg width="64" height="64" viewBox="0 0 84 84" fill="none"><rect x="14" y="16" width="56" height="52" rx="14" fill="#e8f7f1" stroke="#b9e7d6" stroke-width="2"/><path d="M42 58s-15-9.5-15-20.5a8.5 8.5 0 0 1 15-5.4 8.5 8.5 0 0 1 15 5.4C57 48.5 42 58 42 58z" fill="#087c5d"/></svg>`;
    }
    if (t.includes('workshop') || t.includes('seminar')) {
      return `<svg width="64" height="64" viewBox="0 0 84 84" fill="none"><rect x="12" y="16" width="60" height="44" rx="10" fill="#102b55"/><rect x="20" y="24" width="44" height="24" rx="5" fill="#1768d2"/><path d="M32 66h20M42 60v6" stroke="#102b55" stroke-width="3.5" stroke-linecap="round"/><circle cx="34" cy="36" r="4" fill="#10a77a"/><path d="M42 33h14M42 39h10" stroke="#cfe1f7" stroke-width="2.6" stroke-linecap="round"/></svg>`;
    }
    if (t.includes('challenge') || t.includes('coding')) {
      return `<svg width="64" height="64" viewBox="0 0 84 84" fill="none"><rect x="14" y="16" width="56" height="52" rx="12" fill="#102b55"/><path d="M31 35l-8 7 8 7M53 35l8 7-8 7M45 31l-6 22" stroke="#10a77a" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    return `<svg width="64" height="64" viewBox="0 0 84 84" fill="none"><rect x="14" y="16" width="56" height="52" rx="12" fill="#e9f2ff" stroke="#cfe1f7" stroke-width="2"/><circle cx="42" cy="36" r="10" fill="#1768d2"/><path d="M26 56c3-7 9-10 16-10s13 3 16 10" stroke="#102b55" stroke-width="3.5" stroke-linecap="round"/></svg>`;
  },
  listingVisualSvg(title = '', category = '', type = 'asset') {
    const t = `${title} ${category}`.toLowerCase();
    if (t.includes('arduino') || t.includes('microcontroller') || t.includes('sensor')) {
      return `<svg width="84" height="84" viewBox="0 0 84 84" fill="none"><rect x="14" y="20" width="56" height="44" rx="10" fill="#102b55"/><rect x="24" y="30" width="20" height="24" rx="4" fill="#1768d2"/><circle cx="56" cy="36" r="5" fill="#10a77a"/><circle cx="56" cy="49" r="3" fill="#b9e7d6"/><path d="M18 14v6M28 14v6M38 14v6M48 14v6M58 14v6M18 64v6M28 64v6M38 64v6M48 64v6M58 64v6" stroke="#1768d2" stroke-width="3" stroke-linecap="round"/></svg>`;
    }
    if (t.includes('python') || t.includes('web') || t.includes('code') || type === 'skill') {
      return `<svg width="84" height="84" viewBox="0 0 84 84" fill="none"><rect x="12" y="16" width="60" height="52" rx="12" fill="#102b55"/><circle cx="24" cy="26" r="3" fill="#b44747"/><circle cx="34" cy="26" r="3" fill="#f3d689"/><circle cx="44" cy="26" r="3" fill="#10a77a"/><path d="M26 42l-7 7 7 7M58 42l7 7-7 7M46 39l-8 20" stroke="#cfe1f7" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    if (t.includes('calc') || t.includes('math')) {
      return `<svg width="84" height="84" viewBox="0 0 84 84" fill="none"><rect x="20" y="12" width="44" height="60" rx="10" fill="#102b55"/><rect x="27" y="20" width="30" height="15" rx="4" fill="#e8f7f1"/><path d="M31 29c4-6 8 3 12-3s7 1 10-2" stroke="#087c5d" stroke-width="2.2" stroke-linecap="round"/><rect x="27" y="42" width="8" height="7" rx="2" fill="#1768d2"/><rect x="38" y="42" width="8" height="7" rx="2" fill="#1768d2"/><rect x="49" y="42" width="8" height="7" rx="2" fill="#10a77a"/><rect x="27" y="53" width="8" height="7" rx="2" fill="#3b5b8a"/><rect x="38" y="53" width="8" height="7" rx="2" fill="#3b5b8a"/><rect x="49" y="53" width="8" height="7" rx="2" fill="#10a77a"/></svg>`;
    }
    if (t.includes('lab') || t.includes('tool') || t.includes('engineer')) {
      return `<svg width="84" height="84" viewBox="0 0 84 84" fill="none"><rect x="14" y="18" width="56" height="48" rx="12" fill="#e9f2ff" stroke="#cfe1f7" stroke-width="2"/><path d="M26 52l24-24 8 8-24 24H26v-8z" fill="#1768d2"/><path d="M46 24l14 14" stroke="#102b55" stroke-width="3.5" stroke-linecap="round"/><circle cx="56" cy="52" r="8" fill="#087c5d"/></svg>`;
    }
    return `<svg width="84" height="84" viewBox="0 0 84 84" fill="none"><rect x="16" y="20" width="52" height="44" rx="12" fill="#102b55"/><path d="M16 34h52" stroke="#1768d2" stroke-width="3"/><rect x="34" y="28" width="16" height="12" rx="4" fill="#10a77a"/></svg>`;
  },
  toast(msg, type = 'success') {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  },
  openModal(title, html) {
    document.getElementById('modal-root').innerHTML = `
      <div class="modal-backdrop" onclick="if(event.target===this) UI.closeModal()">
        <div class="modal">
          <div class="flex-between mb-2">
            <h3 style="margin:0;color:var(--navy-900);font-size:19px">${UI.esc(title)}</h3>
            <button class="btn btn-secondary btn-sm" onclick="UI.closeModal()">✕</button>
          </div>
          ${html}
        </div>
      </div>`;
  },
  closeModal() {
    document.getElementById('modal-root').innerHTML = '';
  },
};
