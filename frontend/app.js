let token = localStorage.getItem('ss_token') || '';
let state = null;
let currentView = 'dashboard';
let activePlayback = null;

function toast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast show' + (isError ? ' error' : '');
  setTimeout(() => (el.className = 'toast'), 3400);
}

async function api(url, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// ---- Auth UI ----
function switchAuthTab(tab) {
  document.getElementById('tabLogin').classList.toggle('active', tab === 'login');
  document.getElementById('tabRegister').classList.toggle('active', tab === 'register');
  document.getElementById('loginForm').classList.toggle('hidden', tab !== 'login');
  document.getElementById('registerForm').classList.toggle('hidden', tab !== 'register');
}

function fillDemo(type) {
  document.getElementById('loginEmail').value = type === 'admin' ? 'admin@streamsphere.local' : 'viewer@streamsphere.local';
  document.getElementById('loginPassword').value = type === 'admin' ? 'Admin@123' : 'Viewer@123';
}

async function handleLogin(e) {
  e.preventDefault();
  try {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('loginEmail').value,
        password: document.getElementById('loginPassword').value
      })
    });
    token = data.token;
    localStorage.setItem('ss_token', token);
    toast(`Welcome back, ${data.user.name}!`);
    await loadApp();
  } catch (err) {
    toast(err.message, true);
  }
}

async function handleRegister(e) {
  e.preventDefault();
  try {
    const data = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('regName').value,
        email: document.getElementById('regEmail').value,
        password: document.getElementById('regPassword').value,
        role: document.getElementById('regRole').value,
        plan: document.getElementById('regPlan').value
      })
    });
    token = data.token;
    localStorage.setItem('ss_token', token);
    toast(`Account created! Welcome, ${data.user.name}`);
    await loadApp();
  } catch (err) {
    toast(err.message, true);
  }
}

async function handleLogout() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
  token = '';
  localStorage.removeItem('ss_token');
  state = null;
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('authScreen').classList.remove('hidden');
  toast('Logged out successfully.');
}

// ---- App Bootstrap ----
async function loadApp() {
  if (!token) {
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('appShell').classList.add('hidden');
    return;
  }
  try {
    state = await api('/api/bootstrap');
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    document.getElementById('userName').textContent = state.user.name;
    document.getElementById('userBadge').textContent = state.user.role.toUpperCase();
    document.getElementById('userAvatar').textContent = state.user.name.charAt(0).toUpperCase();
    const pill = document.getElementById('planPill');
    const isExp = state.user.subscriptionStatus !== 'active';
    pill.textContent = isExp ? `${state.user.plan.toUpperCase()} (EXPIRED)` : `${state.user.plan.toUpperCase()} PLAN`;
    pill.className = 'plan-pill' + (isExp ? ' expired' : '');
    renderView(currentView);
  } catch (err) {
    token = '';
    localStorage.removeItem('ss_token');
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('appShell').classList.add('hidden');
  }
}

const VIEW_META = {
  dashboard: ['Dashboard Overview', 'Real-time OTT catalog, playback entitlements & analytics'],
  catalog: ['Catalog & Search', 'Browse, filter, search, and stream entitled media assets'],
  playlists: ['My Playlists', 'Create and manage your personal watchlists'],
  subscriptions: ['Subscriptions & Entitlements', 'Upgrade plans or simulate expired subscriber replay tests'],
  studio: ['Content Studio & Transcoding', 'Publish metadata and manage retry-safe idempotent jobs'],
  devices: ['Active Devices & Sessions', 'Enforce concurrent stream limits and revoke devices'],
  logs: ['Security & Audit Logs', 'Playback authorizations, denials, and platform activity']
};

function navigate(view) {
  currentView = view;
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById(`view-${view}`).classList.add('active');
  document.getElementById('pageTitle').textContent = VIEW_META[view][0];
  document.getElementById('pageSubtitle').textContent = VIEW_META[view][1];
  renderView(view);
}

