const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 4000);
const TOKEN_SECRET = process.env.TOKEN_SECRET || 'streamsphere-dev-jwt-secret-change-me';
const PLAYBACK_SECRET = process.env.PLAYBACK_SECRET || 'streamsphere-dev-playback-hmac-secret';
const PLAYBACK_TOKEN_TTL = Number(process.env.PLAYBACK_TOKEN_TTL_SECONDS || 300);

const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ---- Crypto helpers ----
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, original] = String(stored || '').split(':');
  if (!salt || !original) return false;
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(original, 'hex'));
}

function signToken(payload, secret, ttlSec = 86400) {
  const body = { ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + ttlSec };
  const data = Buffer.from(JSON.stringify(body)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return { expired: true, payload };
    return { valid: true, payload };
  } catch {
    return null;
  }
}

function genId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

const PLAN_LIMITS = {
  free: { name: 'Free', price: 0, maxDevices: 1, maxQuality: '720p', tiers: ['free'] },
  standard: { name: 'Standard', price: 299, maxDevices: 2, maxQuality: '1080p', tiers: ['free', 'standard'] },
  premium: { name: 'Premium', price: 599, maxDevices: 4, maxQuality: '4K HDR', tiers: ['free', 'standard', 'premium'] }
};

// ---- Seed DB ----
function createSeedDB() {
  const now = new Date().toISOString();
  const nextMonth = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
  return {
    users: [
      {
        id: 'u-admin',
        name: 'Aarav Admin',
        email: 'admin@streamsphere.local',
        passwordHash: hashPassword('Admin@123'),
        role: 'admin',
        plan: 'premium',
        subscriptionStatus: 'active',
        subscriptionExpiresAt: nextMonth,
        createdAt: now
      },
      {
        id: 'u-viewer',
        name: 'Diya Sharma',
        email: 'viewer@streamsphere.local',
        passwordHash: hashPassword('Viewer@123'),
        role: 'viewer',
        plan: 'premium',
        subscriptionStatus: 'active',
        subscriptionExpiresAt: nextMonth,
        createdAt: now
      }
    ],
    revokedTokens: [],
    content: [
      {
        id: 'c-01',
        title: 'Quantum Horizon',
        genre: 'Sci-Fi',
        tier: 'premium',
        duration: 596,
        year: 2026,
        rating: 4.9,
        views: 18420,
        status: 'published',
        quality: '4K HDR',
        thumbnail: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=800&q=80',
        videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        description: 'A deep-space engineering crew uncovers an anomaly bending time near Europa. Experience crisp HDR visuals and spatial sound.'
      },
      {
        id: 'c-02',
        title: 'Mumbai Midnight',
        genre: 'Thriller',
        tier: 'standard',
        duration: 420,
        year: 2026,
        rating: 4.7,
        views: 14210,
        status: 'published',
        quality: '1080p',
        thumbnail: 'https://images.unsplash.com/photo-1514565131-fce0801e5785?w=800&q=80',
        videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4',
        description: 'Across one monsoon night in South Mumbai, a cyber analyst races to trace an encrypted broadcast before dawn.'
      },
      {
        id: 'c-03',
        title: 'Code & Chaos',
        genre: 'Documentary',
        tier: 'free',
        duration: 310,
        year: 2025,
        rating: 4.6,
        views: 21500,
        status: 'published',
        quality: '1080p',
        thumbnail: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=800&q=80',
        videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        description: 'Inside the distributed teams that keep global streaming networks running during massive live sports events.'
      },
      {
        id: 'c-04',
        title: 'Himalayan Echoes',
        genre: 'Nature',
        tier: 'free',
        duration: 480,
        year: 2026,
        rating: 4.8,
        views: 9840,
        status: 'published',
        quality: '4K HDR',
        thumbnail: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&q=80',
        videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4',
        description: 'A quiet, sweeping visual journey across Ladakh, Spiti, and the high-altitude passes of northern India.'
      },
      {
        id: 'c-05',
        title: 'Velocity Protocol',
        genre: 'Action',
        tier: 'premium',
        duration: 540,
        year: 2026,
        rating: 4.5,
        views: 11290,
        status: 'published',
        quality: '4K HDR',
        thumbnail: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800&q=80',
        videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        description: 'Autonomous street racing collides with high-stakes corporate espionage in a neon-drenched metropolis.'
      },
      {
        id: 'c-06',
        title: 'Canvas of Dreams',
        genre: 'Drama',
        tier: 'standard',
        duration: 390,
        year: 2025,
        rating: 4.4,
        views: 7650,
        status: 'published',
        quality: '1080p',
        thumbnail: 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?w=800&q=80',
        videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4',
        description: 'A young illustrator from Jaipur balances family expectations with an invitation to exhibit her digital art abroad.'
      }
    ],
    playlists: [
      { id: 'pl-01', userId: 'u-viewer', name: 'Weekend Binge', contentIds: ['c-01', 'c-03', 'c-04'], createdAt: now }
    ],
    watchProgress: [
      { userId: 'u-viewer', contentId: 'c-01', seconds: 145, duration: 596, updatedAt: now }
    ],
    sessions: [],
    jobs: [
      {
        id: 'job-seed1',
        idempotencyKey: 'c-01-hls-v1',
        contentId: 'c-01',
        profile: '1080p/4K HLS',
        status: 'completed',
        attempts: 1,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'job-seed2',
        idempotencyKey: 'c-02-hls-v1',
        contentId: 'c-02',
        profile: '1080p HLS',
        status: 'failed',
        attempts: 1,
        error: 'Simulated transient storage timeout',
        createdAt: now,
        updatedAt: now
      }
    ],
    auditLogs: [
      { id: 'log-1', actor: 'System', action: 'StreamSphere local dataset initialized (No Docker mode).', level: 'info', createdAt: now }
    ]
  };
}

