const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

// Zorunlu güvenlik ortam değişkenlerini kontrol et (kodda sabit şifre tutulmaz)
const REQUIRED_ENV = ['ADMIN_USER', 'ADMIN_PASSWORD', 'SESSION_SECRET'];
const missingEnv = REQUIRED_ENV.filter(key => !process.env[key] || !String(process.env[key]).trim());
if (missingEnv.length > 0) {
  console.error(
    `[HATA] Eksik ortam değişkenleri: ${missingEnv.join(', ')}\n` +
    'Sunucuyu başlatmadan önce ADMIN_USER, ADMIN_PASSWORD ve SESSION_SECRET değerlerini tanımlayın.'
  );
  process.exit(1);
}

const ADMIN_USER = process.env.ADMIN_USER.trim();
const SESSION_SECRET = process.env.SESSION_SECRET;
const PORT = process.env.PORT || 3001;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'garage.db');

// Yönetim şifresini açılışta scrypt ile özetle (zamanlama saldırısına karşı güvenli doğrulama)
const PASSWORD_SALT = crypto.randomBytes(16);
const ADMIN_PASSWORD_HASH = crypto.scryptSync(process.env.ADMIN_PASSWORD, PASSWORD_SALT, 64);
const ADMIN_USER_HASH = crypto.createHash('sha256').update(ADMIN_USER).digest();

// Oturum ve giriş deneme sınırı sabitleri
const SESSION_COOKIE_NAME = 'tuzen_session';
const SESSION_IDLE_MS = 30 * 60 * 1000; // 30 dakika işlem yapılmazsa oturum kapanır
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 10 * 60 * 1000;   // 5 hatalı denemeden sonra 10 dakika kilit
const loginAttempts = new Map();        // ip -> { count, lockedUntil }

// Takip sorgu hız sınırı ve kod üretim sabitleri
const TRACK_MAX_PER_MIN = 5;
const TRACK_WINDOW_MS = 60 * 1000;      // Dakikada en fazla 5 takip sorgusu
const TRACK_EXPIRE_DAYS = 30;           // Tüm araçlar teslimden 30 gün sonra kod geçersiz olur
const TRACKING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 0, O, 1, I, L hariç 31 karakter
const TRACKING_CODE_LENGTH = 10;
const trackAttempts = new Map();        // ip -> timestamp[]

const app = express();
app.set('trust proxy', 1); // Render ters vekil arkasında gerçek IP ve HTTPS algılaması

// Middleware: JSON gövdesi ve yalnızca herkese açık public/ statik dosyaları
// (admin/ klasörü kesinlikle express.static ile dışa açılmaz)
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Veritabanı klasörü yoksa oluştur ve SQLite bağlantısını başlat
fs.mkdirSync(path.dirname(path.resolve(DB_PATH)), { recursive: true });
const db = new DatabaseSync(DB_PATH);

// ---------------- GÜVENLİK VE OTURUM YARDIMCILARI ----------------

function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function parseCookies(req) {
  const header = req.headers.cookie;
  const cookies = {};
  if (!header) return cookies;
  header.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  });
  return cookies;
}

