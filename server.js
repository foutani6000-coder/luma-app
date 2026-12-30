import express from 'express'
import cors from 'cors'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import {
  createHmac,
  timingSafeEqual,
  randomBytes,
  randomInt,
  randomUUID,
} from 'node:crypto'
import {
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from 'node:fs'
import { join } from 'node:path'

// ============================================================================
// 1. CONFIGURATION & CATALOG (NO DEMO / FAKE DATA)
// ============================================================================

const {
  PORT = '3001',
  CORS_ORIGIN = '*',
  DATA_DIR = 'data',
  ICE_SERVERS,
  BOT_TOKEN,
  WEBHOOK_SECRET,
  BOT_USERNAME,
  APP_SHORT_NAME,
  PUBLIC_URL,
  ENABLE_STARS,
  PAYMENT_SUPPORT,
} = process.env

const telegramMode = Boolean(BOT_TOKEN)
const canCharge = Boolean(
  telegramMode &&
    WEBHOOK_SECRET &&
    PUBLIC_URL &&
    PAYMENT_SUPPORT &&
    ENABLE_STARS === 'true',
)

const iceServers = (() => {
  if (!ICE_SERVERS) {
    return [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ]
  }
  try {
    return JSON.parse(ICE_SERVERS)
  } catch {
    return [{ urls: 'stun:stun.l.google.com:19302' }]
  }
})()

const packs = [
  [500, 0.2, 25],
  [1200, 0.45, 55],
  [3000, 1, 125],
  [6500, 2, 250],
  [14000, 4, 500],
  [36000, 10, 1250],
]

const giftGroups = [
  [
    ['🌹', 'وردة', 'Rose', 10],
    ['❤️', 'قلب', 'Heart', 20],
    ['🎁', 'مفاجأة', 'Surprise', 50],
    ['🔥', 'نار', 'Fire', 80],
    ['🦁', 'الأسد الملك', 'Lion', 2500],
    ['🦌', 'غزال', 'Deer', 550],
    ['🦅', 'النسر', 'Eagle', 600],
    ['👑', 'تاج الملوك', 'Crown', 1500],
    ['💎', 'ألماسة', 'Diamond', 800],
    ['🎂', 'كعكة', 'Cake', 100],
    ['🦋', 'فراشة', 'Butterfly', 70],
    ['🫶', 'حب', 'Love', 30],
  ],
  [
    ['🐯', 'نمر', 'Tiger', 750],
    ['🐼', 'باندا', 'Panda', 120],
    ['🐬', 'دلفين', 'Dolphin', 200],
    ['🐎', 'العربة الملكية', 'Royal coach', 2800],
    ['🦊', 'ثعلب', 'Fox', 100],
    ['🐻', 'دب', 'Bear', 150],
    ['🐉', 'التنين', 'Dragon', 3200],
    ['🦚', 'طاووس', 'Peacock', 250],
    ['🦄', 'وحيد القرن', 'Unicorn', 900],
    ['🐘', 'فيل', 'Elephant', 220],
    ['🦜', 'ببغاء', 'Parrot', 180],
    ['🐺', 'ذئب', 'Wolf', 600],
  ],
  [
    ['🌷', 'توليب', 'Tulip', 15],
    ['🌻', 'دوّار الشمس', 'Sunflower', 35],
    ['🌴', 'نخلة', 'Palm', 55],
    ['🍀', 'حظ سعيد', 'Clover', 40],
    ['🌵', 'صبّار', 'Cactus', 50],
    ['🌸', 'زهرة الكرز', 'Sakura', 80],
    ['💐', 'باقة', 'Bouquet', 150],
    ['🌈', 'قوس قزح', 'Rainbow', 350],
    ['🌲', 'صنوبر', 'Pine', 90],
    ['🍁', 'الخريف', 'Autumn', 45],
  ],
  [
    ['👽', 'فضائي', 'Alien', 250],
    ['🛸', 'صحن طائر', 'UFO', 700],
    ['🚀', 'صاروخ', 'Rocket', 1000],
    ['🪐', 'زحل', 'Saturn', 300],
    ['🌙', 'هلال', 'Moon', 100],
    ['☄️', 'مذنّب', 'Comet', 160],
    ['🌍', 'العالم', 'World', 450],
    ['🌟', 'نجم', 'Star', 60],
    ['🤖', 'روبوت', 'Robot', 360],
    ['🛰️', 'قمر صناعي', 'Satellite', 500],
  ],
  [
    ['🏆', 'كأس الأبطال', 'Trophy', 1800],
    ['🏎️', 'سيارة سباق', 'Race car', 3000],
    ['🏰', 'قصر', 'Palace', 5000],
    ['💍', 'خاتم', 'Ring', 2200],
    ['🚁', 'مروحية', 'Helicopter', 4500],
    ['🎡', 'مدينة الأحلام', 'Dreamland', 1000],
    ['🛥️', 'يخت', 'Yacht', 3500],
    ['🎆', 'ألعاب نارية', 'Fireworks', 800],
    ['🎸', 'غيتار', 'Guitar', 350],
    ['🎤', 'ميكروفون', 'Mic', 150],
    ['💐', 'صندوق الورد', 'Flower Box', 1000],
    ['🎄', 'هدية العيد', 'Holiday Gift', 3000],
    ['🌙', 'قبلة القمر', 'Moonlight Kiss', 2200],
    ['🚂', 'قطار سانتا', 'Santa Train', 2800],
  ],
]

const gifts = giftGroups.flatMap((row, group) =>
  row.map(([symbol, ar, en, price]) => ({ symbol, ar, en, price, group })),
)

const gameFees = [50, 100, 500]
const xoLines = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
]

// ============================================================================
// 2. TELEGRAM BOT API HELPER & CLI SETUP MODE
// ============================================================================

async function telegramBot(method, body) {
  const res = await fetch(
    'https://api.telegram.org/bot' + BOT_TOKEN + '/' + method,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(7500),
    },
  )
  const json = await res.json()
  if (!json.ok) throw new Error('Telegram API rejected ' + method)
  return json.result
}

if (process.argv.includes('--setup-bot')) {
  if (
    !BOT_TOKEN ||
    !PUBLIC_URL?.startsWith('https://') ||
    !/^[A-Za-z0-9_-]{16,256}$/.test(WEBHOOK_SECRET || '')
  ) {
    throw new Error('Set BOT_TOKEN, PUBLIC_URL (https://...) and WEBHOOK_SECRET')
  }
  const url = PUBLIC_URL.replace(/\/$/, '')
  await telegramBot('setWebhook', {
    url: url + '/api/telegram',
    secret_token: WEBHOOK_SECRET,
    allowed_updates: ['message', 'pre_checkout_query'],
  })
  await telegramBot('setChatMenuButton', {
    menu_button: { type: 'web_app', text: 'Luma', web_app: { url } },
  })
  console.log('Telegram webhook and chat menu configured')
  process.exit(0)
}

// ============================================================================
// 3. PERSISTENT STORAGE ENGINE (node:sqlite on Node >=22.5, JSON fallback on 18+)
// ============================================================================

mkdirSync(DATA_DIR, { recursive: true })
const photosDir = join(DATA_DIR, 'photos')
mkdirSync(photosDir, { recursive: true })

const createProfile = (name, pic = 0, flag = '🌐', bio = '') => ({
  name,
  pic,
  flag,
  xp: 0,
  bio,
  coins: 20000, // welcome gift for every new user
  paid: 0,
  received: 0,
  following: [],
  blocked: [],
  prefs: { messages: true, visible: true, notifications: true, effects: true },
  wins: 0,
  claimed: false,
  likes: 0,
})

