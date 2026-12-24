(function () {
  const $ = id => document.getElementById(id);

  const MILESTONE_COUNT = 6;
  const PAGE_SIZE = 15;
  const SEARCH_DEBOUNCE_MS = 250;

  const ATTENTION_GROUPS = [
    {
      dataKey: 'not_started_7d',
      filter: 'not_started_7d',
      title: 'Not started after 7 days',
      rule: 'Registered 7 or more days ago with no milestone completed.',
      meta: s => `Registered ${formatDate(s.created_at_ms)}`
    },
    {
      dataKey: 'stalled_7d',
      filter: 'stalled',
      title: 'Stalled',
      rule: 'Has progress but no activity for 7 or more days.',
      meta: s => `${Number(s.progress_count) || 0} of ${MILESTONE_COUNT} milestones, last active ${formatRelative(s.last_activity_ms)}`
    },
    {
      dataKey: 'failed_no_pass',
      filter: 'failed',
      title: 'Failed, no pass yet',
      rule: 'Has failed assessment attempts and no passing attempt.',
      meta: s => `${pluralize(Number(s.failed_attempts) || 0, 'failed attempt')}, last active ${formatRelative(s.last_activity_ms)}`
    }
  ];

  const state = {
    view: 'boot',
    user: null,
    overview: null,
    overviewBusy: false,
    overviewSeq: 0,
    students: { rows: [], pagination: null },
    studentsBusy: false,
    studentsSeq: 0,
    pendingNavFocus: null,
    query: { q: '', filter: 'all', sort: 'last_activity_desc', page: 1 },
    lastUpdatedAt: null
  };

  let searchTimer = null;
  let detailSeq = 0;
  let detailOpener = null;

  /* Helpers */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function pluralize(count, singular, plural) {
    const n = Number(count) || 0;
    const word = n === 1 ? singular : (plural || `${singular}s`);
    return `${n} ${word}`;
  }

  function formatCount(value) {
    return (Number(value) || 0).toLocaleString();
  }

  function formatPercent(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 'No score';
    return `${Number.isInteger(n) ? n : n.toFixed(1)}%`;
  }

  const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const dateFormatter = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  function formatDateTime(ms) {
    if (ms === null || ms === undefined) return 'Unknown';
    const date = new Date(Number(ms));
    return Number.isNaN(date.getTime()) ? 'Unknown' : dateTimeFormatter.format(date);
  }

  function formatDate(ms) {
    if (ms === null || ms === undefined) return 'Unknown';
    const date = new Date(Number(ms));
    return Number.isNaN(date.getTime()) ? 'Unknown' : dateFormatter.format(date);
  }

  function formatRelative(ms) {
    if (ms === null || ms === undefined) return 'Unknown';
    const time = Number(ms);
    if (!Number.isFinite(time)) return 'Unknown';
    const diffMinutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
    if (diffMinutes < 1) return 'Just now';
    if (diffMinutes < 60) return `${diffMinutes} min ago`;
    const hours = Math.floor(diffMinutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
    const years = Math.floor(months / 12);
    return `${years} year${years === 1 ? '' : 's'} ago`;
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function hasActiveSearchFilter() {
    return state.query.q !== '' || state.query.filter !== 'all';
  }

  async function apiJson(path, options) {
    const opts = options || {};
    const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    const res = await fetch(path, Object.assign({ credentials: 'same-origin' }, opts, { headers }));
    let data = {};
    try {
      const text = await res.text();
      if (text) data = JSON.parse(text);
    } catch (err) {
      data = {};
    }
    if (!res.ok) {
      const error = new Error(data.error || `Request failed (${res.status}).`);
      error.status = res.status;
      throw error;
    }
    return data;
  }

  /* Theme */

  function setTheme(theme, persist) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    document.querySelectorAll('.js-theme-toggle').forEach(btn => {
      btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    });
    if (persist) {
      try {
        localStorage.setItem('cryomilkAdminTheme', isDark ? 'dark' : 'light');
      } catch (err) {}
    }
  }

  function syncThemeButtons() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.querySelectorAll('.js-theme-toggle').forEach(btn => {
      btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    });
  }

  /* View switching */

  function setLoginBusy(isBusy) {
    const form = $('login-form');
    const button = $('login-submit');
    form.querySelectorAll('input, button').forEach(el => {
      el.disabled = isBusy;
    });
    form.setAttribute('aria-busy', isBusy ? 'true' : 'false');
    button.textContent = isBusy ? 'Signing in...' : 'Sign in';
  }

  function resetDashboard() {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    detailSeq += 1;
    state.overview = null;
    state.overviewBusy = false;
    state.overviewSeq += 1;
    state.students = { rows: [], pagination: null };
    state.studentsBusy = false;
    state.studentsSeq += 1;
    state.pendingNavFocus = null;
    state.query = { q: '', filter: 'all', sort: 'last_activity_desc', page: 1 };
    state.lastUpdatedAt = null;

    closeDetail();
    $('search-input').value = '';
    $('filter-select').value = 'all';
    $('sort-select').value = 'last_activity_desc';
    $('overview-body').innerHTML = '';
    $('attention-body').innerHTML = '';
    $('funnel-body').innerHTML = '';
    $('students-body').innerHTML = '';
    $('students-mobile').innerHTML = '';
    $('pagination').innerHTML = '';
    $('overview-status').textContent = '';
    $('attention-status').textContent = '';
    $('students-status').textContent = '';
    $('updated-at').textContent = '';
    $('toolbar-error').hidden = true;
    $('toolbar-error').textContent = '';
    $('clear-filters-btn').classList.add('is-hidden');
    $('refresh-btn').disabled = false;
    $('refresh-btn').textContent = 'Refresh data';
    $('export-btn').disabled = false;
    $('export-btn').textContent = 'Export CSV';
  }

  function showLogin(notice) {
    state.view = 'login';
    state.user = null;
    closeDetail();
    $('app-view').classList.add('is-hidden');
    $('login-view').classList.remove('is-hidden');
    $('topbar-admin').classList.add('is-hidden');
    $('topbar-admin').textContent = '';
    $('topbar-lab-link').classList.add('is-hidden');
    $('signout-btn').classList.add('is-hidden');
    $('signout-btn').disabled = false;
    $('login-error').hidden = true;
    $('login-error').textContent = '';
    setLoginBusy(false);
    const noticeEl = $('login-notice');
    const message = notice || '';
    noticeEl.textContent = message;
    noticeEl.hidden = !message;
    document.title = 'CryoMilk Admin: Sign in';
  }

  function showApp(user) {
    state.view = 'app';
    state.user = user;
    $('login-view').classList.add('is-hidden');
    $('app-view').classList.remove('is-hidden');
    $('topbar-admin').textContent = user.full_name;
    $('topbar-admin').title = `${user.full_name} (${user.email})`;
    $('topbar-admin').classList.remove('is-hidden');
    $('topbar-lab-link').classList.remove('is-hidden');
    $('signout-btn').classList.remove('is-hidden');
    $('login-notice').hidden = true;
    document.title = 'CryoMilk Admin: Student Monitoring';
  }

  function focusLoginEmail() {
    try {
      $('login-email').focus();
    } catch (err) {}
  }

  function handleAuthFailure(error) {
    if (!error || (error.status !== 401 && error.status !== 403)) return false;
    if (state.view === 'login') return true;
    resetDashboard();
    const message = error.status === 403
      ? 'This account does not have admin access. Sign in with an admin account.'
      : 'Your admin session has ended. Sign in again to continue.';
    showLogin(message);
    focusLoginEmail();
    return true;
  }

  /* Status and timestamps */

  function updateRefreshButton() {
    const button = $('refresh-btn');
    const busy = state.overviewBusy || state.studentsBusy;
    button.disabled = busy;
    button.textContent = busy ? 'Refreshing...' : 'Refresh data';
  }

  function updateUpdatedAt() {
    const el = $('updated-at');
    if (state.overviewBusy || state.studentsBusy) {
      el.textContent = 'Refreshing...';
      return;
    }
    if (!state.lastUpdatedAt) {
      el.textContent = '';
      return;
    }
    const date = new Date(state.lastUpdatedAt);
    const day = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    el.textContent = `Updated ${day} at ${time}`;
  }

  function updateClearFiltersVisibility() {
    $('clear-filters-btn').classList.toggle('is-hidden', !hasActiveSearchFilter());
  }

  /* Overview, funnel, attention */

  function renderOverviewLoading() {
    $('overview-body').innerHTML = `
      <div class="loading-state">
        <p class="loading-label">Loading overview...</p>
        <div class="skeleton-stack" aria-hidden="true">
          <div class="skeleton" style="width:100%;height:42px"></div>
          <div class="skeleton" style="width:78%;height:42px"></div>
        </div>
      </div>`;
  }

  function renderFunnelLoading() {
    const rows = Array.from({ length: MILESTONE_COUNT }).map(() => `
      <div>
        <div class="skeleton" style="width:45%;height:10px"></div>
        <div class="skeleton" style="width:100%;height:10px;margin-top:8px"></div>
      </div>`).join('');
    $('funnel-body').innerHTML = `
      <div class="loading-state">
        <p class="loading-label">Loading milestone completion...</p>
        <div class="skeleton-stack" aria-hidden="true">${rows}</div>
      </div>`;
  }

  function renderAttentionLoading() {
    const groups = ATTENTION_GROUPS.map(() => `
      <div class="attn-group">
        <div class="skeleton" style="width:65%;height:14px"></div>
        <div class="skeleton" style="width:92%;height:10px"></div>
        <div class="skeleton" style="width:80%;height:10px"></div>
        <div class="skeleton" style="width:70%;height:10px"></div>
      </div>`).join('');
    $('attention-body').innerHTML = `
      <div class="loading-state">
        <p class="loading-label">Loading students who need attention...</p>
        <div class="attn-skeleton" aria-hidden="true">${groups}</div>
      </div>`;
  }

  function renderOverview(data) {
    const c = data.counts || {};
    const attempted = Number(c.attempted_students) || 0;
    const certified = Number(c.certified_students) || 0;
    const passRate = c.pass_rate;
    const metrics = [
      {
        label: 'Registered students',
        value: formatCount(c.total_students),
        meta: `${formatCount(c.new_7d)} joined in the last 7 days`
      },
      {
        label: 'Active in last 7 days',
        value: formatCount(c.active_7d),
        meta: `${formatCount(c.active_24h)} active in the last 24 hours`
      },
      {
        label: 'Certified students',
        value: formatCount(certified),
        meta: attempted > 0
          ? `${formatCount(attempted)} student${attempted === 1 ? '' : 's'} have attempted`
          : 'No assessment attempts yet'
      },
      {
        label: 'Pass rate',
        value: attempted > 0 && passRate !== null && passRate !== undefined ? `${passRate}%` : 'No attempts',
        meta: attempted > 0
          ? `${formatCount(certified)} of ${formatCount(attempted)} attempting students are certified`
          : 'Waiting for the first final assessment attempt'
      }
    ];

    $('overview-body').innerHTML = `<dl class="metrics">${metrics.map(m => `
      <div class="metric">
        <dt>${esc(m.label)}</dt>
        <dd class="metric-value">${esc(m.value)}</dd>
        <dd class="metric-meta">${esc(m.meta)}</dd>
      </div>`).join('')}</dl>`;

    const total = Number(c.total_students) || 0;
    if (total === 0) {
      $('funnel-body').innerHTML = `
        <div class="state-box">
          <h3>No milestone data yet</h3>
          <p>Milestone completions will appear here once students start the lab.</p>
        </div>`;
    } else {
      const milestones = Array.isArray(data.milestones) ? data.milestones : [];
      $('funnel-body').innerHTML = milestones.map(m => {
        const count = Number(m.count) || 0;
        const pct = Math.max(0, Math.min(100, Math.round((count / total) * 100)));
        return `
          <div class="funnel-row">
            <div class="funnel-top">
              <span class="funnel-label">${esc(m.label)}</span>
              <span class="funnel-count">${formatCount(count)} of ${formatCount(total)}</span>
            </div>
            <div class="funnel-track" aria-hidden="true">
              <div class="funnel-fill${m.key === 'final_passed' ? ' is-final' : ''}" style="width:${pct}%"></div>
            </div>
          </div>`;
      }).join('');
    }

    if (total === 0) {
      $('attention-body').innerHTML = `
        <div class="state-box">
          <h3>No students to review yet</h3>
          <p>Attention rules will run as students register and work through the lab.</p>
        </div>`;
    } else {
      const attention = data.attention || {};
      $('attention-body').innerHTML = `<div class="attention-groups">${ATTENTION_GROUPS.map(group => {
        const groupData = attention[group.dataKey] || { count: 0, students: [] };
        return renderAttentionGroup(group, groupData);
      }).join('')}</div>`;
    }

    state.lastUpdatedAt = Date.now();
  }

  function renderAttentionGroup(group, groupData) {
    const count = Number(groupData.count) || 0;
    const students = Array.isArray(groupData.students) ? groupData.students : [];
    const shown = students.slice(0, 4);

    const listHtml = shown.length
      ? `<ul class="attn-list">${shown.map(s => `
          <li class="attn-item">
            <button type="button" class="attn-name" data-student-id="${Number(s.id)}">${esc(s.full_name)}</button>
            <span class="attn-meta">${esc(s.matric_no)} · ${esc(group.meta(s))}</span>
          </li>`).join('')}</ul>`
      : '<p class="attn-empty">None right now.</p>';

    const moreHtml = count > shown.length
      ? `<p class="attn-more">Plus ${formatCount(count - shown.length)} more in the register.</p>`
      : '';

    const actionHtml = count > 0
      ? `<button type="button" class="btn-board" data-view-filter="${group.filter}">View in register</button>`
      : '';

    return `
      <div class="attn-group">
        <div class="attn-head">
          <h3>${esc(group.title)}</h3>
          <span class="attn-count${count === 0 ? ' is-zero' : ''}" aria-label="${count} student${count === 1 ? '' : 's'}">${count}</span>
        </div>
        <p class="attn-rule">${esc(group.rule)}</p>
        ${listHtml}
        ${moreHtml}
        ${actionHtml}
      </div>`;
  }

  function renderOverviewError(message) {
    const safe = esc(message || 'Please try again.');
    $('overview-body').innerHTML = `
      <div class="state-box state-error" role="alert">
        <h3>Could not load the overview</h3>
        <p>${safe}</p>
        <button type="button" class="btn btn-secondary" data-retry-overview>Try again</button>
      </div>`;
    $('attention-body').innerHTML = `
      <div class="state-box">
        <h3>Could not load alerts</h3>
        <p>${safe}</p>
        <button type="button" class="btn" data-retry-overview>Try again</button>
      </div>`;
    $('funnel-body').innerHTML = `
      <div class="state-box">
        <h3>Could not load milestone completion</h3>
        <p>${safe}</p>
        <button type="button" class="btn btn-secondary" data-retry-overview>Try again</button>
      </div>`;
  }

  async function loadOverview() {
    const seq = ++state.overviewSeq;
    state.overviewBusy = true;
    updateRefreshButton();
    updateUpdatedAt();
    $('overview-status').textContent = '';
    $('attention-status').textContent = '';
    renderOverviewLoading();
    renderFunnelLoading();
    renderAttentionLoading();

    try {
      const data = await apiJson('/api/admin/overview');
      if (seq !== state.overviewSeq) return;
      state.overview = data;
      renderOverview(data);
      $('overview-status').textContent = 'Overview updated.';
      $('attention-status').textContent = 'Needs attention updated.';
    } catch (error) {
      if (seq !== state.overviewSeq) return;
      if (handleAuthFailure(error)) return;
      state.overview = null;
      renderOverviewError(error.message);
      $('overview-status').textContent = 'Overview failed to load.';
      $('attention-status').textContent = 'Needs attention failed to load.';
    } finally {
      if (seq === state.overviewSeq) {
        state.overviewBusy = false;
        updateRefreshButton();
        updateUpdatedAt();
      }
    }
  }

  /* Student register */

  function renderStudentsLoading() {
    const rows = Array.from({ length: 5 }).map(() => `
      <div class="skeleton-row">
        <div class="skeleton" style="height:14px"></div>
        <div class="skeleton" style="height:12px"></div>
        <div class="skeleton" style="height:12px"></div>
        <div class="skeleton" style="height:12px"></div>
      </div>`).join('');
    $('students-mobile').innerHTML = '';
    $('students-body').innerHTML = `
      <div class="loading-state">
        <p class="loading-label">Loading students...</p>
        <div class="skeleton-stack" aria-hidden="true">${rows}</div>
      </div>`;
  }

  function studentParts(s) {
    const progressCount = Math.max(0, Math.min(MILESTONE_COUNT, Number(s.progress_count) || 0));
    const pct = Math.round((progressCount / MILESTONE_COUNT) * 100);
    const attempts = Number(s.attempts) || 0;
    const failed = Number(s.failed_attempts) || 0;
    const best = s.best_percentage === null || s.best_percentage === undefined ? null : Number(s.best_percentage);
    const cert = s.certificate_code ? String(s.certificate_code) : null;

    const progressHtml = `
      <div class="prog">
        <div class="prog-track" aria-hidden="true">
          <div class="prog-fill${progressCount >= MILESTONE_COUNT ? ' is-done' : ''}" style="width:${pct}%"></div>
        </div>
        <span class="prog-text">${progressCount}/${MILESTONE_COUNT}</span>
      </div>`;

    const attemptNote = attempts > 0
      ? `${pluralize(attempts, 'attempt')}${failed > 0 ? `, ${failed} failed` : ''}`
      : '';
    const assessHtml = attempts > 0
      ? `<span class="score-main">${esc(best !== null && Number.isFinite(best) ? formatPercent(best) : 'No score')}</span><span class="sub-line">${esc(attemptNote)}</span>`
      : '<span class="sub-line">No attempts</span>';

    const certHtml = cert
      ? `<span class="cert-code">${esc(cert)}</span><span class="tag tag-good">Certified</span>`
      : failed > 0
        ? '<span class="tag tag-bad">Attempted, not passed</span>'
        : '<span class="sub-line">Not yet</span>';

    const activityHtml = `
      <span class="activity-main">${esc(formatRelative(s.last_activity_ms))}</span>
      <span class="activity-sub">${esc(formatDateTime(s.last_activity_ms))}</span>`;

    return { progressHtml, assessHtml, certHtml, activityHtml };
  }

  function renderStudents(rows) {
    if (!rows.length) {
      const filtered = hasActiveSearchFilter();
      const title = filtered ? 'No students match these filters' : 'No students registered yet';
      const text = filtered
        ? 'Try a different search term or clear the filters to see all students.'
        : 'Student accounts created on the lab page will appear here.';
      const button = filtered
        ? '<button type="button" class="btn btn-secondary" data-clear-filters>Clear filters</button>'
        : '';
      $('students-body').innerHTML = `<div class="state-box"><h3>${title}</h3><p>${text}</p>${button}</div>`;
      $('students-mobile').innerHTML = '';
      return;
    }

    const tableRows = rows.map(s => {
      const parts = studentParts(s);
      return `
        <tr>
          <td>
            <div class="student-cell">
              <button type="button" class="student-link" data-student-id="${Number(s.id)}">${esc(s.full_name)}</button>
              <span class="student-email">${esc(s.email)}</span>
            </div>
          </td>
          <td><span class="cell-mono">${esc(s.matric_no)}</span></td>
          <td>${parts.progressHtml}</td>
          <td>${parts.assessHtml}</td>
          <td>${parts.certHtml}</td>
          <td>${parts.activityHtml}</td>
        </tr>`;
    }).join('');

    const cards = rows.map(s => {
      const parts = studentParts(s);
      return `
        <article class="student-card">
          <div>
            <h3 class="student-card-name">${esc(s.full_name)}</h3>
            <p class="student-card-meta">${esc(s.matric_no)}</p>
            <p class="student-card-email">${esc(s.email)}</p>
          </div>
          <div class="student-card-grid">
            <div><span class="card-label">Progress</span>${parts.progressHtml}</div>
            <div><span class="card-label">Best score</span>${parts.assessHtml}</div>
            <div><span class="card-label">Certificate</span>${parts.certHtml}</div>
            <div><span class="card-label">Last activity</span>${parts.activityHtml}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-card" data-student-id="${Number(s.id)}" aria-label="View record for ${esc(s.full_name)}">View record</button>
        </article>`;
    }).join('');

    $('students-body').innerHTML = `
      <div class="table-wrap">
        <table class="ledger">
          <caption class="sr-only">Registered students</caption>
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Matric no.</th>
              <th scope="col">Progress</th>
              <th scope="col">Best score</th>
              <th scope="col">Certificate</th>
              <th scope="col">Last activity</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>`;
    $('students-mobile').innerHTML = cards;
  }

  function renderStudentsError(message) {
    const safe = esc(message || 'Please try again.');
    $('students-mobile').innerHTML = '';
    $('students-body').innerHTML = `
      <div class="state-box state-error" role="alert">
        <h3>Could not load the student register</h3>
        <p>${safe}</p>
        <button type="button" class="btn btn-secondary" data-retry-students>Try again</button>
      </div>`;
  }

  function renderPagination(pagination) {
    const el = $('pagination');
    if (!pagination || !pagination.total) {
      el.innerHTML = '';
      return;
    }
    const page = Number(pagination.page) || 1;
    const totalPages = Number(pagination.totalPages) || 1;
    const total = Number(pagination.total) || 0;
    const pageSize = Number(pagination.pageSize) || PAGE_SIZE;
    const from = (page - 1) * pageSize + 1;
    const to = Math.min(total, page * pageSize);

    el.innerHTML = `
      <p class="page-info">Showing ${from}-${to} of ${total} students</p>
      <div class="page-controls">
        <button type="button" class="btn btn-secondary" data-nav="prev" ${page <= 1 ? 'disabled' : ''}>Previous</button>
        <span class="page-indicator">Page ${page} of ${totalPages}</span>
        <button type="button" class="btn btn-secondary" data-nav="next" ${page >= totalPages ? 'disabled' : ''}>Next</button>
      </div>`;
  }

  function restoreNavFocus(kind) {
    if (!kind) return;
    let target = document.querySelector(`.page-controls [data-nav="${kind}"]:not(:disabled)`);
    if (!target) target = document.querySelector('.page-controls [data-nav]:not(:disabled)');
    if (target) target.focus();
  }

  async function loadStudents(options) {
    const opts = options || {};
    const seq = ++state.studentsSeq;
    state.studentsBusy = true;
    state.pendingNavFocus = opts.focusNav || null;
    updateRefreshButton();
    updateUpdatedAt();
    $('students-status').textContent = '';
    renderStudentsLoading();
    $('pagination').querySelectorAll('button').forEach(btn => {
      btn.disabled = true;
    });

    const params = new URLSearchParams({
      q: state.query.q,
      filter: state.query.filter,
      sort: state.query.sort,
      page: String(state.query.page),
      pageSize: String(PAGE_SIZE)
    });

    try {
      const data = await apiJson(`/api/admin/students?${params.toString()}`);
      if (seq !== state.studentsSeq) return;
      state.students = {
        rows: Array.isArray(data.students) ? data.students : [],
        pagination: data.pagination || null
      };
      const pagination = state.students.pagination;
      if (pagination) state.query.page = Number(pagination.page) || 1;
      renderStudents(state.students.rows);
      renderPagination(pagination);
      restoreNavFocus(state.pendingNavFocus);
      state.pendingNavFocus = null;
      state.lastUpdatedAt = Date.now();

      if (pagination && pagination.total > 0) {
        const from = (Number(pagination.page) - 1) * Number(pagination.pageSize) + 1;
        const to = Math.min(Number(pagination.total), Number(pagination.page) * Number(pagination.pageSize));
        $('students-status').textContent = `Showing ${from} to ${to} of ${pagination.total} students.`;
      } else {
        $('students-status').textContent = hasActiveSearchFilter()
          ? 'No students match the current search and filter.'
          : 'No students are registered yet.';
      }
    } catch (error) {
      if (seq !== state.studentsSeq) return;
      if (handleAuthFailure(error)) return;
      state.pendingNavFocus = null;
      renderStudentsError(error.message);
      $('pagination').innerHTML = '';
      $('students-status').textContent = 'Student register failed to load.';
    } finally {
      if (seq === state.studentsSeq) {
        state.studentsBusy = false;
        updateRefreshButton();
        updateUpdatedAt();
      }
    }
  }

  function refreshAll() {
    return Promise.all([loadOverview(), loadStudents()]);
  }

  function clearFilters() {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    state.query.q = '';
    state.query.filter = 'all';
    state.query.page = 1;
    $('search-input').value = '';
    $('filter-select').value = 'all';
    updateClearFiltersVisibility();
    loadStudents();
    $('search-input').focus();
  }

  function applyFilterFromAttention(filter) {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    state.query.q = '';
    state.query.filter = filter;
    state.query.page = 1;
    $('search-input').value = '';
    $('filter-select').value = filter;
    updateClearFiltersVisibility();
    loadStudents();

    $('register-panel').scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start'
    });
    const heading = $('register-title');
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }

  async function exportCsv() {
    const button = $('export-btn');
    const errorEl = $('toolbar-error');
    errorEl.hidden = true;
    errorEl.textContent = '';
    button.disabled = true;
    button.textContent = 'Exporting...';

    try {
      const params = new URLSearchParams({
        q: state.query.q,
        filter: state.query.filter,
        sort: state.query.sort
      });
      const res = await fetch(`/api/admin/export?${params.toString()}`, { credentials: 'same-origin' });
      if (!res.ok) {
        let message = `Export failed (${res.status}).`;
        try {
          const data = await res.json();
          if (data && data.error) message = data.error;
        } catch (err) {}
        const error = new Error(message);
        error.status = res.status;
        throw error;
      }
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match
        ? match[1]
        : `cryomilk-student-monitoring-${new Date().toISOString().slice(0, 10)}.csv`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if (handleAuthFailure(error)) return;
      errorEl.textContent = error.message || 'Export failed.';
      errorEl.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = 'Export CSV';
    }
  }

  /* Student record dialog */

  function renderDetailLoading() {
    return `
      <div class="loading-state" role="status">
        <p class="loading-label">Loading student record...</p>
        <div class="skeleton" style="width:58%;height:16px"></div>
        <div class="skeleton" style="width:100%;height:70px;margin-top:14px"></div>
        <div class="skeleton" style="width:100%;height:150px;margin-top:14px"></div>
      </div>`;
  }

  function renderDetail(data) {
    const s = data.student;
    const summary = data.summary || {};
    const milestones = Array.isArray(data.milestones) ? data.milestones : [];
    const attempts = Array.isArray(data.attempts) ? data.attempts : [];
    const bestScore = summary.best_percentage === null || summary.best_percentage === undefined
      ? 'No attempts'
      : formatPercent(summary.best_percentage);
    const certText = summary.certificate_code
      ? `${summary.certificate_code} (${formatPercent(summary.certificate_percentage)})`
      : 'Not yet';

    $('detail-title').textContent = s.full_name;

    const milestonesHtml = milestones.map(m => `
      <li class="ms-item${m.completed ? ' is-done' : ''}">
        <span class="ms-name"><span class="ms-mark" aria-hidden="true">${m.completed ? '✓' : '○'}</span>${esc(m.label)}</span>
        <span class="ms-state">${m.completed ? `Completed ${esc(formatDateTime(m.completed_at_ms))}` : 'Not completed'}</span>
      </li>`).join('');

    const attemptsHtml = attempts.length
      ? `
        <div class="attempt-wrap">
          <table class="attempts-table">
            <caption class="sr-only">Assessment attempts for ${esc(s.full_name)}</caption>
            <thead>
              <tr>
                <th scope="col">Taken</th>
                <th scope="col">Score</th>
                <th scope="col">Percentage</th>
                <th scope="col">Result</th>
                <th scope="col">Certificate</th>
              </tr>
            </thead>
            <tbody>
              ${attempts.map(a => `
                <tr>
                  <td>${esc(formatDateTime(a.taken_at_ms))}</td>
                  <td class="mono">${esc(a.score)}/${esc(a.total_questions)}</td>
                  <td class="mono">${esc(formatPercent(a.percentage))}</td>
                  <td>${a.passed ? '<span class="tag tag-good">Passed</span>' : '<span class="tag tag-bad">Not passed</span>'}</td>
                  <td>${a.certificate_code ? `<span class="cert-code">${esc(a.certificate_code)}</span>` : '<span class="sub-line">None</span>'}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`
      : `
        <div class="state-box detail-compact-state">
          <h3>No assessment attempts yet</h3>
          <p>Attempts will appear here after the student submits the final assessment.</p>
        </div>`;

    $('detail-body').innerHTML = `
      <p class="detail-meta">
        <span>Matric no.: <span class="mono">${esc(s.matric_no)}</span></span>
        <span>Email: ${esc(s.email)}</span>
      </p>
      <dl class="detail-stats">
        <div><dt>Registered</dt><dd>${esc(formatDateTime(s.created_at_ms))}</dd></div>
        <div><dt>Last activity</dt><dd>${esc(formatRelative(s.last_activity_ms))}<span class="sub-line">${esc(formatDateTime(s.last_activity_ms))}</span></dd></div>
        <div><dt>Milestones completed</dt><dd class="mono">${Number(summary.progress_count) || 0}/${MILESTONE_COUNT}</dd></div>
        <div><dt>Best assessment score</dt><dd class="mono">${esc(bestScore)}</dd></div>
        <div><dt>Attempts</dt><dd class="mono">${Number(summary.attempts_count) || 0}</dd></div>
        <div><dt>Certificate</dt><dd class="mono">${esc(certText)}</dd></div>
      </dl>
      <h3 class="detail-subhead">Milestones</h3>
      <ul class="ms-list">${milestonesHtml}</ul>
      <h3 class="detail-subhead">Assessment attempts</h3>
      ${attemptsHtml}`;
    $('detail-body').scrollTop = 0;
  }

  function closeDetail() {
    detailSeq += 1;
    const dialog = $('detail-dialog');
    if (dialog && dialog.open) dialog.close();
    if ($('detail-body')) {
      $('detail-body').innerHTML = '';
      $('detail-title').textContent = 'Loading record';
    }
  }

  async function openDetail(id, opener) {
    const studentId = Number(id);
    if (!Number.isInteger(studentId) || studentId < 1) return;
    const seq = ++detailSeq;
    const dialog = $('detail-dialog');
    if (opener) detailOpener = opener;
    else if (!dialog.open) detailOpener = document.activeElement;
    $('detail-title').textContent = 'Loading record';
    $('detail-body').innerHTML = renderDetailLoading();
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    $('detail-close').focus();

    try {
      const data = await apiJson(`/api/admin/students/${studentId}`);
      if (seq !== detailSeq) return;
      renderDetail(data);
    } catch (error) {
      if (seq !== detailSeq) return;
      if (handleAuthFailure(error)) return;
      $('detail-title').textContent = 'Record unavailable';
      $('detail-body').innerHTML = `
        <div class="state-box state-error detail-compact-state" role="alert">
          <h3>Could not load this student record</h3>
          <p>${esc(error.message || 'Please try again.')}</p>
          <button type="button" class="btn btn-secondary" data-detail-retry="${studentId}">Try again</button>
        </div>`;
    }
  }

  /* Login and sign out */

  async function handleLoginSubmit(event) {
    event.preventDefault();
    const errorEl = $('login-error');
    const noticeEl = $('login-notice');
    errorEl.hidden = true;
    errorEl.textContent = '';
    noticeEl.hidden = true;

    const email = $('login-email').value.trim();
    const password = $('login-password').value;
    if (!email || !password) {
      errorEl.textContent = 'Enter your email and password.';
      errorEl.hidden = false;
      if (!email) $('login-email').focus();
      else $('login-password').focus();
      return;
    }

    setLoginBusy(true);
    let loginFailed = false;
    try {
      const data = await apiJson('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      $('login-password').value = '';
      resetDashboard();
      showApp(data.user);
      await refreshAll();
    } catch (error) {
      errorEl.textContent = error.message || 'Sign-in failed.';
      errorEl.hidden = false;
      loginFailed = true;
    } finally {
      setLoginBusy(false);
      if (loginFailed) {
        $('login-password').focus();
        $('login-password').select();
      }
    }
  }

  async function handleSignOut() {
    $('signout-btn').disabled = true;
    try {
      await fetch('/api/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (err) {}
    resetDashboard();
    showLogin('You have been signed out.');
    focusLoginEmail();
  }

  /* Events */

  function bindEvents() {
    document.querySelectorAll('.js-theme-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        setTheme(next, true);
      });
    });

    $('login-form').addEventListener('submit', handleLoginSubmit);
    $('signout-btn').addEventListener('click', handleSignOut);
    $('refresh-btn').addEventListener('click', () => {
      if (state.overviewBusy || state.studentsBusy) return;
      refreshAll();
    });

    $('search-input').addEventListener('input', event => {
      state.query.q = event.currentTarget.value.trim();
      state.query.page = 1;
      updateClearFiltersVisibility();
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        searchTimer = null;
        loadStudents();
      }, SEARCH_DEBOUNCE_MS);
    });

    $('search-input').addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (searchTimer) {
        clearTimeout(searchTimer);
        searchTimer = null;
      }
      state.query.q = event.currentTarget.value.trim();
      state.query.page = 1;
      updateClearFiltersVisibility();
      loadStudents();
    });

    $('filter-select').addEventListener('change', event => {
      if (searchTimer) {
        clearTimeout(searchTimer);
        searchTimer = null;
      }
      state.query.filter = event.currentTarget.value;
      state.query.page = 1;
      updateClearFiltersVisibility();
      loadStudents();
    });

    $('sort-select').addEventListener('change', event => {
      if (searchTimer) {
        clearTimeout(searchTimer);
        searchTimer = null;
      }
      state.query.sort = event.currentTarget.value;
      state.query.page = 1;
      loadStudents();
    });

    $('clear-filters-btn').addEventListener('click', clearFilters);
    $('export-btn').addEventListener('click', exportCsv);

    ['overview-body', 'attention-body', 'funnel-body'].forEach(id => {
      $(id).addEventListener('click', event => {
        if (!event.target.closest('[data-retry-overview]')) return;
        loadOverview();
      });
    });

    $('attention-body').addEventListener('click', event => {
      const nameButton = event.target.closest('[data-student-id]');
      if (nameButton) {
        openDetail(nameButton.dataset.studentId, nameButton);
        return;
      }
      const filterButton = event.target.closest('[data-view-filter]');
      if (filterButton) applyFilterFromAttention(filterButton.dataset.viewFilter);
    });

    $('students-region').addEventListener('click', event => {
      const retry = event.target.closest('[data-retry-students]');
      if (retry) {
        loadStudents();
        return;
      }
      const clear = event.target.closest('[data-clear-filters]');
      if (clear) {
        clearFilters();
        return;
      }
      const opener = event.target.closest('[data-student-id]');
      if (opener) openDetail(opener.dataset.studentId, opener);
    });

    $('pagination').addEventListener('click', event => {
      const nav = event.target.closest('[data-nav]');
      if (!nav || nav.disabled) return;
      const pagination = state.students.pagination;
      if (!pagination) return;
      const dir = nav.dataset.nav;
      const nextPage = dir === 'prev' ? Number(pagination.page) - 1 : Number(pagination.page) + 1;
      if (nextPage < 1 || nextPage > Number(pagination.totalPages)) return;
      state.query.page = nextPage;
      loadStudents({ focusNav: dir });
    });

    const dialog = $('detail-dialog');
    $('detail-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      detailSeq += 1;
      $('detail-body').innerHTML = '';
      $('detail-title').textContent = 'Loading record';
      const opener = detailOpener;
      detailOpener = null;
      if (opener && document.contains(opener) && opener.offsetParent !== null) {
        opener.focus();
      }
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
    $('detail-body').addEventListener('click', event => {
      const retry = event.target.closest('[data-detail-retry]');
      if (retry) openDetail(retry.dataset.detailRetry);
    });
  }

  async function boot() {
    syncThemeButtons();
    bindEvents();

    try {
      const data = await apiJson('/api/admin/me');
      if (data && data.user) {
        resetDashboard();
        showApp(data.user);
        await refreshAll();
        return;
      }
      showLogin('');
    } catch (error) {
      if (error.status === 403) {
        showLogin('This browser is signed in with a student account. Sign in with an admin account to continue.');
      } else if (error.status === 401) {
        showLogin('');
      } else {
        showLogin('Could not check your admin session. Please sign in.');
      }
    }
  }

  boot();
})();