function signSessionToken(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + SESSION_IDLE_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx === -1) return null;

  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || typeof data.u !== 'string' || typeof data.exp !== 'number') return null;
    if (Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function isSecureCookie(req) {
  return process.env.NODE_ENV === 'production' || Boolean(req.secure);
}

function setSessionCookie(res, req, username) {
  const token = signSessionToken(username);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_IDLE_MS / 1000)}`
  ];
  if (isSecureCookie(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res, req) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isSecureCookie(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getValidSession(req) {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
}

function verifyAdminCredentials(username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') return false;
  const userHash = crypto.createHash('sha256').update(username.trim()).digest();
  const passHash = crypto.scryptSync(password, PASSWORD_SALT, 64);
  const userMatch = crypto.timingSafeEqual(userHash, ADMIN_USER_HASH);
  const passMatch = crypto.timingSafeEqual(passHash, ADMIN_PASSWORD_HASH);
  return userMatch && passMatch;
}

function setAdminNoIndexHeaders(req, res, next) {
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Cache-Control', 'no-store');
  next();
}

// Helpers for ISO dates & currency normalization
function toIsoDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function offsetIsoDate(daysOffset) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysOffset);
  return toIsoDate(d);
}

function normalizeMoney(raw) {
  if (raw === null || raw === undefined) return '';
  const text = String(raw).trim();
  if (!text) return '';
  const cleaned = text.replace(/₺/g, '').replace(/\s+/g, '').trim();
  if (!/^\d[\d.,]*$/.test(cleaned)) return '';
  const digitsOnly = cleaned.replace(/[.,]/g, '');
  const num = Number(digitsOnly);
  if (!Number.isFinite(num) || num <= 0) return '';
  return `${num.toLocaleString('tr-TR')} ₺`;
}

function parseMoneyNumber(raw) {
  if (raw === null || raw === undefined) return 0;
  const text = String(raw).trim();
  if (!text) return 0;
  const cleaned = text.replace(/₺/g, '').replace(/\s+/g, '').trim();
  if (!/^\d[\d.,]*$/.test(cleaned)) return 0;
  const num = Number(cleaned.replace(/[.,]/g, ''));
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function formatMoneyTr(num) {
  return `${Math.max(0, Math.round(num || 0)).toLocaleString('tr-TR')} ₺`;
}

// Paneldeki calculateVehicleCosts mantığıyla birebir aynı (çift sayım korumalı)
function calculateVehicleCosts(damages = [], services = []) {
  const dmgAmounts = damages.map(d => parseMoneyNumber(d.cost_estimate)).filter(n => n > 0);
  const srvAmounts = services.map(s => parseMoneyNumber(s.cost)).filter(n => n > 0);

  const damageTotal = dmgAmounts.reduce((sum, n) => sum + n, 0);
  const serviceTotal = srvAmounts.reduce((sum, n) => sum + n, 0);

  const remainingServices = [...srvAmounts];
  let unmatchedDamageTotal = 0;

  dmgAmounts.forEach(amt => {
    const matchIdx = remainingServices.indexOf(amt);
    if (matchIdx !== -1) {
      remainingServices.splice(matchIdx, 1);
    } else {
      unmatchedDamageTotal += amt;
    }
  });

  return {
    damageTotal,
    serviceTotal,
    grandTotal: serviceTotal + unmatchedDamageTotal
  };
}

// Telefon numarasını normalize eder (boşluk, tire, +90 ve baştaki 0 farklarını yok sayar)
function normalizePhone(raw) {
  if (!raw) return '';
  let digits = String(raw).replace(/\D/g, '');
  if (digits.startsWith('0090') && digits.length >= 14) {
    digits = digits.slice(4);
  } else if (digits.startsWith('90') && digits.length === 12) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  return digits;
}

// crypto.randomBytes ile tahmin edilemez 10 karakterli takip kodu üretir
function generateUniqueTrackingCode() {
  const checkStmt = db.prepare('SELECT 1 FROM tracking_codes WHERE code = ?');
  const maxByte = Math.floor(256 / TRACKING_ALPHABET.length) * TRACKING_ALPHABET.length; // 248 (sapmasız dağılım)

  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    while (code.length < TRACKING_CODE_LENGTH) {
      const buf = crypto.randomBytes(16);
      for (let i = 0; i < buf.length && code.length < TRACKING_CODE_LENGTH; i++) {
        if (buf[i] < maxByte) {
          code += TRACKING_ALPHABET[buf[i] % TRACKING_ALPHABET.length];
        }
      }
    }
    if (!checkStmt.get(code)) return code;
  }
  throw new Error('Benzersiz takip kodu üretilemedi.');
}

// Telefon için takip kodu varsa onu döndürür, yoksa yeni oluşturur
function ensureTrackingCode(rawPhone, customerName) {
  const normPhone = normalizePhone(rawPhone);
  if (!normPhone) return null;

  const existing = db.prepare('SELECT code FROM tracking_codes WHERE phone = ?').get(normPhone);
  if (existing) return existing.code;

  const code = generateUniqueTrackingCode();
  const createdAt = new Date().toISOString();
  db.prepare(
    'INSERT INTO tracking_codes (phone, customer, code, created_at) VALUES (?, ?, ?, ?)'
  ).run(normPhone, (customerName || 'Müşteri').trim(), code, createdAt);
  return code;
}

function maskCustomerName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Sayın Müşterimiz';
  if (parts.length === 1) return `Sayın ${parts[0]}`;
  const first = parts[0];
  const lastInitial = parts[parts.length - 1].charAt(0).toLocaleUpperCase('tr-TR');
  return `Sayın ${first} ${lastInitial}.`;
}

function mapCustomerStatus(status) {
  if (status === 'Agir Hasarli') return 'Ağır hasarlı inceleme';
  if (status === 'Musait') return 'Teslime hazır';
  if (status === 'Teslim Edildi') return 'Teslim edildi';
  return 'Atölyede';
}

function diffIsoDays(fromIso, toIso) {
  const m1 = String(fromIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const m2 = String(toIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m1 || !m2) return null;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((t2 - t1) / (24 * 60 * 60 * 1000));
}

// Müşteri sorgu yanıtında servis açıklamasından kişisel verileri (tam ad, telefon, şasi) arındırır
function sanitizeServiceDetailsForCustomer(service, vehicle) {
  if ((service.type || '').trim().toLowerCase() === 'araç teslimi') {
    return 'Araç teslim edildi.';
  }
  let text = String(service.details || '');
  if (vehicle.customer) {
    text = text.split(vehicle.customer).join('müşteri');
  }
  if (vehicle.phone) {
    text = text.split(vehicle.phone).join('');
  }
  if (vehicle.vin) {
    text = text.split(vehicle.vin).join('');
  }
  return text.trim();
}

// Diversified realistic workshop job templates
const HEAVY_JOBS = [
  { type: 'Şasi düzeltme ve ön panel değişimi', cost: '95.000 ₺', details: 'Şasi ucu robot tezgahında düzeltiliyor, ön panel ve travers yenileniyor.', tech: 'Usta Serdar', part: 'Ön panel ve şasi ucu', desc: 'Ön çarpışma sonucu şasi ucu ve travers hasarlı, airbag kontrolü yapılıyor.' },
  { type: 'Sol yan kaporta onarımı ve boya', cost: '48.500 ₺', details: 'Sol ön ve arka kapı sacı düzeltme, çamurluk değişimi ve fırın boya işlemi.', tech: 'Usta Hakan', part: 'Sol kapılar ve çamurluk', desc: 'Yan darbe nedeniyle iki kapı sacı ve orta direk hasarlı.' },
  { type: 'Ön çarpışma onarımı ve airbag kontrolü', cost: '82.000 ₺', details: 'Ön kaput, far grubu ve emniyet kemeri gergileri yenileniyor.', tech: 'Usta Serdar', part: 'Kaput, tampon ve far grubu', desc: 'Çarpışma kaynaklı ön mekanik hasar ve sensör değişimi gerekiyor.' },
  { type: 'Arka çamurluk ve bagaj kapağı değişimi', cost: '54.000 ₺', details: 'Arka panel düzeltme, bagaj kapağı değişimi ve renk uyumu boyası.', tech: 'Usta Hakan', part: 'Arka çamurluk ve bagaj', desc: 'Arkadan çarpma nedeniyle bagaj havuzu ve arka panel eğikliği mevcut.' },
  { type: 'Radyatör, tampon ve far grubu yenileme', cost: '63.500 ₺', details: 'Su radyatörü, klima kondanseri ve ön tampon bağlantı ayakları değişiyor.', tech: 'Usta Serdar', part: 'Ön panel ve soğutma grubu', desc: 'Ön darbe sonucu soğutma radyatörü delinmiş ve ön tampon kırık.' },
  { type: 'Sağ ön şasi ucu ve süspansiyon onarımı', cost: '68.000 ₺', details: 'Sağ podye düzeltme, salıncak ve aks değişimi ardından rot ayarı yapılacak.', tech: 'Usta Kemal', part: 'Sağ ön şasi ve yürüyen aksam', desc: 'Kaldırım darbesi sonrası sağ ön teker taşıyıcı ve şasi ucu hasarlı.' },
  { type: 'Tavan ve ön direk kaporta düzeltme', cost: '74.000 ₺', details: 'Ön cam sökülerek direk düzeltme, macunsuz onarım ve boya uygulanıyor.', tech: 'Usta Hakan', part: 'Ön direk ve tavan kenarı', desc: 'Dolu ve darbe kaynaklı tavan kenarı ve A sütunu hasarı mevcut.' }
];

const MAINT_JOBS = [
  { type: '60.000 km ağır bakım ve triger seti', cost: '14.500 ₺', details: 'Triger kayışı, devirdaim pompası, bujiler ve tüm filtreler yenileniyor.', tech: 'Usta Mehmet', part: 'Triger ve kayış grubu', desc: 'Ağır bakım periyodu geldiği için triger seti değişimi yapılıyor.' },
  { type: 'Fren balata ve disk değişimi', cost: '6.800 ₺', details: 'Ön ve arka fren diskleri ile balatalar değişiyor, fren hidroliği yenileniyor.', tech: 'Usta Ali', part: 'Ön ve arka fren sistemi', desc: 'Fren disklerinde aşınma ve titreşim tespit edildi.' },
  { type: 'DSG kavrama ve şanzıman yağı bakımı', cost: '24.000 ₺', details: 'Kavrama seti değişimi, mekatronik kontrolü ve şanzıman yağı yenileme.', tech: 'Usta Mehmet', part: 'Otomatik şanzıman kavraması', desc: 'Vites geçişlerinde titreme ve kavrama aşınması mevcut.' },
  { type: 'Turbo hortumu ve enjektör temizliği', cost: '11.200 ₺', details: 'Basınç kaçağı yapan turbo hortumu yenileniyor, 4 enjektör test ediliyor.', tech: 'Usta Kemal', part: 'Turbo basınç hattı', desc: 'Çekiş düşüklüğü ve turbo basınç kaçağı tespit edildi.' },
  { type: 'Ön takım, salıncak ve rot balans', cost: '8.500 ₺', details: 'Ön salıncak burçları, rot başları ve Z-rotlar yenilenip rot ayarı yapılacak.', tech: 'Usta Ali', part: 'Ön yürüyen aksam', desc: 'Bozuk zeminde ön takımdan gelen ses nedeniyle burç değişimi gerekli.' },
  { type: '15.000 km periyodik yağ ve filtre bakımı', cost: '4.500 ₺', details: '5W-30 tam sentetik motor yağı, yağ, hava ve polen filtresi değişimi.', tech: 'Usta Can', part: 'Periyodik bakım kalemleri', desc: 'Yıllık periyodik bakım ve sıvı seviye kontrolleri.' },
  { type: 'Klima kompresörü değişimi ve gaz dolumu', cost: '13.800 ₺', details: 'Arızalı klima kompresörü değişiyor, sistem vakumlanıp gaz dolumu yapılacak.', tech: 'Usta Mehmet', part: 'Klima kompresörü', desc: 'Klima soğutmuyor, kompresör kavramasında arıza tespit edildi.' },
  { type: 'Baskı balata ve volan değişimi', cost: '19.500 ₺', details: 'Debriyaj seti, bilya ve çift kütleli volan yenileniyor.', tech: 'Usta Kemal', part: 'Debriyaj ve volan grubu', desc: 'Debriyaj kaçırması ve rölantide volan sesi mevcut.' },
  { type: 'Partikül filtresi (DPF) temizliği', cost: '7.200 ₺', details: 'DPF sökülerek kimyasal temizlik yapılıyor, basınç sensörü kalibre ediliyor.', tech: 'Usta Ali', part: 'Egzoz partikül filtresi', desc: 'DPF tıkanıklığı nedeniyle motor arıza lambası yanıyor.' },
  { type: 'Amortisör ve helezon yayı değişimi', cost: '9.400 ₺', details: 'Ön amortisör takımı, üst takozlar ve helezon yayları yenileniyor.', tech: 'Usta Can', part: 'Ön süspansiyon sistemi', desc: 'Sol ön amortisörde yağ kaçağı tespit edildi.' },
  { type: 'Şarj dinamosu ve akü değişimi', cost: '6.200 ₺', details: 'Alternatör konjektörü onarılıyor ve yeni AGM akü montajı yapılıyor.', tech: 'Usta Mehmet', part: 'Şarj ve elektrik sistemi', desc: 'Şarj voltajı düşük, sabahları geç çalışma şikayeti var.' },
  { type: 'Direksiyon kutusu revizyonu', cost: '12.600 ₺', details: 'Elektrikli direksiyon kutusu burç ve tork sensörü revizyonu yapılıyor.', tech: 'Usta Kemal', part: 'Direksiyon kutusu', desc: 'Direksiyon çevirirken boşluk ve tıkırtı sesi tespit edildi.' },
  { type: 'Devirdaim ve termostat değişimi', cost: '7.800 ₺', details: 'Su kaçağı yapan devirdaim pompası ve termostat yenilenip antifriz basılıyor.', tech: 'Usta Ali', part: 'Soğutma sistemi', desc: 'Motor soğutma suyu eksiltme şikayeti üzerine sızıntı tespit edildi.' }
];

const READY_JOBS = [
  { type: 'Periyodik bakım ve teslim kontrolü', cost: '4.200 ₺', details: 'Yağ ve filtre bakımı tamamlandı, tüm testlerden geçti.', tech: 'Usta Can', part: 'Periyodik bakım', desc: 'Rutin bakım ve yol testi tamamlandı.' },
  { type: 'Boyasız göçük düzeltme (PDR)', cost: '3.500 ₺', details: 'Sağ kapıdaki park göçüğü boyasız olarak giderildi.', tech: 'Usta Hakan', part: 'Sağ ön kapı', desc: 'Hafif otopark göçüğü giderildi.' },
  { type: 'Ön tampon lokal boya ve pasta cila', cost: '5.400 ₺', details: 'Tampon köşesi lokal boyandı, yüzey parlatma tamamlandı.', tech: 'Usta Hakan', part: 'Ön tampon köşesi', desc: 'Sürtme izi lokal boya ile onarıldı.' },
  { type: 'Kışlık bakım ve antifriz değişimi', cost: '3.200 ₺', details: 'Antifriz derecesi ayarlandı, silecek ve akü testleri yapıldı.', tech: 'Usta Can', part: 'Soğutma ve akü kontrolü', desc: 'Mevsimlik bakım tamamlandı.' },
  { type: 'Fren hidroliği ve balata değişimi', cost: '4.800 ₺', details: 'Ön balatalar yenilendi, fren test cihazında kontrol edildi.', tech: 'Usta Ali', part: 'Ön fren balataları', desc: 'Aşınan balatalar yenilendi.' },
  { type: 'Klima bakımı ve polen filtresi', cost: '2.600 ₺', details: 'Klima gazı tamamlandı, aktif karbonlu polen filtresi takıldı.', tech: 'Usta Can', part: 'Klima kanalı ve filtre', desc: 'Klima performans bakımı tamamlandı.' },
  { type: '4 teker rot balans ve lastik kontrolü', cost: '2.900 ₺', details: 'Dört teker balans ve ön düzen geometrisi ayarlandı.', tech: 'Usta Ali', part: 'Ön düzen ayarı', desc: 'Direksiyon çekme sorunu giderildi.' },
  { type: '100.000 km genel revizyon', cost: '18.000 ₺', details: 'Tüm sıvılar, V-kayışı ve şanzıman filtresi yenilendi.', tech: 'Usta Mehmet', part: '100.000 km bakım grubu', desc: 'Genel revizyon ve test sürüşü tamamlandı.' },
  { type: 'Far ayarı ve elektrik tesisat kontrolü', cost: '2.400 ₺', details: 'LED far yükseklik sensörü kalibre edildi, arıza kodları silindi.', tech: 'Usta Mehmet', part: 'Aydınlatma sistemi', desc: 'Far seviye uyarısı giderildi.' },
  { type: 'Kapı sacı rötuş ve boya koruma', cost: '4.900 ₺', details: 'Çizik giderme ve seramik destekli boya koruma uygulandı.', tech: 'Usta Hakan', part: 'Sol arka kapı', desc: 'Yüzeysel çizik giderildi.' },
  { type: 'Motor yağı ve buji değişimi', cost: '5.100 ₺', details: 'İridyum buji seti ve motor yağı değişimi tamamlandı.', tech: 'Usta Can', part: 'Ateşleme ve yağlama', desc: 'Periyodik ateşleme bakımı tamamlandı.' },
  { type: 'Ekspertiz ve yol testi kontrolü', cost: '3.000 ₺', details: 'Mekanik, elektronik ve alt takım kontrolleri eksiksiz tamamlandı.', tech: 'Usta Kemal', part: 'Genel kontrol', desc: 'Teslim öncesi ekspertiz tamamlandı.' }
];

// Schedule pools distributed across last 1-20 days, with several overdue active items
const HEAVY_SCHEDULES = [
  { intake: -19, delivery: -4 },
  { intake: -16, delivery: -2 },
  { intake: -13, delivery: -1 },
  { intake: -10, delivery: 0 },
  { intake: -8, delivery: 2 },
  { intake: -5, delivery: 5 },
  { intake: -3, delivery: 7 }
];

const MAINT_SCHEDULES = [
  { intake: -15, delivery: -3 },
  { intake: -12, delivery: -2 },
  { intake: -9, delivery: -1 },
  { intake: -7, delivery: 0 },
  { intake: -6, delivery: 0 },
  { intake: -5, delivery: 1 },
  { intake: -4, delivery: 1 },
  { intake: -4, delivery: 2 },
  { intake: -3, delivery: 2 },
  { intake: -3, delivery: 3 },
  { intake: -2, delivery: 4 },
  { intake: -2, delivery: 5 },
  { intake: -1, delivery: 3 }
];

const READY_SCHEDULES = [
  { intake: -18, delivery: -2 },
  { intake: -14, delivery: -1 },
  { intake: -11, delivery: -1 },
  { intake: -9, delivery: 0 },
  { intake: -8, delivery: 0 },
  { intake: -6, delivery: 0 },
  { intake: -5, delivery: -1 },
  { intake: -4, delivery: 0 },
  { intake: -3, delivery: 0 },
  { intake: -2, delivery: 0 },
  { intake: -1, delivery: 0 },
  { intake: -7, delivery: -2 }
];

// Create SQL Tables
db.exec(`
  CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plate TEXT UNIQUE NOT NULL,
    brand TEXT NOT NULL,
    model TEXT NOT NULL,
    year INTEGER NOT NULL,
    status TEXT NOT NULL,
    customer TEXT NOT NULL,
    phone TEXT NOT NULL,
    vin TEXT NOT NULL,
    mileage TEXT NOT NULL,
    fuel_type TEXT NOT NULL,
    transmission TEXT NOT NULL,
    created_at TEXT NOT NULL,
    intake_date TEXT,
    delivery_date TEXT
  );

  CREATE TABLE IF NOT EXISTS damages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL,
    part TEXT NOT NULL,
    description TEXT NOT NULL,
    severity TEXT NOT NULL,
    status TEXT NOT NULL,
    reported_date TEXT NOT NULL,
    repaired_date TEXT,
    cost_estimate TEXT,
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    type TEXT NOT NULL,
    cost TEXT NOT NULL,
    status TEXT NOT NULL,
    details TEXT NOT NULL,
    technician TEXT,
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tracking_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT UNIQUE NOT NULL,
    customer TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sms_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL,
    phone TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
  );