function loadDB() {
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedDB();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2));
    return seed;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

let db = loadDB();

function saveDB() {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function addLog(actor, action, level = 'info') {
  db.auditLogs.unshift({
    id: genId('log'),
    actor,
    action,
    level,
    createdAt: new Date().toISOString()
  });
  if (db.auditLogs.length > 100) db.auditLogs = db.auditLogs.slice(0, 100);
}

function sanitizeUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    plan: u.plan,
    subscriptionStatus: u.subscriptionStatus,
    subscriptionExpiresAt: u.subscriptionExpiresAt,
    planMeta: PLAN_LIMITS[u.plan] || PLAN_LIMITS.free,
    createdAt: u.createdAt
  };
}

function hasEntitlement(user, content) {
  if (!content) return { ok: false, reason: 'Content not found' };
  if (content.tier === 'free') return { ok: true };
  if (user.role === 'admin') return { ok: true };
  const expired = !user.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt).getTime() < Date.now();
  if (user.subscriptionStatus !== 'active' || expired) {
    return { ok: false, reason: 'Subscription expired or inactive. Renew your plan to stream.' };
  }
  const planMeta = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
  if (!planMeta.tiers.includes(content.tier)) {
    return { ok: false, reason: `Requires ${content.tier.toUpperCase()} plan or higher.` };
  }
  return { ok: true };
}

// ---- HTTP helpers ----
function sendJSON(res, status, data, reqId) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Request-Id': reqId || genId('req'),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2e6) req.destroy();
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { resolve({}); }
    });
  });
}

