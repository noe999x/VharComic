/* VharComic Dev 0.4 — klien baca komik untuk api.vharasc.dev (layer apps_v2).
   Kontrak respons mengikuti app/api/apps_v2/models.py + normalizers.py:
   envelope {status, success, author, data, message}; list {items[], pagination{}};
   item {title, slug, thumbnail, chapter, type, status, rating, date};
   detail {title, thumbnail, cover, synopsis, rating, alter_title,
           metadata{status, type, author, artist, released}, genres[],
           chapters[{chapter, slug, date}], related[]};
   read {title, series_title, series_slug, images[], navigation{prev_slug, next_slug}};
   Search param: q. Pagination param: page. API key via query param apikey.
   Nama sumber disamarkan di UI: komikindo = "Source Alpha", komikkita = "Source Beta",
   kiryuu = "Source Gamma", ikiru = "Source Delta"
   (slug internal tetap untuk URL API).
   /read dua segmen (Gamma/Delta): /read/{series_slug}/{chapter} — chapter
   slug ADALAH nomor chapter (desimal dipertahankan, mis. 36.2); Alpha/Beta
   satu segmen: /read/{chapter_slug}. Lihat readApiPath().
   Auth (v1.2, app/api/v1/auth.py + keycheck.py): register/verify/login/resend-otp
   mengembalikan {success, message, ...} datar (bukan envelope data); /me butuh
   header Authorization Bearer; keycheck memakai envelope BaseResponse {success, data}.
   Password TIDAK PERNAH disimpan di perangkat — hanya token + api_key + info akun. */
'use strict';

var API_BASE = 'https://api.vharasc.dev/api/apps_v2';
var API_V1_BASE = 'https://api.vharasc.dev/api/v1';
var SITE_URL = 'https://api.vharasc.dev';
var TELEGRAM_URL = 'https://t.me/vharasc';
var APP_VERSION = '0.5-dev';
var APP_VERSION_CODE = 5; // 0.5-dev: eksperimen UI — collapse Pengaturan/Akun + accordion pemilih platform/tipe di Beranda.
var IS_DEV = true; // DEV: build eksperimen — cek pembaruan dimatikan; tidak ada force update di dev.
var APP_LATEST_URL = API_V1_BASE + '/app/comic/latest'; // JANGAN /app/latest — itu kanal aplikasi anime.
var FETCH_TIMEOUT_MS = 30000;

// VharComic: 4 sumber komik. Nama asli disamarkan di UI (lihat platformName);
// id (slug) dipakai untuk URL API /api/apps_v2/{id}/...
// readTwoSegment: /read dua segmen /read/{series_slug}/{chapter} (PR #73);
// Alpha/Beta satu segmen /read/{chapter_slug}.
var PLATFORMS = [
  { id: 'komikindo', name: 'Source Alpha', color: '#38bdf8' },
  { id: 'komikkita', name: 'Source Beta',  color: '#f472b6' },
  { id: 'kiryuu',    name: 'Source Gamma', color: '#a78bfa', readTwoSegment: true },
  { id: 'ikiru',     name: 'Source Delta', color: '#34d399', readTwoSegment: true }
];
/* ------------------------------------------------------------------ */
/* Penyimpanan: jembatan native (SharedPreferences) bila ada,          */
/* fallback localStorage. API key TIDAK PERNAH keluar dari perangkat.  */
/* ------------------------------------------------------------------ */
var store = {
  get: function (k, d) {
    try {
      if (window.VharApp && window.VharApp.getString) {
        var v = window.VharApp.getString(k, '');
        return (v === '' || v === null) ? d : v;
      }
      var ls = localStorage.getItem(k);
      return ls === null ? d : ls;
    } catch (e) { return d; }
  },
  set: function (k, v) {
    try {
      if (window.VharApp && window.VharApp.setString) window.VharApp.setString(k, String(v));
      else localStorage.setItem(k, String(v));
    } catch (e) {}
  },
  del: function (k) {
    try {
      if (window.VharApp && window.VharApp.removeString) window.VharApp.removeString(k);
      else localStorage.removeItem(k);
    } catch (e) {}
  }
};
function storeJson(k, d) {
  try { var raw = store.get(k, ''); return raw ? JSON.parse(raw) : d; }
  catch (e) { return d; }
}
function storeJsonSet(k, v) { store.set(k, JSON.stringify(v)); }

/* ------------------------------------------------------------------ */
/* Log error (v1.6) — debugging. Error JS, promise yang tidak          */
/* tertangani, dan kegagalan API dicatat di perangkat (maks. 100       */
/* entri terakhir) di kunci `va_error_log`. Log TIDAK dikirim ke       */
/* mana pun — user sendiri yang menyalinnya dari Pengaturan saat        */
/* melaporkan bug. Tidak ada API key/token di dalam entri log.         */
/* ------------------------------------------------------------------ */
var ERROR_LOG_KEY = 'va_error_log';
var ERROR_LOG_MAX = 100;
function logError(type, msg, extra) {
  try {
    var list = storeJson(ERROR_LOG_KEY, []);
    if (!Array.isArray(list)) list = [];
    list.push({
      ts: new Date().toISOString(),
      type: String(type || 'error'),
      msg: String(msg || '').slice(0, 500),
      extra: extra ? String(extra).slice(0, 300) : ''
    });
    while (list.length > ERROR_LOG_MAX) list.shift();
    storeJsonSet(ERROR_LOG_KEY, list);
  } catch (e) {}
}
function getErrorLog() { var l = storeJson(ERROR_LOG_KEY, []); return Array.isArray(l) ? l : []; }
function clearErrorLog() { storeJsonSet(ERROR_LOG_KEY, []); }
/** Teks log lengkap (terbaru dulu) — siap disalin & ditempel ke Telegram. */
function errorLogText() {
  var list = getErrorLog();
  var head = 'Log error VharComic ' + APP_VERSION + ' — ' + list.length + ' entri';
  if (!list.length) return head + '\nBelum ada error tercatat.';
  return head + ' (terbaru dulu):\n' + list.slice().reverse().map(function (e) {
    return '[' + (e.ts || '') + '] ' + (e.type || '') + ': ' + (e.msg || '') +
      (e.extra ? ' (' + e.extra + ')' : '');
  }).join('\n');
}
/** Tangkap error JS + promise rejection yang tidak tertangani. */
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('error', function (ev) {
    logError('js', (ev && ev.message) || 'Unknown error',
      (ev && ev.filename ? ev.filename : '') + ((ev && ev.lineno) ? ':' + ev.lineno : ''));
  });
  window.addEventListener('unhandledrejection', function (ev) {
    var r = ev && ev.reason;
    logError('promise', (r && r.message) ? r.message : String(r));
  });
}

/* ------------------------------------------------------------------ */
/* Cache Jelajah (v1.8) — tersimpan di perangkat, pakai TTL. Genre     */
/* jarang berubah (24 jam); daftar Ongoing/Completed/Tipe berubah     */
/* lebih sering tapi tidak secepat 1-12 jam (6 jam). Hanya respons    */
/* sukses halaman 1 yang di-cache; halaman lanjutan selalu fresh.     */
/* ------------------------------------------------------------------ */
var CACHE_GENRE_TTL = 24 * 60 * 60 * 1000;
var CACHE_LIST_TTL = 6 * 60 * 60 * 1000;
function cacheGet(key, ttl) {
  var raw = storeJson('va_cache_' + key, null);
  if (!raw || typeof raw.ts !== 'number') return null;
  if (Date.now() - raw.ts > ttl) return null;
  return raw;
}
function cacheSet(key, value) {
  value.ts = Date.now();
  storeJsonSet('va_cache_' + key, value);
}
function cacheDel(key) { store.del('va_cache_' + key); }

function getApiKey() { return (store.get('va_key', '') || '').trim(); }
function getEnabledSources() {
  var saved = storeJson('va_sources', null);
  if (Array.isArray(saved) && saved.length) {
    return PLATFORMS.map(function (p) { return p.id; }).filter(function (id) { return saved.indexOf(id) >= 0; });
  }
  return PLATFORMS.map(function (p) { return p.id; });
}
function platformName(id) {
  for (var i = 0; i < PLATFORMS.length; i++) if (PLATFORMS[i].id === id) return PLATFORMS[i].name;
  return id;
}
function platformColor(id) {
  for (var i = 0; i < PLATFORMS.length; i++) if (PLATFORMS[i].id === id) return PLATFORMS[i].color || '';
  return '';
}
/** Pemilih platform modern (v1.3): baris pill scrollable dengan dot warna khas
    tiap platform. items: [{value, label, platform}] — `platform` (id) untuk
    warna dot, '' = dot abu-abu netral (pilihan "Semua"). `onPick` nama fungsi
    global yang dipanggil saat pill ditekan (mis. 'setHomeFilter'); logika
    fetch/filter tidak berubah, hanya tampilannya. */
function platformPickerHtml(items, activeValue, onPick) {
  return '<div class="plat-picker">' + items.map(function (it) {
    var color = it.platform ? platformColor(it.platform) : '';
    return '<button class="plat-pill' + (it.value === activeValue ? ' active' : '') + '" data-plat="' + esc(it.platform || 'all') + '"' +
      (color ? ' style="--plat:' + color + '"' : '') +
      ' onclick="' + onPick + '(\'' + it.value + '\')"><span class="plat-dot"></span>' + esc(it.label) + '</button>';
  }).join('') + '</div>';
}

/* ------------------------------------------------------------------ */
/* Helper                                                              */
/* ------------------------------------------------------------------ */
function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
/** Escape string untuk dipakai sebagai argumen '...' di onclick="..." inline:
    aman dari apostrof/backslash di judul/slug/URL. */
function jsArg(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    .replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function thumbUrl(t) {
  t = (t || '').trim();
  if (!t) return '';
  if (t.indexOf('/') === 0) return SITE_URL + t; // thumbnail proxy relatif
  return t;
}
function safeHttpUrl(u) {
  u = (u || '').trim();
  return /^https?:\/\//i.test(u) ? u : '';
}
/** Normalisasi judul untuk dedup antar-platform. */
function normTitle(t) {
  return String(t || '').toLowerCase()
    // Judul /detail KomikIndo berawalan "Komik " (H1 situs: "Komik Solo
    // Leveling"), judul list/search tidak. Tanpa ini, judul detail tidak
    // pernah cocok dengan judul sumber lain — "Cari di sumber lain" selalu
    // gagal meski judulnya sama. Di aplikasi anime tidak ada masalah ini
    // karena judul detail anime tidak membawa awalan seperti ini.
    .replace(/^komik\s+/, '')
    .replace(/sub indo/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function openExternal(url) {
  url = safeHttpUrl(url);
  if (!url) return;
  try {
    if (window.VharApp && window.VharApp.openExternal) { window.VharApp.openExternal(url); return; }
  } catch (e) {}
  window.open(url, '_blank');
}
var toastTimer = null;
function toast(msg) {
  var el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
}

/* ------------------------------------------------------------------ */
/* API client (apps_v2)                                                */
/* ------------------------------------------------------------------ */
function httpMessage(status, json) {
  if (json && json.message) return json.message;
  if (status === 401) return 'API key tidak valid atau sudah kedaluwarsa. Periksa di Pengaturan.';
  if (status === 403) return 'Akses ditolak oleh server. Periksa API key di Pengaturan.';
  if (status === 429) return 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.';
  if (status === 503) return 'API sedang maintenance. Coba lagi nanti.';
  return 'Server mengembalikan error (HTTP ' + status + ').';
}
/** GET /api/apps_v2/{platform}{path}?apikey=...&params — selalu {ok, data, error}. */
function apiGet(platform, path, params) {
  var key = getApiKey();
  var url = API_BASE + '/' + platform + path;
  var qs = [];
  qs.push('apikey=' + encodeURIComponent(key));
  if (params) Object.keys(params).forEach(function (k) {
    qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
  });
  url += (url.indexOf('?') >= 0 ? '&' : '?') + qs.join('&');
  var ctrl = ('AbortController' in window) ? new AbortController() : null;
  var timer = null;
  if (ctrl) timer = setTimeout(function () { ctrl.abort(); }, FETCH_TIMEOUT_MS);
  var opts = ctrl ? { signal: ctrl.signal } : {};
  return fetch(url, opts).then(function (res) {
    if (timer) clearTimeout(timer);
    return res.text().then(function (text) {
      var json = null;
      try { json = JSON.parse(text); } catch (e) {}
      if (!res.ok) {
        logError('api', 'HTTP ' + res.status, platform + ' ' + path);
        return { ok: false, http: res.status, error: httpMessage(res.status, json) };
      }
      if (!json || json.success !== true) {
        return { ok: false, http: res.status, error: (json && json.message) || 'Server mengembalikan error.' };
      }
      return { ok: true, data: json.data || {} };
    });
  }).catch(function (e) {
    if (timer) clearTimeout(timer);
    if (e && e.name === 'AbortError') {
      logError('api', 'timeout 30 detik', platform + ' ' + path);
      return { ok: false, error: 'Permintaan timeout — server lambat merespons. Coba lagi.' };
    }
    logError('api', 'gagal terhubung (network)', platform + ' ' + path);
    return { ok: false, error: 'Tidak bisa terhubung ke server. Periksa koneksi internet.' };
  });
}
/** Panggil endpoint list yang sama ke beberapa platform secara paralel. */
function apiMultiList(platforms, path, params) {
  var jobs = platforms.map(function (p) {
    return apiGet(p, path, params).then(function (r) {
      return { platform: p, res: r };
    });
  });
  return Promise.all(jobs);
}

/* ------------------------------------------------------------------ */
/* Auth (v1.2) — daftar/login/OTP/info akun, tanpa ke situs            */
/* Endpoint: POST /auth/register|verify|login|resend-otp, GET /auth/me */
/* (Bearer), GET /keycheck?apikey=. Lihat app/api/v1/auth.py.          */
/* ------------------------------------------------------------------ */
/** Sesi login: token JWT (30 hari) + info akun. Password TIDAK disimpan. */
function getAuthToken() { return (store.get('va_token', '') || '').trim(); }
function getAccount() { return storeJson('va_account', null); } // {email, username} | null
function setAccount(email, username) { storeJsonSet('va_account', { email: email || '', username: username || '' }); }
/** Hapus sesi login saja (token + info akun). API key TIDAK ikut terhapus. */
function clearAuthSession() { store.del('va_token'); store.del('va_account'); }

/**
 * Panggil /api/v1/* — selalu {ok, http, json, error}.
 * method 'GET'|'POST'; body = objek (dikirim JSON) atau null;
 * withAuth = true menambahkan header Authorization: Bearer <token>.
 * Endpoint auth mengembalikan {success, message, ...} datar; keycheck memakai
 * envelope {success, data}. Pemanggil membaca field dari `json`.
 */
function apiAuth(method, path, body, withAuth) {
  var url = API_V1_BASE + path;
  var headers = {};
  if (method === 'POST') headers['Content-Type'] = 'application/json';
  if (withAuth) {
    var token = getAuthToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;
  }
  var ctrl = ('AbortController' in window) ? new AbortController() : null;
  var timer = null;
  if (ctrl) timer = setTimeout(function () { ctrl.abort(); }, FETCH_TIMEOUT_MS);
  var opts = { method: method, headers: headers };
  if (ctrl) opts.signal = ctrl.signal;
  if (body) opts.body = JSON.stringify(body);
  return fetch(url, opts).then(function (res) {
    if (timer) clearTimeout(timer);
    return res.text().then(function (text) {
      var json = null;
      try { json = JSON.parse(text); } catch (e) {}
      if (!json) {
        if (res.status >= 500) logError('api', 'HTTP ' + res.status + ' (tanpa JSON)', 'auth ' + path);
        return { ok: false, http: res.status, json: null, error: httpMessage(res.status, null) };
      }
      if (!res.ok || json.success === false) {
        // 4xx auth (key/token salah, input salah) adalah kondisi normal
        // user — tidak dicatat; yang dicatat hanya kegagalan server (5xx).
        if (res.status >= 500) logError('api', 'HTTP ' + res.status, 'auth ' + path);
        return { ok: false, http: res.status, json: json,
          error: json.message || json.detail || httpMessage(res.status, json) };
      }
      return { ok: true, http: res.status, json: json, error: '' };
    });
  }).catch(function (e) {
    if (timer) clearTimeout(timer);
    if (e && e.name === 'AbortError') {
      logError('api', 'timeout 30 detik', 'auth ' + path);
      return { ok: false, http: 0, json: null, error: 'Permintaan timeout — server lambat merespons. Coba lagi.' };
    }
    logError('api', 'gagal terhubung (network)', 'auth ' + path);
    return { ok: false, http: 0, json: null, error: 'Tidak bisa terhubung ke server. Periksa koneksi internet.' };
  });
}
/** Info key detail dari /keycheck — {ok, data, error}; data null bila gagal. */
function fetchKeyInfo() {
  var key = getApiKey();
  if (!key) return Promise.resolve({ ok: false, data: null, error: 'API key belum diisi.' });
  return apiAuth('GET', '/keycheck?apikey=' + encodeURIComponent(key), null, false).then(function (r) {
    if (!r.ok || !r.json || !r.json.data) return { ok: false, data: null, error: r.error || 'Info key tidak bisa dimuat.' };
    return { ok: true, data: r.json.data, error: '' };
  });
}
/** Profil + info key dari /me (butuh token). 401 = token tidak valid/kedaluarsa. */
function fetchProfile() {
  return apiAuth('GET', '/auth/me', null, true).then(function (r) {
    if (!r.ok) return { ok: false, http: r.http, json: r.json, error: r.error };
    return { ok: true, http: r.http, json: r.json, error: '' };
  });
}

/* Validasi klien — aturan sama dengan server (UserModel.py + user_service.py). */
function validEmail(e) {
  return /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/.test(String(e || ''));
}
function validUsername(u) {
  u = String(u || '');
  if (u.length < 3 || u.length > 32) return false;
  if (/^[a-zA-Z0-9]{3}$/.test(u)) return true;
  return /^[a-zA-Z0-9][a-zA-Z0-9_]{1,30}[a-zA-Z0-9]$/.test(u);
}
function validPassword(p) { return String(p || '').length >= 8; }
function validOtp(o) { return /^\d{6}$/.test(String(o || '').trim()); }

/** Format tanggal ISO ke format Indonesia singkat; '' bila tidak bisa diparse. */
function fmtDate(iso) {
  if (!iso) return '';
  try {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch (e) { return String(iso).slice(0, 10); }
}
/** Masking API key untuk tampilan: 8 karakter pertama + ••••. */
function maskKey(key) {
  key = String(key || '');
  if (key.length <= 12) return key ? key.slice(0, 4) + '••••' : '';
  return key.slice(0, 8) + '••••••••' + key.slice(-4);
}
function copyText(text, doneMsg) {
  function done() { toast(doneMsg || 'Disalin'); }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(); });
      return;
    }
  } catch (e) {}
  legacyCopy();
  function legacyCopy() {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    } catch (e2) { toast('Gagal menyalin — salin manual dari Pengaturan'); }
  }
}
function copyApiKey() { var k = getApiKey(); if (k) copyText(k, 'API key disalin'); }