`);

// Schema migration: ensure intake_date and delivery_date exist
const vehicleCols = db.prepare('PRAGMA table_info(vehicles)').all().map(c => c.name);
if (!vehicleCols.includes('intake_date')) {
  db.exec('ALTER TABLE vehicles ADD COLUMN intake_date TEXT');
}
if (!vehicleCols.includes('delivery_date')) {
  db.exec('ALTER TABLE vehicles ADD COLUMN delivery_date TEXT');
}

// Seed 34 realistic vehicles if database is empty
const vehicleCount = db.prepare('SELECT COUNT(*) as count FROM vehicles').get().count;

if (vehicleCount === 0) {
  const seedVehicles = [
    { plate: "34 ABC 123", brand: "Volkswagen", model: "Golf 1.5 TSI", year: 2021, status: "Bakimda", customer: "Ahmet Yılmaz", phone: "0532 555 12 34", vin: "WVWZZZAUZMW098124", mileage: "68.500 km", fuel_type: "Benzin", transmission: "Otomatik (DSG)" },
    { plate: "06 DEF 456", brand: "Ford", model: "Focus 1.5 EcoBlue", year: 2020, status: "Agir Hasarli", customer: "Ayşe Demir", phone: "0544 321 98 76", vin: "WF0SXXGCHS8829103", mileage: "112.000 km", fuel_type: "Dizel", transmission: "Manuel" },
    { plate: "35 GHI 789", brand: "Renault", model: "Megane Sedan 1.3 TCe", year: 2022, status: "Musait", customer: "Mehmet Kaya", phone: "0505 456 78 90", vin: "VF1RFB00898231456", mileage: "45.000 km", fuel_type: "Benzin", transmission: "Otomatik (EDC)" },
    { plate: "16 JKL 012", brand: "Honda", model: "Civic 1.5 VTEC Turbo", year: 2023, status: "Musait", customer: "Fatma Şahin", phone: "0533 999 11 22", vin: "SHHFK776994112001", mileage: "24.000 km", fuel_type: "Benzin", transmission: "Otomatik (CVT)" },
    { plate: "34 BCD 456", brand: "Fiat", model: "Egea 1.3 MultiJet", year: 2022, status: "Bakimda", customer: "Mustafa Çelik", phone: "0534 222 33 44", vin: "NM435600008891234", mileage: "84.000 km", fuel_type: "Dizel", transmission: "Manuel" },
    { plate: "06 ANK 789", brand: "Toyota", model: "Corolla 1.5 Vision", year: 2021, status: "Musait", customer: "Hüseyin Arslan", phone: "0542 333 44 55", vin: "NMTBZ3BE40R045129", mileage: "52.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "35 IZM 101", brand: "BMW", model: "320i Sedan M Sport", year: 2020, status: "Agir Hasarli", customer: "Caner Aydın", phone: "0530 444 55 66", vin: "WBA5R11030FM88123", mileage: "78.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "07 ANT 202", brand: "Mercedes-Benz", model: "C200 4MATIC AMG", year: 2022, status: "Musait", customer: "Bülent Yurt", phone: "0535 555 66 77", vin: "W1K2050431F987654", mileage: "36.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "41 KOC 303", brand: "Renault", model: "Clio 1.0 TCe Touch", year: 2023, status: "Bakimda", customer: "Emine Koçak", phone: "0553 666 77 88", vin: "VF1RJA00468901234", mileage: "19.500 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "16 BUR 404", brand: "Peugeot", model: "3008 1.5 BlueHDi", year: 2021, status: "Musait", customer: "Murat Taş", phone: "0541 777 88 99", vin: "VF3MCYHZUJS119045", mileage: "62.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "34 MNO 505", brand: "Audi", model: "A4 2.0 TDI Design", year: 2019, status: "Agir Hasarli", customer: "Oğuzhan Güneş", phone: "0531 888 99 00", vin: "WAUZZZF45KA092314", mileage: "135.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "06 OST 606", brand: "Ford", model: "Transit Custom 2.0", year: 2022, status: "Bakimda", customer: "Tekin Nakliyat", phone: "0312 333 44 55", vin: "WF0YXXTTGYNP67123", mileage: "148.000 km", fuel_type: "Dizel", transmission: "Manuel" },
    { plate: "35 KSK 707", brand: "Hyundai", model: "Tucson 1.6 T-GDI", year: 2023, status: "Musait", customer: "Selin Polat", phone: "0536 999 00 11", vin: "TMAJE81ABPJ049182", mileage: "14.800 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "54 SKR 808", brand: "Volkswagen", model: "Passat 2.0 TDI", year: 2018, status: "Bakimda", customer: "Ahmet Yılmaz", phone: "0532 555 12 34", vin: "WVWZZZ3CZJE102948", mileage: "185.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "01 ADA 909", brand: "Skoda", model: "Octavia 1.5 e-TEC", year: 2022, status: "Musait", customer: "Deniz Kaplan", phone: "0555 222 33 44", vin: "TMBJR7NX0NY039481", mileage: "41.000 km", fuel_type: "Hibrit", transmission: "Otomatik" },
    { plate: "34 BZK 111", brand: "Dacia", model: "Duster 1.3 TCe 4x4", year: 2021, status: "Agir Hasarli", customer: "Erdem Korkmaz", phone: "0537 333 44 55", vin: "VF1HSD00867891234", mileage: "72.000 km", fuel_type: "Benzin", transmission: "Manuel" },
    { plate: "07 ALN 222", brand: "Opel", model: "Corsa 1.2 Turbo", year: 2022, status: "Bakimda", customer: "Zeynep Uçar", phone: "0545 444 55 66", vin: "W0V000068N4091823", mileage: "31.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "26 ESK 333", brand: "Volvo", model: "XC40 B4 AWD", year: 2023, status: "Musait", customer: "Kerem Aksoy", phone: "0538 555 66 77", vin: "YV1XZK9VDM2091823", mileage: "22.000 km", fuel_type: "Mild Hybrid", transmission: "Otomatik" },
    { plate: "34 IST 444", brand: "Fiat", model: "Doblo Combi 1.6", year: 2020, status: "Bakimda", customer: "Mehmet Kaya", phone: "0505 456 78 90", vin: "ZFA26300009871234", mileage: "165.000 km", fuel_type: "Dizel", transmission: "Manuel" },
    { plate: "42 KON 555", brand: "Toyota", model: "Yaris 1.5 Hybrid", year: 2022, status: "Musait", customer: "Süheyla Çetin", phone: "0546 777 88 99", vin: "VNKKH3D320A091823", mileage: "38.000 km", fuel_type: "Hibrit", transmission: "Otomatik" },
    { plate: "55 SAM 666", brand: "Nissan", model: "Qashqai 1.3 DIG-T", year: 2021, status: "Bakimda", customer: "Hakan Bilgin", phone: "0532 888 99 00", vin: "SJNFAAEP2U1049182", mileage: "58.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "06 GOL 777", brand: "BMW", model: "520d xDrive", year: 2019, status: "Agir Hasarli", customer: "Barış Koç", phone: "0533 111 22 33", vin: "WBAJC51060G901823", mileage: "142.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "35 ALS 888", brand: "Volkswagen", model: "Polo 1.0 TSI", year: 2023, status: "Musait", customer: "Ece Yılmaz", phone: "0542 222 33 44", vin: "WVWZZZAWZPY019283", mileage: "18.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "61 TRB 999", brand: "Hyundai", model: "i20 1.4 MPI", year: 2020, status: "Bakimda", customer: "Onur Hacıoğlu", phone: "0535 333 44 55", vin: "NLHBC51CADZ091823", mileage: "77.000 km", fuel_type: "Benzin", transmission: "Manuel" },
    { plate: "34 PRO 123", brand: "Mercedes-Benz", model: "E220d", year: 2021, status: "Musait", customer: "Cemil Bozkurt", phone: "0530 555 77 88", vin: "W1K2130041A901823", mileage: "85.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "20 DNL 234", brand: "Kia", model: "Sportage 1.6 CRDi", year: 2022, status: "Bakimda", customer: "Veli Karaca", phone: "0554 444 66 77", vin: "U5YPH815ENL091823", mileage: "54.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "16 INK 345", brand: "Skoda", model: "Superb 2.0 TDI", year: 2020, status: "Agir Hasarli", customer: "Kemal Güçlü", phone: "0543 555 88 99", vin: "TMBAJ9NP5L7091823", mileage: "118.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "07 KMR 456", brand: "Seat", model: "Leon 1.5 eTSI", year: 2022, status: "Musait", customer: "Burak Özkan", phone: "0531 666 99 00", vin: "VSSZZZKLZNR091823", mileage: "33.000 km", fuel_type: "Hibrit", transmission: "Otomatik" },
    { plate: "34 GAR 567", brand: "Audi", model: "Q3 35 TFSI", year: 2021, status: "Bakimda", customer: "Dilek Akın", phone: "0537 777 00 11", vin: "WAUZZZF37M1091823", mileage: "47.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "06 BEY 678", brand: "Ford", model: "Puma 1.0 EcoBoost", year: 2023, status: "Musait", customer: "Turgay Erdem", phone: "0536 888 11 22", vin: "WF0KXXTTKKP091823", mileage: "12.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "35 BOR 789", brand: "Peugeot", model: "208 1.2 PureTech", year: 2022, status: "Bakimda", customer: "Burak Özkan", phone: "0531 666 99 00", vin: "VF3UPHNKUML091823", mileage: "29.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "41 GEB 890", brand: "Volkswagen", model: "Tiguan 1.5 TSI", year: 2022, status: "Musait", customer: "Halil İbrahim Kurt", phone: "0533 000 33 44", vin: "WVGZZZ5NZNP091823", mileage: "48.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "34 UST 99", brand: "Honda", model: "CR-V 1.5 VTEC", year: 2020, status: "Agir Hasarli", customer: "Zafer Ertekin", phone: "0542 111 44 55", vin: "SHHRE6850LU091823", mileage: "98.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "06 TAM 01", brand: "Opel", model: "Astra 1.2 Turbo", year: 2023, status: "Musait", customer: "Sevgi Balkan", phone: "0539 222 55 66", vin: "W0VBD6HP4PY091823", mileage: "16.000 km", fuel_type: "Benzin", transmission: "Otomatik" }
  ];

  const insertVehStmt = db.prepare(`
    INSERT INTO vehicles (plate, brand, model, year, status, customer, phone, vin, mileage, fuel_type, transmission, created_at, intake_date, delivery_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDmgStmt = db.prepare(`
    INSERT INTO damages (vehicle_id, part, description, severity, status, reported_date, repaired_date, cost_estimate)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertSrvStmt = db.prepare(`
    INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  let hIdx = 0, mIdx = 0, rIdx = 0;

  seedVehicles.forEach((v, index) => {
    let sched, job, dmgSeverity, dmgStatus, srvStatus;
    if (v.status === 'Agir Hasarli') {
      sched = HEAVY_SCHEDULES[hIdx % HEAVY_SCHEDULES.length];
      job = HEAVY_JOBS[hIdx % HEAVY_JOBS.length];
      dmgSeverity = 'Ağır';
      dmgStatus = 'Aktif';
      srvStatus = 'Devam Ediyor';
      hIdx++;
    } else if (v.status === 'Bakimda') {
      sched = MAINT_SCHEDULES[mIdx % MAINT_SCHEDULES.length];
      job = MAINT_JOBS[mIdx % MAINT_JOBS.length];
      dmgSeverity = 'Orta';
      dmgStatus = 'Aktif';
      srvStatus = 'Devam Ediyor';
      mIdx++;
    } else {
      sched = READY_SCHEDULES[rIdx % READY_SCHEDULES.length];
      job = READY_JOBS[rIdx % READY_JOBS.length];
      dmgSeverity = 'Hafif';
      dmgStatus = 'Onarıldı';
      srvStatus = 'Tamamlandı';
      rIdx++;
    }

    const intakeIso = offsetIsoDate(sched.intake);
    const deliveryIso = offsetIsoDate(sched.delivery);
    const srvDate = v.status === 'Musait' ? deliveryIso : intakeIso;

    insertVehStmt.run(
      v.plate, v.brand, v.model, v.year, v.status, v.customer, v.phone,
      v.vin, v.mileage, v.fuel_type, v.transmission, intakeIso, intakeIso, deliveryIso
    );
    const vehId = index + 1;

    insertDmgStmt.run(
      vehId, job.part, job.desc, dmgSeverity, dmgStatus, intakeIso,
      dmgStatus === 'Onarıldı' ? deliveryIso : null, job.cost
    );
    insertSrvStmt.run(vehId, srvDate, job.type, job.cost, srvStatus, job.details, job.tech);
  });
}

// Açılışta mevcut tüm araçlar için eksik takip kodlarını otomatik tamamla
const allVehiclesForTracking = db.prepare('SELECT customer, phone FROM vehicles ORDER BY id ASC').all();
allVehiclesForTracking.forEach(v => ensureTrackingCode(v.phone, v.customer));

// ---------------- HERKESE AÇIK ARAÇ TAKİP SORGULAMA (POST /api/track) ----------------
app.post('/api/track', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  const ip = getClientIp(req);
  const now = Date.now();
  const recent = (trackAttempts.get(ip) || []).filter(ts => now - ts < TRACK_WINDOW_MS);
  if (recent.length >= TRACK_MAX_PER_MIN) {
    trackAttempts.set(ip, recent);
    return res.status(429).json({
      error: 'Çok fazla sorgulama yaptınız. Lütfen bir dakika sonra tekrar deneyin.'
    });
  }
  recent.push(now);
  trackAttempts.set(ip, recent);

  const NOT_FOUND_MSG = 'Takip numarası bulunamadı.';
  const normalizedCode = String(req.body?.code || '').trim().toUpperCase();
  if (!normalizedCode) {
    return res.status(404).json({ error: NOT_FOUND_MSG });
  }

  try {
    const trackingRow = db.prepare(
      'SELECT phone, customer, code FROM tracking_codes WHERE code = ?'
    ).get(normalizedCode);

    if (!trackingRow) {
      return res.status(404).json({ error: NOT_FOUND_MSG });
    }

    const allVehicles = db.prepare('SELECT * FROM vehicles ORDER BY id DESC').all();
    const matchedVehicles = allVehicles.filter(v => normalizePhone(v.phone) === trackingRow.phone);
    if (matchedVehicles.length === 0) {
      return res.status(404).json({ error: NOT_FOUND_MSG });
    }

    const vehicleIds = matchedVehicles.map(v => v.id);
    const placeholders = vehicleIds.map(() => '?').join(', ');
    const matchedDamages = db.prepare(
      `SELECT * FROM damages WHERE vehicle_id IN (${placeholders}) ORDER BY id DESC`
    ).all(...vehicleIds);
    const matchedServices = db.prepare(
      `SELECT * FROM services WHERE vehicle_id IN (${placeholders}) ORDER BY date DESC, id DESC`
    ).all(...vehicleIds);

    // Tüm araçlar teslim edildiyse ve son teslimden 30 günden fazla geçtiyse kod geçersiz sayılır
    const allDelivered = matchedVehicles.every(v => v.status === 'Teslim Edildi');
    if (allDelivered) {
      const deliveryDates = matchedVehicles
        .map(v => {
          const vServices = matchedServices.filter(s => s.vehicle_id === v.id);
          const deliverSrv = vServices.find(s => (s.type || '').trim().toLowerCase() === 'araç teslimi');
          return (deliverSrv && deliverSrv.date) || v.delivery_date || v.intake_date || v.created_at;
        })
        .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d || ''));

      if (deliveryDates.length > 0) {
        deliveryDates.sort();
        const latestDelivery = deliveryDates[deliveryDates.length - 1];
        const elapsedDays = diffIsoDays(latestDelivery, toIsoDate(new Date()));
        if (elapsedDays !== null && elapsedDays > TRACK_EXPIRE_DAYS) {
          return res.status(404).json({ error: NOT_FOUND_MSG });
        }
      }
    }

    // Yalnızca müşteriye açık alanları seçerek döndür (telefon, tam ad, VIN, teknisyen hiç gönderilmez)
    const publicVehicles = matchedVehicles.map(v => {
      const vDamages = matchedDamages.filter(d => d.vehicle_id === v.id);
      const vServices = matchedServices.filter(s => s.vehicle_id === v.id);
      const costs = calculateVehicleCosts(vDamages, vServices);

      return {
        plate: v.plate,
        brand: v.brand,
        model: v.model,
        year: v.year,
        status: mapCustomerStatus(v.status),
        intake_date: v.intake_date || v.created_at || null,
        delivery_date: v.delivery_date || null,
        services: vServices.map(s => ({
          type: s.type,
          status: s.status,
          date: s.date,
          details: sanitizeServiceDetailsForCustomer(s, v)
        })),
        damages: vDamages.map(d => ({
          part: d.part,
          severity: d.severity,
          status: d.status
        })),
        damage_total: formatMoneyTr(costs.damageTotal),
        service_total: formatMoneyTr(costs.serviceTotal),
        grand_total: formatMoneyTr(costs.grandTotal)
      };
    });

    return res.json({
      customer: maskCustomerName(trackingRow.customer || matchedVehicles[0].customer),
      vehicles: publicVehicles
    });
  } catch (error) {
    return res.status(500).json({ error: 'Sorgulama sırasında bir hata oluştu.' });
  }
});