function getAuthUser(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token || db.revokedTokens.includes(token)) return null;
  const check = verifyToken(token, TOKEN_SECRET);
  if (!check || !check.valid) return null;
  const user = db.users.find((u) => u.id === check.payload.sub);
  return user ? { user, token } : null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer(async (req, res) => {
  const reqId = genId('req');
  if (req.method === 'OPTIONS') return sendJSON(res, 204, {}, reqId);

  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  // ---- Health ----
  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJSON(res, 200, { status: 'ok', service: 'streamsphere-api', mode: 'local-no-docker', time: new Date().toISOString() }, reqId);
  }

  // ---- Auth ----
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const role = ['viewer', 'editor', 'ops', 'support', 'admin'].includes(body.role) ? body.role : 'viewer';
    const plan = ['free', 'standard', 'premium'].includes(body.plan) ? body.plan : 'free';

    if (!name || !email || !email.includes('@') || password.length < 6) {
      return sendJSON(res, 400, { error: 'Enter a valid name, email, and password (min 6 characters).' }, reqId);
    }
    if (db.users.some((u) => u.email === email)) {
      return sendJSON(res, 409, { error: 'An account with this email already exists.' }, reqId);
    }
    const newUser = {
      id: genId('u'),
      name,
      email,
      passwordHash: hashPassword(password),
      role,
      plan,
      subscriptionStatus: 'active',
      subscriptionExpiresAt: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
      createdAt: new Date().toISOString()
    };
    db.users.push(newUser);
    addLog(name, `Created ${role} account (${email}) on ${plan.toUpperCase()} plan.`, 'success');
    saveDB();
    const token = signToken({ sub: newUser.id, role: newUser.role }, TOKEN_SECRET);
    return sendJSON(res, 201, { token, user: sanitizeUser(newUser) }, reqId);
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const body = await readBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return sendJSON(res, 401, { error: 'Invalid email or password.' }, reqId);
    }
    const token = signToken({ sub: user.id, role: user.role }, TOKEN_SECRET);
    addLog(user.name, `Logged in (${user.role}).`, 'info');
    saveDB();
    return sendJSON(res, 200, { token, user: sanitizeUser(user) }, reqId);
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const auth = getAuthUser(req);
    if (auth) {
      db.revokedTokens.push(auth.token);
      if (db.revokedTokens.length > 500) db.revokedTokens = db.revokedTokens.slice(-500);
      addLog(auth.user.name, 'Logged out and revoked session token.', 'info');
      saveDB();
    }
    return sendJSON(res, 200, { message: 'Logged out successfully.' }, reqId);
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const auth = getAuthUser(req);
    if (!auth) return sendJSON(res, 401, { error: 'Unauthorized' }, reqId);
    return sendJSON(res, 200, { user: sanitizeUser(auth.user) }, reqId);
  }

  // ---- Require auth for app APIs ----
  if (pathname.startsWith('/api/')) {
    const auth = getAuthUser(req);
    if (!auth) return sendJSON(res, 401, { error: 'Please log in to continue.' }, reqId);
    const { user } = auth;

    // Dashboard / Bootstrap
    if (pathname === '/api/bootstrap' && req.method === 'GET') {
      const userProgress = db.watchProgress.filter((w) => w.userId === user.id);
      const userPlaylists = db.playlists.filter((p) => p.userId === user.id);
      const userSessions = db.sessions.filter((s) => s.userId === user.id && s.active);
      return sendJSON(res, 200, {
        user: sanitizeUser(user),
        plans: PLAN_LIMITS,
        stats: {
          totalTitles: db.content.length,
          publishedTitles: db.content.filter((c) => c.status === 'published').length,
          totalViews: db.content.reduce((acc, c) => acc + (c.views || 0), 0),
          activeSessions: userSessions.length,
          completedJobs: db.jobs.filter((j) => j.status === 'completed').length,
          failedJobs: db.jobs.filter((j) => j.status === 'failed').length,
          playlistsCount: userPlaylists.length
        },
        content: db.content,
        playlists: userPlaylists,
        watchProgress: userProgress,
        sessions: db.sessions.filter((s) => user.role === 'admin' || s.userId === user.id),
        jobs: db.jobs,
        auditLogs: db.auditLogs.slice(0, 40)
      }, reqId);
    }

    // Content list / create
    if (pathname === '/api/content' && req.method === 'GET') {
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const genre = url.searchParams.get('genre') || '';
      const tier = url.searchParams.get('tier') || '';
      const items = db.content.filter((c) => {
        if (q && !c.title.toLowerCase().includes(q) && !c.genre.toLowerCase().includes(q) && !c.description.toLowerCase().includes(q)) return false;
        if (genre && c.genre !== genre) return false;
        if (tier && c.tier !== tier) return false;
        return true;
      });
      return sendJSON(res, 200, { items }, reqId);
    }

    if (pathname === '/api/content' && req.method === 'POST') {
      if (!['admin', 'editor', 'ops'].includes(user.role)) {
        return sendJSON(res, 403, { error: 'Only Admin, Content Editor, or Media Ops can publish content.' }, reqId);
      }
      const body = await readBody(req);
      const title = String(body.title || '').trim();
      if (!title) return sendJSON(res, 400, { error: 'Title is required.' }, reqId);
      const item = {
        id: genId('c'),
        title,
        genre: String(body.genre || 'Drama'),
        tier: ['free', 'standard', 'premium'].includes(body.tier) ? body.tier : 'free',
        duration: Math.max(60, Number(body.duration || 300)),
        year: Number(body.year || 2026),
        rating: 4.5,
        views: 1,
        status: 'published',
        quality: String(body.quality || '1080p'),
        thumbnail: String(body.thumbnail || 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=800&q=80'),
        videoUrl: String(body.videoUrl || 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4'),
        description: String(body.description || 'Newly published media asset on StreamSphere.')
      };
      db.content.unshift(item);
      // Automatically enqueue idempotent transcoding job
      db.jobs.unshift({
        id: genId('job'),
        idempotencyKey: `${item.id}-hls-v1`,
        contentId: item.id,
        profile: `${item.quality} HLS`,
        status: 'completed',
        attempts: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      addLog(user.name, `Published "${item.title}" (${item.tier.toUpperCase()} tier).`, 'success');
      saveDB();
      return sendJSON(res, 201, { item }, reqId);
    }

    // Playback Authorization (Capstone challenge: short-lived signed URL + server-side entitlement)
    if (pathname === '/api/playback/authorize' && req.method === 'POST') {
      const body = await readBody(req);
      const content = db.content.find((c) => c.id === body.contentId);
      const deviceName = String(body.deviceName || 'Web Browser').slice(0, 60);

      const ent = hasEntitlement(user, content);
      if (!ent.ok) {
        addLog(user.name, `Playback DENIED for "${content ? content.title : body.contentId}": ${ent.reason}`, 'warn');
        saveDB();
        return sendJSON(res, 403, { error: ent.reason }, reqId);
      }

      // Concurrent device limit check
      const planMeta = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
      const activeUserSessions = db.sessions.filter((s) => s.userId === user.id && s.active);
      if (activeUserSessions.length >= planMeta.maxDevices) {
        // Evict oldest session or block cleanly; here we enforce limit
        return sendJSON(res, 429, {
          error: `Device limit reached (${activeUserSessions.length}/${planMeta.maxDevices} active on ${planMeta.name} plan). Revoke an active device first.`
        }, reqId);
      }

      const sessionId = genId('sess');
      const playbackToken = signToken(
        { sub: user.id, cid: content.id, sid: sessionId, tier: content.tier },
        PLAYBACK_SECRET,
        PLAYBACK_TOKEN_TTL
      );

      const session = {
        id: sessionId,
        userId: user.id,
        userName: user.name,
        contentId: content.id,
        contentTitle: content.title,
        deviceName,
        active: true,
        startedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + PLAYBACK_TOKEN_TTL * 1000).toISOString()
      };
      db.sessions.unshift(session);
      content.views = (content.views || 0) + 1;
      addLog(user.name, `Authorized playback for "${content.title}" on ${deviceName}.`, 'success');
      saveDB();

      const progress = db.watchProgress.find((w) => w.userId === user.id && w.contentId === content.id);
      return sendJSON(res, 200, {
        playbackToken,
        streamUrl: `/api/playback/verify?token=${encodeURIComponent(playbackToken)}`,
        mediaUrl: content.videoUrl,
        expiresInSeconds: PLAYBACK_TOKEN_TTL,
        session,
        resumeSeconds: progress ? progress.seconds : 0
      }, reqId);
    }

    // Verify signed playback token (proves expired subscriber cannot replay old link!)
    if (pathname === '/api/playback/verify' && req.method === 'GET') {
      const ptoken = url.searchParams.get('token') || '';
      const check = verifyToken(ptoken, PLAYBACK_SECRET);
      if (!check) return sendJSON(res, 403, { error: 'Invalid playback token signature.' }, reqId);
      if (check.expired) return sendJSON(res, 403, { error: 'Playback token expired. Request a new session.' }, reqId);

      const tokenUser = db.users.find((u) => u.id === check.payload.sub);
      const content = db.content.find((c) => c.id === check.payload.cid);
      const session = db.sessions.find((s) => s.id === check.payload.sid);

      if (!session || !session.active) {
        return sendJSON(res, 403, { error: 'Playback session was revoked.' }, reqId);
      }
      const ent = hasEntitlement(tokenUser, content);
      if (!ent.ok) {
        return sendJSON(res, 403, { error: `Replay blocked: ${ent.reason}` }, reqId);
      }
      return sendJSON(res, 200, { valid: true, contentTitle: content.title, user: tokenUser.email }, reqId);
    }

    // Revoke device session
    if (pathname.startsWith('/api/sessions/') && req.method === 'DELETE') {
      const sid = pathname.split('/').pop();
      const s = db.sessions.find((x) => x.id === sid);
      if (!s) return sendJSON(res, 404, { error: 'Session not found.' }, reqId);
      if (s.userId !== user.id && user.role !== 'admin') {
        return sendJSON(res, 403, { error: 'Forbidden' }, reqId);
      }
      s.active = false;
      addLog(user.name, `Revoked playback session ${sid} (${s.deviceName}).`, 'info');
      saveDB();
      return sendJSON(res, 200, { message: 'Device session revoked.' }, reqId);
    }

    // Watch Progress Sync
    if (pathname === '/api/progress' && req.method === 'POST') {
      const body = await readBody(req);
      const content = db.content.find((c) => c.id === body.contentId);
      if (!content) return sendJSON(res, 404, { error: 'Content not found.' }, reqId);
      const seconds = Math.max(0, Math.min(content.duration, Number(body.seconds || 0)));
      const existing = db.watchProgress.find((w) => w.userId === user.id && w.contentId === content.id);
      if (existing) {
        existing.seconds = seconds;
        existing.updatedAt = new Date().toISOString();
      } else {
        db.watchProgress.push({
          userId: user.id,
          contentId: content.id,
          seconds,
          duration: content.duration,
          updatedAt: new Date().toISOString()
        });
      }
      saveDB();
      return sendJSON(res, 200, { saved: true, seconds }, reqId);
    }

    // Playlists
    if (pathname === '/api/playlists' && req.method === 'POST') {
      const body = await readBody(req);
      const name = String(body.name || '').trim();
      if (!name) return sendJSON(res, 400, { error: 'Playlist name is required.' }, reqId);
      const pl = { id: genId('pl'), userId: user.id, name, contentIds: [], createdAt: new Date().toISOString() };
      db.playlists.unshift(pl);
      addLog(user.name, `Created playlist "${name}".`, 'info');
      saveDB();
      return sendJSON(res, 201, { playlist: pl }, reqId);
    }

    if (pathname.startsWith('/api/playlists/') && pathname.endsWith('/items') && req.method === 'POST') {
      const pid = pathname.split('/')[3];
      const body = await readBody(req);
      const pl = db.playlists.find((p) => p.id === pid && p.userId === user.id);
      if (!pl) return sendJSON(res, 404, { error: 'Playlist not found.' }, reqId);
      if (!pl.contentIds.includes(body.contentId)) {
        pl.contentIds.push(body.contentId);
        saveDB();
      }
      return sendJSON(res, 200, { playlist: pl }, reqId);
    }

    if (pathname.startsWith('/api/playlists/') && req.method === 'DELETE') {
      const pid = pathname.split('/')[3];
      db.playlists = db.playlists.filter((p) => !(p.id === pid && p.userId === user.id));
      saveDB();
      return sendJSON(res, 200, { deleted: true }, reqId);
    }

    // Subscription management
    if (pathname === '/api/subscription' && req.method === 'POST') {
      const body = await readBody(req);
      const action = body.action || 'change';
      if (action === 'expire') {
        user.subscriptionStatus = 'expired';
        user.subscriptionExpiresAt = new Date(Date.now() - 86400 * 1000).toISOString();
        addLog(user.name, 'Simulated subscription EXPIRED state (Capstone test).', 'warn');
      } else {
        const plan = ['free', 'standard', 'premium'].includes(body.plan) ? body.plan : user.plan;
        user.plan = plan;
        user.subscriptionStatus = 'active';
        user.subscriptionExpiresAt = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
        addLog(user.name, `Updated subscription to ${plan.toUpperCase()} plan.`, 'success');
      }
      saveDB();
      return sendJSON(res, 200, { user: sanitizeUser(user) }, reqId);
    }

    // Transcoding Jobs (Idempotent & retry-safe)
    if (pathname === '/api/jobs' && req.method === 'POST') {
      const body = await readBody(req);
      const key = String(body.idempotencyKey || `${body.contentId}-hls-v1`).trim();
      const existing = db.jobs.find((j) => j.idempotencyKey === key);
      if (existing) {
        return sendJSON(res, 200, { duplicate: true, message: 'Idempotent job already exists.', job: existing }, reqId);
      }
      const job = {
        id: genId('job'),
        idempotencyKey: key,
        contentId: body.contentId || 'c-01',
        profile: body.profile || '1080p HLS',
        status: 'completed',
        attempts: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      db.jobs.unshift(job);
      addLog(user.name, `Queued transcoding job ${job.id} (${key}).`, 'info');
      saveDB();
      return sendJSON(res, 201, { duplicate: false, job }, reqId);
    }

    if (pathname.startsWith('/api/jobs/') && pathname.endsWith('/retry') && req.method === 'POST') {
      const jid = pathname.split('/')[3];
      const job = db.jobs.find((j) => j.id === jid);
      if (!job) return sendJSON(res, 404, { error: 'Job not found.' }, reqId);
      job.attempts += 1;
      job.status = 'completed';
      delete job.error;
      job.updatedAt = new Date().toISOString();
      addLog(user.name, `Retried transcoding job ${job.id} (attempt ${job.attempts}) -> completed.`, 'success');
      saveDB();
      return sendJSON(res, 200, { job }, reqId);
    }

    return sendJSON(res, 404, { error: `API route not found: ${pathname}` }, reqId);
  }

  // ---- Serve Static Frontend ----
  let filePath = path.join(FRONTEND_DIR, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(FRONTEND_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(FRONTEND_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`\n🎬 StreamSphere Local Edition is running!`);
  console.log(`   URL: http://localhost:${PORT}`);
  console.log(`   Mode: No Docker Required (JSON DB + Built-in Node HTTP)\n`);
});