/* ------------------------------------------------------------------ */
/* Gabung + dedup hasil antar-platform                                 */
/* ------------------------------------------------------------------ */
/** results: [{platform, items}] -> merged [{title, sources:[{platform, slug, thumbnail, chapter, type, status}]}] */
function mergeItems(results) {
  var byKey = {};
  var order = [];
  results.forEach(function (r) {
    (r.items || []).forEach(function (it) {
      if (!it || !it.title) return;
      var key = normTitle(it.title) || ('__notitle__' + it.slug);
      var src = {
        platform: r.platform, slug: it.slug || '', thumbnail: it.thumbnail || '',
        chapter: it.chapter || '', type: it.type || '', status: it.status || '',
        date: it.date || '' // DEV: disimpan untuk chip metadata Latest
      };
      if (!byKey[key]) {
        byKey[key] = { title: it.title, sources: [src] };
        order.push(key);
      } else {
        var exists = byKey[key].sources.some(function (s) { return s.platform === r.platform; });
        if (!exists) byKey[key].sources.push(src);
      }
    });
  });
  return order.map(function (k) { return byKey[k]; });
}
/** Gabung dua daftar merged (untuk "Muat lagi"). */
function mergeMerged(a, b) {
  var byKey = {};
  var order = [];
  function add(m) {
    var key = normTitle(m.title);
    if (!byKey[key]) { byKey[key] = { title: m.title, sources: m.sources.slice() }; order.push(key); }
    else m.sources.forEach(function (s) {
      var exists = byKey[key].sources.some(function (x) { return x.platform === s.platform; });
      if (!exists) byKey[key].sources.push(s);
    });
  }
  (a || []).forEach(add);
  (b || []).forEach(add);
  return order.map(function (k) { return byKey[k]; });
}

/* ------------------------------------------------------------------ */
/* Riwayat + favorit (lokal)                                           */
/* ------------------------------------------------------------------ */
function getHistory() { return storeJson('va_history', []); }
function addHistory(entry) {
  // v1.12: entri baru tanpa thumbnail tidak boleh menimpa thumbnail yang
  // sudah tersimpan (baca ulang dari Riwayat dulu menyimpan '' karena
  // detailCache sesi masih kosong — thumbnail hilang permanen).
  if (!entry.thumbnail) {
    var prev = null;
    getHistory().some(function (x) {
      if (x.platform === entry.platform && x.seriesSlug === entry.seriesSlug && x.chapter === entry.chapter) { prev = x; return true; }
      return false;
    });
    if (prev && prev.thumbnail) entry.thumbnail = prev.thumbnail;
  }
  var h = getHistory().filter(function (x) {
    return !(x.platform === entry.platform && x.seriesSlug === entry.seriesSlug && x.chapter === entry.chapter);
  });
  h.unshift(entry);
  storeJsonSet('va_history', h.slice(0, 50));
}
/** Chapter yang sudah dibaca untuk satu seri — kunci slug chapter -> true.
 *  Dipakai untuk centang di daftar chapter. */
function readChapters(platform, seriesSlug) {
  var set = {};
  getHistory().forEach(function (h) {
    if (h.platform === platform && h.seriesSlug === seriesSlug && h.chapter) set[h.chapter] = true;
  });
  return set;
}
/** Satu entri terbaru per seri (v1.7) — untuk "Lanjutkan Membaca". */
function resumeList() {
  var seen = {}, out = [];
  getHistory().forEach(function (h) {
    var k = h.platform + '|' + h.seriesSlug;
    if (!seen[k]) { seen[k] = true; out.push(h); }
  });
  return out.slice(0, 8);
}
/** Link baca dari satu entri riwayat (dipakai halaman Riwayat + resume). */
function historyReadHref(h) {
  return '#/read/' + h.platform + '/' + encodeURIComponent(h.seriesSlug) +
    '?ch=' + encodeURIComponent(h.chapter || '');
}
/** Kartu resume — poster + judul + "Chapter X • Platform",
 *  ketuk = langsung lanjut baca chapter terakhir. */