// ---------------- YÖNETİM PANELİ SAYFALARI (/yonetim) ----------------
const adminPageRouter = express.Router();
adminPageRouter.use(setAdminNoIndexHeaders);

// Giriş sayfası (oturum zaten açıksa doğrudan panele yönlendir)
adminPageRouter.get('/giris', (req, res) => {
  const session = getValidSession(req);
  if (session) {
    setSessionCookie(res, req, session.u);
    return res.redirect('/yonetim');
  }
  return res.sendFile(path.join(__dirname, 'admin', 'login.html'));
});

// /yonetim altındaki diğer tüm yollar için oturum zorunludur
adminPageRouter.use((req, res, next) => {
  const session = getValidSession(req);
  if (!session) {
    return res.redirect('/yonetim/giris');
  }
  setSessionCookie(res, req, session.u);
  return next();
});

adminPageRouter.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'index.html'));
});

adminPageRouter.get('/style.css', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'style.css'));
});

adminPageRouter.get('/app.js', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'app.js'));
});

adminPageRouter.use((req, res) => {
  res.redirect('/yonetim');
});

app.use('/yonetim', adminPageRouter);

// ---------------- YÖNETİM API UÇ NOKTALARI (/api/admin) ----------------
const adminApiRouter = express.Router();
adminApiRouter.use(setAdminNoIndexHeaders);