async function createStorage() {
  let sqliteMod = null
  try {
    sqliteMod = await import('node:sqlite')
  } catch {
    sqliteMod = null
  }

  if (sqliteMod?.DatabaseSync) {
    const db = new sqliteMod.DatabaseSync(join(DATA_DIR, 'app.sqlite'))
    db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT UNIQUE, body TEXT);
      CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, sender INTEGER, receiver INTEGER, text TEXT, created INTEGER, seen INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS outgoing ON messages(sender, created);
      CREATE INDEX IF NOT EXISTS incoming ON messages(receiver, created);
      CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER, at INTEGER, amount INTEGER, kind TEXT, detail TEXT);
      CREATE INDEX IF NOT EXISTS history ON events(uid, at);
      CREATE TABLE IF NOT EXISTS photos(uid INTEGER PRIMARY KEY, jpeg BLOB);
      CREATE TABLE IF NOT EXISTS telegram_accounts(tg TEXT PRIMARY KEY, uid INTEGER UNIQUE);
      CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER, target INTEGER, why TEXT, at INTEGER);
      CREATE TABLE IF NOT EXISTS orders(payload TEXT PRIMARY KEY, uid INTEGER, tg TEXT, coin INTEGER, price INTEGER, issued INTEGER, charge TEXT UNIQUE);
    `)

    const readAcc = db.prepare('SELECT body FROM accounts WHERE id=?')
    const writeAcc = db.prepare('UPDATE accounts SET body=? WHERE id=?')
    const getByToken = db.prepare('SELECT id FROM accounts WHERE session=?')
    const newAcc = db.prepare('INSERT INTO accounts(session,body) VALUES (?,?)')

    const transaction = (fn) => {
      db.exec('BEGIN IMMEDIATE')
      try {
        const out = fn()
        db.exec('COMMIT')
        return out
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }

    const user = (id) => {
      const row = readAcc.get(Number(id))
      if (!row) return null
      const data = JSON.parse(row.body)
      return { ...data, id: Number(id), level: Math.floor((data.xp || 0) / 100) }
    }

    const save = (u) => {
      const { id, level, ...body } = u
      writeAcc.run(JSON.stringify(body), id)
    }

    return {
      engine: 'sqlite',
      transaction,
      user,
      save,
      sessionByToken: (token) => (token ? getByToken.get(token)?.id || null : null),
      createAccount: (token, profile) =>
        Number(newAcc.run(token, JSON.stringify(profile)).lastInsertRowid),
      allUserIds: () =>
        db
          .prepare('SELECT id FROM accounts ORDER BY id ASC')
          .all()
          .map((r) => r.id),
      change: (u, amount, kind, detail = {}) => {
        u.coins = (u.coins || 0) + amount
        save(u)
        db.prepare(
          'INSERT INTO events(uid,at,amount,kind,detail) VALUES (?,?,?,?,?)',
        ).run(u.id, Date.now(), amount, kind, JSON.stringify(detail))
      },
      recordEvent: (uid, amount, kind, detail = {}) => {
        db.prepare(
          'INSERT INTO events(uid,at,amount,kind,detail) VALUES (?,?,?,?,?)',
        ).run(uid, Date.now(), amount, kind, JSON.stringify(detail))
      },
      history: (id) =>
        db
          .prepare(
            'SELECT at,amount,kind,detail FROM events WHERE uid=? ORDER BY id DESC LIMIT 100',
          )
          .all(id)
          .map((e) => ({ ...e, detail: JSON.parse(e.detail) })),
      chats: (id) =>
        db
          .prepare(
            'SELECT * FROM messages WHERE sender=? OR receiver=? ORDER BY id DESC LIMIT 500',
          )
          .all(id, id)
          .reverse(),
      send: (sender, receiver, text, created = Date.now(), seen = 0) =>
        db
          .prepare(
            'INSERT INTO messages(sender,receiver,text,created,seen) VALUES(?,?,?,?,?)',
          )
          .run(sender, receiver, text, created, seen),
      seen: (id, sender) =>
        db
          .prepare('UPDATE messages SET seen=1 WHERE sender=? AND receiver=?')
          .run(sender, id),
      report: (uid, to, why) =>
        db
          .prepare('INSERT INTO reports(uid,target,why,at) VALUES(?,?,?,?)')
          .run(uid, to, why, Date.now()),
      getPhoto: (id) => {
        const row = db
          .prepare('SELECT jpeg FROM photos WHERE uid=?')
          .get(Number(id))
        return row ? Buffer.from(row.jpeg) : null
      },
      setPhoto: (id, buf) => {
        db.prepare('INSERT OR REPLACE INTO photos VALUES(?,?)').run(
          Number(id),
          buf,
        )
      },
      getTelegramUid: (tgId) =>
        db
          .prepare('SELECT uid FROM telegram_accounts WHERE tg=?')
          .get(String(tgId))?.uid || null,
      linkTelegram: (tgId, uid) => {
        db.prepare('INSERT INTO telegram_accounts VALUES (?,?)').run(
          String(tgId),
          uid,
        )
      },
      countRecentOrders: (uid, since) =>
        db
          .prepare('SELECT count(*) AS n FROM orders WHERE uid=? AND issued>?')
          .get(uid, since).n,
      createOrder: (payload, uid, tg, coin, price, issued) => {
        db.prepare(
          'INSERT INTO orders(payload,uid,tg,coin,price,issued) VALUES(?,?,?,?,?,?)',
        ).run(payload, uid, tg, coin, price, issued)
      },
      getOrder: (payload, tg, price) =>
        db
          .prepare('SELECT * FROM orders WHERE payload=? AND tg=? AND price=?')
          .get(payload, String(tg), price),
      markOrderCharged: (payload, chargeId) => {
        db.prepare('UPDATE orders SET charge=? WHERE payload=?').run(
          chargeId,
          payload,
        )
      },
    }
  }

  // Fallback atomic JSON store for Node 18 / 20 / 22 (<22.5)
  const dbPath = join(DATA_DIR, 'db.json')
  const state = existsSync(dbPath)
    ? JSON.parse(readFileSync(dbPath, 'utf8'))
    : {
        seq: { account: 1000, message: 0, event: 0, report: 0 },
        accounts: {},
        sessions: {},
        telegram: {},
        messages: [],
        events: [],
        reports: [],
        orders: {},
      }

  const persist = () => {
    const tmp = dbPath + '.tmp'
    writeFileSync(tmp, JSON.stringify(state))
    renameSync(tmp, dbPath)
  }

  const user = (id) => {
    const data = state.accounts[String(id)]
    if (!data) return null
    return {
      ...structuredClone(data),
      id: Number(id),
      level: Math.floor((data.xp || 0) / 100),
    }
  }

  const save = (u) => {
    const { id, level, ...body } = u
    state.accounts[String(id)] = body
    persist()
  }

  return {
    engine: 'json',
    transaction: (fn) => fn(),
    user,
    save,
    sessionByToken: (token) => (token ? state.sessions[token] || null : null),
    createAccount: (token, profile) => {
      const id = ++state.seq.account
      state.accounts[String(id)] = profile
      if (token) state.sessions[token] = id
      persist()
      return id
    },
    allUserIds: () =>
      Object.keys(state.accounts)
        .map(Number)
        .sort((a, b) => a - b),
    change: (u, amount, kind, detail = {}) => {
      u.coins = (u.coins || 0) + amount
      save(u)
      state.events.push({
        id: ++state.seq.event,
        uid: u.id,
        at: Date.now(),
        amount,
        kind,
        detail,
      })
      persist()
    },
    recordEvent: (uid, amount, kind, detail = {}) => {
      state.events.push({
        id: ++state.seq.event,
        uid,
        at: Date.now(),
        amount,
        kind,
        detail,
      })
      persist()
    },
    history: (id) =>
      state.events
        .filter((e) => e.uid === id)
        .slice(-100)
        .reverse()
        .map(({ at, amount, kind, detail }) => ({ at, amount, kind, detail })),
    chats: (id) =>
      state.messages
        .filter((m) => m.sender === id || m.receiver === id)
        .slice(-500),
    send: (sender, receiver, text, created = Date.now(), seen = 0) => {
      state.messages.push({
        id: ++state.seq.message,
        sender,
        receiver,
        text,
        created,
        seen,
      })
      persist()
    },
    seen: (id, sender) => {
      let dirty = false
      for (const m of state.messages) {
        if (m.sender === sender && m.receiver === id && !m.seen) {
          m.seen = 1
          dirty = true
        }
      }
      if (dirty) persist()
    },
    report: (uid, to, why) => {
      state.reports.push({
        id: ++state.seq.report,
        uid,
        target: to,
        why,
        at: Date.now(),
      })
      persist()
    },
    getPhoto: (id) => {
      const p = join(photosDir, `${Number(id)}.jpg`)
      return existsSync(p) ? readFileSync(p) : null
    },
    setPhoto: (id, buf) => {
      writeFileSync(join(photosDir, `${Number(id)}.jpg`), buf)
    },
    getTelegramUid: (tgId) => state.telegram[String(tgId)] || null,
    linkTelegram: (tgId, uid) => {
      state.telegram[String(tgId)] = uid
      persist()
    },
    countRecentOrders: (uid, since) =>
      Object.values(state.orders).filter(
        (o) => o.uid === uid && o.issued > since,
      ).length,
    createOrder: (payload, uid, tg, coin, price, issued) => {
      state.orders[payload] = {
        payload,
        uid,
        tg: String(tg),
        coin,
        price,
        issued,
        charge: null,
      }
      persist()
    },
    getOrder: (payload, tg, price) => {
      const o = state.orders[payload]
      return o && o.tg === String(tg) && o.price === price ? o : null
    },
    markOrderCharged: (payload, chargeId) => {
      if (state.orders[payload]) {
        state.orders[payload].charge = chargeId
        persist()
      }
    },
  }
}

const store = await createStorage()

// ============================================================================
// 4. AUTHENTICATION, TELEGRAM SESSIONS & USER HELPERS
// ============================================================================

const telegramSessions = new Map()
setInterval(() => {
  const now = Date.now()
  for (const [k, v] of telegramSessions.entries()) {
    if (v.expires <= now) telegramSessions.delete(k)
  }
}, 3600000).unref()

function getTelegramSession(token) {
  const s = telegramSessions.get(token)
  return s && s.expires > Date.now() ? s : null
}

function validateTelegramLaunch(raw, token, now = Date.now()) {
  if (typeof raw !== 'string' || !token) return null
  const fields = new URLSearchParams(raw)
  const hash = fields.get('hash')
  if (
    !hash ||
    !/^[a-fA-F0-9]{64}$/.test(hash) ||
    new Set(fields.keys()).size !== fields.size
  )
    return null
  fields.delete('hash')
  fields.sort()
  const text = [...fields].map(([k, v]) => `${k}=${v}`).join('\n')
  const key = createHmac('sha256', 'WebAppData').update(token).digest()
  const expected = createHmac('sha256', key).update(text).digest()
  if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) return null
  const age = now / 1000 - Number(fields.get('auth_date'))
  if (!Number.isFinite(age) || age > 3600 || age < -60) return null
  try {
    const account = JSON.parse(fields.get('user'))
    if (!Number.isSafeInteger(account?.id) || account.id <= 0 || account.is_bot)
      return null
    return { account, start: fields.get('start_param') }
  } catch {
    return null
  }
}

function extractToken(req) {
  const auth = req.headers?.authorization
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const t = auth.slice(7).trim()
    if (/^[a-f0-9]{64}$/.test(t)) return t
  }
  const cookie = req.headers?.cookie
  const match = cookie?.match(/(?:^|; *)luma=([a-f0-9]{64})(?:;|$)/)
  return match?.[1] || null
}

function resolveUserIdFromToken(token) {
  if (!token) return null
  if (telegramMode) return getTelegramSession(token)?.id || null
  return store.sessionByToken(token)
}

function resolveUserId(req) {
  return resolveUserIdFromToken(extractToken(req))
}

function requireAuth(req, res, next) {
  const uid = resolveUserId(req)
  if (!uid || !store.user(uid)) return res.status(401).json({ error: 'session' })
  req.uid = uid
  next()
}

function getOrCreateTelegramAccount(tg) {
  return store.transaction(() => {
    const existing = store.getTelegramUid(tg.id)
    if (existing) return existing
    const name =
      [tg.first_name, tg.last_name].filter(Boolean).join(' ').slice(0, 28) ||
      'Luma'
    const profile = createProfile(name, tg.id % 9, '🌐')
    if (
      typeof tg.photo_url === 'string' &&
      /^https:\/\/(t\.me|[a-z\d-]+\.telegram\.org)\//.test(tg.photo_url)
    ) {
      profile.pic = tg.photo_url
    }
    const uid = store.createAccount(null, profile)
    store.linkTelegram(tg.id, uid)
    return uid
  })
}

function check(ok, code) {
  if (!ok) throw Object.assign(new Error(code), { client: code })
}

function clean(v, n) {
  check(typeof v === 'string' && v.trim() && v.trim().length <= n, 'invalid')
  return v.trim()
}

function isJpeg(buf, maxBytes) {
  return (
    Buffer.isBuffer(buf) &&
    buf.length > 4 &&
    buf.length <= maxBytes &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[buf.length - 2] === 0xff &&
    buf[buf.length - 1] === 0xd9
  )
}

function isImageFrame(buf, maxBytes) {
  if (!Buffer.isBuffer(buf) || buf.length < 16 || buf.length > maxBytes)
    return false
  // JPEG (FF D8) or WebP (RIFF....WEBP)
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8
  const webp =
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  return jpeg || webp
}

const channel = (id) => 'u' + id
const blocked = (a, b) =>
  Boolean(
    store.user(a)?.blocked.includes(b) || store.user(b)?.blocked.includes(a),
  )
const balance = (id) => store.user(id)?.coins || 0

function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    pic: u.pic,
    flag: u.flag,
    bio: u.bio,
    level: u.level,
    likes: u.likes,
  }
}

function listPeople() {
  const profiles = store.allUserIds().map((id) => store.user(id)).filter(Boolean)
  const followers = new Map()
  for (const u of profiles) {
    for (const targetId of u.following || []) {
      followers.set(targetId, (followers.get(targetId) || 0) + 1)
    }
  }
  return profiles.map((u) => ({
    ...publicUser(u),
    visible: u.prefs?.visible !== false,
    followers: followers.get(u.id) || 0,
    followingCount: (u.following || []).length,
  }))
}

// ============================================================================
// 5. EXPRESS + SOCKET.IO INITIALIZATION
// ============================================================================

const app = express()
const httpServer = createServer(app)

const corsOptions = {
  origin: (origin, cb) => {
    if (!origin || CORS_ORIGIN === '*') return cb(null, true)
    const allowed = CORS_ORIGIN.split(',').map((s) => s.trim())
    cb(null, allowed.includes(origin))
  },
  credentials: true,
}

const io = new Server(httpServer, {
  cors: corsOptions,
  maxHttpBufferSize: 1_000_000, // 1MB for live audio chunks & camera frames
})

app.disable('x-powered-by')
app.use(cors(corsOptions))
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff')
  next()
})
app.use(express.json({ limit: '512kb' }))

function updateUser(id) {
  const u = store.user(id)
  if (!u) return
  io.to(channel(id)).emit('me', { ...u, history: store.history(id) })
}

function updateInbox(id) {
  io.to(channel(id)).emit('messages', store.chats(id))
}

function refreshPeople() {
  io.emit(
    'people',
    listPeople().map(({ visible, ...p }) => ({
      ...p,
      online: Boolean(visible && io.sockets.adapter.rooms.has(channel(p.id))),
    })),
  )
}

// ============================================================================
// 6. REAL-TIME GAMES ENGINE
// ============================================================================

const between = (a, min, max) => Number.isInteger(a) && a >= min && a <= max
const compareScores = (s) => (s[0] === s[1] ? -1 : Number(s[1] > s[0]))

function createBoard(kind) {
  const deck = Array.from({ length: 12 }, (_, i) => Math.floor(i / 2))
  for (let i = 11; i; i--) {
    const j = randomInt(i + 1)
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return {
    kind,
    turn: 0,
    scores: [0, 0],
    moves: 0,
    result: null,
    roll: 0,
    subtotal: 0,
    grid: Array(kind === 3 ? 9 : 12).fill(null),
    flipped: [],
    deck,
    choices: [null, null],
    shots: [],
  }
}

function applyGameMove(b, p, a) {
  if (b.result !== null || b.reveal || (b.kind !== 1 && b.turn !== p))
    return false
  if (b.kind === 0) {
    if (a === 'roll') {
      b.roll = randomInt(1, 7)
      if (b.roll === 1) {
        b.turn = 1 - p
        b.subtotal = 0
      } else b.subtotal += b.roll
      if (b.scores[p] + b.subtotal >= 21) {
        b.scores[p] += b.subtotal
        b.subtotal = 0
        b.result = p
      }
    } else if (a === 'hold' && b.subtotal) {
      b.scores[p] += b.subtotal
      b.subtotal = 0
      b.turn = 1 - p
      b.roll = 0
    } else return false
  } else if (b.kind === 1) {
    if (!between(a, 0, 2) || b.choices[p] != null) return false
    b.choices[p] = a
    if (b.choices[1 - p] != null) {
      const kick = b.choices[b.turn]
      const saveChoice = b.choices[1 - b.turn]
      b.scores[b.turn] += Number(kick !== saveChoice)
      b.shots.push({ kick, save: saveChoice, player: b.turn })
      b.turn = 1 - b.turn
      b.choices = [null, null]
      if (b.shots.length === 6) b.result = compareScores(b.scores)
    }
  } else if (b.kind === 2) {
    if (!between(a, 0, 11) || b.grid[a] !== null) return false
    b.grid[a] = b.deck[a]
    b.flipped.push(a)
    if (b.flipped.length === 2) {
      if (b.grid[a] === b.grid[b.flipped[0]]) {
        b.scores[p]++
        b.flipped = []
        if (!b.grid.includes(null)) b.result = compareScores(b.scores)
      } else b.reveal = true
    }
  } else {
    if (!between(a, 0, 8) || b.grid[a] != null) return false
    b.grid[a] = p
    b.turn = 1 - p
    b.line = xoLines.find((line) => line.every((cell) => b.grid[cell] === p))
    if (b.line) b.result = p
    else if (!b.grid.includes(null)) b.result = -1
  }
  b.moves++
  return true
}

function botMove(b) {
  if (b.kind === 0) return b.subtotal >= 7 ? 'hold' : 'roll'
  if (b.kind === 1) return randomInt(3)
  const available = b.grid
    .map((n, i) => (n === null ? i : -1))
    .filter((i) => i >= 0)
  if (b.kind === 3) {
    for (const p of [1, 0]) {
      const win = xoLines.find(
        (line) =>
          line.filter((i) => b.grid[i] === p).length === 2 &&
          line.some((i) => b.grid[i] === null),
      )
      if (win) return win.find((i) => b.grid[i] === null)
    }
  }
  return available[randomInt(available.length)]
}

function settleGame(ids, result, fee, kind) {
  store.transaction(() =>
    ids.forEach((id, i) => {
      if (!id) return
      const u = store.user(id)
      if (!u) return
      if (result === i) {
        u.wins++
        u.xp += 20
      }
      store.change(u, result < 0 ? 0 : i === result ? fee : -fee, 'game', {
        kind,
        other: ids[1 - i],
        result: result < 0 ? 'draw' : result === i ? 'win' : 'loss',
      })
    }),
  )
  ids.forEach((id) => id && updateUser(id))
  refreshPeople()
}

function createGamesEngine(onMatched) {
  const active = new Map()
  const queue = new Map()

  function counts() {
    const result = [0, 0, 0, 0]
    for (const g of active.values()) result[g.state.kind]++
    return result
  }

  function snapshot(m, p) {
    const { deck, choices, ...visible } = m.state
    return {
      ...visible,
      player: p,
      players: m.users.map((s) => s?.uid || 0),
      fee: m.fee,
      id: m.id,
      waiting: m.waiting,
      deadline: m.deadline,
      chosen: choices[p] !== null,
    }
  }

  function emitGame(m) {
    m.users.forEach((s, p) => s?.emit('game', snapshot(m, p)))
  }

  function finish(m, reason) {
    clearTimeout(m.timer)
    m.state.reason = reason
    m.users.forEach((s) => {
      if (s) active.delete(s.uid)
    })
    if (queue.delete(m.id)) onMatched(m.id)
    io.emit('counts', counts())
    if (!m.waiting) {
      settleGame(
        m.users.map((s) => s?.uid),
        m.state.result,
        m.fee,
        m.state.kind,
      )
    }
    emitGame(m)
  }

  function schedule(m) {
    clearTimeout(m.timer)
    const b = m.state
    if (b.result !== null) return finish(m, 'over')
    const isBot =
      !m.users[1] && (b.kind === 1 ? b.choices[1] === null : b.turn === 1)
    const ms = b.reveal ? 1150 : isBot ? 950 : 45000
    m.deadline = Date.now() + ms
    m.timer = setTimeout(() => {
      if (b.reveal) {
        b.flipped.forEach((i) => (b.grid[i] = null))
        b.flipped = []
        b.reveal = false
        b.turn = 1 - b.turn
      } else if (isBot) applyGameMove(b, 1, botMove(b))
      else {
        b.result =
          b.kind === 1
            ? b.choices[0] !== null
              ? 0
              : b.choices[1] !== null
                ? 1
                : -1
            : 1 - b.turn
        return finish(m, 'timeout')
      }
      schedule(m)
    }, ms)
    emitGame(m)
  }

  function cancel(s) {
    const m = active.get(s.uid)
    if (!m || !m.users.includes(s)) return
    if (!m.waiting) m.state.result = 1 - m.users.indexOf(s)
    finish(m, 'left')
  }

  return {
    cancel,
    counts,
    reserved: (id) => active.get(id)?.fee || 0,
    play(s, d) {
      const id = s.uid
      const m = active.get(id)
      if (d.action === 'quit') {
        cancel(s)
        return
      }
      if (d.action === 'move') {
        check(
          m &&
            !m.waiting &&
            m.users.includes(s) &&
            applyGameMove(m.state, m.users.indexOf(s), d.value),
          'move',
        )
        schedule(m)
        return
      }
      check(!m, 'playing')
      check(between(d.kind, 0, 3) && gameFees.includes(d.fee), 'invalid')
      check(balance(id) >= d.fee, 'funds')
      let other
      if (d.invite) other = queue.get(d.invite)
      else if (d.action === 'online') {
        other = [...queue.values()].find(
          (x) =>
            x.fee === d.fee &&
            x.state.kind === d.kind &&
            !x.private &&
            !blocked(id, x.users[0].uid),
        )
      }
      if (d.invite || other) {
        check(
          other &&
            other.fee === d.fee &&
            other.state.kind === d.kind &&
            !blocked(id, other.users[0].uid),
          'expired',
        )
        queue.delete(other.id)
        onMatched(other.id)
        other.users.push(s)
        active.set(id, other)
        other.waiting = false
        io.emit('counts', counts())
        schedule(other)
        return
      }
      const g = {
        state: createBoard(d.kind),
        users: [s],
        id: randomUUID(),
        fee: d.fee,
        waiting: d.action !== 'bot',
        private: d.action === 'friend',
      }
      active.set(id, g)
      io.emit('counts', counts())
      if (g.waiting) {
        queue.set(g.id, g)
        emitGame(g)
        if (d.action === 'friend') {
          return { invite: g.id, fee: g.fee, kind: g.state.kind }
        }
      } else {
        g.users.push(null)
        schedule(g)
      }
    },
  }
}

// ============================================================================
// 7. LIVE ROOMS, LIVE AUDIO ENGINE & FRAME-BY-FRAME CAMERA/FACE STREAM ENGINE
// ============================================================================

const roomsMap = new Map()
const games = createGamesEngine((id) => expireChallenge(id))

function createRoomRecord(host, title, kind) {
  const id = randomUUID()
  const room = {
    id,
    kind, // 'audio' | 'video'
    title,
    host,
    createdAt: Date.now(),
    style: 0,
    backdrop: null,
    received: {},
    support: {},
    likes: 0,
    seats: Array(kind === 'audio' ? 8 : 1).fill(null),
    requests: [],
    locked: [],
    mute: [],
    guests: new Set(),
    banned: [],
    comments: [],
    chat: true,
    pk: null,
    approval: true,
    // Live Audio state per publisher UID
    audioState: new Map(), // uid -> { micOn, level, codec, lastChunkAt, chunksCount, httpListeners: Set<res> }
    // Live Camera & Face Frame-by-Frame state per publisher UID
    cameraState: new Map(), // uid -> { cameraOn, facingMode, faceDetected, faceBox, width, height, seq, fps, lastFrameAt, mime, latestFrame: Buffer, history: [], mjpegListeners: Set<res> }
  }
  roomsMap.set(id, room)
  return room
}

function briefRoom(r) {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    host: r.host,
    count: r.guests.size,
    pk: Boolean(r.pk),
    createdAt: r.createdAt,
  }
}

function listRooms(kind = null) {
  return [...roomsMap.values()]
    .filter((r) => !kind || r.kind === kind)
    .sort((a, b) => b.guests.size - a.guests.size || b.createdAt - a.createdAt)
    .map(briefRoom)
}

function serializeAudioState(r) {
  const speakers = []
  for (const [uid, st] of r.audioState.entries()) {
    speakers.push({
      uid,
      micOn: st.micOn,
      mutedByHost: r.mute.includes(uid),
      level: st.level,
      codec: st.codec,
      lastChunkAt: st.lastChunkAt,
      chunksCount: st.chunksCount,
      streamUrl: `/api/audio/rooms/${r.id}/stream/${uid}`,
    })
  }
  return {
    roomId: r.id,
    kind: r.kind,
    host: r.host,
    seats: r.seats,
    muted: r.mute,
    speakers,
    listenersCount: r.guests.size,
  }
}

function serializeCameraState(r) {
  const broadcasters = []
  for (const [uid, st] of r.cameraState.entries()) {
    broadcasters.push({
      uid,
      cameraOn: st.cameraOn,
      facingMode: st.facingMode,
      faceDetected: st.faceDetected,
      faceBox: st.faceBox,
      width: st.width,
      height: st.height,
      seq: st.seq,
      fps: st.fps,
      lastFrameAt: st.lastFrameAt,
      mime: st.mime,
      frameUrl: `/api/camera/rooms/${r.id}/frame/${uid}`,
      streamUrl: `/api/camera/rooms/${r.id}/stream/${uid}`,
    })
  }
  return {
    roomId: r.id,
    kind: r.kind,
    host: r.host,
    broadcasters,
    viewersCount: r.guests.size,
  }
}

function broadcastRoom(r, refreshList = false) {
  const audioLevels = {}
  for (const [uid, st] of r.audioState.entries()) {
    audioLevels[uid] = st.micOn && !r.mute.includes(uid) ? st.level : 0
  }
  const cameras = {}
  for (const [uid, st] of r.cameraState.entries()) {
    cameras[uid] = {
      cameraOn: st.cameraOn,
      facingMode: st.facingMode,
      faceDetected: st.faceDetected,
      faceBox: st.faceBox,
      seq: st.seq,
      fps: st.fps,
      lastFrameAt: st.lastFrameAt,
    }
  }
  io.to(r.id).emit('room', {
    ...briefRoom(r),
    style: r.style,
    received: r.received,
    support: r.support,
    likes: r.likes,
    seats: r.seats,
    locked: r.locked,
    chat: r.chat,
    requests: r.requests,
    mute: r.mute,
    approval: r.approval,
    pk: r.pk,
    comments: r.comments,
    members: [...new Set([...r.guests].map((s) => s.uid))],
    speaking: [...r.guests].filter((s) => s.publishing).map((s) => s.uid),
    audioLevels,
    cameras,
  })
  if (refreshList) io.emit('rooms', listRooms())
}

function ensureAudioEntry(r, uid) {
  let st = r.audioState.get(uid)
  if (!st) {
    st = {
      micOn: true,
      level: 0,
      codec: 'audio/webm;codecs=opus',
      lastChunkAt: 0,
      chunksCount: 0,
      httpListeners: new Set(),
    }
    r.audioState.set(uid, st)
  }
  return st
}

function ensureCameraEntry(r, uid) {
  let st = r.cameraState.get(uid)
  if (!st) {
    st = {
      cameraOn: false,
      facingMode: 'user',
      faceDetected: false,
      faceBox: null,
      width: 0,
      height: 0,
      seq: 0,
      fps: 0,
      lastFrameAt: 0,
      mime: 'image/jpeg',
      latestFrame: null,
      history: [],
      mjpegListeners: new Set(),
    }
    r.cameraState.set(uid, st)
  }
  return st
}

function closeMediaStreamsForUser(r, uid) {
  const ast = r.audioState.get(uid)
  if (ast) {
    for (const res of ast.httpListeners) {
      try {
        res.end()
      } catch {}
    }
    ast.httpListeners.clear()
    r.audioState.delete(uid)
  }
  const cst = r.cameraState.get(uid)
  if (cst) {
    for (const res of cst.mjpegListeners) {
      try {
        res.end()
      } catch {}
    }
    cst.mjpegListeners.clear()
    r.cameraState.delete(uid)
  }
}

function unpublishSocket(s, r) {
  if (!s.publishing) return
  s.publishing = false
  s.relays?.clear()
  closeMediaStreamsForUser(r, s.uid)
  io.to(r.id).emit('gone', s.id, s.uid, false)
  io.to(r.id).emit('camera:stop', { uid: s.uid })
  io.to(r.id).emit('audio:unpublish', { uid: s.uid })
}

function clearSeat(r, id) {
  r.seats = r.seats.map((a) => (a === id ? null : a))
  r.requests = r.requests.filter((a) => a.uid !== id)
  r.mute = r.mute.filter((a) => a !== id)
  if (r.pk?.other === id) r.pk = null
  for (const g of r.guests) if (g.uid === id) unpublishSocket(g, r)
}

function leaveRoom(s) {
  const r = roomsMap.get(s.live)
  if (!r) return
  unpublishSocket(s, r)
  for (const g of r.guests) g.relays?.delete(s.id)
  s.to(r.id).emit('gone', s.id, s.uid, true)
  s.leave(r.id)
  r.guests.delete(s)
  s.live = null
  if (r.host === s.uid) {
    for (const uid of [...r.audioState.keys(), ...r.cameraState.keys()]) {
      closeMediaStreamsForUser(r, uid)
    }
    roomsMap.delete(r.id)
    for (const g of r.guests) {
      g.emit('closed')
      g.live = null
      g.publishing = false
      g.leave(r.id)
    }
    io.emit('rooms', listRooms())
    return
  }
  clearSeat(r, s.uid)
  broadcastRoom(r, true)
}

function addComment(r, c) {
  r.comments = r.comments.slice(-59)
  r.comments.push(c)
}

function expireChallenge(id) {
  for (const r of roomsMap.values()) {
    const c = r.comments.find((item) => item.match?.invite === id)
    if (c) {
      c.closed = true
      broadcastRoom(r)
    }
  }
}

function styleRoom(r, d) {
  check([0, 1, 2, 3, 4].includes(d.style), 'invalid')
  if (d.style === 4) {
    const a = Buffer.isBuffer(d.jpeg) ? d.jpeg : Buffer.from(d.jpeg || [])
    check(isJpeg(a, 275000), 'invalid')
    r.backdrop = a
    r.style = '/api/backdrop/' + r.id + '?v=' + Date.now()
  } else {
    r.style = d.style
    r.backdrop = null
  }
}

function pushAudioChunk(r, uid, senderSocket, chunkBuf, mime = 'audio/webm;codecs=opus') {
  if (!Buffer.isBuffer(chunkBuf) || !chunkBuf.length || chunkBuf.length > 120000)
    return false
  const st = ensureAudioEntry(r, uid)
  st.micOn = true
  st.codec = String(mime || 'audio/webm;codecs=opus').slice(0, 80)
  st.lastChunkAt = Date.now()
  st.chunksCount++

  // Push to HTTP live audio listeners
  for (const res of st.httpListeners) {
    try {
      res.write(chunkBuf)
    } catch {
      st.httpListeners.delete(res)
    }
  }

  // Broadcast to Socket.IO room listeners (excluding sender)
  const payload = {
    uid,
    from: senderSocket?.id || null,
    mime: st.codec,
    seq: st.chunksCount,
    ts: st.lastChunkAt,
    data: chunkBuf,
  }
  if (senderSocket) senderSocket.to(r.id).emit('audio:chunk', payload)
  else io.to(r.id).emit('audio:chunk', payload)
  return true
}

function pushCameraFrame(r, uid, senderSocket, frameBuf, meta = {}) {
  if (!isImageFrame(frameBuf, 280000)) return null
  const now = Date.now()
  const st = ensureCameraEntry(r, uid)
  const dt = st.lastFrameAt ? Math.max(1, now - st.lastFrameAt) : 125
  st.fps = Math.min(30, Math.round(1000 / dt))
  st.cameraOn = true
  st.seq++
  st.lastFrameAt = now
  st.facingMode = meta.facingMode === 'environment' ? 'environment' : 'user'
  st.faceDetected = Boolean(meta.faceDetected)
  st.faceBox = meta.faceBox || null
  st.width = Number(meta.width) || st.width || 480
  st.height = Number(meta.height) || st.height || 640
  st.mime = frameBuf[0] === 0xff ? 'image/jpeg' : 'image/webp'
  st.latestFrame = frameBuf
  st.history = [
    ...st.history.slice(-29),
    {
      seq: st.seq,
      ts: now,
      bytes: frameBuf.length,
      facingMode: st.facingMode,
      faceDetected: st.faceDetected,
      faceBox: st.faceBox,
    },
  ]

  // Push live frame-by-frame to HTTP MJPEG stream subscribers
  if (st.mjpegListeners.size > 0) {
    const header =
      `--lumaframe\r\n` +
      `Content-Type: ${st.mime}\r\n` +
      `Content-Length: ${frameBuf.length}\r\n` +
      `X-Frame-Seq: ${st.seq}\r\n\r\n`
    for (const res of st.mjpegListeners) {
      try {
        res.write(header)
        res.write(frameBuf)
        res.write('\r\n')
      } catch {
        st.mjpegListeners.delete(res)
      }
    }
  }

  // Push live frame-by-frame to Socket.IO viewers
  const packet = {
    uid,
    seq: st.seq,
    ts: now,
    fps: st.fps,
    mime: st.mime,
    facingMode: st.facingMode,
    faceDetected: st.faceDetected,
    faceBox: st.faceBox,
    width: st.width,
    height: st.height,
    frame: frameBuf,
  }
  if (senderSocket) senderSocket.to(r.id).emit('camera:frame', packet)
  else io.to(r.id).emit('camera:frame', packet)
  return st
}

function handleRoomAction(s, d) {
  const id = s.uid
  const op = d.op
  if (op === 'leave') return leaveRoom(s)

  if (op === 'create' || op === 'join') {
    check(
      !s.live &&
        !(op === 'create' && [...roomsMap.values()].some((r) => r.host === id)),
      'busy',
    )
    const r =
      op === 'join'
        ? roomsMap.get(d.id)
        : createRoomRecord(
            id,
            clean(d.title, 48),
            d.kind === 'audio' ? 'audio' : 'video',
          )
    check(r, 'expired')
    if (op === 'create' && r.kind === 'audio' && d.style) {
      try {
        styleRoom(r, d)
      } catch (err) {
        roomsMap.delete(r.id)
        throw err
      }
    }
    check(!blocked(r.host, id) && !r.banned.includes(id), 'blocked')
    check(![...r.guests].some((g) => g.uid === id), 'busy')
    s.join(r.id)
    r.guests.add(s)
    s.live = r.id
    broadcastRoom(r, true)

    // Notify existing publishers to establish WebRTC offers & send latest camera frames immediately
    for (const g of r.guests) {
      if (g !== s && g.publishing) g.emit('offerTo', s.id)
    }
    for (const [uid, cst] of r.cameraState.entries()) {
      if (cst.cameraOn && cst.latestFrame) {
        s.emit('camera:frame', {
          uid,
          seq: cst.seq,
          ts: cst.lastFrameAt,
          fps: cst.fps,
          mime: cst.mime,
          facingMode: cst.facingMode,
          faceDetected: cst.faceDetected,
          faceBox: cst.faceBox,
          width: cst.width,
          height: cst.height,
          frame: cst.latestFrame,
        })
      }
    }
    return
  }

  const r = roomsMap.get(s.live)
  check(r, 'expired')
  const isHost = id === r.host
  const onStage = isHost || r.seats.includes(id)
  const validSeat = (i) => Number.isInteger(i) && i >= 0 && i < r.seats.length
  const target = d.to

  switch (op) {
    case 'relay': {
      const sender = [...r.guests].find(
        (g) => g.uid === target && g.publishing && g !== s,
      )
      check(
        sender && Array.isArray(d.types) && d.types.length <= 8,
        'expired',
      )
      sender.relays ??= new Set()
      if (!sender.relays.has(s.id)) {
        check(sender.relays.size < 16, 'busy')
        sender.relays.add(s.id)
        sender.emit('relay', { target: s.id, types: d.types })
      }
      return
    }
    case 'publish':
      check(onStage && !r.mute.includes(id), 'blocked')
      if (s.publishing) unpublishSocket(s, r)
      s.publishing = true
      ensureAudioEntry(r, id).micOn = true
      for (const g of r.guests) if (g !== s) s.emit('offerTo', g.id)
      io.to(r.id).emit('audio:publish', { uid: id })
      break
    case 'stopMedia':
      unpublishSocket(s, r)
      break
    case 'comment':
      check(r.chat || isHost, 'blocked')
      addComment(r, { uid: id, text: clean(d.text, 200) })
      break
    case 'like':
      r.likes++
      io.to(r.id).emit('heart', r.likes)
      return
    case 'seat': {
      check(!r.pk || r.seats[0] === id, 'busy')
      if (onStage && !isHost) {
        clearSeat(r, id)
        break
      }
      check(
        !onStage &&
          validSeat(d.index) &&
          !r.locked.includes(d.index) &&
          !r.seats[d.index],
        'busy',
      )
      r.requests = r.requests.filter((q) => q.uid !== id)
      if (r.approval) r.requests.push({ uid: id, index: d.index })
      else r.seats[d.index] = id
      break
    }
    case 'withdraw':
      clearSeat(r, id)
      break
    case 'answer': {
      check(isHost, 'blocked')
      const q = r.requests.find((item) => item.uid === target)
      check(q, 'expired')
      if (d.allow) {
        check(
          !r.pk && !r.seats[q.index] && !r.locked.includes(q.index),
          'busy',
        )
        r.seats[q.index] = target
      }
      r.requests = r.requests.filter((a) => a.uid !== target)
      break
    }
    case 'theme':
      check(isHost && r.kind === 'audio', 'blocked')
      styleRoom(r, d)
      break
    case 'liveSettings':
      check(isHost, 'blocked')
      if (d.option === 'chat' || d.option === 'approval')
        r[d.option] = !r[d.option]
      else if (d.option === 'title') r.title = clean(d.title, 48)
      break
    case 'lock':
      check(isHost && validSeat(d.index) && !r.seats[d.index], 'blocked')
      r.locked = r.locked.includes(d.index)
        ? r.locked.filter((x) => x !== d.index)
        : [...r.locked, d.index]
      break
    case 'mute':
      check(isHost && r.seats.includes(target) && target, 'blocked')
      if (r.mute.includes(target)) {
        r.mute = r.mute.filter((a) => a !== target)
      } else {
        r.mute.push(target)
        for (const g of r.guests) if (g.uid === target) unpublishSocket(g, r)
      }
      io.to(r.id).emit('audio:mute', {
        uid: target,
        muted: r.mute.includes(target),
      })
      break
    case 'remove':
      check(isHost && target !== id, 'blocked')
      clearSeat(r, target)
      if (d.ban) {
        r.banned.push(target)
        for (const g of r.guests) {
          if (g.uid === target) {
            g.emit('closed')
            leaveRoom(g)
          }
        }
      }
      break
    case 'pk': {
      check(isHost && r.kind === 'video' && !r.pk, 'busy')
      const other = r.seats[0]
      check(other, 'guest')
      const pk = {
        other,
        ends: Date.now() + 60000,
        scores: [0, 0],
        sides: [{}, {}],
      }
      r.pk = pk
      setTimeout(() => {
        if (r.pk !== pk || !roomsMap.has(r.id)) return
        r.pk = null
        addComment(r, {
          uid: r.host,
          text:
            pk.scores[0] === pk.scores[1]
              ? 'PK • تعادل 🤝'
              : 'PK • 🏆 ' +
                (store.user(pk.scores[0] > pk.scores[1] ? r.host : other)
                  ?.name || ''),
        })
        broadcastRoom(r, true)
      }, 60000).unref()
      break
    }
    case 'gift': {
      const g = gifts[d.gift]
      check(
        Number.isInteger(d.gift) && g && [1, 5, 10].includes(d.qty),
        'invalid',
      )
      check(
        target &&
          id !== target &&
          (r.host === target ||
            r.pk?.other === target ||
            r.seats.includes(target)) &&
          !blocked(id, target),
        'invalid',
      )
      const price = g.price * d.qty
      const u = store.user(id)
      const receiver = store.user(target)
      check(u && receiver, 'invalid')
      const paid = Boolean(d.paid)
      check(
        paid
          ? (u.paid || 0) >= price
          : balance(id) - games.reserved(id) >= price,
        'funds',
      )
      const event = {
        paid,
        uid: id,
        to: target,
        gift: d.gift,
        qty: d.qty,
        level: u.level,
        nonce: randomUUID(),
      }
      store.transaction(() => {
        u.xp += Math.max(1, Math.floor(price / 10))
        receiver.likes = (receiver.likes || 0) + d.qty
        if (paid) {
          u.paid -= price
          receiver.received = (receiver.received || 0) + price
          store.change(u, 0, 'sent', event)
          store.change(receiver, 0, 'received', event)
        } else {
          store.change(u, -price, 'sent', event)
          store.change(receiver, price, 'received', event)
        }
      })
      r.received[target] = (r.received[target] || 0) + price
      r.support[id] = (r.support[id] || 0) + price
      if (r.pk && [r.host, r.pk.other].includes(target)) {
        const side = Number(target !== r.host)
        r.pk.scores[side] += price
        r.pk.sides[side][id] = (r.pk.sides[side][id] || 0) + price
      }
      updateUser(id)
      updateUser(target)
      refreshPeople()
      io.to(r.id).emit('gift', event)
      addComment(r, event)
      break
    }
    default:
      check(false, 'invalid')
  }
  broadcastRoom(r, ['pk', 'liveSettings', 'remove'].includes(op))
}

// ============================================================================
// 8. ALL HTTP REST API ROUTES (AUTH, USERS, ROOMS, LIVE AUDIO, CAMERA/FACE)
// ============================================================================

// --- Health & Server Config ---
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    name: 'Luma Server',
    storage: store.engine,
    uptime: Math.floor(process.uptime()),
    telegramMode,
    canCharge,
    activeRooms: roomsMap.size,
    onlineSockets: io.sockets.sockets.size,
    timestamp: Date.now(),
  })
})

app.get('/api/config', (req, res) => {
  res.json({
    telegramMode,
    canCharge,
    canConnect: Boolean(PUBLIC_URL),
    bot: BOT_USERNAME?.replace(/^@/, '') || '',
    app: APP_SHORT_NAME || '',
    iceServers,
    media: {
      audioChunkMaxBytes: 120000,
      cameraFrameMaxBytes: 280000,
      recommendedFps: 8,
    },
  })
})

app.get('/api/gifts', (req, res) => {
  res.json({ gifts, packs })
})

app.get('/tonconnect-manifest.json', (req, res) => {
  const url = PUBLIC_URL?.replace(/\/$/, '')
  if (!url) return res.sendStatus(404)
  res.json({ url, name: 'Luma', iconUrl: url + '/icon.png' })
})

// --- Session & Auth ---
app.post('/api/session', (req, res) => {
  if (telegramMode) {
    const launch = validateTelegramLaunch(req.body?.initData, BOT_TOKEN)
    if (!launch) return res.status(401).json({ error: 'telegram' })
    const id = getOrCreateTelegramAccount(launch.account)
    const token = randomBytes(32).toString('hex')
    telegramSessions.set(token, {
      id,
      tg: String(launch.account.id),
      expires: Date.now() + 86400000,
    })
    return res.set('Cache-Control', 'no-store').json({
      id,
      token,
      start: launch.start,
      canCharge,
      canConnect: Boolean(PUBLIC_URL),
      bot: BOT_USERNAME?.replace(/^@/, '') || '',
      app: APP_SHORT_NAME || '',
    })
  }

  // Standalone server mode (no dummy users, no fake DMs)
  const existingToken = extractToken(req)
  const existingId = resolveUserIdFromToken(existingToken)
  if (existingId && store.user(existingId)) {
    return res.set('Cache-Control', 'no-store').json({
      id: existingId,
      token: existingToken,
      canCharge: false,
      canConnect: Boolean(PUBLIC_URL),
    })
  }

  const token = randomBytes(32).toString('hex')
  const requestedName =
    typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 28)
      : ''
  const requestedFlag =
    typeof req.body?.flag === 'string' && req.body.flag.trim()
      ? req.body.flag.trim().slice(0, 8)
      : '🌐'
  const id = store.transaction(() => {
    const temp = createProfile(requestedName || 'مستخدم', randomInt(9), requestedFlag)
    const uid = store.createAccount(token, temp)
    if (!requestedName) {
      const u = store.user(uid)
      u.name = `مستخدم ${uid}`
      store.save(u)
    }
    return uid
  })

  res.cookie('luma', token, {
    httpOnly: true,
    sameSite: CORS_ORIGIN === '*' ? 'lax' : 'none',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    maxAge: 365 * 86400 * 1000,
  })
  res.set('Cache-Control', 'no-store').json({
    id,
    token,
    canCharge: false,
    canConnect: Boolean(PUBLIC_URL),
  })
})

// --- User Profile & Photos ---
app.get('/api/me', requireAuth, (req, res) => {
  res.json({ ...store.user(req.uid), history: store.history(req.uid) })
})

app.patch('/api/me', requireAuth, (req, res) => {
  try {
    const u = store.user(req.uid)
    if (req.body?.name !== undefined) u.name = clean(req.body.name, 28)
    if (req.body?.bio !== undefined)
      u.bio = String(req.body.bio || '').trim().slice(0, 120)
    if (req.body?.flag !== undefined) u.flag = clean(req.body.flag, 8)
    if (
      req.body?.pic !== undefined &&
      Number.isInteger(req.body.pic) &&
      req.body.pic >= 0 &&
      req.body.pic <= 8
    ) {
      u.pic = req.body.pic
    }
    store.save(u)
    updateUser(req.uid)
    refreshPeople()
    res.json({ ok: true, user: store.user(req.uid) })
  } catch (e) {
    res.status(400).json({ error: e.client || 'invalid' })
  }
})

app.post(
  '/api/me/photo',
  requireAuth,
  express.raw({ type: 'image/jpeg', limit: '100kb' }),
  (req, res) => {
    const buf = Buffer.isBuffer(req.body) ? req.body : null
    if (!isJpeg(buf, 92000)) return res.status(400).json({ error: 'invalid' })
    store.setPhoto(req.uid, buf)
    const u = store.user(req.uid)
    u.pic = '/api/photo/' + req.uid + '?v=' + Date.now()
    store.save(u)
    updateUser(req.uid)
    refreshPeople()
    res.json({ ok: true, pic: u.pic })
  },
)

app.get('/api/photo/:id', (req, res) => {
  const image = store.getPhoto(req.params.id)
  if (!image) return res.sendStatus(404)
  res
    .set({
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=3600',
      'Content-Security-Policy': "default-src 'none'",
    })
    .send(image)
})

app.get('/api/users', requireAuth, (req, res) => {
  res.json(
    listPeople().map(({ visible, ...p }) => ({
      ...p,
      online: Boolean(visible && io.sockets.adapter.rooms.has(channel(p.id))),
    })),
  )
})

app.get('/api/users/:id', requireAuth, (req, res) => {
  const u = store.user(Number(req.params.id))
  if (!u) return res.sendStatus(404)
  res.json({
    ...publicUser(u),
    online: Boolean(
      u.prefs?.visible !== false && io.sockets.adapter.rooms.has(channel(u.id)),
    ),
  })
})

// --- Direct Messages ---
app.get('/api/messages', requireAuth, (req, res) => {
  res.json(store.chats(req.uid))
})

app.post('/api/messages', requireAuth, (req, res) => {
  try {
    const to = Number(req.body?.to)
    check(Number.isSafeInteger(to) && to !== req.uid && store.user(to), 'invalid')
    check(!blocked(req.uid, to) && store.user(to).prefs.messages, 'blocked')
    const text = clean(req.body?.text, 1000)
    store.send(req.uid, to, text)
    updateInbox(req.uid)
    updateInbox(to)
    res.json({ ok: true })
  } catch (e) {
    res.status(400).json({ error: e.client || 'invalid' })
  }
})

app.post('/api/messages/:senderId/seen', requireAuth, (req, res) => {
  const sender = Number(req.params.senderId)
  if (!Number.isSafeInteger(sender)) return res.sendStatus(400)
  store.seen(req.uid, sender)
  updateInbox(req.uid)
  updateInbox(sender)
  res.json({ ok: true })
})

// --- Live Rooms (General) ---
app.get('/api/rooms', (req, res) => {
  const kind =
    req.query.kind === 'audio' || req.query.kind === 'video'
      ? req.query.kind
      : null
  res.json(listRooms(kind))
})

app.get('/api/rooms/:id', (req, res) => {
  const r = roomsMap.get(req.params.id)
  if (!r) return res.sendStatus(404)
  res.json({
    ...briefRoom(r),
    seats: r.seats,
    locked: r.locked,
    mute: r.mute,
    likes: r.likes,
    chat: r.chat,
    approval: r.approval,
    audio: serializeAudioState(r),
    camera: serializeCameraState(r),
  })
})

app.get('/api/backdrop/:id', (req, res) => {
  const jpeg = roomsMap.get(req.params.id)?.backdrop
  if (!jpeg) return res.sendStatus(404)
  res
    .set({
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'",
    })
    .send(jpeg)
})

app.get('/api/games/counts', (req, res) => {
  res.json({ counts: games.counts() })
})

// ============================================================================
// 9. LIVE AUDIO ROUTES (مسارات سماع الصوت لايفات وكل شيء حول الصوت)
// ============================================================================

app.get('/api/audio/ice', (req, res) => {
  res.json({ iceServers })
})

app.get('/api/audio/rooms', (req, res) => {
  const rooms = [...roomsMap.values()].map((r) => ({
    ...briefRoom(r),
    audio: serializeAudioState(r),
  }))
  res.json(rooms)
})

app.get('/api/audio/rooms/:roomId/state', (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  res.json(serializeAudioState(r))
})

app.get('/api/audio/rooms/:roomId/speakers', (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  res.json(serializeAudioState(r).speakers)
})

app.post('/api/audio/rooms/:roomId/mic', requireAuth, (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  const onStage = r.host === req.uid || r.seats.includes(req.uid)
  if (!onStage || r.mute.includes(req.uid))
    return res.status(403).json({ error: 'blocked' })
  const st = ensureAudioEntry(r, req.uid)
  if (typeof req.body?.micOn === 'boolean') st.micOn = req.body.micOn
  if (Number.isFinite(Number(req.body?.level))) {
    st.level = Math.max(0, Math.min(100, Math.round(Number(req.body.level))))
  }
  io.to(r.id).emit('audio:level', {
    uid: req.uid,
    micOn: st.micOn,
    level: st.micOn ? st.level : 0,
  })
  res.json({ ok: true, micOn: st.micOn, level: st.level })
})

app.post('/api/audio/rooms/:roomId/mute', requireAuth, (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  if (r.host !== req.uid) return res.status(403).json({ error: 'blocked' })
  const target = Number(req.body?.to)
  if (!r.seats.includes(target)) return res.status(400).json({ error: 'invalid' })
  if (r.mute.includes(target)) r.mute = r.mute.filter((x) => x !== target)
  else {
    r.mute.push(target)
    for (const g of r.guests) if (g.uid === target) unpublishSocket(g, r)
  }
  io.to(r.id).emit('audio:mute', {
    uid: target,
    muted: r.mute.includes(target),
  })
  broadcastRoom(r)
  res.json({ ok: true, muted: r.mute.includes(target) })
})

// HTTP Live Audio Chunk Ingest (raw binary or JSON base64)
app.post(
  '/api/audio/rooms/:roomId/chunk',
  requireAuth,
  express.raw({
    type: ['audio/*', 'application/octet-stream'],
    limit: '128kb',
  }),
  (req, res) => {
    const r = roomsMap.get(req.params.roomId)
    if (!r) return res.sendStatus(404)
    const onStage = r.host === req.uid || r.seats.includes(req.uid)
    if (!onStage || r.mute.includes(req.uid))
      return res.status(403).json({ error: 'blocked' })
    let chunk = null
    let mime = req.headers['content-type'] || 'audio/webm;codecs=opus'
    if (Buffer.isBuffer(req.body)) {
      chunk = req.body
    } else if (typeof req.body?.chunk === 'string') {
      chunk = Buffer.from(req.body.chunk, 'base64')
      mime = req.body.mime || mime
    }
    if (!pushAudioChunk(r, req.uid, null, chunk, mime))
      return res.status(400).json({ error: 'invalid' })
    res.json({ ok: true })
  },
)

// Live HTTP Chunked Audio Listening Stream (سماع البث الصوتي مباشرة عبر HTTP)
app.get('/api/audio/rooms/:roomId/stream/:uid', (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  const uid = Number(req.params.uid)
  const st = ensureAudioEntry(r, uid)
  res.writeHead(200, {
    'Content-Type': st.codec.split(';')[0] || 'audio/webm',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Connection: 'keep-alive',
    'Transfer-Encoding': 'chunked',
  })
  st.httpListeners.add(res)
  req.on('close', () => st.httpListeners.delete(res))
})

// ============================================================================
// 10. LIVE CAMERA & FACE FRAME-BY-FRAME ROUTES (الكاميرا وظهور الوجه لقطة بلقطة)
// ============================================================================

app.get('/api/camera/rooms', (req, res) => {
  const rooms = [...roomsMap.values()]
    .filter((r) => r.kind === 'video' || r.cameraState.size > 0)
    .map((r) => ({
      ...briefRoom(r),
      camera: serializeCameraState(r),
    }))
  res.json(rooms)
})

app.get('/api/camera/rooms/:roomId/state', (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  res.json(serializeCameraState(r))
})

// Upload Live Camera / Face Frame (raw image/jpeg, image/webp, or JSON base64)
app.post(
  '/api/camera/rooms/:roomId/frame',
  requireAuth,
  express.raw({
    type: ['image/jpeg', 'image/webp', 'application/octet-stream'],
    limit: '300kb',
  }),
  (req, res) => {
    const r = roomsMap.get(req.params.roomId)
    if (!r) return res.sendStatus(404)
    const onStage = r.host === req.uid || r.seats.includes(req.uid)
    if (!onStage || r.mute.includes(req.uid))
      return res.status(403).json({ error: 'blocked' })

    let frameBuf = null
    let meta = {}
    if (Buffer.isBuffer(req.body)) {
      frameBuf = req.body
      meta = {
        facingMode: req.headers['x-facing-mode'] || 'user',
        faceDetected: req.headers['x-face-detected'] === 'true',
        width: Number(req.headers['x-frame-width']) || 0,
        height: Number(req.headers['x-frame-height']) || 0,
      }
    } else if (typeof req.body?.frame === 'string') {
      const b64 = req.body.frame.replace(/^data:image\/\w+;base64,/, '')
      frameBuf = Buffer.from(b64, 'base64')
      meta = {
        facingMode: req.body.facingMode,
        faceDetected: req.body.faceDetected,
        faceBox: req.body.faceBox,
        width: req.body.width,
        height: req.body.height,
      }
    }

    const st = pushCameraFrame(r, req.uid, null, frameBuf, meta)
    if (!st) return res.status(400).json({ error: 'invalid' })
    res.json({
      ok: true,
      seq: st.seq,
      fps: st.fps,
      faceDetected: st.faceDetected,
    })
  },
)

// Get Latest Live Camera/Face Snapshot Frame (JPEG/WebP)
app.get('/api/camera/rooms/:roomId/frame/:uid', (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  const st = r.cameraState.get(Number(req.params.uid))
  if (!st?.cameraOn || !st.latestFrame) return res.sendStatus(404)
  res
    .set({
      'Content-Type': st.mime || 'image/jpeg',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Frame-Seq': String(st.seq),
      'X-Facing-Mode': st.facingMode,
      'X-Face-Detected': String(st.faceDetected),
      'Content-Security-Policy': "default-src 'none'",
    })
    .send(st.latestFrame)
})

// Live MJPEG Frame-by-Frame Stream (بث الكاميرا وظهور الوجه لقطة بلقطة مباشرة)
app.get('/api/camera/rooms/:roomId/stream/:uid', (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  const uid = Number(req.params.uid)
  const st = ensureCameraEntry(r, uid)
  res.writeHead(200, {
    'Content-Type': 'multipart/x-mixed-replace; boundary=lumaframe',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    Connection: 'keep-alive',
  })
  // Send latest frame immediately if available
  if (st.cameraOn && st.latestFrame) {
    res.write(
      `--lumaframe\r\nContent-Type: ${st.mime}\r\nContent-Length: ${st.latestFrame.length}\r\nX-Frame-Seq: ${st.seq}\r\n\r\n`,
    )
    res.write(st.latestFrame)
    res.write('\r\n')
  }
  st.mjpegListeners.add(res)
  req.on('close', () => st.mjpegListeners.delete(res))
})

app.post('/api/camera/rooms/:roomId/toggle', requireAuth, (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  const onStage = r.host === req.uid || r.seats.includes(req.uid)
  if (!onStage) return res.status(403).json({ error: 'blocked' })
  const st = ensureCameraEntry(r, req.uid)
  if (typeof req.body?.cameraOn === 'boolean') st.cameraOn = req.body.cameraOn
  if (req.body?.facingMode === 'user' || req.body?.facingMode === 'environment') {
    st.facingMode = req.body.facingMode
  }
  if (!st.cameraOn) {
    st.latestFrame = null
    io.to(r.id).emit('camera:stop', { uid: req.uid })
  } else {
    io.to(r.id).emit('camera:start', {
      uid: req.uid,
      facingMode: st.facingMode,
    })
  }
  broadcastRoom(r)
  res.json({ ok: true, cameraOn: st.cameraOn, facingMode: st.facingMode })
})

app.get('/api/camera/rooms/:roomId/snapshots/:uid', (req, res) => {
  const r = roomsMap.get(req.params.roomId)
  if (!r) return res.sendStatus(404)
  const st = r.cameraState.get(Number(req.params.uid))
  if (!st) return res.json({ uid: Number(req.params.uid), cameraOn: false, history: [] })
  res.json({
    uid: Number(req.params.uid),
    cameraOn: st.cameraOn,
    facingMode: st.facingMode,
    seq: st.seq,
    fps: st.fps,
    faceDetected: st.faceDetected,
    faceBox: st.faceBox,
    history: st.history,
  })
})

// ============================================================================
// 11. TELEGRAM STARS INVOICE & WEBHOOK ROUTES
// ============================================================================

if (telegramMode) {
  function lookupOrder(payment, source) {
    if (
      !payment ||
      payment.currency !== 'XTR' ||
      !Number.isSafeInteger(payment.total_amount) ||
      typeof payment.invoice_payload !== 'string'
    )
      return null
    return store.getOrder(payment.invoice_payload, source, payment.total_amount)
  }

  function acceptPayment(payment, source) {
    return store.transaction(() => {
      const row = lookupOrder(payment, source)
      if (!row || row.charge || !payment.telegram_payment_charge_id) return null
      store.markOrderCharged(row.payload, payment.telegram_payment_charge_id)
      const u = store.user(row.uid)
      u.paid = (u.paid || 0) + row.coin
      store.save(u)
      store.recordEvent(row.uid, row.coin, 'stars', { stars: row.price })
      return row.uid
    })
  }

  app.post('/api/invoice', async (req, res) => {
    const s = getTelegramSession(extractToken(req))
    if (!s || !canCharge) return res.sendStatus(403)
    const pack = req.body?.pack
    if (!Number.isInteger(pack) || !packs[pack]) return res.sendStatus(400)
    if (store.countRecentOrders(s.id, Date.now() - 60000) >= 8)
      return res.sendStatus(429)
    const [coin, , price] = packs[pack]
    const payload = randomBytes(18).toString('hex')
    store.createOrder(payload, s.id, s.tg, coin, price, Date.now())
    try {
      const link = await telegramBot('createInvoiceLink', {
        title: 'Luma • ' + coin,
        description: 'عملات الهدايا في لوما • Gift coins',
        currency: 'XTR',
        provider_token: '',
        payload,
        prices: [{ label: 'Luma', amount: price }],
      })
      res.json({ link })
    } catch {
      res.sendStatus(502)
    }
  })

  app.post('/api/telegram', async (req, res) => {
    if (
      !WEBHOOK_SECRET ||
      req.headers['x-telegram-bot-api-secret-token'] !== WEBHOOK_SECRET
    )
      return res.sendStatus(403)
    const { message: m, pre_checkout_query: q } = req.body || {}
    try {
      if (q) {
        const row = lookupOrder(q, q.from.id)
        const ok = Boolean(
          canCharge && row && !row.charge && Date.now() - row.issued < 3600000,
        )
        await telegramBot('answerPreCheckoutQuery', {
          pre_checkout_query_id: q.id,
          ok,
          ...(!ok && { error_message: 'Please open a new invoice.' }),
        })
      } else if (m?.successful_payment) {
        const uid = acceptPayment(m.successful_payment, m.from.id)
        if (uid) updateUser(uid)
      } else if (
        m?.chat?.type === 'private' &&
        m.text === '/paysupport' &&
        PAYMENT_SUPPORT
      ) {
        await telegramBot('sendMessage', {
          chat_id: m.chat.id,
          text: PAYMENT_SUPPORT,
        })
      } else if (
        m?.chat?.type === 'private' &&
        m.text?.startsWith('/start') &&
        PUBLIC_URL
      ) {
        await telegramBot('sendMessage', {
          chat_id: m.chat.id,
          text: 'أهلاً بك في Luma 💜',
          reply_markup: {
            inline_keyboard: [
              [{ text: 'افتح لوما', web_app: { url: PUBLIC_URL } }],
            ],
          },
        })
      }
      res.sendStatus(200)
    } catch {
      res.sendStatus(503)
    }
  })
}

// ============================================================================
// 12. SOCKET.IO REAL-TIME ENGINE (SIGNALING, LIVE AUDIO, CAMERA FRAME-BY-FRAME)
// ============================================================================

io.use((s, next) => {
  const token =
    s.handshake.auth?.token ||
    s.request.headers.cookie?.match(/(?:^|; *)luma=([a-f0-9]{64})(?:;|$)/)?.[1]
  s.uid = resolveUserIdFromToken(token)
  next(s.uid && store.user(s.uid) ? undefined : new Error('session'))
})

io.on('connection', (s) => {
  const id = s.uid
  s.join(channel(id))
  s.emit('ice', iceServers)
  s.emit('counts', games.counts())
  updateUser(id)
  updateInbox(id)
  refreshPeople()
  s.emit('rooms', listRooms())

  let budget = 100
  const refill = setInterval(() => (budget = 100), 5000)
  let mediaBudget = 3_500_000 // 3.5 MB/sec for audio chunks + frame-by-frame camera
  const resetBandwidth = setInterval(() => (mediaBudget = 3_500_000), 1000)

  // --- WebRTC Signaling (Direct Audio & Video) ---
  s.on('signal', (msg) => {
    if (!msg || budget-- <= -100) return
    const peer = io.sockets.sockets.get(msg.target)
    if (
      !peer ||
      !s.live ||
      peer.live !== s.live ||
      !(
        (msg.owner === s.id && s.publishing) ||
        (msg.owner === peer.id && peer.publishing)
      )
    )
      return
    peer.emit('signal', {
      from: s.id,
      uid: s.uid,
      owner: msg.owner,
      description: msg.description,
      candidate: msg.candidate,
    })
  })

  // --- MediaRecorder Relay Fallback ---
  s.on('segment', (m) => {
    const buf = Buffer.isBuffer(m?.data) ? m.data : null
    if (!buf || (mediaBudget -= buf.length) < 0) return
    const peer = io.sockets.sockets.get(m.target)
    if (
      !s.live ||
      !s.publishing ||
      !peer ||
      s.live !== peer.live ||
      !s.relays?.has(m.target) ||
      buf.length > 65000 ||
      typeof m.mime !== 'string' ||
      m.mime.length > 100
    )
      return
    peer.emit('segment', {
      from: s.id,
      uid: s.uid,
      mime: m.mime,
      video: Boolean(m.video),
      data: buf,
    })
  })

  // --- Real-Time Live Audio Events ---
  s.on('audio:level', ({ level, micOn } = {}) => {
    const r = roomsMap.get(s.live)
    if (!r || !s.publishing) return
    const st = ensureAudioEntry(r, id)
    if (typeof micOn === 'boolean') st.micOn = micOn
    st.level = Math.max(0, Math.min(100, Math.round(Number(level) || 0)))
    s.to(r.id).emit('audio:level', {
      uid: id,
      micOn: st.micOn,
      level: st.micOn ? st.level : 0,
    })
  })

  s.on('audio:chunk', (payload) => {
    const r = roomsMap.get(s.live)
    if (!r || !s.publishing || r.mute.includes(id)) return
    const buf = Buffer.isBuffer(payload?.data)
      ? payload.data
      : payload?.data instanceof ArrayBuffer
        ? Buffer.from(payload.data)
        : null
    if (!buf || (mediaBudget -= buf.length) < 0) return
    pushAudioChunk(r, id, s, buf, payload.mime)
  })

  // --- Real-Time Camera & Face Frame-by-Frame Events (لقطة بلقطة) ---
  s.on('camera:start', ({ facingMode } = {}) => {
    const r = roomsMap.get(s.live)
    if (!r || (r.host !== id && !r.seats.includes(id))) return
    const st = ensureCameraEntry(r, id)
    st.cameraOn = true
    st.facingMode = facingMode === 'environment' ? 'environment' : 'user'
    io.to(r.id).emit('camera:start', { uid: id, facingMode: st.facingMode })
  })

  s.on('camera:stop', () => {
    const r = roomsMap.get(s.live)
    if (!r) return
    const st = r.cameraState.get(id)
    if (st) {
      st.cameraOn = false
      st.latestFrame = null
    }
    io.to(r.id).emit('camera:stop', { uid: id })
  })

  s.on('camera:flip', ({ facingMode } = {}) => {
    const r = roomsMap.get(s.live)
    if (!r) return
    const st = ensureCameraEntry(r, id)
    st.facingMode = facingMode === 'environment' ? 'environment' : 'user'
    io.to(r.id).emit('camera:flip', { uid: id, facingMode: st.facingMode })
  })

  s.on('camera:frame', (payload) => {
    const r = roomsMap.get(s.live)
    if (!r || r.mute.includes(id)) return
    const onStage = r.host === id || r.seats.includes(id)
    if (!onStage) return
    const raw = payload?.frame
    const buf = Buffer.isBuffer(raw)
      ? raw
      : raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)
        ? Buffer.from(raw.buffer || raw)
        : typeof raw === 'string'
          ? Buffer.from(raw.replace(/^data:image\/\w+;base64,/, ''), 'base64')
          : null
    if (!buf || (mediaBudget -= buf.length) < 0) return
    pushCameraFrame(r, id, s, buf, {
      facingMode: payload.facingMode,
      faceDetected: payload.faceDetected,
      faceBox: payload.faceBox,
      width: payload.width,
      height: payload.height,
    })
  })

  s.on('camera:request_frame', ({ uid } = {}) => {
    const r = roomsMap.get(s.live)
    if (!r) return
    const targets = uid ? [Number(uid)] : [...r.cameraState.keys()]
    for (const targetUid of targets) {
      const st = r.cameraState.get(targetUid)
      if (st?.cameraOn && st.latestFrame) {
        s.emit('camera:frame', {
          uid: targetUid,
          seq: st.seq,
          ts: st.lastFrameAt,
          fps: st.fps,
          mime: st.mime,
          facingMode: st.facingMode,
          faceDetected: st.faceDetected,
          faceBox: st.faceBox,
          width: st.width,
          height: st.height,
          frame: st.latestFrame,
        })
      }
    }
  })

  // --- Unified RPC Action Dispatcher ---
  s.on('act', (d, ack) => {
    if (typeof ack !== 'function') return
    try {
      check(--budget > 0, 'slow')
      const u = store.user(id)
      check(u, 'session')
      const { op, to } = d || {}

      if (['follow', 'block', 'report', 'dm', 'seen'].includes(op)) {
        check(Number.isSafeInteger(to) && id !== to && store.user(to), 'invalid')
        if (op === 'block' || op === 'follow') {
          const k = op === 'block' ? 'blocked' : 'following'
          if (op === 'block') u.following = u.following.filter((a) => a !== to)
          else check(!blocked(id, to), 'blocked')
          u[k] = u[k].includes(to)
            ? u[k].filter((a) => a !== to)
            : [...u[k], to]
          store.save(u)
          updateUser(id)
          refreshPeople()
        } else if (op === 'report') {
          store.report(id, to, clean(d.why, 200))
        } else if (op === 'seen') {
          store.seen(id, to)
          updateInbox(id)
          updateInbox(to)
        } else {
          check(!blocked(id, to) && store.user(to).prefs.messages, 'blocked')
          store.send(id, to, clean(d.text, 1000))
          updateInbox(id)
          updateInbox(to)
        }
      } else if (op === 'edit') {
        u.name = clean(d.name, 28)
        u.bio = String(d.bio || '').trim().slice(0, 120)
        check(
          d.pic === u.pic ||
            (Number.isInteger(d.pic) && d.pic >= 0 && d.pic <= 8),
          'invalid',
        )
        u.pic = d.pic
        u.flag = clean(d.flag, 8)
        if (d.jpeg) {
          const jpegBuf = Buffer.isBuffer(d.jpeg)
            ? d.jpeg
            : Buffer.from(d.jpeg)
          check(isJpeg(jpegBuf, 92000), 'invalid')
          store.setPhoto(id, jpegBuf)
          u.pic = '/api/photo/' + id + '?v=' + Date.now()
        }
        store.save(u)
        updateUser(id)
        refreshPeople()
      } else if (op === 'pref') {
        check(Object.keys(u.prefs).includes(d.key), 'invalid')
        u.prefs[d.key] = !u.prefs[d.key]
        store.save(u)
        updateUser(id)
        refreshPeople()
      } else if (op === 'bonus') {
        check(u.wins >= 3 && !u.claimed, 'expired')
        u.claimed = true
        store.change(u, 10000, 'bonus')
        updateUser(id)
      } else if (op === 'game') {
        const invite = games.play(s, d)
        if (invite && s.live) {
          const room = roomsMap.get(s.live)
          if (room) {
            addComment(room, { uid: id, match: invite })
            broadcastRoom(room)
          }
        }
      } else {
        handleRoomAction(s, d)
      }
      ack({ ok: true })
    } catch (e) {
      if (!e.client) console.error(e)
      ack({ error: e.client || 'invalid' })
    }
  })

  s.on('disconnect', () => {
    clearInterval(resetBandwidth)
    clearInterval(refill)
    leaveRoom(s)
    games.cancel(s)
    refreshPeople()
  })
})

// ============================================================================
// 13. START SERVER
// ============================================================================

httpServer.listen(Number(PORT), '0.0.0.0', () => {
  console.log(
    `Luma server ready on port ${httpServer.address().port} (storage: ${store.engine}, telegramMode: ${telegramMode})`,
  )
})