function progressFor(contentId) {
  const p = (state.watchProgress || []).find((w) => w.contentId === contentId);
  if (!p || !p.duration) return 0;
  return Math.min(100, Math.round((p.seconds / p.duration) * 100));
}

function mediaCardHtml(c) {
  const pct = progressFor(c.id);
  return `
    <div class="media-card">
      <div class="media-thumb" style="background-image:url('${c.thumbnail}')">
        <span class="badge ${c.tier}">${c.tier}</span>
      </div>
      ${pct > 0 ? `<div class="progress-bar"><div style="width:${pct}%"></div></div>` : ''}
      <div class="media-body">
        <div class="media-title">${c.title}</div>
        <div class="media-meta">${c.genre} • ${c.year} • ${c.quality} • ⭐ ${c.rating}</div>
        <div class="media-desc">${c.description}</div>
        <div class="media-actions">
          <button class="btn-primary small" onclick="playContent('${c.id}')">▶ ${pct > 0 ? 'Resume' : 'Watch'}</button>
          <button class="btn-secondary small" onclick="quickAddPlaylist('${c.id}')">+ Playlist</button>
        </div>
      </div>
    </div>
  `;
}

function renderView(view) {
  if (!state) return;
  if (view === 'dashboard') {
    const hero = state.content[0];
    document.getElementById('view-dashboard').innerHTML = `
      ${hero ? `
      <div class="hero" style="background-image:url('${hero.thumbnail}')">
        <div class="hero-content">
          <span class="badge ${hero.tier}" style="position:static">${hero.tier} • ${hero.quality}</span>
          <h3>${hero.title}</h3>
          <p>${hero.description}</p>
          <div class="hero-btns">
            <button class="btn-primary" onclick="playContent('${hero.id}')">▶ Watch Now</button>
            <button class="btn-secondary" onclick="quickAddPlaylist('${hero.id}')">+ Add to Playlist</button>
          </div>
        </div>
      </div>` : ''}
      <div class="stats-grid">
        <div class="stat-card"><div class="stat-label">Published Titles</div><div class="stat-val">${state.stats.publishedTitles}</div><div class="stat-sub">${state.stats.totalTitles} total assets</div></div>
        <div class="stat-card"><div class="stat-label">Total Streams</div><div class="stat-val">${state.stats.totalViews.toLocaleString('en-IN')}</div><div class="stat-sub">Verified playback sessions</div></div>
        <div class="stat-card"><div class="stat-label">Active Devices</div><div class="stat-val">${state.stats.activeSessions} / ${state.user.planMeta.maxDevices}</div><div class="stat-sub">${state.user.planMeta.name} plan limit</div></div>
        <div class="stat-card"><div class="stat-label">Transcoding Jobs</div><div class="stat-val">${state.stats.completedJobs}</div><div class="stat-sub">${state.stats.failedJobs} failed (retryable)</div></div>
      </div>
      <div class="section-title">Trending & Recommended</div>
      <div class="cards-grid">${state.content.map(mediaCardHtml).join('')}</div>
    `;
  }

  if (view === 'catalog') {
    const genres = [...new Set(state.content.map((c) => c.genre))];
    document.getElementById('view-catalog').innerHTML = `
      <div class="filter-bar">
        <input id="catSearch" type="text" placeholder="Search title, genre, description..." oninput="filterCatalog()" />
        <select id="catGenre" onchange="filterCatalog()">
          <option value="">All Genres</option>
          ${genres.map((g) => `<option value="${g}">${g}</option>`).join('')}
        </select>
        <select id="catTier" onchange="filterCatalog()">
          <option value="">All Tiers</option>
          <option value="free">Free</option>
          <option value="standard">Standard</option>
          <option value="premium">Premium</option>
        </select>
      </div>
      <div id="catalogGrid" class="cards-grid">${state.content.map(mediaCardHtml).join('')}</div>
    `;
  }

  if (view === 'playlists') {
    document.getElementById('view-playlists').innerHTML = `
      <div class="panel">
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <input id="newPlName" type="text" placeholder="New playlist name (e.g. Sci-Fi Favorites)" style="flex:1;min-width:220px;background:#0a0f1c;border:1px solid var(--border);color:#fff;padding:10px 14px;border-radius:10px" />
          <button class="btn-primary" onclick="createPlaylist()">+ Create Playlist</button>
        </div>
      </div>
      ${state.playlists.length === 0 ? `<div class="panel">No playlists yet. Create one above!</div>` :
        state.playlists.map((pl) => {
          const items = pl.contentIds.map((id) => state.content.find((c) => c.id === id)).filter(Boolean);
          return `
            <div class="panel">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
                <div><h3>${pl.name}</h3><p class="subtitle">${items.length} titles</p></div>
                <button class="btn-danger small" onclick="deletePlaylist('${pl.id}')">Delete</button>
              </div>
              <div class="cards-grid">${items.length ? items.map(mediaCardHtml).join('') : '<p class="subtitle">Use "+ Playlist" on any video card to add it here.</p>'}</div>
            </div>
          `;
        }).join('')}
    `;
  }

  if (view === 'subscriptions') {
    const p = state.plans;
    document.getElementById('view-subscriptions').innerHTML = `
      <div class="panel" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
        <div>
          <h3>Current Plan: ${state.user.plan.toUpperCase()} (${state.user.subscriptionStatus.toUpperCase()})</h3>
          <p class="subtitle">Expires: ${new Date(state.user.subscriptionExpiresAt).toLocaleString('en-IN')}</p>
        </div>
        <button class="btn-danger" onclick="simulateExpire()">Simulate Expired Subscription (Capstone Test)</button>
      </div>
      <div class="plans-grid">
        ${Object.entries(p).map(([key, info]) => `
          <div class="plan-card ${state.user.plan === key && state.user.subscriptionStatus === 'active' ? 'active' : ''}">
            <h3>${info.name}</h3>
            <div class="plan-price">₹${info.price}<span> / month</span></div>
            <p class="subtitle">Max Devices: ${info.maxDevices}</p>
            <p class="subtitle">Max Quality: ${info.maxQuality}</p>
            <p class="subtitle">Access: ${info.tiers.join(', ').toUpperCase()}</p>
            <button class="btn-primary" onclick="changePlan('${key}')">
              ${state.user.plan === key && state.user.subscriptionStatus === 'active' ? 'Renew Active Plan' : `Switch to ${info.name}`}
            </button>
          </div>
        `).join('')}
      </div>
    `;
  }

  if (view === 'studio') {
    document.getElementById('view-studio').innerHTML = `
      <div class="panel">
        <h3 style="margin-bottom:12px">Publish New Video Asset</h3>
        <form onsubmit="publishContent(event)" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px">
          <div class="field"><label>Title</label><input id="pubTitle" required placeholder="e.g. Mars Colony 2050" /></div>
          <div class="field"><label>Genre</label><select id="pubGenre"><option>Sci-Fi</option><option>Action</option><option>Thriller</option><option>Drama</option><option>Documentary</option><option>Nature</option></select></div>
          <div class="field"><label>Access Tier</label><select id="pubTier"><option value="free">Free</option><option value="standard">Standard</option><option value="premium">Premium</option></select></div>
          <div class="field"><label>Quality</label><select id="pubQuality"><option>4K HDR</option><option>1080p</option><option>720p</option></select></div>
          <div class="field" style="grid-column:1/-1"><label>Description</label><input id="pubDesc" placeholder="Short summary of the video..." /></div>
          <div><button type="submit" class="btn-primary">+ Publish & Queue Transcode</button></div>
        </form>
      </div>
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <h3>Idempotent Transcoding Jobs</h3>
          <button class="btn-secondary small" onclick="testIdempotentJob()">Test Duplicate Job Key</button>
        </div>
        <table class="table">
          <thead><tr><th>Job ID</th><th>Idempotency Key</th><th>Content</th><th>Profile</th><th>Attempts</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${state.jobs.map((j) => `
              <tr>
                <td>${j.id}</td>
                <td><code>${j.idempotencyKey}</code></td>
                <td>${j.contentId}</td>
                <td>${j.profile}</td>
                <td>${j.attempts}</td>
                <td><span class="status-pill ${j.status}">${j.status}</span></td>
                <td>${j.status === 'failed' ? `<button class="btn-primary small" onclick="retryJob('${j.id}')">Retry Job</button>` : '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (view === 'devices') {
    document.getElementById('view-devices').innerHTML = `
      <div class="panel">
        <h3 style="margin-bottom:12px">Active & Recent Playback Sessions (${state.stats.activeSessions}/${state.user.planMeta.maxDevices} active)</h3>
        <table class="table">
          <thead><tr><th>Session ID</th><th>User</th><th>Title</th><th>Device</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${state.sessions.length === 0 ? '<tr><td colspan="6" class="subtitle">No playback sessions yet. Play any video to see live device tracking.</td></tr>' :
              state.sessions.map((s) => `
                <tr>
                  <td>${s.id}</td>
                  <td>${s.userName}</td>
                  <td>${s.contentTitle}</td>
                  <td>${s.deviceName}</td>
                  <td><span class="status-pill ${s.active ? 'active' : 'revoked'}">${s.active ? 'ACTIVE' : 'REVOKED'}</span></td>
                  <td>${s.active ? `<button class="btn-danger small" onclick="revokeSession('${s.id}')">Revoke</button>` : '—'}</td>
                </tr>
              `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (view === 'logs') {
    document.getElementById('view-logs').innerHTML = `
      <div class="panel">
        <h3 style="margin-bottom:12px">Platform Security & Activity Audit Logs</h3>
        <table class="table">
          <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Level</th></tr></thead>
          <tbody>
            ${state.auditLogs.map((l) => `
              <tr>
                <td>${new Date(l.createdAt).toLocaleString('en-IN')}</td>
                <td><strong>${l.actor}</strong></td>
                <td>${l.action}</td>
                <td><span class="status-pill ${l.level}">${l.level}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }
}

function filterCatalog() {
  const q = document.getElementById('catSearch').value.toLowerCase();
  const g = document.getElementById('catGenre').value;
  const t = document.getElementById('catTier').value;
  const filtered = state.content.filter((c) => {
    if (q && !c.title.toLowerCase().includes(q) && !c.genre.toLowerCase().includes(q) && !c.description.toLowerCase().includes(q)) return false;
    if (g && c.genre !== g) return false;
    if (t && c.tier !== t) return false;
    return true;
  });
  document.getElementById('catalogGrid').innerHTML = filtered.length ? filtered.map(mediaCardHtml).join('') : '<p class="subtitle">No matching videos found.</p>';
}

// ---- Playback ----
async function playContent(contentId) {
  try {
    const deviceName = navigator.userAgent.includes('Mobile') ? 'Mobile Browser' : 'Desktop Web Browser';
    const data = await api('/api/playback/authorize', {
      method: 'POST',
      body: JSON.stringify({ contentId, deviceName })
    });
    const content = state.content.find((c) => c.id === contentId);
    activePlayback = { ...data, contentId };
    document.getElementById('playerTitle').textContent = content.title;
    document.getElementById('playerMeta').textContent = `${content.genre} • ${content.quality} • Token TTL: ${data.expiresInSeconds}s`;
    document.getElementById('playerTokenInfo').textContent = `Signed playback active (Session: ${data.session.id})`;
    const v = document.getElementById('videoEl');
    v.src = data.mediaUrl;
    v.currentTime = data.resumeSeconds || 0;
    document.getElementById('playerModal').classList.remove('hidden');
    v.play().catch(() => {});
    toast('Playback authorized with short-lived signed token.');
    await refreshSilent();
  } catch (err) {
    toast(err.message, true);
  }
}

async function verifyCurrentToken() {
  if (!activePlayback) return;
  try {
    const res = await api(activePlayback.streamUrl);
    toast(`Token VALID for ${res.contentTitle}`);
  } catch (err) {
    toast(err.message, true);
  }
}

async function syncProgressNow() {
  if (!activePlayback) return;
  const v = document.getElementById('videoEl');
  try {
    await api('/api/progress', {
      method: 'POST',
      body: JSON.stringify({ contentId: activePlayback.contentId, seconds: Math.round(v.currentTime || 0) })
    });
    toast(`Watch progress saved at ${Math.round(v.currentTime || 0)}s`);
    await refreshSilent();
  } catch (err) {
    toast(err.message, true);
  }
}

function closePlayer() {
  const v = document.getElementById('videoEl');
  if (activePlayback && v.currentTime > 1) {
    api('/api/progress', {
      method: 'POST',
      body: JSON.stringify({ contentId: activePlayback.contentId, seconds: Math.round(v.currentTime) })
    }).catch(() => {});
  }
  v.pause();
  v.src = '';
  document.getElementById('playerModal').classList.add('hidden');
  loadApp();
}

// ---- Actions ----
async function refreshSilent() {
  state = await api('/api/bootstrap');
  if (currentView !== 'catalog') renderView(currentView);
}

async function createPlaylist() {
  const name = document.getElementById('newPlName').value.trim();
  if (!name) return toast('Enter a playlist name', true);
  try {
    await api('/api/playlists', { method: 'POST', body: JSON.stringify({ name }) });
    toast(`Playlist "${name}" created!`);
    await loadApp();
  } catch (err) { toast(err.message, true); }
}

async function quickAddPlaylist(contentId) {
  let pl = state.playlists[0];
  if (!pl) {
    const created = await api('/api/playlists', { method: 'POST', body: JSON.stringify({ name: 'My Watchlist' }) });
    pl = created.playlist;
  }
  await api(`/api/playlists/${pl.id}/items`, { method: 'POST', body: JSON.stringify({ contentId }) });
  toast(`Added to "${pl.name}"`);
  await loadApp();
}

async function deletePlaylist(id) {
  await api(`/api/playlists/${id}`, { method: 'DELETE' });
  toast('Playlist deleted');
  await loadApp();
}

async function changePlan(plan) {
  await api('/api/subscription', { method: 'POST', body: JSON.stringify({ action: 'change', plan }) });
  toast(`Subscription updated to ${plan.toUpperCase()}!`);
  await loadApp();
}

async function simulateExpire() {
  await api('/api/subscription', { method: 'POST', body: JSON.stringify({ action: 'expire' }) });
  toast('Subscription set to EXPIRED. Try playing a paid video to test blocking!', true);
  await loadApp();
}

async function publishContent(e) {
  e.preventDefault();
  try {
    await api('/api/content', {
      method: 'POST',
      body: JSON.stringify({
        title: document.getElementById('pubTitle').value,
        genre: document.getElementById('pubGenre').value,
        tier: document.getElementById('pubTier').value,
        quality: document.getElementById('pubQuality').value,
        description: document.getElementById('pubDesc').value
      })
    });
    toast('New title published & transcoding job completed!');
    await loadApp();
  } catch (err) { toast(err.message, true); }
}

async function retryJob(id) {
  await api(`/api/jobs/${id}/retry`, { method: 'POST' });
  toast('Transcoding job retried & completed!');
  await loadApp();
}

async function testIdempotentJob() {
  const res = await api('/api/jobs', {
    method: 'POST',
    body: JSON.stringify({ contentId: 'c-01', idempotencyKey: 'c-01-hls-v1', profile: '1080p/4K HLS' })
  });
  toast(res.duplicate ? 'Duplicate safely prevented (Idempotency working!)' : 'Job created');
  await loadApp();
}

async function revokeSession(id) {
  await api(`/api/sessions/${id}`, { method: 'DELETE' });
  toast('Device session revoked!');
  await loadApp();
}

// Boot
loadApp();