// Giriş işlemi (IP başına 5 hatalı denemeden sonra 10 dakika kilit)
adminApiRouter.post('/login', (req, res) => {
  const ip = getClientIp(req);
  const now = Date.now();
  const record = loginAttempts.get(ip);

  if (record && record.lockedUntil > now) {
    return res.status(429).json({
      error: 'Çok fazla başarısız giriş denemesi. Lütfen 10 dakika sonra tekrar deneyin.'
    });
  }
  if (record && record.lockedUntil && record.lockedUntil <= now) {
    loginAttempts.delete(ip);
  }

  const { username, password } = req.body || {};
  if (!verifyAdminCredentials(username, password)) {
    const nextCount = (loginAttempts.get(ip)?.count || 0) + 1;
    if (nextCount >= LOGIN_MAX_FAILS) {
      loginAttempts.set(ip, { count: nextCount, lockedUntil: now + LOGIN_LOCK_MS });
      return res.status(429).json({
        error: 'Çok fazla başarısız giriş denemesi. Lütfen 10 dakika sonra tekrar deneyin.'
      });
    }
    loginAttempts.set(ip, { count: nextCount, lockedUntil: 0 });
    return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
  }

  loginAttempts.delete(ip);
  setSessionCookie(res, req, ADMIN_USER);
  return res.json({ success: true });
});