function resumeCardHtml(h) {
  var seriesTitle = h.title || h.seriesSlug;
  var chapterLabel = h.chapterLabel || 'Chapter terakhir';
  var thumb = thumbUrl(h.thumbnail);
  return '<a class="card resume-card" href="' + historyReadHref(h) + '">' +
    '<div class="thumb"><div class="noimg">VharComic</div>' +
    (thumb ? '<img src="' + esc(thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '') +
    '</div><div class="body"><div class="title">' + esc(seriesTitle) + '</div>' +
    '<div class="meta">' + esc(chapterLabel) + ' • ' + esc(platformName(h.platform)) + '</div></div></a>';
}
function getFavs() { return storeJson('va_favs', []); }
function isFav(platform, slug) {
  return getFavs().some(function (f) { return f.platform === platform && f.slug === slug; });
}
function toggleFav(platform, slug, title, thumbnail) {
  var favs = getFavs();
  var i = -1;
  favs.forEach(function (f, idx) { if (f.platform === platform && f.slug === slug) i = idx; });
  if (i >= 0) { favs.splice(i, 1); toast('Dihapus dari favorit'); }
  else {
    favs.unshift({ platform: platform, slug: slug, title: title || slug, thumbnail: thumbnail || '', ts: Date.now() });
    toast('Ditambah ke favorit');
  }
  storeJsonSet('va_favs', favs.slice(0, 100));
}

/* ------------------------------------------------------------------ */
/* State sesi + router hash                                            */
/* ------------------------------------------------------------------ */
var state = {
  token: 0,
  home: null,            // {latest:[merged], typeCache:{platform|type: items}, failed:[]}
  homeFilter: 'all',     // filter Rilisan Terbaru (gabungan)
  homeType: 'manga',       // tipe komik aktif di seksi Tipe Komik
  search: { q: '', page: 1, merged: [], failed: [], loadingMore: false },
  searchIndex: {},       // normTitle -> merged item (untuk "sumber lain" di detail)
  browse: { platform: '', tab: 'genre', genres: null },
  list: { key: '', page: 1, items: [], hasNext: false, title: '' },
  detailCache: {},       // platform|slug -> {title, chapters, thumbnail}
  historySelect: { active: false, selected: {} }, // v1.7 — mode pilih hapus riwayat
  favSelect: { active: false, selected: {} }, // v1.8 — mode pilih hapus favorit
  // v1.2 — auth: mode 'login'|'register'|'otp'|'manual'; email dipakai alur OTP.
  auth: { mode: 'login', email: '', username: '', notice: '', otpCooldownUntil: 0, otpTimer: null, forgotStep: 1, forgotIdentifier: '',
    // v1.23-dev — Turnstile anti-bot via iframe hosted (backend PR #62).
    // Token disimpan saat halaman widget (api.vharasc.dev) mengirimnya
    // lewat postMessage; origin lain diabaikan (onTurnstileMessage).
    turnstile: { token: null, ready: false, error: false } },
  account: { profile: null, keyInfo: null, loaded: false, sessionExpired: false }
};

function parseHash() {
  var h = (location.hash || '').replace(/^#/, '');
  if (!h) h = '/home';
  var qi = h.indexOf('?');
  var path = qi >= 0 ? h.slice(0, qi) : h;
  var query = {};
  if (qi >= 0) {
    new URLSearchParams(h.slice(qi + 1)).forEach(function (v, k) { query[k] = v; });
  }
  var parts = path.split('/').filter(Boolean).map(function (s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  });
  return { parts: parts, query: query };
}

function setActiveNav(name) {
  document.querySelectorAll('#bottom-nav a').forEach(function (a) {
    a.classList.toggle('active', a.getAttribute('data-nav') === name);
  });
  var dot = document.getElementById('key-dot');
  dot.className = 'key-dot ' + (getApiKey() ? 'on' : 'off');
  dot.title = getApiKey() ? 'API key tersimpan' : 'API key belum diisi — buka Pengaturan';
}

function route() {
  var r = parseHash();
  var parts = r.parts;
  state.token++;
  var tok = state.token;
  var name = parts[0] || 'home';
  // v1.2: hentikan timer hitung mundur OTP saat pindah layar.
  if (state.auth.otpTimer) { clearInterval(state.auth.otpTimer); state.auth.otpTimer = null; }
  setActiveNav(['home', 'search', 'browse', 'history', 'settings'].indexOf(name) >= 0 ? name : '');
  window.scrollTo(0, 0);
  if (name === 'home') renderHome(tok);
  else if (name === 'search') renderSearch(tok, r.query.q || '');
  // v1.1: masuk #/browse selalu reset tab ke 'genre' — tanpa ini, tab terakhir
  // (ongoing/completed) membuat Jelajah terpental lagi ke #/list (bug Back v1.0).
  else if (name === 'browse') { state.browse.tab = 'genre'; renderBrowse(tok); }
  else if (name === 'list') renderList(tok, parts[1] || '', parts[2] || '', parts[3] || '', r.query);
  else if (name === 'detail') renderDetail(tok, parts[1] || '', parts[2] || '');
  else if (name === 'read') renderRead(tok, parts[1] || '', parts[2] || '', r.query);
  else if (name === 'history') renderHistory(tok);
  else if (name === 'settings') renderSettings(tok);
  else if (name === 'account') renderAccount(tok);
  else renderHome(tok);
  // v1.5: buka aplikasi langsung ke layar selain Beranda (deep link) —
  // splash tetap hilang setelah waktu tampil minimum, tidak menunggu fetch.
  if (name !== 'home') hideSplash();
  // v1.2: transisi antar layar — restart animasi fade/slide di #view.
  try {
    var viewEl = document.getElementById('view');
    viewEl.classList.remove('view-in');
    void viewEl.offsetWidth;
    viewEl.classList.add('view-in');
  } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* Potongan HTML umum                                                  */
/* ------------------------------------------------------------------ */
function loadingHtml(text) {
  return '<div class="loading"><div class="spin"></div>' + esc(text || 'Memuat…') + '</div>';
}
/** Skeleton grid kartu — dipakai saat daftar utama masih dimuat (v1.2). */
function skeletonGridHtml(n) {
  var items = '';
  for (var i = 0; i < (n || 6); i++) {
    items += '<div class="card skel-card"><div class="thumb skel"></div>' +
      '<div class="body"><div class="skel skel-line"></div><div class="skel skel-line short"></div></div></div>';
  }
  return '<div class="grid">' + items + '</div>';
}
/** Ikon SVG inline (tanpa emoji) untuk empty-state. */
function svgIcon(name) {
  var paths = {
    inbox: '<path d="M3 13l2.5-8h13L21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6z"/><path d="M3 13h6l2 3h2l2-3h6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'
  };
  return '<svg class="empty-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[name] || paths.inbox) + '</svg>';
}
/** Penghalang saat belum ada API key — mengarah ke layar Akun (v1.2). */
function keyGateHtml() {
  return '<div class="notice info"><b>API key belum diisi.</b><br>' +
    'Aplikasi ini memakai API dari api.vharasc.dev, jadi butuh API key gratis milikmu sendiri. ' +
    'Daftar akun di dalam aplikasi — key dibuat otomatis setelah verifikasi email. ' +
    'Key tersimpan hanya di HP ini.</div>' +
    '<a class="btn block" href="#/account">Login / Daftar / Isi API key</a>' +
    '<p class="small muted center" style="margin-top:10px">Key gratis, berlaku 7 hari. Kalau kedaluwarsa, login lagi untuk melihat key-mu.</p>';
}
function failedSourcesHtml(failed) {
  if (!failed || !failed.length) return '';
  // Satu platform bisa gagal dua kali (Beranda: Latest + Tipe Komik) — nama dan
  // alasan masing-masing tampil sekali saja.
  var names = [], reasons = [];
  failed.forEach(function (f) {
    var n = platformName(f.platform);
    if (names.indexOf(n) < 0) names.push(n);
    if (f.error && reasons.indexOf(f.error) < 0) reasons.push(f.error);
  });
  var html = '<div class="notice"><b>Sebagian sumber gagal dimuat:</b> ' + esc(names.join(', ')) +
    '. Menampilkan hasil dari sumber lain.';
  // Alasan error (mis. "Request limit exceeded for this API key") — sama
  // seperti Jelajah yang menampilkan error mentah via errorHtml. Tanpa ini
  // pengguna tidak tahu kenapa sumbernya gagal.
  if (reasons.length) html += '<br><span class="small">Penyebab: ' + esc(reasons.join('; ')) + '</span>';
  return html + ' <button class="link-btn" onclick="route()">Coba lagi</button></div>';
}
function errorHtml(msg) {
  return '<div class="notice error">' + esc(msg) + ' <button class="link-btn" onclick="route()">Coba lagi</button></div>';
}
function cardHtml(m) {
  var p = m.sources[0];
  var badges = m.sources.map(function (s, i) {
    return '<span class="src-badge' + (i === 0 ? ' primary' : '') + '">' + esc(platformName(s.platform)) + '</span>';
  }).join('');
  var meta = [p.chapter, p.type, p.status].filter(Boolean).join(' • ');
  var thumb = thumbUrl(p.thumbnail);
  var img = thumb
    ? '<img src="' + esc(thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">'
    : '';
  return '<a class="card" href="#/detail/' + esc(p.platform) + '/' + encodeURIComponent(p.slug) + '">' +
    '<div class="thumb"><div class="noimg">VharComic</div>' + img + '</div>' +
    '<div class="body"><div class="title">' + esc(m.title) + '</div>' +
    (meta ? '<div class="meta">' + esc(meta) + '</div>' : '') +
    '<div>' + badges + '</div></div></a>';
}
function singleCardHtml(platform, it) {
  return cardHtml({
    title: it.title || it.slug || '(tanpa judul)',
    sources: [{ platform: platform, slug: it.slug || '', thumbnail: it.thumbnail || '',
      chapter: it.chapter || '', type: it.type || '', status: it.status || '', date: it.date || '' }]
  });
}

/* ------------------------------------------------------------------ */
/* Beranda                                                             */
/* ------------------------------------------------------------------ */
function renderHome(tok) {
  var view = document.getElementById('view');
  // v1.5: tidak ada key — layar key-gate langsung tampil, splash boleh hilang.
  if (!getApiKey()) { view.innerHTML = '<h1>Beranda</h1>' + keyGateHtml(); hideSplash(); return; }
  if (!state.home) {
    view.innerHTML = '<h1>Beranda</h1><p class="small muted">Memuat rilisan terbaru dari ' + getEnabledSources().length + ' sumber…</p>' + skeletonGridHtml(6);
    var platforms = getEnabledSources();
    apiMultiList(platforms, '/latest', { page: 1 }).then(function (latestRes) {
      if (tok !== state.token) return;
      var failed = [];
      function collect(resList) {
        var ok = [];
        resList.forEach(function (r) {
          if (r.res.ok) ok.push({ platform: r.platform, items: (r.res.data.items || []) });
          else failed.push({ platform: r.platform, error: r.res.error });
        });
        return ok;
      }
      state.home = {
        latest: mergeItems(collect(latestRes)),
        typeCache: {},
        failed: failed
      };
      // v1.5: data Beranda pertama selesai dimuat — splash boleh hilang.
      if (tok === state.token) { renderHomeBody(tok); hideSplash(); }
    }).catch(function () { if (tok === state.token) hideSplash(); });
    return;
  }
  renderHomeBody(tok);
  hideSplash();
}
/* ------------------------------------------------------------------ */
/* Beranda DEV (redesign 1.13-dev — blueprint wireframe Bro)           */
/* ------------------------------------------------------------------ */
/** Judul seri + label chapter dari satu entri riwayat (dipakai hero dan
 *  kartu carousel). */
function resumeTitleParts(h) {
  return {
    seriesTitle: h.title || h.seriesSlug,
    chapterLabel: h.chapterLabel || 'Chapter terakhir'
  };
}
/** Hero "Terakhir Dibaca": banner entri riwayat terbaru — badge
 *  Platform kanan-atas, tombol Lanjut kiri-bawah, label Chapter
 *  kanan-bawah. */
function devHeroHtml(h) {
  var t = resumeTitleParts(h);
  var thumb = thumbUrl(h.thumbnail);
  return '<div class="dev-hero">' +
    (thumb ? '<img src="' + esc(thumb) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '<div class="noimg">VharComic</div>') +
    '<div class="dev-hero-shade"></div>' +
    '<span class="dev-badge-plat">' + esc(platformName(h.platform)) + '</span>' +
    '<div class="dev-hero-cap"><div class="dev-hero-title">' + esc(t.seriesTitle) + '</div>' +
    '<a class="btn small" href="' + historyReadHref(h) + '">▶ Lanjut</a></div>' +
    '<span class="dev-badge-ep">' + esc(t.chapterLabel) + '</span></div>';
}
/** Kartu Riwayat untuk carousel: banner + badge Platform (kanan atas) +
 *  Chapter (kanan bawah) + judul 3 baris. */
function devHistCardHtml(h) {
  var t = resumeTitleParts(h);
  var thumb = thumbUrl(h.thumbnail);
  return '<a class="dev-hist-card" href="' + historyReadHref(h) + '">' +
    '<div class="dev-hist-banner"><div class="noimg">VharComic</div>' +
    (thumb ? '<img src="' + esc(thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '') +
    '<span class="dev-badge-plat">' + esc(platformName(h.platform)) + '</span>' +
    '<span class="dev-badge-ep">' + esc(t.chapterLabel) + '</span></div>' +
    '<div class="dev-hist-title">' + esc(t.seriesTitle) + '</div></a>';
}
/** Geser carousel Riwayat satu kartu ke kiri/kanan. */
function devScrollHist(dir) {
  var el = document.getElementById('dev-hist-row');
  if (!el) return;
  if (el.scrollBy) el.scrollBy({ left: dir * 170, behavior: 'smooth' });
  else el.scrollLeft += dir * 170;
}
/** Accordion pemilih (0.5-dev, eksperimen) menggantikan <select> native di
 *  Beranda: tertutup menampilkan pilihan aktif (dot warna + label + chevron);
 *  dibuka menampilkan daftar pilihan; tap satu pilihan memanggil onPick
 *  seperti sebelumnya, lalu Beranda di-render ulang (accordion menutup).
 *  toggleDevAcc menutup accordion lain — hanya satu yang terbuka.
 *  DEV_ACC_IDS = dua accordion yang ada di Beranda (platform + tipe). */
var DEV_ACC_IDS = ['dev-acc-plat', 'dev-acc-type'];
function toggleDevAcc(id) {
  DEV_ACC_IDS.forEach(function (other) {
    if (other !== id) { var o = document.getElementById(other); if (o) o.classList.remove('open'); }
  });
  var el = document.getElementById(id);
  if (!el) return;
  if (el.classList.contains('open')) el.classList.remove('open');
  else el.classList.add('open');
}
function devAccSelectHtml(id, options, activeValue, onPick) {
  var active = null;
  options.forEach(function (o) { if (o.value === activeValue) active = o; });
  if (!active) active = options[0];
  var items = options.map(function (o) {
    var dot = o.color ? '<span class="plat-dot" style="background:' + o.color + '"></span>' : '';
    return '<button type="button" class="dev-acc-item' + (o.value === activeValue ? ' active' : '') + '"' +
      ' onclick="' + onPick + '(\'' + esc(o.value) + '\')">' + dot + '<span class="dev-acc-item-label">' + esc(o.label) + '</span>' +
      (o.value === activeValue ? '<span class="dev-acc-check">✓</span>' : '') + '</button>';
  }).join('');
  var activeDot = active.color ? '<span class="plat-dot" style="background:' + active.color + '"></span>' : '';
  return '<div class="dev-acc" id="' + id + '">' +
    '<button type="button" class="dev-acc-head" onclick="toggleDevAcc(\'' + id + '\')" aria-expanded="false">' +
    activeDot + '<span class="dev-acc-label">' + esc(active.label) + '</span>' +
    '<span class="dev-acc-chev">▾</span></button>' +
    '<div class="dev-acc-list">' + items + '</div></div>';
}
/** Chip metadata: dari field yang dimiliki sumber JSON — chapter, type,
 *  status, date — hanya yang tidak kosong yang tampil. */
function devMetaChips(p) {
  var vals = [p.chapter, p.type, p.status, p.date].filter(Boolean);
  return vals.map(function (v) { return '<span class="dev-chip">' + esc(v) + '</span>'; }).join('');
}
/** Chip platform: satu chip per sumber judul, dengan dot warna. */
function devPlatChips(sources) {
  return sources.map(function (s) {
    var color = platformColor(s.platform);
    return '<span class="dev-chip plat"' + (color ? ' style="--plat:' + color + '"' : '') + '><span class="plat-dot"></span>' + esc(platformName(s.platform)) + '</span>';
  }).join('');
}
/** Baris Latest: thumbnail besar + judul + chip metadata + chip platform. */
function devLatestRowHtml(m) {
  var p = m.sources[0];
  var thumb = thumbUrl(p.thumbnail);
  var img = thumb
    ? '<img src="' + esc(thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">'
    : '';
  return '<a class="dev-latest-row" href="#/detail/' + esc(p.platform) + '/' + encodeURIComponent(p.slug) + '">' +
    '<div class="dev-latest-thumb"><div class="noimg">VharComic</div>' + img + '</div>' +
    '<div class="dev-latest-body"><div class="dev-latest-title">' + esc(m.title) + '</div>' +
    '<div class="dev-chips">' + devMetaChips(p) + '</div>' +
    '<div class="dev-chips">' + devPlatChips(m.sources) + '</div></div></a>';
}
/** Baris daftar (DEV): satu item mentah -> baris gaya Latest. */
function devSingleRowHtml(platform, it) {
  return devLatestRowHtml({
    title: it.title || it.slug || '(tanpa judul)',
    sources: [{ platform: platform, slug: it.slug || '', thumbnail: it.thumbnail || '',
      chapter: it.chapter || '', type: it.type || '', status: it.status || '', date: it.date || '' }]
  });
}
function renderHomeBody(tok) {
  var view = document.getElementById('view');
  var home = state.home;
  var enabled = getEnabledSources();
  var filter = state.homeFilter;
  function filterMerged(list) {
    if (filter === 'all') return list;
    return list.filter(function (m) { return m.sources.some(function (s) { return s.platform === filter; }); })
      .map(function (m) {
        var primary = m.sources.filter(function (s) { return s.platform === filter; })[0];
        var rest = m.sources.filter(function (s) { return s.platform !== filter; });
        return { title: m.title, sources: [primary].concat(rest) };
      });
  }
  var latest = filterMerged(home.latest);
  // Section Tipe memakai platform yang dipilih di Latest
  // ('Semua Platform' -> platform aktif pertama).
  var typePlatform = (filter !== 'all' && enabled.indexOf(filter) >= 0) ? filter : enabled[0];
  var type = state.homeType || 'manga';
  var typeLabels = { manga: 'Manga', manhwa: 'Manhwa', manhua: 'Manhua' };
  var typeItems = home.typeCache ? home.typeCache[typePlatform + '|' + type] : undefined;
  var latestOpts = [{ value: 'all', label: 'Semua Platform' }].concat(enabled.map(function (p) { return { value: p, label: platformName(p), color: platformColor(p) }; }));
  var typeOpts = ['manga', 'manhwa', 'manhua'].map(function (t) { return { value: t, label: typeLabels[t] }; });
  var resume = resumeList();
  var html = failedSourcesHtml(home.failed);
  // Hero Terakhir Dibaca (entri riwayat terbaru).
  if (resume.length) html += devHeroHtml(resume[0]);
  else html += '<div class="dev-hero empty"><div class="dev-hero-empty">Belum ada yang dibaca.<br><span class="small muted">Mulai dari Latest di bawah.</span></div></div>';
  // Section Riwayat — carousel dengan tombol Prev/Next.
  if (resume.length) {
    html += '<div class="dev-sec-head"><h2>Riwayat</h2></div>' +
      '<div class="dev-hist-wrap"><div class="dev-hist-row" id="dev-hist-row">' +
      resume.map(devHistCardHtml).join('') + '</div>' +
      '<button class="dev-car-btn prev" onclick="devScrollHist(-1)" aria-label="Sebelumnya">‹</button>' +
      '<button class="dev-car-btn next" onclick="devScrollHist(1)" aria-label="Berikutnya">›</button></div>';
  }
  // Section Latest — accordion platform + baris thumbnail/judul/chip.
  html += '<div class="dev-sec-head"><h2>Latest</h2>' + devAccSelectHtml('dev-acc-plat', latestOpts, filter, 'setHomeFilter') + '</div>';
  if (!latest.length) {
    html += '<div class="empty">' + svgIcon('inbox') + 'Belum ada rilisan dari sumber yang aktif.<br>' +
      '<button class="btn ghost small" style="margin-top:10px" onclick="refreshHome()">Muat ulang</button></div>';
  } else {
    html += '<div class="dev-latest-list">' + latest.map(devLatestRowHtml).join('') + '</div>';
  }
  // Section Tipe Komik — chip Manga/Manhwa/Manhua untuk platform Latest.
  html += '<div class="dev-sec-head"><h2>Tipe Komik</h2>' + devAccSelectHtml('dev-acc-type', typeOpts, type, 'setHomeType') + '</div>';
  html += '<p class="small muted" style="margin:-4px 0 10px">Menampilkan ' + esc(typeLabels[type]) + ' dari ' + esc(platformName(typePlatform)) + '.</p>';
  if (typeItems === undefined) {
    html += skeletonGridHtml(3);
    ensureHomeType(tok);
  } else if (typeItems.length) {
    html += '<div class="dev-latest-list">' + typeItems.map(function (it) { return devSingleRowHtml(typePlatform, it); }).join('') + '</div>' +
      '<p class="center" style="margin-top:8px"><a class="btn ghost small" href="#/list/' + esc(typePlatform) + '/' + esc(type) + '">Lihat semua ' + esc(typeLabels[type]) + ' ' + esc(platformName(typePlatform)) + '</a></p>';
  } else {
    html += '<p class="small muted">Tidak ada ' + esc(typeLabels[type]) + ' dari ' + esc(platformName(typePlatform)) + ' saat ini.</p>';
  }
  view.innerHTML = html;
}
function setHomeFilter(f) { state.homeFilter = f; state.token++; renderHomeBody(state.token); ensureHomeType(state.token); }
function setHomeType(t) { state.homeType = t; state.token++; renderHomeBody(state.token); ensureHomeType(state.token); }
/** Ambil daftar tipe aktif untuk platform Latest (sekali per platform+tipe). */
function ensureHomeType(tok) {
  if (!state.home) return;
  var enabled = getEnabledSources();
  var platform = (state.homeFilter !== 'all' && enabled.indexOf(state.homeFilter) >= 0) ? state.homeFilter : enabled[0];
  if (!platform) return;
  var key = platform + '|' + (state.homeType || 'manga');
  state.home.typeCache = state.home.typeCache || {};
  state.home.typeLoading = state.home.typeLoading || {};
  if (state.home.typeCache[key] !== undefined || state.home.typeLoading[key]) return;
  state.home.typeLoading[key] = true;
  apiGet(platform, '/' + (state.homeType || 'manga'), { page: 1 }).then(function (r) {
    if (!state.home) return;
    state.home.typeLoading[key] = false;
    state.home.typeCache[key] = r.ok ? (r.data.items || []) : [];
    if (tok === state.token) renderHomeBody(tok);
  });
}
function refreshHome() { state.home = null; state.token++; renderHome(state.token); }

/* ------------------------------------------------------------------ */
/* Cari                                                                */
/* ------------------------------------------------------------------ */
function renderSearch(tok, q) {
  var view = document.getElementById('view');
  var html = '<h1>Cari Komik</h1>' +
    '<form class="search-row" onsubmit="return submitSearch(event)">' +
    '<input type="search" id="search-input" placeholder="Judul komik…" value="' + esc(q || state.search.q) + '" autocomplete="off">' +
    '<button class="btn" type="submit">Cari</button></form>';
  if (!getApiKey()) { view.innerHTML = html + keyGateHtml(); return; }
  view.innerHTML = html + '<div id="search-results"></div>';
  var box = document.getElementById('search-results');
  if (!q) {
    if (state.search.q) { box.innerHTML = searchResultsHtml(); bindSearchMore(); }
    else box.innerHTML = '<p class="muted small center" style="margin-top:18px">Pencarian mencakup ' +
      getEnabledSources().map(platformName).join(', ') + ' sekaligus.<br>Contoh: <b>Solo Leveling</b>, <b>Jujutsu Kaisen</b>, <b>One Piece</b>.</p>';
    return;
  }
  if (q !== state.search.q) {
    state.search = { q: q, page: 1, merged: [], failed: [], loadingMore: false };
    box.innerHTML = '<p class="small muted">Mencari "' + esc(q) + '" di semua sumber…</p>' + skeletonGridHtml(6);
    runSearchPage(tok, 1);
  } else {
    box.innerHTML = searchResultsHtml();
    bindSearchMore();
  }
}
function submitSearch(ev) {
  ev.preventDefault();
  var q = (document.getElementById('search-input').value || '').trim();
  if (!q) return false;
  location.hash = '#/search?q=' + encodeURIComponent(q);
  return false;
}
function runSearchPage(tok, page) {
  var q = state.search.q;
  apiMultiList(getEnabledSources(), '/search', { q: q, page: page }).then(function (resList) {
    if (tok !== state.token || q !== state.search.q) return;
    var ok = [], failed = [];
    resList.forEach(function (r) {
      if (r.res.ok) ok.push({ platform: r.platform, items: (r.res.data.items || []) });
      else failed.push({ platform: r.platform, error: r.res.error });
    });
    var merged = mergeItems(ok);
    state.search.merged = page === 1 ? merged : mergeMerged(state.search.merged, merged);
    state.search.page = page;
    state.search.failed = failed;
    state.search.loadingMore = false;
    state.search.merged.forEach(function (m) { state.searchIndex[normTitle(m.title)] = m; });
    var box = document.getElementById('search-results');
    if (box) { box.innerHTML = searchResultsHtml(); bindSearchMore(); }
  });
}
function searchResultsHtml() {
  var s = state.search;
  var html = failedSourcesHtml(s.failed);
  if (!s.merged.length) {
    return html + '<div class="empty">' + svgIcon('search') + 'Tidak ada hasil untuk <b>' + esc(s.q) + '</b>.<br>' +
      '<span class="small">Coba kata kunci lain atau judul bahasa Inggris/Jepang.</span></div>';
  }
  html += '<p class="small muted">' + s.merged.length + ' judul ditemukan untuk "' + esc(s.q) + '"</p>' +
    '<div class="dev-latest-list">' + s.merged.map(devLatestRowHtml).join('') + '</div>' +
    '<div style="margin-top:14px" class="center"><button class="btn ghost" id="search-more" onclick="searchLoadMore()">Muat hasil lainnya</button></div>';
  return html;
}
function bindSearchMore() {
  var btn = document.getElementById('search-more');
  if (btn && state.search.loadingMore) { btn.disabled = true; btn.textContent = 'Memuat…'; }
}
function searchLoadMore() {
  state.search.loadingMore = true;
  bindSearchMore();
  runSearchPage(state.token, state.search.page + 1);
}

/* ------------------------------------------------------------------ */
/* Jelajah                                                             */
/* ------------------------------------------------------------------ */
function renderBrowse(tok) {
  var view = document.getElementById('view');
  if (!getApiKey()) { view.innerHTML = '<h1>Jelajah</h1>' + keyGateHtml(); return; }
  var enabled = getEnabledSources();
  if (!state.browse.platform || enabled.indexOf(state.browse.platform) < 0) state.browse.platform = enabled[0];
  var platform = state.browse.platform;
  var tab = state.browse.tab;
  var pills = platformPickerHtml(enabled.map(function (p) {
    return { value: p, label: platformName(p), platform: p };
  }), platform, 'setBrowsePlatform');
  var tabs = [['genre', 'Genre'], ['ongoing', 'Ongoing'], ['completed', 'Completed']]
    .map(function (t) {
      return '<button class="chip' + (t[0] === tab ? ' active' : '') + '" onclick="setBrowseTab(\'' + t[0] + '\')">' + t[1] + '</button>';
    }).join('');
  var html = '<h1>Jelajah</h1>' + pills + '<div class="chips">' + tabs + '</div>';
  // v1.1: TIDAK ADA lagi redirect ke #/list di sini (itu akar bug Back v1.0:
  // setiap kembali ke #/browse langsung terpental ke #/list). #/browse selalu
  // me-render layar Jelajah (tab genre); pindah ke list hanya lewat tap tab
  // di setBrowseTab().
  // v1.8: daftar genre di-cache 24 jam — kembali ke Jelajah tidak fetch ulang.
  var cached = cacheGet('genre_' + platform, CACHE_GENRE_TTL);
  if (cached && Array.isArray(cached.genres) && cached.genres.length) {
    view.innerHTML = html + '<div id="genre-box">' + genreChipsHtml(platform, cached.genres) + '</div>' +
      '<p class="small muted">Daftar genre dari cache. <button class="link-btn" onclick="refreshGenres()">Muat ulang</button></p>';
    return;
  }
  view.innerHTML = html + '<div id="genre-box">' + loadingHtml('Memuat daftar genre ' + platformName(platform) + '…') + '</div>';
  apiGet(platform, '/list-genre', {}).then(function (r) {
    if (tok !== state.token) return;
    var box = document.getElementById('genre-box');
    if (!box) return;
    if (!r.ok) { box.innerHTML = errorHtml(r.error); return; }
    var genres = (r.data.genres || []).filter(function (g) { return g && (g.name || g.slug); });
    if (!genres.length) { box.innerHTML = '<div class="empty">Daftar genre kosong untuk ' + esc(platformName(platform)) + '.</div>'; return; }
    cacheSet('genre_' + platform, { genres: genres });
    box.innerHTML = genreChipsHtml(platform, genres);
  });
}
/** Chip genre (dipakai renderBrowse cache & fetch). */
function genreChipsHtml(platform, genres) {
  return '<div class="chips">' + genres.map(function (g) {
    var label = g.name || g.slug;
    return '<a class="chip" href="#/list/' + esc(platform) + '/genre/' + encodeURIComponent(g.slug || '') +
      '?name=' + encodeURIComponent(label) + '">' + esc(label) + '</a>';
  }).join('') + '</div>';
}
/** Hapus cache genre platform aktif lalu muat ulang. */
function refreshGenres() {
  cacheDel('genre_' + state.browse.platform);
  state.token++;
  renderBrowse(state.token);
}
function setBrowsePlatform(p) { state.browse.platform = p; state.token++; renderBrowse(state.token); }
function setBrowseTab(t) {
  state.browse.tab = t;
  if (t === 'genre') { state.token++; renderBrowse(state.token); }
  else location.hash = '#/list/' + state.browse.platform + '/' + t;
}

/* ------------------------------------------------------------------ */
/* Daftar (genre / ongoing / completed / tipe) + pagination             */
/* ------------------------------------------------------------------ */
function renderList(tok, platform, kind, slug, query) {
  var view = document.getElementById('view');
  if (!getApiKey()) { view.innerHTML = '<h1>Jelajah</h1>' + keyGateHtml(); return; }
  if (!platform || PLATFORMS.map(function (p) { return p.id; }).indexOf(platform) < 0) {
    view.innerHTML = errorHtml('Sumber tidak dikenal.');
    return;
  }
  var titles = { genre: query.name || 'Genre', ongoing: 'Ongoing', completed: 'Completed', manga: 'Manga', manhwa: 'Manhwa', manhua: 'Manhua' };
  var title = (titles[kind] || kind) + ' — ' + platformName(platform);
  var key = platform + '|' + kind + '|' + slug;
  if (state.list.key !== key) {
    // v1.8: halaman 1 daftar di-cache 6 jam — pindah antar-daftar tidak
    // fetch ulang selama cache masih berlaku.
    var cached = cacheGet('list_' + key, CACHE_LIST_TTL);
    if (cached && Array.isArray(cached.items) && cached.items.length) {
      state.list = { key: key, page: 1, items: cached.items, hasNext: !!cached.hasNext, title: title, cached: true };
      view.innerHTML = listHtml();
      bindListMore(tok, platform, kind, slug);
      return;
    }
    state.list = { key: key, page: 1, items: [], hasNext: false, title: title, cached: false };
    view.innerHTML = '<h1>' + esc(title) + '</h1>' + skeletonGridHtml(6);
    runListPage(tok, platform, kind, slug, 1);
    return;
  }
  view.innerHTML = listHtml();
  bindListMore(tok, platform, kind, slug);
}
function listPath(kind, slug) {
  if (kind === 'genre') return '/genre/' + encodeURIComponent(slug);
  return '/' + kind;
}
function runListPage(tok, platform, kind, slug, page) {
  apiGet(platform, listPath(kind, slug), { page: page }).then(function (r) {
    if (tok !== state.token) return;
    var view = document.getElementById('view');
    if (!r.ok) {
      if (page === 1) view.innerHTML = '<h1>' + esc(state.list.title) + '</h1>' + errorHtml(r.error);
      else { toast(r.error); state.list.loadingMore = false; view.innerHTML = listHtml(); bindListMore(tok, platform, kind, slug); }
      return;
    }
    var items = (r.data.items || []).filter(function (it) { return it && it.title; });
    state.list.items = page === 1 ? items : state.list.items.concat(items);
    state.list.page = page;
    state.list.hasNext = !!(r.data.pagination && r.data.pagination.has_next);
    state.list.loadingMore = false;
    if (page === 1) {
      cacheSet('list_' + platform + '|' + kind + '|' + slug, { items: items, hasNext: state.list.hasNext });
      if (state.list.key === platform + '|' + kind + '|' + slug) state.list.cached = false;
    }
    if (tok === state.token) { view.innerHTML = listHtml(); bindListMore(tok, platform, kind, slug); }
  });
}
function listHtml() {
  var s = state.list;
  var html = '<h1>' + esc(s.title) + '</h1>';
  if (s.cached) html += '<p class="small muted">Ditampilkan dari cache. <button class="link-btn" onclick="refreshList()">Segarkan</button></p>';
  if (!s.items.length) return html + '<div class="empty">Daftar ini kosong.</div>';
  var platform = s.key.split('|')[0];
  html += '<div class="dev-latest-list">' + s.items.map(function (it) { return devSingleRowHtml(platform, it); }).join('') + '</div>';
  if (s.hasNext) html += '<div style="margin-top:14px" class="center"><button class="btn ghost" id="list-more">Muat lagi</button></div>';
  return html;
}
/** Hapus cache daftar saat ini lalu muat ulang halaman 1. */
function refreshList() {
  var k = state.list.key;
  if (k) cacheDel('list_' + k);
  state.list = { key: '', page: 1, items: [], hasNext: false, title: '', cached: false };
  state.token++;
  route();
}
function bindListMore(tok, platform, kind, slug) {
  var btn = document.getElementById('list-more');
  if (!btn) return;
  if (state.list.loadingMore) { btn.disabled = true; btn.textContent = 'Memuat…'; return; }
  btn.onclick = function () {
    state.list.loadingMore = true;
    btn.disabled = true; btn.textContent = 'Memuat…';
    runListPage(tok, platform, kind, slug, state.list.page + 1);
  };
}

/* ------------------------------------------------------------------ */
/* Detail                                                              */
/* ------------------------------------------------------------------ */
function readHref(platform, seriesSlug, chapterSlug) {
  return '#/read/' + platform + '/' + encodeURIComponent(seriesSlug) +
    (chapterSlug ? '?ch=' + encodeURIComponent(chapterSlug) : '');
}
function renderDetail(tok, platform, slug) {
  var view = document.getElementById('view');
  if (!getApiKey()) { view.innerHTML = '<h1>Detail</h1>' + keyGateHtml(); return; }
  if (!slug) { view.innerHTML = errorHtml('Slug komik tidak ada.'); return; }
  view.innerHTML = loadingHtml('Memuat detail…');
  apiGet(platform, '/detail/' + encodeURIComponent(slug), {}).then(function (r) {
    if (tok !== state.token) return;
    if (!r.ok) { view.innerHTML = errorHtml(r.error); return; }
    var d = r.data || {};
    var title = d.title || slug;
    var chapters = Array.isArray(d.chapters) ? d.chapters : [];
    state.detailCache[platform + '|' + slug] = { title: title, chapters: chapters, thumbnail: d.thumbnail || '' };
    var fav = isFav(platform, slug);
    var html = '<div class="detail-head"><div class="poster">' +
      (thumbUrl(d.thumbnail) ? '<img src="' + esc(thumbUrl(d.thumbnail)) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '') +
      '</div><div class="info"><h1>' + esc(title) + '</h1>' +
      (d.alter_title ? '<div class="small muted" style="margin:-6px 0 8px">Judul Alternatif: ' + esc(d.alter_title) + '</div>' : '') +
      '<span class="src-badge primary">' + esc(platformName(platform)) + '</span>' +
      (d.rating ? ' <span class="src-badge">★ ' + esc(String(d.rating)) + '</span>' : '') +
      '<div style="margin-top:10px"><button class="btn small ' + (fav ? 'ghost' : '') + '" id="fav-btn" onclick="toggleFavAndRefresh(\'' + jsArg(platform) + '\',\'' + jsArg(slug) + '\')">' +
      (fav ? '★ Favorit' : '☆ Tambah favorit') + '</button></div>' +
      '</div></div>';
    var genres = Array.isArray(d.genres) ? d.genres.filter(Boolean) : [];
    if (genres.length) html += '<div class="genre-tags">' + genres.map(function (g) { return '<span>' + esc(g) + '</span>'; }).join('') + '</div>';
    // Info komik dari apps_v2 metadata — tampil hanya bila API mengembalikannya.
    var meta = (d.metadata && typeof d.metadata === 'object') ? d.metadata : {};
    var metaRows = [
      ['status', 'Status'], ['type', 'Tipe'], ['author', 'Author'],
      ['artist', 'Artist'], ['released', 'Rilis']
    ].filter(function (kv) { return meta[kv[0]]; });
    if (metaRows.length) {
      html += '<div class="detail-meta">' + metaRows.map(function (kv) {
        return '<div class="meta-row"><span>' + kv[1] + '</span><b>' + esc(String(meta[kv[0]])) + '</b></div>';
      }).join('') + '</div>';
    }
    if (d.synopsis) {
      html += '<p class="synopsis clamp" id="synopsis">' + esc(d.synopsis) + '</p>' +
        '<button class="link-btn" onclick="expandSynopsis()">Baca selengkapnya</button>';
    }
    html += '<div id="alt-sources">' + altSourcesHtml(title, platform) + '</div>';
    var related = Array.isArray(d.related) ? d.related.filter(function (it) { return it && it.slug; }) : [];
    if (related.length) {
      html += '<h3>Komik terkait</h3><div class="chips">' + related.map(function (it) {
        return '<a class="chip" href="#/detail/' + esc(platform) + '/' + encodeURIComponent(it.slug) + '">' +
          esc(it.title || it.slug) + '</a>';
      }).join('') + '</div>';
    }
    html += '<h2>Daftar Chapter (' + chapters.length + ')</h2>';
    if (!chapters.length) {
      html += '<div class="empty">Daftar chapter kosong untuk judul ini.</div>';
    } else {
      // Chapter yang sudah dibaca (ada di riwayat) diberi centang ✓.
      var read = readChapters(platform, slug);
      html += '<div class="ep-list">' + chapters.map(function (ch) {
        var chSlug = ch.slug || '';
        var label = ch.chapter || 'Chapter';
        var num = String(ch.chapter || '').match(/(\d+(?:\.\d+)?)/);
        var sub = ch.date || '';
        if (!chSlug) {
          return '<div class="ep-item"><span class="ep-num">' + esc(num ? num[1] : '–') + '</span>' +
            '<span class="ep-title">' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span></div>';
        }
        var isRead = read[chSlug] === true;
        return '<a class="ep-item' + (isRead ? ' watched' : '') + '" href="' + readHref(platform, slug, chSlug) + '">' +
          '<span class="ep-num">' + esc(num ? num[1] : '▶') + '</span>' +
          '<span class="ep-title">' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' +
          '<span class="ep-go">' + (isRead ? '✓' : '▶') + '</span></a>';
      }).join('') + '</div>';
    }
    view.innerHTML = html;
  });
}
function expandSynopsis() {
  var el = document.getElementById('synopsis');
  if (el) el.classList.remove('clamp');
  event.target.style.display = 'none';
}
function toggleFavAndRefresh(platform, slug) {
  var cached = state.detailCache[platform + '|' + slug] || {};
  toggleFav(platform, slug, cached.title || slug, cached.thumbnail || '');
  state.token++;
  renderDetail(state.token, platform, slug);
}
/** "Sumber lain" dari hasil pencarian terakhir, atau tombol cari manual. */
function altSourcesHtml(title, currentPlatform) {
  var m = state.searchIndex[normTitle(title)];
  var others = m ? m.sources.filter(function (s) { return s.platform !== currentPlatform; }) : [];
  var html = '<h3>Sumber lain</h3>';
  if (others.length) {
    html += '<div class="chips">' + others.map(function (s) {
      return '<a class="chip" href="#/detail/' + esc(s.platform) + '/' + encodeURIComponent(s.slug) + '">' +
        esc(platformName(s.platform)) + '</a>';
    }).join('') + '</div>';
  } else {
    html += '<p class="small muted">Judul ini mungkin juga ada di sumber lain. ' +
      '<button class="link-btn" onclick="findAltSources(\'' + jsArg(title) + '\',\'' + jsArg(currentPlatform) + '\')">Cari di sumber lain</button></p>';
  }
  return html;
}
function findAltSources(title, currentPlatform) {
  var box = document.getElementById('alt-sources');
  if (box) box.innerHTML = '<h3>Sumber lain</h3><p class="small muted">Mencari…</p>';
  var others = getEnabledSources().filter(function (p) { return p !== currentPlatform; });
  if (!others.length) { if (box) box.innerHTML = '<h3>Sumber lain</h3><p class="small muted">Tidak ada sumber lain yang aktif.</p>'; return; }
  // Judul /detail KomikIndo berawalan "Komik " — search situs tidak
  // menemukan apa pun dengan query itu (0 hasil di kedua sumber), jadi
  // kirim judul bersih tanpa awalan. Perbandingan judulnya sendiri sudah
  // ditangani normTitle yang membuang awalan yang sama.
  var q = String(title || '').replace(/^komik\s+/i, '').trim();
  apiMultiList(others, '/search', { q: q, page: 1 }).then(function (resList) {
    if (!document.getElementById('alt-sources')) return;
    var target = normTitle(title);
    var found = [];
    resList.forEach(function (r) {
      if (!r.res.ok) return;
      (r.res.data.items || []).forEach(function (it) {
        if (it && it.slug && normTitle(it.title) === target) found.push({ platform: r.platform, slug: it.slug });
      });
    });
    var html = '<h3>Sumber lain</h3>';
    if (found.length) {
      html += '<div class="chips">' + found.map(function (s) {
        return '<a class="chip" href="#/detail/' + esc(s.platform) + '/' + encodeURIComponent(s.slug) + '">' +
          esc(platformName(s.platform)) + '</a>';
      }).join('') + '</div>';
    } else {
      html += '<p class="small muted">Tidak ditemukan judul yang sama persis di sumber lain.</p>';
    }
    document.getElementById('alt-sources').innerHTML = html;
  });
}

/* ------------------------------------------------------------------ */
/* Baca                                                                  */
/* ------------------------------------------------------------------ */
/** Pastikan detail seri ada di detailCache (sesi) sebelum halaman
 *  read menyimpan riwayat / menggambar prev-next. Kalau cache sudah berisi
 *  chapters + thumbnail, langsung selesai tanpa request tambahan; kalau
 *  belum, ambil /detail sekali. Entri cache dengan thumbnail kosong
 *  dianggap cache miss (pola v1.20-dev): gagal fetch tetap memakai entri
 *  lama untuk nav, dan percobaan berikutnya mengulang fetch. */
function ensureDetail(platform, seriesSlug) {
  var key = platform + '|' + seriesSlug;
  var cached = state.detailCache[key];
  if (cached && Array.isArray(cached.chapters) && cached.thumbnail) return Promise.resolve(cached);
  return apiGet(platform, '/detail/' + encodeURIComponent(seriesSlug), {}).then(function (r) {
    if (r.ok) {
      var d = r.data || {};
      state.detailCache[key] = {
        title: d.title || seriesSlug,
        chapters: Array.isArray(d.chapters) ? d.chapters : [],
        thumbnail: d.thumbnail || ''
      };
    }
    return state.detailCache[key] || {};
  }).catch(function () { return state.detailCache[key] || {}; });
}
/** Path /read per sumber: Alpha/Beta satu segmen (/read/{chapter_slug});
 *  Gamma/Delta dua segmen (/read/{series_slug}/{chapter}) — chapter slug
 *  di apps_v2 Gamma/Delta ADALAH nomor chapter (desimal dipertahankan,
 *  mis. 36.2; encodeURIComponent tidak mengubah titik). */
function platformReadTwoSegment(id) {
  for (var i = 0; i < PLATFORMS.length; i++) if (PLATFORMS[i].id === id) return !!PLATFORMS[i].readTwoSegment;
  return false;
}
function readApiPath(platform, seriesSlug, chSlug) {
  if (platformReadTwoSegment(platform)) {
    return '/read/' + encodeURIComponent(seriesSlug) + '/' + encodeURIComponent(chSlug);
  }
  return '/read/' + encodeURIComponent(chSlug);
}
function renderRead(tok, platform, seriesSlug, query) {
  var view = document.getElementById('view');
  if (!getApiKey()) { view.innerHTML = '<h1>Baca</h1>' + keyGateHtml(); return; }
  if (!seriesSlug) { view.innerHTML = errorHtml('Slug komik tidak ada.'); return; }
  var chSlug = (query && query.ch) || '';
  if (!chSlug) { view.innerHTML = errorHtml('Chapter belum dipilih. Buka dari halaman detail dulu.'); return; }
  view.innerHTML = loadingHtml('Memuat chapter…');
  apiGet(platform, readApiPath(platform, seriesSlug, chSlug), {}).then(function (r) {
    if (tok !== state.token) return;
    if (!r.ok) { view.innerHTML = errorHtml(r.error); return; }
    var d = r.data || {};
    var images = (Array.isArray(d.images) ? d.images : []).filter(function (u) { return safeHttpUrl(u); });
    // Halaman read yang dibuka dari Riwayat/Lanjutkan membaca tidak
    // melewati halaman detail — ambil detail dulu bila cache sesi masih
    // kosong, supaya thumbnail riwayat + tombol prev/next tetap ada.
    ensureDetail(platform, seriesSlug).then(function () {
      if (tok !== state.token) return;
      var cached = state.detailCache[platform + '|' + seriesSlug] || {};
      var seriesTitle = d.series_title || cached.title || seriesSlug;
      var chapterLabel = d.title || '';
      if (!chapterLabel && cached.chapters) {
        cached.chapters.forEach(function (ch) { if (ch.slug === chSlug) chapterLabel = ch.chapter || ''; });
      }
      addHistory({
        platform: platform, seriesSlug: seriesSlug, chapter: chSlug,
        chapterLabel: chapterLabel || 'Chapter',
        title: seriesTitle, thumbnail: cached.thumbnail || '', ts: Date.now()
      });
      var html = '<h1 style="font-size:17px">' + esc(chapterLabel || seriesTitle) + '</h1>' +
        '<p class="small muted"><a href="#/detail/' + esc(platform) + '/' + encodeURIComponent(seriesSlug) + '">' + esc(seriesTitle) + '</a> • ' + esc(platformName(platform)) + '</p>';
      if (!images.length) {
        html += '<div class="notice">Tidak ada gambar halaman untuk chapter ini. Coba chapter lain.</div>';
      } else {
        html += '<div class="read-pages">' + images.map(function (u, i) {
          return '<img src="' + esc(u) + '" alt="Halaman ' + (i + 1) + '" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">';
        }).join('') + '</div>';
      }
      html += chapterNavHtml(platform, seriesSlug, chSlug, d.navigation || {});
      view.innerHTML = html;
    });
  });
}
/** Tombol chapter sebelum/sesudah. Sumber utama: navigation dari /read
 *  (Alpha, Gamma, Delta — slug nav Gamma/Delta berupa nomor chapter).
 *  Bila kosong (Beta), dihitung dari daftar chapter di detailCache —
 *  daftar API tersusun terbaru dulu, jadi idx-1 = lebih baru,
 *  idx+1 = lebih lama. */
function chapterNavHtml(platform, seriesSlug, chSlug, nav) {
  var prev = null, next = null;
  if (nav && (nav.prev_slug || nav.next_slug)) {
    prev = nav.prev_slug ? { slug: nav.prev_slug, label: 'Chapter sebelumnya' } : null;
    next = nav.next_slug ? { slug: nav.next_slug, label: 'Chapter berikutnya' } : null;
  } else {
    var cached = state.detailCache[platform + '|' + seriesSlug];
    var list = (cached && cached.chapters) || [];
    var idx = -1;
    list.forEach(function (ch, i) { if (ch.slug === chSlug) idx = i; });
    if (idx >= 0) {
      if (idx + 1 < list.length) prev = { slug: list[idx + 1].slug, label: list[idx + 1].chapter || 'Chapter sebelumnya' };
      if (idx - 1 >= 0) next = { slug: list[idx - 1].slug, label: list[idx - 1].chapter || 'Chapter berikutnya' };
    }
  }
  if (!prev && !next) return '';
  var html = '<div style="display:flex;gap:8px;margin:14px 0">';
  html += prev
    ? '<a class="btn ghost small" style="flex:1" href="' + readHref(platform, seriesSlug, prev.slug) + '">◀ ' + esc(prev.label) + '</a>'
    : '<span style="flex:1"></span>';
  html += next
    ? '<a class="btn ghost small" style="flex:1" href="' + readHref(platform, seriesSlug, next.slug) + '">' + esc(next.label) + ' ▶</a>'
    : '<span style="flex:1"></span>';
  return html + '</div>';
}
/* ------------------------------------------------------------------ */
/* Riwayat + favorit                                                   */
/* ------------------------------------------------------------------ */
function renderHistory(tok) {
  var view = document.getElementById('view');
  var favs = getFavs();
  var hist = getHistory();
  var sel = state.historySelect || { active: false, selected: {} };
  var html = '<h1>Riwayat &amp; Favorit</h1>';
  html += '<h2>Favorit (' + favs.length + ')</h2>';
  if (!favs.length) html += '<p class="small muted">Belum ada favorit. Tandai ★ di halaman detail komik.</p>';
  else {
    // v1.8: Favorit diperlakukan sama seperti Riwayat — mode Pilih untuk
    // hapus pilihan + hapus semua dua ketuk.
    var fsel = state.favSelect || { active: false, selected: {} };
    var fPicked = Object.keys(fsel.selected).filter(function (k) { return fsel.selected[k]; }).length;
    html += '<p><button class="btn ghost small" onclick="toggleFavSelect()">' + (fsel.active ? 'Batal pilih' : 'Pilih') + '</button>' +
      (fsel.active ? ' <span class="small muted">Ketuk item untuk memilih.</span>' : '') + '</p>';
    html += favs.map(function (f, i) {
      var picked = fsel.active && fsel.selected[i] === true;
      var thumb = '<div class="h-thumb">' + (thumbUrl(f.thumbnail) ? '<img src="' + esc(thumbUrl(f.thumbnail)) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '') + '</div>';
      var info = '<div class="h-info"><div class="h-title">' + esc(f.title) + '</div>' +
        '<div class="h-meta">' + esc(platformName(f.platform)) + '</div></div>';
      if (fsel.active) {
        return '<div class="hist-item selectable' + (picked ? ' picked' : '') + '" onclick="toggleFavPick(' + i + ')">' +
          '<input type="checkbox" class="hist-check" ' + (picked ? 'checked' : '') + ' tabindex="-1">' + thumb + info + '</div>';
      }
      return '<a class="hist-item" href="#/detail/' + esc(f.platform) + '/' + encodeURIComponent(f.slug) + '">' + thumb + info + '</a>';
    }).join('');
    if (fsel.active) {
      html += '<p class="center" style="margin-top:14px">' +
        '<button class="btn ghost small" onclick="toggleFavPickAll()">' + (fPicked === favs.length ? 'Batal pilih semua' : 'Pilih semua') + '</button> ' +
        '<button class="btn ghost small" onclick="deleteSelectedFavs(this)"' + (fPicked ? '' : ' disabled') + '>Hapus yang dipilih' + (fPicked ? ' (' + fPicked + ')' : '') + '</button></p>';
    } else {
      html += '<p class="center" style="margin-top:14px"><button class="btn ghost small" onclick="clearFavs(this)">Hapus favorit</button></p>';
    }
  }
  html += '<h2>Terakhir dibaca (' + hist.length + ')</h2>';
  if (!hist.length) html += '<p class="small muted">Belum ada riwayat baca.</p>';
  else {
    var pickedCount = Object.keys(sel.selected).filter(function (k) { return sel.selected[k]; }).length;
    html += '<p><button class="btn ghost small" onclick="toggleHistorySelect()">' + (sel.active ? 'Batal pilih' : 'Pilih') + '</button>' +
      (sel.active ? ' <span class="small muted">Ketuk item untuk memilih.</span>' : '') + '</p>';
    html += hist.map(function (h, i) {
      var picked = sel.active && sel.selected[i] === true;
      var thumb = '<div class="h-thumb">' + (thumbUrl(h.thumbnail) ? '<img src="' + esc(thumbUrl(h.thumbnail)) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '') + '</div>';
      var info = '<div class="h-info"><div class="h-title">' + esc(h.title) + '</div>' +
        '<div class="h-meta">' + esc(platformName(h.platform)) + (h.chapterLabel ? ' • ' + esc(h.chapterLabel) : '') + ' • ' + esc(new Date(h.ts).toLocaleDateString('id-ID')) + '</div></div>';
      if (sel.active) {
        return '<div class="hist-item selectable' + (picked ? ' picked' : '') + '" onclick="toggleHistoryPick(' + i + ')">' +
          '<input type="checkbox" class="hist-check" ' + (picked ? 'checked' : '') + ' tabindex="-1">' + thumb + info + '</div>';
      }
      return '<a class="hist-item" href="' + historyReadHref(h) + '">' + thumb + info + '</a>';
    }).join('');
    if (sel.active) {
      html += '<p class="center" style="margin-top:14px">' +
        '<button class="btn ghost small" onclick="toggleHistoryPickAll()">' + (pickedCount === hist.length ? 'Batal pilih semua' : 'Pilih semua') + '</button> ' +
        '<button class="btn ghost small" onclick="deleteSelectedHistory(this)"' + (pickedCount ? '' : ' disabled') + '>Hapus yang dipilih' + (pickedCount ? ' (' + pickedCount + ')' : '') + '</button></p>';
    } else {
      html += '<p class="center" style="margin-top:14px"><button class="btn ghost small" onclick="clearHistory(this)">Hapus riwayat</button></p>';
    }
  }
  view.innerHTML = html;
}
/* Konfirmasi dua ketuk (v1.7) — cegah hapus tak sengaja. Ketuk pertama
   mengubah label tombol selama 5 detik; ketuk kedua menjalankan aksi. */
var confirmArm = {};
function confirmTwice(key, btn, armLabel, action) {
  if (!confirmArm[key]) {
    confirmArm[key] = true;
    var orig = btn.textContent;
    btn.textContent = armLabel;
    if (btn.classList) btn.classList.add('danger-armed');
    setTimeout(function () {
      delete confirmArm[key];
      try { btn.textContent = orig; if (btn.classList) btn.classList.remove('danger-armed'); } catch (e) {}
    }, 5000);
    return;
  }
  delete confirmArm[key];
  action();
}
/** Hapus SEMUA riwayat — dua ketuk. Panggilan tanpa tombol (kompat lama)
 *  langsung menghapus. */
function clearHistory(btn) {
  if (!btn || typeof btn.textContent !== 'string') {
    storeJsonSet('va_history', []); toast('Riwayat dihapus'); route(); return;
  }
  confirmTwice('clear-history', btn, 'Ketuk lagi untuk hapus semua', function () {
    storeJsonSet('va_history', []);
    state.historySelect = { active: false, selected: {} };
    toast('Riwayat dihapus');
    route();
  });
}
function toggleHistorySelect() {
  state.historySelect = state.historySelect || { active: false, selected: {} };
  state.historySelect.active = !state.historySelect.active;
  state.historySelect.selected = {};
  state.token++;
  renderHistory(state.token);
}
function toggleHistoryPick(i) {
  var sel = state.historySelect;
  if (!sel || !sel.active) return;
  if (sel.selected[i]) delete sel.selected[i]; else sel.selected[i] = true;
  state.token++;
  renderHistory(state.token);
}
function toggleHistoryPickAll() {
  var sel = state.historySelect;
  if (!sel || !sel.active) return;
  var hist = getHistory();
  var n = Object.keys(sel.selected).filter(function (k) { return sel.selected[k]; }).length;
  if (n === hist.length) sel.selected = {};
  else { sel.selected = {}; hist.forEach(function (h, i) { sel.selected[i] = true; }); }
  state.token++;
  renderHistory(state.token);
}
/** Hapus SEMUA favorit — dua ketuk (v1.8, sama seperti hapus riwayat). */
function clearFavs(btn) {
  if (!btn || typeof btn.textContent !== 'string') {
    storeJsonSet('va_favs', []); toast('Favorit dihapus'); return;
  }
  confirmTwice('clear-favs', btn, 'Ketuk lagi untuk hapus semua', function () {
    storeJsonSet('va_favs', []);
    state.favSelect = { active: false, selected: {} };
    toast('Favorit dihapus');
    route();
  });
}
function toggleFavSelect() {
  state.favSelect = state.favSelect || { active: false, selected: {} };
  state.favSelect.active = !state.favSelect.active;
  state.favSelect.selected = {};
  state.token++;
  renderHistory(state.token);
}
function toggleFavPick(i) {
  var sel = state.favSelect;
  if (!sel || !sel.active) return;
  if (sel.selected[i]) delete sel.selected[i]; else sel.selected[i] = true;
  state.token++;
  renderHistory(state.token);
}
function toggleFavPickAll() {
  var sel = state.favSelect;
  if (!sel || !sel.active) return;
  var favs = getFavs();
  var n = Object.keys(sel.selected).filter(function (k) { return sel.selected[k]; }).length;
  if (n === favs.length) sel.selected = {};
  else { sel.selected = {}; favs.forEach(function (f, i) { sel.selected[i] = true; }); }
  state.token++;
  renderHistory(state.token);
}
/** Hapus favorit yang dipilih saja — dua ketuk juga. */
function deleteSelectedFavs(btn) {
  var sel = state.favSelect || { active: false, selected: {} };
  var idxs = Object.keys(sel.selected).filter(function (k) { return sel.selected[k]; })
    .map(function (k) { return parseInt(k, 10); }).sort(function (a, b) { return b - a; });
  if (!idxs.length) { toast('Belum ada yang dipilih'); return; }
  confirmTwice('delete-selected-favs', btn, 'Ketuk lagi untuk hapus ' + idxs.length + ' item', function () {
    var favs = getFavs();
    idxs.forEach(function (i) { favs.splice(i, 1); });
    storeJsonSet('va_favs', favs);
    state.favSelect = { active: false, selected: {} };
    toast(idxs.length + ' favorit dihapus');
    route();
  });
}
/** Hapus riwayat yang dipilih saja — dua ketuk juga. */
function deleteSelectedHistory(btn) {
  var sel = state.historySelect || { active: false, selected: {} };
  var idxs = Object.keys(sel.selected).filter(function (k) { return sel.selected[k]; })
    .map(function (k) { return parseInt(k, 10); }).sort(function (a, b) { return b - a; });
  if (!idxs.length) { toast('Belum ada yang dipilih'); return; }
  confirmTwice('delete-selected-history', btn, 'Ketuk lagi untuk hapus ' + idxs.length + ' item', function () {
    var hist = getHistory();
    idxs.forEach(function (i) { hist.splice(i, 1); });
    storeJsonSet('va_history', hist);
    state.historySelect = { active: false, selected: {} };
    toast(idxs.length + ' riwayat dihapus');
    route();
  });
}

/* ------------------------------------------------------------------ */
/* Akun — daftar/login/OTP/info API key (v1.2)                         */
/* Server TIDAK punya endpoint logout: logout di sini hanya menghapus  */
/* sesi (token + info akun) dari HP ini. API key boleh tetap tersimpan */
/* agar aplikasi tetap jalan. Password TIDAK PERNAH disimpan.          */
/* ------------------------------------------------------------------ */
function setAuthMode(mode) {
  state.auth.mode = mode;
  state.auth.notice = '';
  // v1.10: tiap masuk layar Lupa Password mulai dari langkah 1 (kirim OTP).
  if (mode === 'forgot') state.auth.forgotStep = 1;
  state.token++;
  renderAccount(state.token);
}
function authNoticeHtml() {
  if (!state.auth.notice) return '';
  return '<div class="notice info">' + esc(state.auth.notice) + '</div>';
}
function authTabsHtml() {
  var m = state.auth.mode;
  return '<div class="tab-row">' +
    '<button class="tab-btn' + (m === 'login' ? ' active' : '') + '" onclick="setAuthMode(\'login\')">Login</button>' +
    '<button class="tab-btn' + (m === 'register' ? ' active' : '') + '" onclick="setAuthMode(\'register\')">Daftar</button>' +
    '</div>';
}
function authFormsHtml() {
  var a = state.auth;
  var html = authNoticeHtml();
  if (a.mode === 'otp') {
    return html + collapseCardHtml('<h2>Verifikasi OTP</h2>',
      '<p class="small muted">Kode 6 digit dikirim ke <b>' + esc(a.email) + '</b>. Berlaku 10 menit — cek folder Spam jika tidak ada.</p>' +
      '<div class="field"><label>Kode OTP</label>' +
      '<input type="text" id="auth-otp" class="otp-input" placeholder="••••••" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>' +
      '<button class="btn block" id="verify-btn" onclick="doVerifyOtp()">Verifikasi &amp; dapatkan API key</button>' +
      '<p class="center" style="margin:12px 0 0"><button class="btn ghost small" id="resend-otp-btn" onclick="doResendOtp()">Kirim ulang OTP</button></p>' +
      '<p class="center small muted" style="margin:10px 0 0"><button class="link-btn" onclick="setAuthMode(\'register\')">Ganti email</button> • ' +
      '<button class="link-btn" onclick="setAuthMode(\'login\')">Kembali ke Login</button></p>');
  }
  if (a.mode === 'forgot') {
    // v1.10: Lupa password — langkah 1 kirim OTP, langkah 2 OTP + password baru.
    var body = '<p class="small muted">Kode OTP dikirim ke email yang tertaut dengan akunmu, lalu atur password baru.</p>' +
      '<div class="field"><label>Email atau username</label>' +
      '<input type="text" id="auth-forgot-identifier" placeholder="Email atau username" value="' + esc(a.forgotIdentifier || '') + '" autocomplete="username"></div>' +
      '<button class="btn block" id="forgot-send-btn" onclick="doForgotPassword()">Kirim Kode OTP</button>';
    if (a.forgotStep === 2) {
      body += '<div class="field" style="margin-top:14px"><label>Kode OTP (dari email)</label>' +
        '<input type="text" id="auth-forgot-otp" class="otp-input" placeholder="••••••" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>' +
        '<div class="field"><label>Password baru</label>' +
        '<input type="password" id="auth-forgot-password" placeholder="Minimal 8 karakter" autocomplete="new-password"></div>' +
        '<div class="field"><label>Konfirmasi password baru</label>' +
        '<input type="password" id="auth-forgot-password2" placeholder="Ulangi password baru" autocomplete="new-password"></div>' +
        '<button class="btn block" id="forgot-reset-btn" onclick="doResetPassword()">Reset Password</button>';
    }
    body += '<p class="center small muted" style="margin:10px 0 0"><button class="link-btn" onclick="setAuthMode(\'login\')">Kembali ke Login</button></p>';
    return html + collapseCardHtml('<h2>Lupa Password</h2>', body);
  }
  if (a.mode === 'manual') {
    return html + collapseCardHtml('<h2>Tempel API key manual</h2>',
      '<p class="small muted">Untuk yang sudah punya API key dari api.vharasc.dev.</p>' +
      '<div class="field"><label>API key</label>' +
      '<input type="text" id="manual-key" placeholder="Tempel API key di sini" autocomplete="off"></div>' +
      '<button class="btn block" onclick="saveManualKey()">Simpan API key</button>' +
      '<p class="center small muted" style="margin:10px 0 0"><button class="link-btn" onclick="setAuthMode(\'login\')">Kembali</button></p>');
  }
  html += authTabsHtml();
  if (a.mode === 'register') {
    // v1.23-dev: Turnstile via iframe hosted (backend PR #62) — widget
    // TIDAK BISA jalan langsung di halaman file:// app (Cloudflare
    // hanya melayani hostname https yang terdaftar). Halaman widget di
    // api.vharasc.dev dimuat di iframe ini dan mengirim token balik
    // lewat postMessage (onTurnstileMessage). Tanpa token, register
    // tetap dikirim (server yang menolak bila ENFORCE on).
    html += collapseCardHtml('<h2>Daftar akun baru</h2>',
      '<p class="small muted">1 akun = 1 API key gratis. Setelah daftar, kode OTP dikirim ke email-mu.</p>' +
      '<div class="field"><label>Email</label>' +
      '<input type="email" id="auth-email" placeholder="nama@email.com" value="' + esc(a.email) + '" autocomplete="email"></div>' +
      '<div class="field"><label>Username</label>' +
      '<input type="text" id="auth-username" placeholder="3–32 karakter, huruf/angka/underscore" value="' + esc(a.username) + '" autocomplete="username"></div>' +
      '<div class="field"><label>Password</label>' +
      '<input type="password" id="auth-password" placeholder="Minimal 8 karakter" autocomplete="new-password"></div>' +
      '<iframe id="turnstile-frame" src="https://api.vharasc.dev/auth/turnstile-widget" title="Verifikasi anti-bot" scrolling="no" frameborder="0"></iframe>' +
      '<p class="small muted center" id="turnstile-status" style="margin:6px 0 0">Memverifikasi anti-bot…</p>' +
      '<button class="btn block" id="register-btn" onclick="doRegister()">Daftar &amp; kirim OTP</button>');
  } else {
    html += collapseCardHtml('<h2>Login</h2>',
      '<div class="field"><label>Email atau username</label>' +
      '<input type="text" id="auth-identifier" placeholder="Email atau username" value="' + esc(a.email) + '" autocomplete="username"></div>' +
      '<div class="field"><label>Password</label>' +
      '<input type="password" id="auth-password" placeholder="Password" autocomplete="current-password"></div>' +
      '<button class="btn block" id="login-btn" onclick="doLogin()">Login</button>' +
      '<p class="center small muted" style="margin:10px 0 0"><button class="link-btn" onclick="setAuthMode(\'forgot\')">Lupa password?</button></p>');
  }
  html += '<p class="center small muted">Punya API key? <button class="link-btn" onclick="setAuthMode(\'manual\')">Tempel manual</button></p>';
  return html;
}
/** Status efektif key — cerminan `get_effective_status` backend
 *  (app/services/apikey_service.py). `status` adalah nilai `status` dari
 *  /me ('active'/'inactive'/'expired'/'limit_exceeded') bila ada — itu
 *  yang dipakai; kalau tidak ada (keycheck tidak mengembalikan `status`),
 *  dihitung dari data yang tersedia. `is_active` saja TIDAK cukup:
 *  validasi server tidak pernah mengubah flag itu, jadi key yang limitnya
 *  habis tetap `is_active: true` — persis bug laporan Bro (1008/1000
 *  tetap tampil "Key aktif").
 *  Mengembalikan: 'active' | 'inactive' | 'expired' | 'limit_exceeded'. */
function keyStatus(status, isActive, used, limit, expiresAt) {
  var s = (status || '').toLowerCase();
  if (s === 'active' || s === 'inactive' || s === 'expired' || s === 'limit_exceeded') return s;
  if (isActive === false) return 'inactive';
  if (expiresAt) {
    var t = new Date(expiresAt).getTime();
    if (!isNaN(t) && t < Date.now()) return 'expired';
  }
  if (used !== null && limit && limit > 0 && used >= limit) return 'limit_exceeded';
  return 'active';
}
var KEY_STATUS_LABELS = {
  active: { key: 'Key aktif', plain: 'Aktif' },
  inactive: { key: 'Key nonaktif', plain: 'Nonaktif' },
  expired: { key: 'Kedaluwarsa', plain: 'Kedaluwarsa' },
  limit_exceeded: { key: 'Limit habis', plain: 'Limit habis' }
};
/** Badge status key; withKey = true memakai label "Key …" (halaman Akun),
 *  false memakai label polos (kartu info key). */
function keyStatusBadgeHtml(state, withKey) {
  var l = KEY_STATUS_LABELS[state] || KEY_STATUS_LABELS.active;
  return '<span class="status-badge ' + (state === 'active' ? 'on' : 'off') + '">' +
    esc(withKey ? l.key : l.plain) + '</span>';
}
/** Kartu info key (dipakai di layar Akun saat belum login). */
function keyInfoCardHtml(info) {
  if (!info) return '';
  var tier = (info.tier || 'free').toUpperCase();
  var used = (typeof info.monthly_requests === 'number') ? info.monthly_requests : null;
  var limit = (typeof info.monthly_limit === 'number') ? info.monthly_limit : null;
  var pct = (used !== null && limit) ? Math.min(100, Math.round(used / limit * 100)) : 0;
  var body = '<p class="kv" style="margin:0 0 8px"><span class="tier-badge">' + esc(tier) + '</span> ' +
    keyStatusBadgeHtml(keyStatus(null, info.is_active, used, limit, info.expires_at), false) + '</p>';
  if (used !== null && limit) {
    body += '<p class="small" style="margin:0 0 4px">Pemakaian total: <b>' + used + ' / ' + limit + '</b></p>' +
      '<div class="progress"><i style="width:' + pct + '%"></i></div>';
  } else if (used !== null) {
    body += '<p class="small" style="margin:0">Pemakaian total: <b>' + used + '</b> (tanpa batas)</p>';
  }
  // v1.9: baris total duplikat dihapus — angkanya selalu sama dengan
  // Pemakaian total (counter seumur hidup key), jadi menampilkannya
  // dua kali hanya membingungkan.
  if (info.last_used) body += '<p class="kv" style="margin:2px 0 0">Terakhir dipakai: <b>' + esc(fmtDate(info.last_used)) + '</b></p>';
  body += '<p style="margin:10px 0 0"><button class="btn ghost small" onclick="copyApiKey()">Salin key</button> ' +
    '<button class="btn ghost small" onclick="refreshAccount()">Refresh info</button></p>';
  return collapseCardHtml('<h2>API key tersimpan</h2>', body);
}
function renderAccount(tok) {
  var view = document.getElementById('view');
  if (getAuthToken()) { renderAccountLoggedIn(tok); return; }
  var html = '<h1>Akun</h1>';
  if (state.account.sessionExpired) {
    html += '<div class="notice">Sesi login habis, login lagi untuk info akun. API key-mu tetap tersimpan dan aplikasi tetap bisa dipakai.</div>';
    state.account.sessionExpired = false;
  }
  // Kartu info key (bila sudah ada key) + form login/daftar di bawahnya.
  if (getApiKey()) {
    html += '<div id="keyinfo-box">' + loadingHtml('Memuat info key…') + '</div>';
  }
  html += authFormsHtml();
  view.innerHTML = html;
  // 0.5-dev: kartu form auth yang sesuai mode langsung dibuka — pengguna
  // baru saja memilih mode itu (mis. tap "Lupa password?"), jadi kalau
  // tertutup lagi ia tidak melihat formnya. Kartu lain tetap tertutup.
  // querySelector diguard: stub headless tidak menyediakannya.
  if (view.querySelector) {
    var firstCard = view.querySelector('.setting-card');
    if (firstCard) {
      firstCard.classList.remove('collapsed');
      var cardHead = firstCard.querySelector('.set-head');
      if (cardHead) cardHead.setAttribute('aria-expanded', 'true');
    }
  }
  if (state.auth.mode === 'otp') startOtpCooldown();
  // v1.23-dev: renderAccount menulis ulang innerHTML — iframe widget
  // ikut hancur dan dimuat ulang, jadi token lama (sekali pakai) dibuang
  // dan status kembali menunggu token baru dari iframe.
  if (state.auth.mode === 'register' && state.auth.turnstile) {
    state.auth.turnstile.token = null;
    state.auth.turnstile.ready = false;
    state.auth.turnstile.error = false;
  }
  syncTurnstileStatus();
  if (getApiKey()) {
    fetchKeyInfo().then(function (r) {
      if (tok !== state.token) return;
      var box = document.getElementById('keyinfo-box');
      if (!box) return;
      box.innerHTML = r.ok
        ? keyInfoCardHtml(r.data)
        : '<div class="notice error">Info key tidak bisa dimuat: ' + esc(r.error) + '</div>';
    });
  }
}
function renderAccountLoggedIn(tok) {
  var view = document.getElementById('view');
  view.innerHTML = '<h1>Akun</h1>' + loadingHtml('Memuat info akun…');
  Promise.all([fetchProfile(), fetchKeyInfo()]).then(function (pair) {
    if (tok !== state.token) return;
    var prof = pair[0], kc = pair[1];
    if (!prof.ok) {
      // 401 = token kadaluarsa/tidak valid: hapus sesi saja, key tetap tersimpan.
      if (prof.http === 401) {
        clearAuthSession();
        state.account = { profile: null, keyInfo: null, loaded: false, sessionExpired: true };
        state.auth.mode = 'login';
        state.token++;
        renderAccount(state.token);
        return;
      }
      view.innerHTML = '<h1>Akun</h1>' + errorHtml(prof.error) +
        '<p class="center"><button class="btn ghost small" onclick="refreshAccount()">Coba lagi</button> ' +
        '<button class="btn ghost small" onclick="doLogout(true)">Logout</button></p>';
      return;
    }
    var p = prof.json || {};
    var k = p.key || {};
    var keyInfo = kc.ok ? kc.data : null;
    // Simpan key dari profil (sesi saja) untuk tombol "Simpan key dari akun".
    state.account.profileKey = k.api_key || '';
    var used = null, limit = null;
    if (keyInfo && typeof keyInfo.monthly_requests === 'number') {
      used = keyInfo.monthly_requests; limit = keyInfo.monthly_limit;
    } else if (k.usage && typeof k.usage.requests_this_month === 'number') {
      used = k.usage.requests_this_month;
      limit = (k.limits && typeof k.limits.requests_per_month === 'number') ? k.limits.requests_per_month : null;
    }
    var pct = (used !== null && limit && limit > 0) ? Math.min(100, Math.round(used / limit * 100)) : 0;
    var initial = ((p.username || p.email || '?').charAt(0) || '?').toUpperCase();
    var tier = ((k.tier || (keyInfo && keyInfo.tier) || 'free') + '').toUpperCase();
    var html = '<h1>Akun</h1>' + collapseCardHtml(
      '<div class="profile-head">' +
      '<div class="avatar-circle">' + esc(initial) + '</div>' +
      '<div><div class="profile-name">' + esc(p.username || '—') + '</div>' +
      '<div class="profile-email">' + esc(p.email || '') + '</div></div></div>',
      '<p style="margin:0"><span class="tier-badge">' + esc(tier) + '</span> ' +
      keyStatusBadgeHtml(keyStatus(k.status, k.is_active, used, limit, k.expires_at), true) + '</p>', 'profile-card');
    if (getApiKey()) {
      html += collapseCardHtml('<h2>API key</h2>',
        '<p class="kv" style="margin:0 0 8px"><span id="account-key-text">' + esc(maskKey(getApiKey())) + '</span></p>' +
        '<p style="margin:0"><button class="btn ghost small" onclick="toggleAccountKey()">Tampilkan/sembunyikan</button> ' +
        '<button class="btn ghost small" onclick="copyApiKey()">Salin key</button></p>');
    } else if (k.api_key) {
      html += collapseCardHtml('<h2>API key</h2>',
        '<p class="small muted">Akunmu punya API key, tapi belum tersimpan di HP ini.</p>' +
        '<button class="btn small" onclick="saveKeyFromProfile()">Simpan key dari akun</button>');
    }
    var usageBody = '';
    if (used !== null && limit && limit > 0) {
      usageBody += '<p class="small" style="margin:0 0 4px">Pemakaian total: <b>' + used + ' / ' + limit + '</b> request</p>' +
        '<div class="progress"><i style="width:' + pct + '%"></i></div>';
    } else if (used !== null) {
      usageBody += '<p class="small" style="margin:0">Pemakaian total: <b>' + used + '</b> request (tanpa batas)</p>';
    } else {
      usageBody += '<p class="small muted" style="margin:0">Info pemakaian tidak tersedia.</p>';
    }
    // v1.9: baris total duplikat dihapus — sama dengan Pemakaian total
    // (counter seumur hidup key); "Batas" per menit tetap ditampilkan.
    if (k.limits && typeof k.limits.requests_per_minute === 'number') {
      usageBody += '<p class="kv" style="margin:2px 0 0">Batas: <b>' + k.limits.requests_per_minute + '</b> request/menit</p>';
    }
    html += collapseCardHtml('<h2>Pemakaian</h2>', usageBody);
    html += collapseCardHtml('<h2>Detail key</h2>',
      '<p class="kv" style="margin:0">Dibuat: <b>' + esc(fmtDate(k.created_at || (keyInfo && keyInfo.created_at)) || '—') + '</b></p>' +
      '<p class="kv" style="margin:2px 0 0">Kedaluwarsa: <b>' + esc(fmtDate(k.expires_at) || '—') + '</b></p>' +
      ((keyInfo && keyInfo.last_used) ? '<p class="kv" style="margin:2px 0 0">Terakhir dipakai: <b>' + esc(fmtDate(keyInfo.last_used)) + '</b></p>' : '') +
      ((keyInfo && keyInfo.user) ? '<p class="kv" style="margin:2px 0 0">Pemilik: <b>' + esc(keyInfo.user) + '</b></p>' : '') +
      '<p style="margin:10px 0 0"><button class="btn ghost small" onclick="refreshAccount()">Refresh info</button></p>');
    html += collapseCardHtml('<h2>Logout</h2>',
      '<p class="small muted">Logout hanya menghapus sesi login di HP ini — server tidak punya endpoint logout. ' +
      'Pilih apakah API key ikut dihapus atau tetap tersimpan.</p>' +
      '<button class="btn ghost" onclick="doLogout(true)">Logout (key tetap tersimpan)</button> ' +
      '<button class="btn ghost" onclick="doLogout(false)">Logout + hapus key</button>');
    view.innerHTML = html;
  });
}
function toggleAccountKey() {
  var el = document.getElementById('account-key-text');
  if (!el) return;
  var key = getApiKey();
  el.textContent = (el.textContent.indexOf('•') >= 0) ? key : maskKey(key);
}
function saveKeyFromProfile() {
  // Key diambil dari /me yang baru saja dimuat (disimpan di state sesaat).
  var k = (state.account.profileKey || '');
  if (!k) { toast('Key tidak tersedia — refresh info akun dulu'); return; }
  store.set('va_key', k);
  state.home = null;
  toast('API key tersimpan');
  refreshAccount();
}
function refreshAccount() {
  state.account.loaded = false;
  state.token++;
  renderAccount(state.token);
}
function startOtpCooldown() {
  var btn = document.getElementById('resend-otp-btn');
  if (!btn) return;
  if (state.auth.otpTimer) { clearInterval(state.auth.otpTimer); state.auth.otpTimer = null; }
  if (!state.auth.otpCooldownUntil || state.auth.otpCooldownUntil <= Date.now()) {
    btn.disabled = false;
    btn.textContent = 'Kirim ulang OTP';
    return;
  }
  function tick() {
    var remain = Math.ceil((state.auth.otpCooldownUntil - Date.now()) / 1000);
    var b = document.getElementById('resend-otp-btn');
    if (!b) { clearInterval(state.auth.otpTimer); state.auth.otpTimer = null; return; }
    if (remain <= 0) {
      clearInterval(state.auth.otpTimer); state.auth.otpTimer = null;
      b.disabled = false; b.textContent = 'Kirim ulang OTP';
    } else {
      b.disabled = true; b.textContent = 'Kirim ulang OTP (' + remain + ' dtk)';
    }
  }
  tick();
  state.auth.otpTimer = setInterval(tick, 1000);
}
/* ------------------------------------------------------------------ */
/* Turnstile anti-bot via iframe hosted (v1.23-dev, backend PR #62):   */
/* widget Cloudflare TIDAK BISA jalan di halaman file:// app — hanya   */
/* di halaman http(s) yang hostnamenya terdaftar. Halaman widget di    */
/* api.vharasc.dev dimuat lewat <iframe> di form register dan mengirim */
/* token sekali pakai balik ke app via postMessage.                    */
/* ------------------------------------------------------------------ */
function onTurnstileMessage(e) {
  // Terima token HANYA dari halaman widget kita sendiri.
  if (!e || e.origin !== 'https://api.vharasc.dev') return;
  if (!state.auth.turnstile) return;
  var d = e.data || {};
  if (d.type === 'turnstile-token') {
    state.auth.turnstile.token = d.token || null;
    state.auth.turnstile.ready = !!d.token;
    state.auth.turnstile.error = false;
    syncTurnstileStatus();
  } else if (d.type === 'turnstile-error') {
    state.auth.turnstile.error = true;
    state.auth.turnstile.ready = false;
    syncTurnstileStatus();
  }
}
function syncTurnstileStatus() {
  if (state.auth.mode !== 'register') return;
  var el = document.getElementById('turnstile-status');
  if (!el) return;
  var t = state.auth.turnstile || { ready: false, error: false };
  el.textContent = t.error
    ? 'Verifikasi anti-bot gagal dimuat — periksa koneksi lalu daftar ulang.'
    : (t.ready ? 'Verifikasi anti-bot selesai ✓' : 'Memverifikasi anti-bot…');
}
function getTurnstileToken() {
  return (state.auth.turnstile && state.auth.turnstile.token) || null;
}
function doRegister() {
  var email = (document.getElementById('auth-email').value || '').trim();
  var username = (document.getElementById('auth-username').value || '').trim();
  var password = document.getElementById('auth-password').value || '';
  if (!validEmail(email)) { state.auth.notice = 'Format email tidak valid.'; state.token++; renderAccount(state.token); return; }
  if (!validUsername(username)) { state.auth.notice = 'Username harus 3–32 karakter, hanya huruf, angka, dan underscore (tidak boleh diawali/diakhiri underscore).'; state.token++; renderAccount(state.token); return; }
  if (!validPassword(password)) { state.auth.notice = 'Password minimal 8 karakter.'; state.token++; renderAccount(state.token); return; }
  var btn = document.getElementById('register-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Mendaftar…'; }
  state.auth.email = email;
  state.auth.username = username;
  apiAuth('POST', '/auth/register', { email: email, username: username, password: password, turnstile_token: getTurnstileToken() }, false).then(function (r) {
    if (!r.ok) {
      state.auth.notice = r.error;
      state.token++; renderAccount(state.token);
      return;
    }
    state.auth.mode = 'otp';
    state.auth.notice = r.json.message || 'Kode OTP telah dikirim ke email kamu.';
    state.auth.otpCooldownUntil = Date.now() + 60000;
    state.token++; renderAccount(state.token);
  });
}
function doVerifyOtp() {
  var otp = (document.getElementById('auth-otp').value || '').trim();
  if (!validOtp(otp)) { state.auth.notice = 'Kode OTP harus 6 digit angka.'; state.token++; renderAccount(state.token); return; }
  var btn = document.getElementById('verify-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Memverifikasi…'; }
  apiAuth('POST', '/auth/verify', { email: state.auth.email, otp: otp }, false).then(function (r) {
    if (!r.ok) {
      state.auth.notice = r.error;
      state.token++; renderAccount(state.token);
      return;
    }
    if (r.json.api_key) {
      store.set('va_key', r.json.api_key);
      state.home = null;
    }
    state.auth.mode = 'login';
    state.auth.notice = 'Akun terverifikasi! API key sudah tersimpan — kamu bisa langsung pakai aplikasi. Login untuk melihat info akun lengkap.';
    state.token++; renderAccount(state.token);
    toast('Akun terverifikasi');
  });
}
function doResendOtp() {
  var email = state.auth.email;
  if (!email) { state.auth.notice = 'Email tidak ditemukan. Daftar ulang.'; state.token++; renderAccount(state.token); return; }
  apiAuth('POST', '/auth/resend-otp', { email: email }, false).then(function (r) {
    state.auth.notice = r.ok ? (r.json.message || 'Kode OTP baru telah dikirim.') : r.error;
    if (r.ok) state.auth.otpCooldownUntil = Date.now() + 60000;
    state.token++; renderAccount(state.token);
  });
}
function doLogin() {
  var identifier = (document.getElementById('auth-identifier').value || '').trim();
  var password = document.getElementById('auth-password').value || '';
  if (!identifier) { state.auth.notice = 'Isi email atau username dulu.'; state.token++; renderAccount(state.token); return; }
  if (!password) { state.auth.notice = 'Isi password dulu.'; state.token++; renderAccount(state.token); return; }
  var btn = document.getElementById('login-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Login…'; }
  apiAuth('POST', '/auth/login', { identifier: identifier, password: password }, false).then(function (r) {
    if (!r.ok) {
      // Akun belum terverifikasi: arahkan ke layar OTP.
      if (r.error && r.error.indexOf('belum diverifikasi') >= 0) {
        state.auth.mode = 'otp';
        if (identifier.indexOf('@') >= 0) state.auth.email = identifier;
        state.auth.notice = r.error + ' Masukkan kode OTP dari email-mu.';
        state.token++; renderAccount(state.token);
        return;
      }
      state.auth.notice = r.error;
      state.token++; renderAccount(state.token);
      return;
    }
    if (r.json.token) store.set('va_token', r.json.token);
    if (r.json.api_key) { store.set('va_key', r.json.api_key); state.home = null; }
    setAccount(r.json.email || '', r.json.username || '');
    state.account = { profile: null, keyInfo: null, loaded: false, sessionExpired: false };
    state.auth.mode = 'login';
    state.auth.notice = '';
    toast('Login berhasil');
    state.token++; renderAccount(state.token);
  });
}
/** v1.10: Lupa password — langkah 1: minta OTP reset ke email tertaut. */
function doForgotPassword() {
  var identifier = (document.getElementById('auth-forgot-identifier').value || '').trim();
  if (!identifier) { state.auth.notice = 'Isi email atau username dulu.'; state.token++; renderAccount(state.token); return; }
  var btn = document.getElementById('forgot-send-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Mengirim…'; }
  state.auth.forgotIdentifier = identifier;
  apiAuth('POST', '/auth/forgot-password', { identifier: identifier }, false).then(function (r) {
    if (!r.ok) {
      state.auth.notice = r.error;
      state.token++; renderAccount(state.token);
      return;
    }
    state.auth.forgotStep = 2;
    state.auth.notice = r.json.message || 'Kode OTP telah dikirim ke email tertaut.';
    state.token++; renderAccount(state.token);
  });
}
/** v1.10: Lupa password — langkah 2: OTP + password baru (sekali pakai). */
function doResetPassword() {
  var otp = (document.getElementById('auth-forgot-otp').value || '').trim();
  var pw = document.getElementById('auth-forgot-password').value || '';
  var pw2 = document.getElementById('auth-forgot-password2').value || '';
  if (!validOtp(otp)) { state.auth.notice = 'Kode OTP harus 6 digit angka.'; state.token++; renderAccount(state.token); return; }
  if (!validPassword(pw)) { state.auth.notice = 'Password baru minimal 8 karakter.'; state.token++; renderAccount(state.token); return; }
  if (pw !== pw2) { state.auth.notice = 'Konfirmasi password tidak sama.'; state.token++; renderAccount(state.token); return; }
  var btn = document.getElementById('forgot-reset-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan…'; }
  var identifier = state.auth.forgotIdentifier || '';
  apiAuth('POST', '/auth/reset-password', { identifier: identifier, otp: otp, new_password: pw }, false).then(function (r) {
    if (!r.ok) {
      state.auth.notice = r.error;
      state.token++; renderAccount(state.token);
      return;
    }
    state.auth.mode = 'login';
    state.auth.forgotStep = 1;
    if (identifier) state.auth.email = identifier;
    state.auth.notice = 'Password berhasil diubah. Silakan login dengan password baru.';
    state.token++; renderAccount(state.token);
    toast('Password berhasil diubah');
  });
}
function saveManualKey() {
  var v = (document.getElementById('manual-key').value || '').trim();
  if (!v) { toast('API key masih kosong'); return; }
  store.set('va_key', v);
  state.home = null;
  toast('API key tersimpan');
  location.hash = '#/home';
  route();
}
/**
 * Logout — LOKAL SAJA (server tidak punya endpoint logout).
 * keepKey=true: token + info akun dihapus, API key tetap tersimpan.
 * keepKey=false: API key ikut dihapus.
 */
function doLogout(keepKey) {
  clearAuthSession();
  state.account = { profile: null, keyInfo: null, loaded: false, sessionExpired: false };
  if (!keepKey) { store.del('va_key'); state.home = null; }
  state.auth.mode = 'login';
  state.auth.notice = keepKey
    ? 'Logout berhasil. API key tetap tersimpan, aplikasi tetap bisa dipakai.'
    : 'Logout berhasil dan API key dihapus dari HP ini.';
  setActiveNav('');
  state.token++;
  renderAccount(state.token);
}

/* ------------------------------------------------------------------ */
/* Pengaturan                                                          */
/* ------------------------------------------------------------------ */
/** Ringkasan akun di atas Pengaturan (v1.2) — detail lengkap di #/account. */
/** Kartu collapsible (0.5-dev, eksperimen): isi kartu Pengaturan/Akun dibungkus
 *  .set-body; header (judul + chevron) menutup/membuka kartu hanya dengan
 *  toggle class — innerHTML kartu TIDAK ditulis ulang, jadi isi form
 *  (OTP/login/daftar/tempel key) tidak hilang saat kartu ditutup lalu dibuka.
 *  Default: SEMUA kartu tertutup. headInner biasanya '<h2>Judul</h2>'.
 *  toggleSettingCard menelusuri parentNode (bukan closest) supaya gampang
 *  dites headless. */
function collapseCardHtml(headInner, body, extraClass) {
  return '<div class="setting-card collapsed' + (extraClass ? ' ' + extraClass : '') + '">' +
    '<div class="set-head" onclick="toggleSettingCard(this)" role="button" tabindex="0" aria-expanded="false">' +
    headInner + '<span class="set-chev">▾</span></div>' +
    '<div class="set-body">' + body + '</div></div>';
}
function toggleSettingCard(head) {
  var card = head;
  while (card && (!card.classList || !card.classList.contains('setting-card'))) card = card.parentNode;
  if (!card) return;
  var closed = card.classList.contains('collapsed');
  if (closed) card.classList.remove('collapsed');
  else card.classList.add('collapsed');
  if (head.setAttribute) head.setAttribute('aria-expanded', closed ? 'true' : 'false');
}
function accountSummaryHtml() {
  var token = getAuthToken();
  var acc = getAccount();
  var key = getApiKey();
  if (token && acc) {
    return collapseCardHtml('<h2>Akun</h2>',
      '<p class="kv" style="margin:0 0 8px">Login sebagai <b>' + esc(acc.username || acc.email || '—') + '</b><br>' +
      esc(acc.email || '') + '</p>' +
      '<a class="btn ghost small" href="#/account">Lihat info akun &amp; key</a>');
  }
  return collapseCardHtml('<h2>Akun</h2>',
    '<p class="small muted" style="margin:0 0 10px">' +
    (key
      ? 'API key tersimpan, tapi belum login. Login untuk melihat info akun, tier, dan pemakaian key.'
      : 'Belum login. Daftar akun untuk mendapatkan API key gratis otomatis setelah verifikasi email.') +
    '</p><a class="btn small" href="#/account">Login / Daftar</a>');
}
function renderSettings(tok) {
  var view = document.getElementById('view');
  var key = getApiKey();
  var enabled = getEnabledSources();
  var toggles = PLATFORMS.map(function (p) {
    var on = enabled.indexOf(p.id) >= 0;
    return '<div class="toggle-row"><div><div class="t-name">' + esc(p.name) + '</div>' +
      '<div class="t-desc">Detail + baca</div></div>' +
      '<label class="switch"><input type="checkbox" data-source="' + p.id + '"' + (on ? ' checked' : '') +
      ' onchange="toggleSource(this)"><span class="slider"></span></label></div>';
  }).join('');
  view.innerHTML = '<h1>Pengaturan</h1>' + accountSummaryHtml() +
    collapseCardHtml('<h2>API key</h2>',
    '<p class="small muted">Key gratis dari api.vharasc.dev — bisa daftar dan verifikasi langsung di ' +
    '<a href="#/account" style="color:var(--accent2);font-weight:600">layar Akun</a>. ' +
    'Key tersimpan hanya di HP ini dan berlaku 7 hari.</p>' +
    '<div class="field"><input type="password" id="settings-key" value="' + esc(key) + '" placeholder="Tempel API key di sini" autocomplete="off">' +
    '<p style="margin:6px 0 0"><button class="link-btn" onclick="toggleKeyVisibility()">Tampilkan/sembunyikan key</button></p></div>' +
    '<button class="btn" onclick="saveKeyFromSettings()">Simpan key</button> ' +
    '<button class="btn ghost" onclick="testKey()">Tes key</button>' +
    '<p class="small" id="key-test-result" style="margin:10px 0 0"></p>') +
    collapseCardHtml('<h2>Sumber aktif</h2>',
    '<p class="small muted">Sumber yang nonaktif tidak muncul di Beranda, Cari, dan Jelajah.</p>' +
    toggles) +
    collapseCardHtml('<h2>Data lokal</h2>',
    '<button class="btn ghost small" onclick="clearHistory(this)">Hapus riwayat baca</button> ' +
    '<button class="btn ghost small" onclick="clearFavs(this)">Hapus favorit</button>') +
    collapseCardHtml('<h2>Log Error</h2>',
    '<p class="small muted">Catatan error aplikasi di HP ini — untuk debugging. ' +
    'Log tidak dikirim ke mana pun; salin sendiri lalu kirim saat melaporkan bug.</p>' +
    '<p class="small" id="error-log-count"></p>' +
    '<div class="log-list" id="error-log-list"></div>' +
    '<p style="margin:10px 0 0"><button class="btn ghost small" onclick="copyErrorLog()">Salin log</button> ' +
    '<button class="btn ghost small" onclick="clearErrorLogUI()">Hapus log</button> ' +
    '<button class="btn ghost small" onclick="openExternal(TELEGRAM_URL)">Laporkan Bug</button></p>') +
    collapseCardHtml('<h2>Tentang</h2>',
    '<p class="kv"><b>VharComic</b> versi ' + APP_VERSION + ' (prototipe)<br>' +
    'Kode versi: ' + APP_VERSION_CODE + ' · Android 5.0+ (armeabi-v7a)</p>' +
    '<p><button class="btn small" onclick="checkForUpdate(true)">Cek Pembaruan</button> ' +
    '<button class="btn ghost small" onclick="openExternal(\'' + SITE_URL + '/app' + '\')">Buka halaman aplikasi</button></p>');
  renderErrorLogList();
}
/** Isi kartu Log Error di Pengaturan: 10 entri terbaru. */
function renderErrorLogList() {
  var countEl = document.getElementById('error-log-count');
  var listEl = document.getElementById('error-log-list');
  if (!countEl || !listEl) return;
  var list = getErrorLog();
  countEl.textContent = list.length
    ? list.length + ' entri tercatat (maks. 100, yang lama terhapus otomatis). Menampilkan 10 terbaru.'
    : 'Belum ada error tercatat.';
  if (!list.length) { listEl.innerHTML = ''; return; }
  listEl.innerHTML = list.slice(-10).reverse().map(function (e) {
    return '<div class="log-entry"><span class="log-ts">' + esc((e.ts || '').slice(0, 19).replace('T', ' ')) + '</span> ' +
      '<span class="log-type">' + esc(e.type || '') + '</span> ' + esc(e.msg || '') +
      (e.extra ? ' <span class="muted">' + esc(e.extra) + '</span>' : '') + '</div>';
  }).join('');
}
function copyErrorLog() { copyText(errorLogText(), 'Log error disalin — tempel saat melaporkan bug'); }
function clearErrorLogUI() { clearErrorLog(); renderErrorLogList(); toast('Log error dihapus'); }
function toggleKeyVisibility() {
  var el = document.getElementById('settings-key');
  el.type = el.type === 'password' ? 'text' : 'password';
}
function saveKeyFromSettings() {
  var v = (document.getElementById('settings-key').value || '').trim();
  store.set('va_key', v);
  state.home = null;
  toast(v ? 'API key tersimpan' : 'API key dihapus');
  setActiveNav('settings');
}
function testKey() {
  var result = document.getElementById('key-test-result');
  var key = (document.getElementById('settings-key').value || '').trim();
  if (!key) { result.textContent = 'Isi API key dulu, lalu tekan Tes key.'; return; }
  store.set('va_key', key);
  result.textContent = 'Mengetes key…';
  apiGet('komikindo', '/latest', { page: 1 }).then(function (r) {
    if (r.ok) {
      result.textContent = '✓ Key valid — server merespons dengan ' + ((r.data.items || []).length) + ' komik terbaru Source Alpha.';
    } else {
      result.textContent = '✗ Key bermasalah: ' + r.error;
    }
    state.home = null;
    setActiveNav('settings');
  });
}
function toggleSource(el) {
  var id = el.getAttribute('data-source');
  var enabled = getEnabledSources();
  if (el.checked) { if (enabled.indexOf(id) < 0) enabled.push(id); }
  else {
    enabled = enabled.filter(function (x) { return x !== id; });
    if (!enabled.length) {
      el.checked = true;
      toast('Minimal satu sumber harus aktif');
      return;
    }
  }
  storeJsonSet('va_sources', enabled);
  state.home = null;
  state.search = { q: '', page: 1, merged: [], failed: [], loadingMore: false };
  toast(platformName(id) + (el.checked ? ' diaktifkan' : ' dinonaktifkan'));
}
/* clearFavs + pilih hapus favorit (v1.8) ada di seksi Riwayat, dekat clearHistory. */

/* ------------------------------------------------------------------ */
/* Cek versi + popup force update (0.4-dev, port dari aplikasi anime v1.11) */
/* ------------------------------------------------------------------ */
// Bandingkan version_code dari /api/v1/app/comic/latest dengan
// APP_VERSION_CODE. Server lebih baru -> popup force yang tidak bisa
// ditutup; satu-satunya jalan keluar adalah membuka halaman /app untuk
// mengunduh versi baru. Gagal fetch (offline/timeout) = fail-open:
// aplikasi tetap bisa dipakai. Di DEV, cek dimatikan (IS_DEV): tombol
// manual hanya menampilkan toast, dan startup tidak pernah memaksa.
var updateCheckDone = false;
var forceUpdateShown = false;
function isForceUpdateShown() { return forceUpdateShown; }
function showForceUpdate(info) {
  forceUpdateShown = true;
  var ver = document.getElementById('update-ver');
  if (ver) ver.textContent = 'v' + (info.version_name || '?');
  var cl = document.getElementById('update-changelog');
  if (cl) cl.textContent = info.changelog || 'Versi baru tersedia.';
  var btn = document.getElementById('update-btn');
  if (btn) btn.textContent = 'Unduh v' + (info.version_name || 'Baru');
  var ip = document.getElementById('info-popup');
  if (ip) ip.classList.add('hidden');
  var el = document.getElementById('update-popup');
  if (el) el.classList.remove('hidden');
}
function checkForUpdate(manual) {
  // DEV: build eksperimen tidak memakai kanal rilis — tidak ada cek update.
  if (IS_DEV) {
    if (manual) toast('Versi dev tidak memakai cek pembaruan rilis.');
    return Promise.resolve(false);
  }
  if (!manual && updateCheckDone) return Promise.resolve(false);
  updateCheckDone = true;
  var ctrl = ('AbortController' in window) ? new AbortController() : null;
  var timer = null;
  if (ctrl) timer = setTimeout(function () { ctrl.abort(); }, FETCH_TIMEOUT_MS);
  var opts = ctrl ? { signal: ctrl.signal } : {};
  return fetch(APP_LATEST_URL, opts).then(function (res) {
    if (timer) clearTimeout(timer);
    return res.text().then(function (text) {
      var json = null;
      try { json = JSON.parse(text); } catch (e) {}
      var d = (json && json.data) || {};
      var code = parseInt(d.version_code, 10);
      if (!isNaN(code) && code > APP_VERSION_CODE) {
        showForceUpdate(d);
        return true;
      }
      if (manual) toast('Kamu sudah memakai versi terbaru (v' + APP_VERSION + ').');
      return false;
    });
  }).catch(function () {
    if (timer) clearTimeout(timer);
    if (manual) toast('Tidak bisa memeriksa pembaruan — periksa koneksimu.');
    return false;
  });
}

/* ------------------------------------------------------------------ */
/* Splash loading (v1.5) + popup info (v1.5)                           */
/* ------------------------------------------------------------------ */
// Splash: video avatar Hero "waking" (stretching, 8 detik, loop) —
// animasi yang sama seperti di muse.ai. Bukan GIF, melainkan MP4
// (hero-waking.mp4) yang dibundel di assets. Splash sembunyi saat data
// Splash (v1.5, v1.21-dev): video avatar Hero "waking" (8 detik) sengaja
// dimainkan sampai selesai — splash baru hilang bila DUA syarat
// terpenuhi: (a) video sudah main satu putaran penuh (event `ended`),
// DAN (b) data Beranda sudah siap/gagal (hideSplash dipanggil dari
// jalur data). Video gagal -> fallback gambar statis + minimum singkat
// 1600ms (jangan tahan gambar diam 8 detik). Pengaman 15 detik
// (armSplashFailsafe) memaksa sembunyi apa pun yang terjadi.
var splashState = { shownAt: Date.now(), hidden: false, timer: null, videoDone: false, videoFailed: false, dataReady: false };
function hideSplash() {
  // Data siap (atau navigasi) — sembunyi bila video juga selesai.
  if (splashState.hidden) return;
  splashState.dataReady = true;
  tryHideSplash();
}
function onSplashVideoEnded() {
  splashState.videoDone = true;
  tryHideSplash();
}
function tryHideSplash() {
  if (splashState.hidden) return;
  if (!splashState.videoDone || !splashState.dataReady) return;
  var minMs = splashState.videoFailed ? 1600 : 8000;
  var elapsed = Date.now() - splashState.shownAt;
  if (elapsed < minMs) { setTimeout(tryHideSplash, minMs - elapsed); return; }
  doHideSplash();
}
function doHideSplash() {
  if (splashState.hidden) return;
  splashState.hidden = true;
  if (splashState.timer) { clearTimeout(splashState.timer); splashState.timer = null; }
  if (window.__splashFailsafe) { clearTimeout(window.__splashFailsafe); window.__splashFailsafe = null; }
  var el = document.getElementById('splash');
  if (el) {
    el.classList.add('hide');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 450);
  }
  maybeShowInfoPopup();
  checkForUpdate(false); // 0.4-dev: cek versi saat dibuka (fail-open bila offline; di dev tidak memaksa)
}
function armSplashFailsafe() {
  // Paksa sembunyi setelah 15 detik — video 8 detik + data lambat tidak
  // boleh menjebak user di layar splash selamanya.
  splashState.timer = setTimeout(doHideSplash, 15000);
  // Dengarkan akhir video (satu putaran penuh, tanpa loop).
  var v = document.getElementById('splash-video');
  if (v) {
    if (typeof v.addEventListener === 'function') v.addEventListener('ended', onSplashVideoEnded);
    if (v.ended) onSplashVideoEnded();
  }
  // Video tidak kunjung bisa diputar (codec/file bermasalah): ganti
  // dengan avatar.png + animasi CSS stretching.
  setTimeout(function () {
    var v2 = document.getElementById('splash-video');
    if (v2 && !splashState.hidden && v2.readyState === 0) splashVideoFallback();
  }, 1500);
}
function splashVideoFallback() {
  logError('splash', 'video gagal diputar — fallback ke gambar');
  splashState.videoFailed = true;
  splashState.videoDone = true;
  var v = document.getElementById('splash-video');
  var img = document.getElementById('splash-img');
  if (v) v.style.display = 'none';
  if (img) { img.hidden = false; img.classList.add('stretch-anim'); }
  tryHideSplash();
}

// Popup info (v1.5): muncul sekali tiap buka aplikasi, setelah splash
// hilang — kecuali user menekan "Jangan tampilkan lagi selama 24 jam".
// v1.11: setelah update aplikasi (kode versi berubah), popup muncul lagi
// sekali walau snooze masih aktif — pengumuman baru langsung terlihat.
var INFO_POPUP_KEY = 'va_info_popup_until';
var INFO_POPUP_SNOOZE_MS = 24 * 60 * 60 * 1000;
var LAST_SEEN_VERSION_KEY = 'va_last_seen_version_code';
function maybeShowInfoPopup() {
  var forceShow = false;
  try {
    var lastSeen = parseInt(store.get(LAST_SEEN_VERSION_KEY, '0') || '0', 10);
    if (lastSeen !== APP_VERSION_CODE) {
      forceShow = true;
      store.set(LAST_SEEN_VERSION_KEY, String(APP_VERSION_CODE));
    }
  } catch (e) {}
  if (!forceShow) {
    try {
      var until = parseInt(store.get(INFO_POPUP_KEY, '0') || '0', 10);
      if (until && Date.now() < until) return;
    } catch (e) {}
  }
  var el = document.getElementById('info-popup');
  if (el) el.classList.remove('hidden');
}
function closeInfoPopup(snooze) {
  if (snooze) store.set(INFO_POPUP_KEY, String(Date.now() + INFO_POPUP_SNOOZE_MS));
  var el = document.getElementById('info-popup');
  if (el) el.classList.add('hidden');
}

/* ------------------------------------------------------------------ */
/* Init                                                                */
/* ------------------------------------------------------------------ */
window.addEventListener('hashchange', route);
// v1.23-dev: terima token Turnstile dari iframe halaman widget hosted.
window.addEventListener('message', onTurnstileMessage);
// v1.6: matikan klik kanan / menu konteks (long-press) di dalam app —
// teks tidak bisa diseleksi/disalin. Kolom input tetap bisa diseleksi
// (lihat CSS: input/textarea dikecualikan dari user-select: none).
// Tombol "Salin log" tetap jalan karena menyalin lewat clipboard API,
// bukan lewat seleksi teks.
document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
document.addEventListener('DOMContentLoaded', function () {
  if (!location.hash) location.hash = '#/home';
  armSplashFailsafe();
  route();
});