// Çıkış işlemi (oturum çerezini temizler)
adminApiRouter.post('/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ success: true });
});

// Bu noktadan sonraki tüm /api/admin/* uç noktaları geçerli oturum gerektirir
adminApiRouter.use((req, res, next) => {
  const session = getValidSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Oturum gerekli.' });
  }
  setSessionCookie(res, req, session.u);
  return next();
});

// Tüm araçları ilişkili hasar, servis, takip kodu ve SMS kayıtlarıyla birlikte döndürür
adminApiRouter.get('/vehicles', (req, res) => {
  try {
    const vehicles = db.prepare('SELECT * FROM vehicles ORDER BY id DESC').all();
    const damages = db.prepare('SELECT * FROM damages ORDER BY id DESC').all();
    const services = db.prepare('SELECT * FROM services ORDER BY date DESC, id DESC').all();
    const trackingRows = db.prepare('SELECT phone, code FROM tracking_codes').all();
    const smsRows = db.prepare('SELECT * FROM sms_log ORDER BY id DESC').all();

    const trackingByPhone = new Map(trackingRows.map(r => [r.phone, r.code]));

    const result = vehicles.map(v => ({
      ...v,
      tracking_code: trackingByPhone.get(normalizePhone(v.phone)) || null,
      damages: damages.filter(d => d.vehicle_id === v.id),
      services: services.filter(s => s.vehicle_id === v.id),
      sms_logs: smsRows.filter(m => m.vehicle_id === v.id)
    }));

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Yeni araç kabulü oluşturur
adminApiRouter.post('/vehicles', (req, res) => {
  try {
    const {
      plate, brand, model, year, status, customer, phone, vin,
      mileage, fuel_type, transmission,
      intake_date, delivery_date,
      damage_part, damage_desc, damage_severity
    } = req.body;

    const todayIso = toIsoDate(new Date());
    const finalIntake = (intake_date && /^\d{4}-\d{2}-\d{2}$/.test(intake_date)) ? intake_date : todayIso;
    const defaultDeliveryOffset = status === 'Musait' ? 0 : status === 'Agir Hasarli' ? 5 : 2;
    const finalDelivery = (delivery_date && /^\d{4}-\d{2}-\d{2}$/.test(delivery_date))
      ? delivery_date
      : offsetIsoDate(defaultDeliveryOffset);

    const stmt = db.prepare(`
      INSERT INTO vehicles (plate, brand, model, year, status, customer, phone, vin, mileage, fuel_type, transmission, created_at, intake_date, delivery_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const cleanMileage = mileage
      ? (String(mileage).toLowerCase().includes('km') ? String(mileage).trim() : `${String(mileage).trim()} km`)
      : 'Belirtilmedi';

    const finalPhone = (phone || '').trim() || '0500 000 00 00';
    const result = stmt.run(
      plate.toUpperCase().trim(),
      brand.trim(),
      (model || '').trim() || 'Standart',
      Number(year) || 2022,
      status || 'Bakimda',
      customer.trim(),
      finalPhone,
      vin ? vin.toUpperCase().trim() : `VIN-${Date.now()}`,
      cleanMileage,
      fuel_type || 'Benzin',
      transmission || 'Otomatik',
      finalIntake,
      finalIntake,
      finalDelivery
    );

    const newVehicleId = result.lastInsertRowid;
    const trackingCode = ensureTrackingCode(finalPhone, customer.trim());

    if (damage_part) {
      db.prepare(`
        INSERT INTO damages (vehicle_id, part, description, severity, status, reported_date, cost_estimate)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(newVehicleId, damage_part, damage_desc || 'Girişte tespit edilen hasar', damage_severity || 'Orta', 'Aktif', finalIntake, '');
    }

    const initialServiceStatus = (status === 'Musait') ? 'Tamamlandı' : 'Devam Ediyor';
    db.prepare(`
      INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      newVehicleId,
      finalIntake,
      'Araç servis kabulü',
      '',
      initialServiceStatus,
      initialServiceStatus === 'Tamamlandı' ? 'Araç teslimata hazır şekilde kabul edildi.' : 'Araç atölyeye kabul edildi, servis ve bakım işlemleri devam ediyor.',
      'Servis Danışmanı'
    );

    res.status(201).json({ success: true, id: newVehicleId, tracking_code: trackingCode });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3b. UPDATE VEHICLE INTAKE / DELIVERY DATES
adminApiRouter.put('/vehicles/:id/dates', (req, res) => {
  try {
    const vehicleId = Number(req.params.id);
    const { intake_date, delivery_date } = req.body;

    const vehicle = db.prepare('SELECT id, intake_date, delivery_date FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle) return res.status(404).json({ error: 'Araç bulunamadı' });

    const nextIntake = (intake_date && /^\d{4}-\d{2}-\d{2}$/.test(intake_date)) ? intake_date : vehicle.intake_date;
    const nextDelivery = (delivery_date && /^\d{4}-\d{2}-\d{2}$/.test(delivery_date)) ? delivery_date : vehicle.delivery_date;

    db.prepare('UPDATE vehicles SET intake_date = ?, delivery_date = ? WHERE id = ?').run(nextIntake, nextDelivery, vehicleId);
    res.json({ success: true, intake_date: nextIntake, delivery_date: nextDelivery });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. UPDATE VEHICLE STATUS (WITH AUTOMATIC DAMAGE REPAIR LOGIC!)
adminApiRouter.put('/vehicles/:id/status', (req, res) => {
  try {
    const vehicleId = Number(req.params.id);
    const { newStatus } = req.body;

    if (!['Musait', 'Bakimda', 'Agir Hasarli', 'Teslim Edildi'].includes(newStatus)) {
      return res.status(400).json({ error: 'Geçersiz durum' });
    }

    if (newStatus === 'Musait' || newStatus === 'Teslim Edildi') {
      const ongoingServices = db.prepare("SELECT * FROM services WHERE vehicle_id = ? AND status != 'Tamamlandı'").all(vehicleId);
      if (ongoingServices.length > 0) {
        return res.status(400).json({
          success: false,
          error: 'Bu aracın atölyede devam eden bakımı bulunmaktadır. Devam eden bakım tamamlanmadan bu işlem yapılamaz.',
          ongoingServices
        });
      }
    }

    db.prepare('UPDATE vehicles SET status = ? WHERE id = ?').run(newStatus, vehicleId);

    let autoRepairedCount = 0;
    const todayIso = toIsoDate(new Date());

    if (newStatus === 'Musait') {
      const activeDamages = db.prepare("SELECT * FROM damages WHERE vehicle_id = ? AND status = 'Aktif'").all(vehicleId);
      if (activeDamages.length > 0) {
        autoRepairedCount = activeDamages.length;
        db.prepare("UPDATE damages SET status = 'Onarıldı', repaired_date = ? WHERE vehicle_id = ? AND status = 'Aktif'").run(todayIso, vehicleId);

        const damagedParts = activeDamages.map(d => d.part).join(', ');
        db.prepare(`
          INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          vehicleId,
          todayIso,
          'Hasar onarımı ve teslim öncesi kontrol',
          '',
          'Tamamlandı',
          `Araç teslime hazır durumuna alındı. Aktif hasarlar (${damagedParts}) onarıldı, son kontroller tamamlandı.`,
          'Atölye Şefi'
        );
      }
    }

    res.json({ success: true, newStatus, autoRepairedCount });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4b. DELIVER VEHICLE (Teslim et -> Atölyeden çıkar, Servis geçmişine kaydet, kaydı silme)
adminApiRouter.post('/vehicles/:id/deliver', (req, res) => {
  try {
    const vehicleId = Number(req.params.id);
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle) return res.status(404).json({ error: 'Araç bulunamadı' });

    if (vehicle.status !== 'Musait') {
      return res.status(400).json({ error: 'Yalnızca teslime hazır durumdaki araçlar teslim edilebilir.' });
    }

    const ongoingServices = db.prepare("SELECT * FROM services WHERE vehicle_id = ? AND status != 'Tamamlandı'").all(vehicleId);
    if (ongoingServices.length > 0) {
      return res.status(400).json({
        error: 'Devam eden servis işlemi bulunan araç teslim edilemez.',
        ongoingServices
      });
    }

    const todayIso = toIsoDate(new Date());

    // Güvenlik ağı: aktif hasar varsa onarıldı olarak kapat
    db.prepare("UPDATE damages SET status = 'Onarıldı', repaired_date = ? WHERE vehicle_id = ? AND status = 'Aktif'").run(todayIso, vehicleId);

    // Aracı silmeden 'Teslim Edildi' statüsüne al ve teslim tarihini kaydet
    db.prepare("UPDATE vehicles SET status = 'Teslim Edildi', delivery_date = ? WHERE id = ?").run(todayIso, vehicleId);

    // Servis geçmişine teslim kaydını ekle
    db.prepare(`
      INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      vehicleId,
      todayIso,
      'Araç teslimi',
      '',
      'Tamamlandı',
      `${vehicle.customer} adına teslim edildi.`,
      'Servis Yetkilisi'
    );

    res.json({ success: true, delivered_date: todayIso });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. ADD DAMAGE RECORD
adminApiRouter.post('/damages', (req, res) => {
  try {
    const { vehicle_id, part, description, severity, cost_estimate } = req.body;
    const todayIso = toIsoDate(new Date());

    db.prepare(`
      INSERT INTO damages (vehicle_id, part, description, severity, status, reported_date, cost_estimate)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(vehicle_id, part, description || '', severity || 'Orta', 'Aktif', todayIso, normalizeMoney(cost_estimate));

    db.prepare("UPDATE vehicles SET status = 'Bakimda' WHERE id = ? AND status IN ('Musait', 'Teslim Edildi')").run(vehicle_id);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 6. MANUALLY REPAIR DAMAGE
adminApiRouter.put('/damages/:id/repair', (req, res) => {
  try {
    const todayIso = toIsoDate(new Date());
    db.prepare("UPDATE damages SET status = 'Onarıldı', repaired_date = ? WHERE id = ?").run(todayIso, req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7. ADD SERVICE RECORD
adminApiRouter.post('/services', (req, res) => {
  try {
    const { vehicle_id, type, cost, details, technician, status } = req.body;
    const todayIso = toIsoDate(new Date());
    const serviceStatus = status || 'Devam Ediyor';

    db.prepare(`
      INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(vehicle_id, todayIso, type, normalizeMoney(cost), serviceStatus, details || 'Servis ve bakım işlemi atölyede devam ediyor.', technician || 'Servis');

    if (serviceStatus === 'Devam Ediyor') {
      db.prepare("UPDATE vehicles SET status = 'Bakimda' WHERE id = ? AND status IN ('Musait', 'Teslim Edildi')").run(vehicle_id);
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7b. COMPLETE ONGOING SERVICE
adminApiRouter.put('/services/:id/complete', (req, res) => {
  try {
    const todayIso = toIsoDate(new Date());
    db.prepare(`
      UPDATE services
      SET status = 'Tamamlandı',
          details = 'Periyodik bakım ve parça kontrolleri tamamlandı. Araç teslimata hazır.',
          date = ?
      WHERE id = ?
    `).run(todayIso, req.params.id);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Takip bağlantısı içeren bilgilendirme SMS'ini sms_log tablosuna kaydeder (gerçek SMS atmaz)
adminApiRouter.post('/vehicles/:id/sms', (req, res) => {
  try {
    const vehicleId = Number(req.params.id);
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle) return res.status(404).json({ error: 'Araç bulunamadı' });

    const code = ensureTrackingCode(vehicle.phone, vehicle.customer);
    if (!code) {
      return res.status(400).json({ error: 'Araç için geçerli telefon numarası bulunamadı.' });
    }

    const siteBase = (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const message = `Tüzen Otomotiv: Aracınızın durumunu takip edebilirsiniz. Takip no: ${code} Adres: ${siteBase}/?takip=${code}`;
    const createdAt = new Date().toISOString();

    const info = db.prepare(
      'INSERT INTO sms_log (vehicle_id, phone, message, created_at) VALUES (?, ?, ?, ?)'
    ).run(vehicleId, vehicle.phone, message, createdAt);

    res.status(201).json({
      success: true,
      tracking_code: code,
      sms: {
        id: info.lastInsertRowid,
        vehicle_id: vehicleId,
        phone: vehicle.phone,
        message,
        created_at: createdAt
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Araç kaydını ilişkili hasar, servis ve SMS kayıtlarıyla birlikte siler
adminApiRouter.delete('/vehicles/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM sms_log WHERE vehicle_id = ?').run(req.params.id);
    db.prepare('DELETE FROM damages WHERE vehicle_id = ?').run(req.params.id);
    db.prepare('DELETE FROM services WHERE vehicle_id = ?').run(req.params.id);
    db.prepare('DELETE FROM vehicles WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.use('/api/admin', adminApiRouter);

// Start Express Server
app.listen(PORT, () => {
  console.log(`Tüzen Otomotiv yayında: http://localhost:${PORT}`);
});
