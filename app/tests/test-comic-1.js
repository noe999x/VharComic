// Tes headless VharComic 1.1-prototype (rilis, promosi Dev 0.5-dev):
//  (1) identitas rilis + larangan statis: package id.vharasc.comic, versi
//      1.1-prototype/code 6, API_BASE apps_v2, tanpa apps_v1, tanpa
//      /api/v1/app/latest (APP_LATEST_URL memakai /app/comic/latest),
//      tanpa logika movie/watch/episode, tanpa nama platform anime;
//      IS_DEV false, cek pembaruan AKTIF (force update, fail-open bila
//      offline); ikon rilis (tanpa pill DEV) di semua densitas, header
//      tanpa badge DEV, splash "VharComic".
//  (2) 44 route apps_v2 terbentuk benar (URL + param) untuk keempat platform;
//      /read Gamma/Delta dua segmen /read/{series}/{chapter} (nomor chapter,
//      desimal dipertahankan), Alpha/Beta satu segmen /read/{chapter_slug}.
//  (3) Beranda: Latest empat platform, accordion Source Alpha/Beta/Gamma/Delta,
//      section Tipe Komik memanggil endpoint tipe platform yang dipilih di Latest.
//  (4) Normalisasi list/detail/read + field kosong (chapter/type/status "")
//      tidak merusak render dan tidak memunculkan "undefined"/"null"; status
//      list Gamma/Delta yang terisi tampil sebagai chip.
//  (5) Alur Detail -> daftar chapter -> Read (navigasi dari /read untuk
//      Alpha/Gamma/Delta; fallback dari detailCache untuk Beta).
//  (6) Cari, Jelajah (tab Genre/Ongoing/Completed saja), Pengaturan
//      (tombol Cek Pembaruan + Buka halaman aplikasi), testKey, dan regresi
//      iframe Turnstile hosted (pola test-dev-8.js).
//  (7) Collapse semua kartu Pengaturan/Akun (default tertutup, toggle tanpa
//      menulis ulang isi kartu) + accordion pemilih platform (Latest) dan
//      tipe (Tipe Komik), saling menutup.
// Jalankan: node tests/test-comic-1.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP_DIR = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'app');
const appJs = fs.readFileSync(path.join(APP_DIR, 'app.js'), 'utf8');
const appCss = fs.readFileSync(path.join(APP_DIR, 'app.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
const manifestXml = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
const stringsXml = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8');
const RES_DIR = path.join(__dirname, '..', 'app', 'src', 'main', 'res');
const DEV_RES_DIR = path.join(__dirname, '..', '..', 'app-dev', 'app', 'src', 'main', 'res');
const ICON_FILES = ['drawable/ic_launcher_foreground.png',
  'mipmap-hdpi/ic_launcher.png', 'mipmap-hdpi/ic_launcher_round.png',
  'mipmap-mdpi/ic_launcher.png', 'mipmap-mdpi/ic_launcher_round.png',
  'mipmap-xhdpi/ic_launcher.png', 'mipmap-xhdpi/ic_launcher_round.png',
  'mipmap-xxhdpi/ic_launcher.png', 'mipmap-xxhdpi/ic_launcher_round.png',
  'mipmap-xxxhdpi/ic_launcher.png', 'mipmap-xxxhdpi/ic_launcher_round.png'];

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  OK  ' + name); }
  else { failed++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

/* ---------- stub DOM / browser (pola test-dev-8.js) ---------- */
function makeEl(id) {
  const classes = new Set();
  return {
    id: id, innerHTML: '', textContent: '', className: '', title: '',
    disabled: false, style: {}, value: '', hidden: false, type: 'text',
    parentNode: null, scrollLeft: 0, childNodes: [],
    scrollBy: function (o) { this.scrollLeft += (o && o.left) || 0; },
    classList: {
      add: function (c) { classes.add(c); },
      remove: function (c) { classes.delete(c); },
      toggle: function (c) { classes.has(c) ? classes.delete(c) : classes.add(c); },
      contains: function (c) { return classes.has(c); }
    },
    addEventListener: function () {}, setAttribute: function () {},
    getAttribute: function () { return ''; }
  };
}
const elements = {};
elements['splash-video'] = makeEl('splash-video');
elements['splash-video'].readyState = 4;
elements['splash-video'].ended = false;
elements['splash-video']._listeners = {};
elements['splash-video'].addEventListener = function (type, fn) {
  (elements['splash-video']._listeners[type] = elements['splash-video']._listeners[type] || []).push(fn);
};
elements['splash'] = makeEl('splash');
elements['splash-img'] = makeEl('splash-img');
elements['info-popup'] = makeEl('info-popup');
elements['info-popup'].classList.add('hidden');
elements['view'] = makeEl('view');
const listeners = {};
const docStub = {
  getElementById: function (id) {
    if (!elements[id]) elements[id] = makeEl(id);
    return elements[id];
  },
  querySelectorAll: function () { return []; },
  addEventListener: function (type, fn) {
    (listeners['doc:' + type] = listeners['doc:' + type] || []).push(fn);
  }
};
const lsData = { va_key: 'TESTKEY' };
const lsStub = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(lsData, k) ? lsData[k] : null; },
  setItem: function (k, v) { lsData[k] = String(v); },
  removeItem: function (k) { delete lsData[k]; }
};

/* ---------- fixture apps_v2 (bentuk persis PR #66) ---------- */
function listPayload(items, hasNext) {
  return { success: true, author: 'VharComic', data: {
    items: items,
    pagination: { current_page: 1, has_next: !!hasNext, has_prev: false } } };
}
const LATEST_INDO = listPayload([
  { title: 'Solo Leveling', slug: 'solo-leveling', thumbnail: 'https://cdn.example/solo.jpg', chapter: 'Chapter 179', type: 'Manhwa', status: 'Ongoing', rating: '9.5', date: '2026-12-01' },
  { title: 'One Piece', slug: 'one-piece', thumbnail: 'https://cdn.example/op.jpg', chapter: 'Chapter 1130', type: 'Manga', status: 'Ongoing', rating: '9.2', date: '2026-12-01' }
], true);
const LATEST_KITA = listPayload([
  { title: 'Jujutsu Kaisen', slug: 'jujutsu-kaisen', thumbnail: 'https://cdn.example/jjk.jpg', chapter: 'Chapter 271', type: 'Manga', status: 'Completed', rating: '9.0', date: '2026-11-30' },
  { title: 'Solo Leveling', slug: 'solo-leveling', thumbnail: 'https://cdn.example/solo2.jpg', chapter: 'Chapter 179', type: 'Manhwa', status: '', rating: '', date: '' }
], true);
const SEARCH_INDO = listPayload([
  // KomikIndo /search memang tidak menyediakan chapter (kartu sumber kosong)
  { title: 'Naruto', slug: 'naruto', thumbnail: '', chapter: '', type: 'Manga', status: '', rating: '', date: '' }
], false);
const SEARCH_KITA = listPayload([
  { title: 'Naruto', slug: 'naruto', thumbnail: 'https://cdn.example/naruto.jpg', chapter: 'Chapter 700', type: 'Manga', status: 'Completed', rating: '8.8', date: '' },
  // Judul yang sama persis dengan DETAIL_INDO (tanpa awalan "Komik ") —
  // dipakai tes "Cari di sumber lain" dari detail Source Alpha.
  { title: 'Solo Leveling', slug: 'solo-leveling', thumbnail: 'https://cdn.example/solo2.jpg', chapter: 'Chapter 179', type: 'Manhwa', status: 'Ongoing', rating: '9.5', date: '' }
], false);
const TYPE_MANGA = listPayload([
  { title: 'One Piece', slug: 'one-piece', thumbnail: '', chapter: 'Chapter 1130', type: 'Manga', status: 'Ongoing', rating: '', date: '' }
], false);
const TYPE_MANHWA = listPayload([
  { title: 'Solo Leveling', slug: 'solo-leveling', thumbnail: '', chapter: 'Chapter 179', type: 'Manhwa', status: 'Ongoing', rating: '', date: '' }
], false);
const TYPE_MANHUA = listPayload([
  { title: 'Martial God Regressed', slug: 'martial-god', thumbnail: '', chapter: 'Chapter 120', type: 'Manhua', status: 'Ongoing', rating: '', date: '' }
], false);
// --- Source Gamma (kiryuu) + Source Delta (ikiru), PR #73 ---
// Thumbnail sudah berupa path proxy v1 bersih (bukan host upstream mentah).
const LATEST_GAMMA = listPayload([
  { title: 'One Piece', slug: 'one-piece', thumbnail:  'https://api.vharasc.dev/api/v1/kiryuu/image/thumb/img/upload/one-piece/poster.jpg', chapter: 'Chapter 1200', type: 'Manga', status: 'Ongoing', rating: '9.3', date: '' },
  { title: 'Jujutsu Kaisen', slug: 'jujutsu-kaisen', thumbnail:  'https://api.vharasc.dev/api/v1/kiryuu/image/thumb/img/upload/jjk/poster.jpg', chapter: 'Chapter 271', type: 'Manga', status: 'Ongoing', rating: '9.0', date: '' },
  // Judul khusus Gamma (tidak ada di sumber lain) — dipakai tes chip status.
  { title: 'Kaiju No. 8', slug: 'kaiju-no-8', thumbnail:  'https://api.vharasc.dev/api/v1/kiryuu/image/thumb/img/upload/kaiju/poster.jpg', chapter: 'Chapter 120', type: 'Manga', status: 'Ongoing', rating: '8.9', date: '' }
], true);
const LATEST_DELTA = listPayload([
  { title: 'The Greatest Estate Developer', slug: 'greatest-estate-developer', thumbnail:  'https://api.vharasc.dev/api/v1/ikiru/image/img/c/greatest-estate-developer.webp', chapter: 'Chapter 243', type: 'Manhwa', status: 'Completed', rating: '9.1', date: '' },
  { title: 'Solo Leveling', slug: 'solo-leveling', thumbnail:  'https://api.vharasc.dev/api/v1/ikiru/image/img/c/solo-leveling.webp', chapter: 'Chapter 179', type: 'Manhwa', status: 'Ongoing', rating: '9.5', date: '' }
], true);
const SEARCH_GAMMA = listPayload([
  { title: 'Naruto', slug: 'naruto', thumbnail: '', chapter: 'Chapter 700', type: 'Manga', status: 'Completed', rating: '8.8', date: '' },
  { title: 'One Piece', slug: 'one-piece', thumbnail: '', chapter: 'Chapter 1200', type: 'Manga', status: 'Ongoing', rating: '9.3', date: '' }
], false);
const SEARCH_DELTA = listPayload([
  { title: 'Naruto', slug: 'naruto', thumbnail: '', chapter: 'Chapter 700', type: 'Manga', status: 'Completed', rating: '8.8', date: '' },
  { title: 'One Piece', slug: 'one-piece', thumbnail: '', chapter: 'Chapter 1200', type: 'Manga', status: 'Ongoing', rating: '9.3', date: '' }
], false);
const DETAIL_GAMMA = { success: true, data: {
  title: 'One Piece', thumbnail:  'https://api.vharasc.dev/api/v1/kiryuu/image/thumb/img/upload/one-piece/poster.jpg', cover: '',
  synopsis: 'Luffy mencari One Piece.', rating: '9.3', alter_title: '',
  metadata: { status: 'Ongoing', type: 'Manga', author: 'Eiichiro Oda', artist: '', released: '1997' },
  genres: ['Adventure', 'Action'],
  // apps_v2 Gamma: slug chapter ADALAH nomor chapter.
  chapters: [
    { chapter: 'Chapter 1200', slug: '1200', date: '' },
    { chapter: 'Chapter 1199', slug: '1199', date: '' },
    { chapter: 'Chapter 1198', slug: '1198', date: '' }
  ],
  related: [{ title: 'Naruto', slug: 'naruto' }]
} };
const DETAIL_DELTA = { success: true, data: {
  title: 'Demon x Angel, Can\'t Get Along', thumbnail:  'https://api.vharasc.dev/api/v1/ikiru/image/img/c/demon-x-angel-can-t-get-along.webp', cover: '',
  synopsis: 'Demon dan angel yang tidak akur.', rating: '8.7', alter_title: '',
  metadata: { status: 'Ongoing', type: 'Manhwa', author: '', artist: '', released: '' },
  genres: ['Comedy', 'Fantasy'],
  // apps_v2 Delta: chapter desimal dipertahankan sebagai slug.
  chapters: [
    { chapter: 'Chapter 136.5', slug: '136.5', date: '' },
    { chapter: 'Chapter 136.4', slug: '136.4', date: '' }
  ],
  related: []
} };
const READ_GAMMA = { success: true, data: {
  title: 'Chapter 1199', series_title: 'One Piece', series_slug: 'one-piece',
  images: [ 'https://api.vharasc.dev/api/v1/kiryuu/image/img/upload/one-piece/1199/1.webp',  'https://api.vharasc.dev/api/v1/kiryuu/image/img/upload/one-piece/1199/2.webp'],
  navigation: { prev_slug: '1198', next_slug: '1200' }
} };
const READ_DELTA = { success: true, data: {
  title: 'Chapter 136.5', series_title: 'Demon x Angel, Can\'t Get Along', series_slug: 'demon-x-angel-can-t-get-along',
  images: [ 'https://api.vharasc.dev/api/v1/ikiru/image/img/t/demon-x-angel-can-t-get-along/136.5/1.webp',  'https://api.vharasc.dev/api/v1/ikiru/image/img/t/demon-x-angel-can-t-get-along/136.5/2.webp'],
  navigation: { prev_slug: '136.4', next_slug: '136.6' }
} };
const DETAIL_INDO = { success: true, data: {
  // Judul /detail KomikIndo asli berawalan "Komik " (H1 situs) — beda
  // dengan judul list/search yang tanpa awalan.
  title: 'Komik Solo Leveling', thumbnail: 'https://cdn.example/solo.jpg', cover: '',
  synopsis: 'Sung Jinwoo, hunter terlemah, mendapat kekuatan misterius.',
  rating: '9.5', alter_title: 'Only I Level Up',
  metadata: { status: 'Ongoing', type: 'Manhwa', author: 'Chugong', artist: 'DUBU', released: '2018' },
  genres: ['Action', 'Fantasy'],
  chapters: [
    { chapter: 'Chapter 2', slug: 'ch-2-indo', date: '2026-12-01' },
    { chapter: 'Chapter 1', slug: 'ch-1-indo', date: '2026-11-28' }
  ],
  related: [{ title: 'Omniscient Reader', slug: 'omniscient-reader' }]
} };
const DETAIL_KITA = { success: true, data: {
  title: 'One Piece', thumbnail: 'https://cdn.example/op.jpg', cover: '',
  synopsis: 'Luffy mencari One Piece.', rating: '9.2', alter_title: '',
  metadata: { status: 'Ongoing', type: 'Manga', author: 'Eiichiro Oda', artist: '', released: '' },
  genres: ['Adventure'],
  chapters: [
    { chapter: 'Chapter 3', slug: 'ch-3', date: '2026-12-01' },
    { chapter: 'Chapter 2', slug: 'ch-2', date: '2026-11-30' },
    { chapter: 'Chapter 1', slug: 'ch-1', date: '2026-11-29' }
  ],
  related: []
} };
const READ_INDO = { success: true, data: {
  title: 'Chapter 2', series_title: 'Solo Leveling', series_slug: 'solo-leveling',
  images: ['https://cdn.example/p1.jpg', 'https://cdn.example/p2.jpg', 'https://cdn.example/p3.jpg'],
  navigation: { prev_slug: 'ch-1-indo', next_slug: 'ch-3-indo' }
} };
const READ_KITA = { success: true, data: {
  // KomikKita: tanpa navigation — nav dihitung dari detailCache; ada series_title.
  title: 'Chapter 2', series_title: 'One Piece', series_slug: 'one-piece',
  images: ['https://cdn.example/op-p1.jpg', 'https://cdn.example/op-p2.jpg'],
  navigation: {}
} };
const GENRES = { success: true, data: { genres: [
  { name: 'Action', slug: 'action' }, { name: 'Adventure', slug: 'adventure' } ] } };

/* ---------- stub fetch: catat URL, balas fixture apps_v2 ---------- */
const fetchLog = [];
let latestPayload = { success: true, data: { version_code: 6, version_name: '1.1-prototype', changelog: 'Sama.' } };
let latestFetchFails = false;
let registerBody = null;
function fetchStub(url, opts) {
  fetchLog.push(url);
  let payload;
  if (url.indexOf('/app/comic/latest') >= 0) {
    if (latestFetchFails) return Promise.reject(new Error('offline'));
    payload = latestPayload;
  } else if (url.indexOf('/auth/register') >= 0) {
    try { registerBody = JSON.parse((opts && opts.body) || '{}'); } catch (e) { registerBody = null; }
    payload = { success: true, message: 'Kode OTP telah dikirim ke email kamu.' };
  } else if (url.indexOf('/komikindo/latest') >= 0) payload = LATEST_INDO;
  else if (url.indexOf('/komikkita/latest') >= 0) payload = LATEST_KITA;
  else if (url.indexOf('/kiryuu/latest') >= 0) payload = LATEST_GAMMA;
  else if (url.indexOf('/ikiru/latest') >= 0) payload = LATEST_DELTA;
  else if (url.indexOf('/komikindo/search') >= 0) payload = SEARCH_INDO;
  else if (url.indexOf('/komikkita/search') >= 0) payload = SEARCH_KITA;
  else if (url.indexOf('/kiryuu/search') >= 0) payload = SEARCH_GAMMA;
  else if (url.indexOf('/ikiru/search') >= 0) payload = SEARCH_DELTA;
  else if (url.indexOf('/kiryuu/detail/') >= 0) payload = DETAIL_GAMMA;
  else if (url.indexOf('/ikiru/detail/') >= 0) payload = DETAIL_DELTA;
  else if (url.indexOf('/detail/solo-leveling') >= 0) payload = DETAIL_INDO;
  else if (url.indexOf('/detail/one-piece') >= 0) payload = DETAIL_KITA;
  else if (url.indexOf('/kiryuu/read/') >= 0) payload = READ_GAMMA;
  else if (url.indexOf('/ikiru/read/') >= 0) payload = READ_DELTA;
  else if (url.indexOf('/read/ch-2-indo') >= 0) payload = READ_INDO;
  else if (url.indexOf('/read/ch-2') >= 0) payload = READ_KITA;
  else if (url.indexOf('/list-genre') >= 0) payload = GENRES;
  else if (url.indexOf('/manga') >= 0) payload = TYPE_MANGA;
  else if (url.indexOf('/manhwa') >= 0) payload = TYPE_MANHWA;
  else if (url.indexOf('/manhua') >= 0) payload = TYPE_MANHUA;
  else if (url.indexOf('/genre/') >= 0) payload = TYPE_MANGA;
  else if (url.indexOf('/ongoing') >= 0) payload = LATEST_INDO;
  else if (url.indexOf('/completed') >= 0) payload = LATEST_KITA;
  else payload = { success: true, data: { items: [], pagination: { has_next: false } } };
  return Promise.resolve({ ok: true, status: 200,
    text: function () { return Promise.resolve(JSON.stringify(payload)); } });
}

const sandbox = {
  console: console,
  setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval,
  Date: Date,
  AbortController: AbortController, URLSearchParams: URLSearchParams,
  location: { hash: '' },
  document: docStub,
  localStorage: lsStub,
  fetch: fetchStub,
  scrollTo: function () {},
  addEventListener: function (type, fn) {
    (listeners[type] = listeners[type] || []).push(fn);
  }
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(appJs, sandbox);

function flush(n) {
  let p = Promise.resolve();
  for (let i = 0; i < (n || 30); i++) p = p.then(function () {});
  return p;
}
function logged(substr) { return fetchLog.some(function (u) { return u.indexOf(substr) >= 0; }); }
function fireMessage(origin, data) {
  (listeners['message'] || []).forEach(function (fn) { fn({ origin: origin, data: data }); });
}
function noBadStrings(html) {
  // Nama platform hanya boleh muncul sebagai id kecil di URL/value (mis.
  // #/detail/kiryuu/...), bukan sebagai teks tampil (Kiryuu/Ikiru) dan
  // bukan sebagai host upstream mentah di <img src>.
  return html.indexOf('undefined') < 0 && html.indexOf('null') < 0 &&
    html.indexOf('KomikIndo') < 0 && html.indexOf('KomikKita') < 0 &&
    html.indexOf('Kiryuu') < 0 && html.indexOf('Ikiru') < 0 &&
    html.indexOf('cdn.ikiru.id') < 0 && html.indexOf('komiku.org') < 0;
}

(async function () {
  console.log('== Identitas + larangan statis ==');
  check('API_BASE = https://api.vharasc.dev/api/apps_v2',
    sandbox.API_BASE === 'https://api.vharasc.dev/api/apps_v2');
  check('APP_VERSION 1.1-prototype, APP_VERSION_CODE 6',
    sandbox.APP_VERSION === '1.1-prototype' && sandbox.APP_VERSION_CODE === 6);
  check('IS_DEV false (rilis — cek pembaruan aktif)',
    sandbox.IS_DEV === false);
  check('app.js tanpa toast dev + tanpa gate IS_DEV di checkForUpdate',
    appJs.indexOf('Versi dev tidak memakai') < 0 &&
    appJs.indexOf('if (IS_DEV) {') < 0);
  check('AndroidManifest: package id.vharasc.comic, versionCode 6, versionName 1.1-prototype',
    manifestXml.indexOf('package="id.vharasc.comic"') >= 0 &&
    manifestXml.indexOf('android:versionCode="6"') >= 0 &&
    manifestXml.indexOf('android:versionName="1.1-prototype"') >= 0);
  check('strings.xml: app_name VharComic (tanpa Dev)',
    stringsXml.indexOf('<string name="app_name">VharComic</string>') >= 0);
  check('index.html: splash "VharComic" (bukan VharComic Dev) + header tanpa badge DEV',
    indexHtml.indexOf('<div class="splash-title">VharComic</div>') >= 0 &&
    indexHtml.indexOf('VharComic Dev') < 0 &&
    indexHtml.indexOf('dev-badge">DEV<') < 0);
  check('ikon rilis berbeda dari ikon dev di semua densitas + foreground',
    ICON_FILES.every(function (f) {
      return !fs.readFileSync(path.join(RES_DIR, f)).equals(fs.readFileSync(path.join(DEV_RES_DIR, f)));
    }));
  check('app.js tanpa apps_v1', appJs.indexOf('apps_v1') < 0);
  check('app.js tanpa /api/v1/app/latest (milik VharAnime)',
    appJs.indexOf("'/app/latest'") < 0 && appJs.indexOf('"/app/latest"') < 0);
  check('APP_LATEST_URL = API_V1_BASE + \'/app/comic/latest\'',
    sandbox.APP_LATEST_URL === 'https://api.vharasc.dev/api/v1/app/comic/latest');
  check('checkForUpdate + showForceUpdate ada (port VharAnime v1.11)',
    typeof sandbox.checkForUpdate === 'function' &&
    typeof sandbox.showForceUpdate === 'function');
  check('doHideSplash memanggil checkForUpdate(false) saat startup',
    appJs.indexOf('checkForUpdate(false)') >= 0);
  check('app.js tanpa VharAnime', appJs.indexOf('VharAnime') < 0);
  check('app.js tanpa logika watch/movie (renderWatch/watchHref/#/watch)',
    appJs.indexOf('renderWatch') < 0 && appJs.indexOf('watchHref') < 0 &&
    appJs.indexOf('#/watch') < 0 && appJs.indexOf('historyWatchHref') < 0);
  check('app.js tanpa platform anime (NimeGami/Oploverz/Samehadaku/Anoboy/Donghive)',
    ['NimeGami', 'Oploverz', 'Samehadaku', 'Anoboy', 'Donghive', 'Kusonime', 'AnimeKompi']
      .every(function (n) { return appJs.indexOf(n) < 0; }));
  check('platformName: 4 alias Yunani (Alpha/Beta/Gamma/Delta)',
    sandbox.platformName('komikindo') === 'Source Alpha' &&
    sandbox.platformName('komikkita') === 'Source Beta' &&
    sandbox.platformName('kiryuu') === 'Source Gamma' &&
    sandbox.platformName('ikiru') === 'Source Delta');
  check('index.html: judul VharComic, ADA update-popup, poster vharcomic',
    indexHtml.indexOf('<title>VharComic</title>') >= 0 &&
    indexHtml.indexOf('id="update-popup"') >= 0 &&
    indexHtml.indexOf('id="update-ver"') >= 0 &&
    indexHtml.indexOf('id="update-changelog"') >= 0 &&
    indexHtml.indexOf('id="update-btn"') >= 0 &&
    indexHtml.indexOf('popup-poster-vharcomic.webp') >= 0 &&
    indexHtml.indexOf('vharanime') < 0);
  check('app.css tanpa .player-wrap / .dev-movie, ADA #update-popup',
    appCss.indexOf('.player-wrap') < 0 && appCss.indexOf('.dev-movie') < 0 &&
    appCss.indexOf('#update-popup') >= 0 && appCss.indexOf('VharAnime') < 0);
  check('Read: .read-pages img fit-width (width 100%, height auto, tanpa crop/zoom)',
    /\.read-pages img\s*\{[^}]*width:\s*100%/.test(appCss) &&
    /\.read-pages img\s*\{[^}]*height:\s*auto/.test(appCss));

  console.log('== 44 route apps_v2 terbentuk benar ==');
  const BASE = 'https://api.vharasc.dev/api/apps_v2';
  const routes = [];
  // /read Alpha/Beta satu segmen; Gamma/Delta dua segmen (nomor chapter).
  const READ_PATH = {
    komikindo: '/read/ch-2', komikkita: '/read/ch-2',
    kiryuu: '/read/one-piece/1200', ikiru: '/read/demon-x-angel-can-t-get-along/136.5'
  };
  ['komikindo', 'komikkita', 'kiryuu', 'ikiru'].forEach(function (p) {
    routes.push([p, '/latest', { page: 1 }, BASE + '/' + p + '/latest?apikey=TESTKEY&page=1']);
    routes.push([p, '/search', { q: 'solo', page: 1 }, BASE + '/' + p + '/search?apikey=TESTKEY&q=solo&page=1']);
    routes.push([p, '/ongoing', { page: 1 }, BASE + '/' + p + '/ongoing?apikey=TESTKEY&page=1']);
    routes.push([p, '/completed', { page: 1 }, BASE + '/' + p + '/completed?apikey=TESTKEY&page=1']);
    routes.push([p, '/manga', { page: 1 }, BASE + '/' + p + '/manga?apikey=TESTKEY&page=1']);
    routes.push([p, '/manhwa', { page: 1 }, BASE + '/' + p + '/manhwa?apikey=TESTKEY&page=1']);
    routes.push([p, '/manhua', { page: 1 }, BASE + '/' + p + '/manhua?apikey=TESTKEY&page=1']);
    routes.push([p, '/detail/solo-leveling', {}, BASE + '/' + p + '/detail/solo-leveling?apikey=TESTKEY']);
    routes.push([p, READ_PATH[p], {}, BASE + '/' + p + READ_PATH[p] + '?apikey=TESTKEY']);
    routes.push([p, '/list-genre', {}, BASE + '/' + p + '/list-genre?apikey=TESTKEY']);
    routes.push([p, '/genre/action', { page: 1 }, BASE + '/' + p + '/genre/action?apikey=TESTKEY&page=1']);
  });
  for (const r of routes) {
    fetchLog.length = 0;
    sandbox.apiGet(r[0], r[1], r[2]);
    await flush(10);
    check('route ' + r[0] + ' ' + r[1], fetchLog[0] === r[3], fetchLog[0]);
  }
  check('readApiPath: Alpha/Beta satu segmen, Gamma/Delta dua segmen (desimal utuh)',
    sandbox.readApiPath('komikindo', 'solo-leveling', 'ch-2-indo') === '/read/ch-2-indo' &&
    sandbox.readApiPath('komikkita', 'one-piece', 'ch-2') === '/read/ch-2' &&
    sandbox.readApiPath('kiryuu', 'one-piece', '1200') === '/read/one-piece/1200' &&
    sandbox.readApiPath('ikiru', 'demon-x-angel-can-t-get-along', '136.5') === '/read/demon-x-angel-can-t-get-along/136.5');

  console.log('== Beranda: Latest + section Tipe Komik ==');
  fetchLog.length = 0;
  sandbox.state.home = null;
  sandbox.state.homeFilter = 'all';
  sandbox.state.homeType = 'manga';
  sandbox.renderHome(sandbox.state.token);
  await flush();
  const homeHtml = elements['view'].innerHTML;
  check('Latest diambil dari keempat platform',
    logged('/komikindo/latest?') && logged('/komikkita/latest?') &&
    logged('/kiryuu/latest?') && logged('/ikiru/latest?'));
  check('Beranda menampilkan keempat alias (bukan nama asli)',
    homeHtml.indexOf('Source Alpha') >= 0 && homeHtml.indexOf('Source Beta') >= 0 &&
    homeHtml.indexOf('Source Gamma') >= 0 && homeHtml.indexOf('Source Delta') >= 0 &&
    homeHtml.indexOf('KomikIndo') < 0 && homeHtml.indexOf('KomikKita') < 0 &&
    homeHtml.indexOf('Kiryuu') < 0 && homeHtml.indexOf('Ikiru') < 0);
  check('Beranda menampilkan judul gabungan dari keempat platform',
    homeHtml.indexOf('Solo Leveling') >= 0 && homeHtml.indexOf('Jujutsu Kaisen') >= 0 &&
    homeHtml.indexOf('One Piece') >= 0 &&
    homeHtml.indexOf('The Greatest Estate Developer') >= 0);
  check('Status list Gamma/Delta yang terisi tampil sebagai chip',
    homeHtml.indexOf('Kaiju No. 8') >= 0 &&
    homeHtml.indexOf('<span class="dev-chip">Chapter 120</span><span class="dev-chip">Manga</span><span class="dev-chip">Ongoing</span>') >= 0 &&
    homeHtml.indexOf('<span class="dev-chip">Chapter 243</span><span class="dev-chip">Manhwa</span><span class="dev-chip">Completed</span>') >= 0);
  check('Hero kosong: "Belum ada yang dibaca." (tanpa Ditonton/Movie)',
    homeHtml.indexOf('Belum ada yang dibaca.') >= 0 &&
    homeHtml.indexOf('Ditonton') < 0 && homeHtml.indexOf('Movie') < 0);
  check('Section Tipe Komik ada (chip Manga/Manhwa/Manhua)',
    homeHtml.indexOf('Tipe Komik') >= 0 &&
    homeHtml.indexOf('>Manga<') >= 0 && homeHtml.indexOf('>Manhwa<') >= 0 &&
    homeHtml.indexOf('>Manhua<') >= 0);
  check('Tipe default manga diambil dari platform pertama (Source Alpha)',
    logged('/komikindo/manga?') &&
    homeHtml.indexOf('Menampilkan Manga dari Source Alpha') >= 0);
  check('tanpa undefined/null di HTML Beranda', noBadStrings(homeHtml));

  console.log('== Section Tipe mengikuti platform Latest ==');
  sandbox.setHomeFilter('komikkita');
  await flush();
  check('filter komikkita -> tipe diambil dari komikkita',
    logged('/komikkita/manga?'));
  check('label tipe berubah ke Source Beta',
    elements['view'].innerHTML.indexOf('Menampilkan Manga dari Source Beta') >= 0);
  sandbox.setHomeType('manhwa');
  await flush();
  check('setHomeType(manhwa) -> /manhwa platform terpilih',
    logged('/komikkita/manhwa?'));
  check('label tipe: Manhwa dari Source Beta',
    elements['view'].innerHTML.indexOf('Menampilkan Manhwa dari Source Beta') >= 0);
  sandbox.setHomeType('manhua');
  await flush();
  check('setHomeType(manhua) -> /manhua platform terpilih',
    logged('/komikkita/manhua?'));
  // homeType saat ini masih 'manhua' (langkah sebelumnya) — filter
  // platform baru mengambil tipe yang sedang aktif itu.
  sandbox.setHomeFilter('kiryuu');
  await flush();
  check('filter kiryuu -> tipe diambil dari kiryuu',
    logged('/kiryuu/manhua?'));
  check('label tipe berubah ke Source Gamma',
    elements['view'].innerHTML.indexOf('Menampilkan Manhua dari Source Gamma') >= 0);
  sandbox.setHomeFilter('ikiru');
  await flush();
  check('filter ikiru -> tipe diambil dari ikiru',
    logged('/ikiru/manhua?'));
  check('label tipe berubah ke Source Delta',
    elements['view'].innerHTML.indexOf('Menampilkan Manhua dari Source Delta') >= 0);
  sandbox.setHomeFilter('all');
  sandbox.setHomeType('manga');
  await flush();

  console.log('== Accordion pemilih platform + tipe ==');
  const homeAccHtml = elements['view'].innerHTML;
  check('pemilih platform Latest adalah accordion (bukan <select> native)',
    homeAccHtml.indexOf('id="dev-acc-plat"') >= 0 &&
    homeAccHtml.indexOf('<select') < 0 && homeAccHtml.indexOf('dev-plat-select') < 0);
  check('accordion platform: header menampilkan pilihan aktif + daftar 4 platform',
    homeAccHtml.indexOf('dev-acc-label">Semua Platform<') >= 0 &&
    homeAccHtml.indexOf("setHomeFilter('komikindo')") >= 0 &&
    homeAccHtml.indexOf("setHomeFilter('komikkita')") >= 0 &&
    homeAccHtml.indexOf("setHomeFilter('kiryuu')") >= 0 &&
    homeAccHtml.indexOf("setHomeFilter('ikiru')") >= 0 &&
    homeAccHtml.indexOf("setHomeFilter('all')") >= 0);
  check('accordion platform: dot warna tiap sumber ada di header/daftar',
    homeAccHtml.indexOf('style="background:#38bdf8"') >= 0 &&
    homeAccHtml.indexOf('style="background:#f472b6"') >= 0 &&
    homeAccHtml.indexOf('style="background:#a78bfa"') >= 0 &&
    homeAccHtml.indexOf('style="background:#34d399"') >= 0);
  check('accordion tipe adalah accordion dengan header + 3 tipe',
    homeAccHtml.indexOf('id="dev-acc-type"') >= 0 &&
    homeAccHtml.indexOf('dev-acc-label">Manga<') >= 0 &&
    homeAccHtml.indexOf("setHomeType('manga')") >= 0 &&
    homeAccHtml.indexOf("setHomeType('manhwa')") >= 0 &&
    homeAccHtml.indexOf("setHomeType('manhua')") >= 0);
  check('pilih platform lewat accordion mengubah header + memuat ulang Latest',
    (sandbox.setHomeFilter('komikkita'),
    elements['view'].innerHTML.indexOf('dev-acc-label">Source Beta<') >= 0));
  check('pilih tipe lewat accordion mengubah header tipe',
    (sandbox.setHomeType('manhwa'),
    elements['view'].innerHTML.indexOf('dev-acc-label">Manhwa<') >= 0));
  sandbox.setHomeFilter('all');
  sandbox.setHomeType('manga');
  await flush();
  const accPlat = docStub.getElementById('dev-acc-plat');
  const accType = docStub.getElementById('dev-acc-type');
  accPlat.classList.add('open');
  sandbox.toggleDevAcc('dev-acc-type');
  check('toggleDevAcc: buka satu accordion menutup yang lain',
    !accPlat.classList.contains('open') && accType.classList.contains('open'));
  sandbox.toggleDevAcc('dev-acc-type');
  check('toggleDevAcc kedua kali menutup accordion yang sama',
    !accType.classList.contains('open'));
  check('CSS accordion ada (daftar tersembunyi + chevron berputar saat terbuka)',
    appCss.indexOf('.dev-acc-list') >= 0 && appCss.indexOf('.dev-acc.open .dev-acc-list') >= 0 &&
    appCss.indexOf('.dev-acc.open .dev-acc-chev') >= 0);

  console.log('== Normalisasi list + field kosong ==');
  const emptyCard = sandbox.singleCardHtml('komikindo',
    { title: 'Naruto', slug: 'naruto', thumbnail: '', chapter: '', type: '', status: '', date: '' });
  check('kartu chapter/type/status "" tetap render tanpa undefined/null',
    noBadStrings(emptyCard) && emptyCard.indexOf('Naruto') >= 0 &&
    emptyCard.indexOf('class="meta"') < 0);
  const fullCard = sandbox.singleCardHtml('komikindo',
    { title: 'Solo Leveling', slug: 'solo-leveling', thumbnail: 'x.jpg', chapter: 'Chapter 179', type: 'Manhwa', status: 'Ongoing', date: '' });
  check('kartu lengkap: meta "Chapter 179 • Manhwa • Ongoing" + badge Source Alpha',
    fullCard.indexOf('Chapter 179 • Manhwa • Ongoing') >= 0 &&
    fullCard.indexOf('Source Alpha') >= 0 &&
    fullCard.indexOf('#/detail/komikindo/solo-leveling') >= 0);

  console.log('== Cari ==');
  fetchLog.length = 0;
  sandbox.renderSearch(sandbox.state.token, 'naruto');
  await flush();
  check('Cari memanggil /search keempat platform (q + page)',
    logged('/komikindo/search?apikey=TESTKEY&q=naruto&page=1') &&
    logged('/komikkita/search?apikey=TESTKEY&q=naruto&page=1') &&
    logged('/kiryuu/search?apikey=TESTKEY&q=naruto&page=1') &&
    logged('/ikiru/search?apikey=TESTKEY&q=naruto&page=1'));
  const searchHtml = elements['search-results'].innerHTML;
  check('hasil Cari tampil (judul Naruto, badge keempat sumber)',
    searchHtml.indexOf('Naruto') >= 0 &&
    searchHtml.indexOf('Source Alpha') >= 0 && searchHtml.indexOf('Source Beta') >= 0 &&
    searchHtml.indexOf('Source Gamma') >= 0 && searchHtml.indexOf('Source Delta') >= 0);
  check('tanpa undefined/null di hasil Cari', noBadStrings(searchHtml));

  console.log('== Jelajah ==');
  fetchLog.length = 0;
  sandbox.state.browse = { platform: 'komikindo', tab: 'genre' };
  sandbox.renderBrowse(sandbox.state.token);
  await flush();
  const browseHtml = elements['view'].innerHTML;
  check('tab Jelajah hanya Genre/Ongoing/Completed (tanpa Movie)',
    browseHtml.indexOf('>Genre<') >= 0 && browseHtml.indexOf('>Ongoing<') >= 0 &&
    browseHtml.indexOf('>Completed<') >= 0 && browseHtml.indexOf('>Movie<') < 0);
  check('Jelajah memanggil /list-genre + menampilkan chip genre',
    logged('/komikindo/list-genre?') &&
    elements['genre-box'].innerHTML.indexOf('Action') >= 0);
  check('listPath: manga->/manga, genre->/genre/{slug}',
    sandbox.listPath('manga') === '/manga' &&
    sandbox.listPath('genre', 'action') === '/genre/action');
  fetchLog.length = 0;
  sandbox.renderList(sandbox.state.token, 'komikindo', 'manhwa', '', {});
  await flush();
  check('renderList manhwa memanggil /manhwa',
    logged('/komikindo/manhwa?'));

  console.log('== Detail -> daftar chapter ==');
  sandbox.renderDetail(sandbox.state.token, 'komikindo', 'solo-leveling');
  await flush();
  const detailHtml = elements['view'].innerHTML;
  check('Detail memanggil /detail/{slug}',
    logged('/komikindo/detail/solo-leveling?'));
  check('Detail: judul + alter_title + badge Source Alpha + rating',
    detailHtml.indexOf('Solo Leveling') >= 0 &&
    detailHtml.indexOf('Only I Level Up') >= 0 &&
    detailHtml.indexOf('Source Alpha') >= 0 && detailHtml.indexOf('9.5') >= 0);
  check('Detail: baris metadata Status/Tipe/Author/Artist/Rilis',
    detailHtml.indexOf('>Status<') >= 0 && detailHtml.indexOf('Ongoing') >= 0 &&
    detailHtml.indexOf('>Tipe<') >= 0 && detailHtml.indexOf('Manhwa') >= 0 &&
    detailHtml.indexOf('>Author<') >= 0 && detailHtml.indexOf('Chugong') >= 0 &&
    detailHtml.indexOf('>Artist<') >= 0 && detailHtml.indexOf('DUBU') >= 0 &&
    detailHtml.indexOf('>Rilis<') >= 0 && detailHtml.indexOf('2018') >= 0);
  check('Detail: genre Action/Fantasy + komik terkait',
    detailHtml.indexOf('Action') >= 0 && detailHtml.indexOf('Omniscient Reader') >= 0);
  check('Detail: "Daftar Chapter (2)" + link #/read per chapter',
    detailHtml.indexOf('Daftar Chapter (2)') >= 0 &&
    detailHtml.indexOf('#/read/komikindo/solo-leveling?ch=ch-2-indo') >= 0 &&
    detailHtml.indexOf('#/read/komikindo/solo-leveling?ch=ch-1-indo') >= 0);
  check('tanpa undefined/null di Detail', noBadStrings(detailHtml));

  console.log('== Detail Gamma: metadata + related + chapter bernomor ==');
  sandbox.renderDetail(sandbox.state.token, 'kiryuu', 'one-piece');
  await flush();
  const detailGammaHtml = elements['view'].innerHTML;
  check('Detail Gamma memanggil /detail/{slug}',
    logged('/kiryuu/detail/one-piece?'));
  check('Detail Gamma: badge Source Gamma + metadata Rilis 1997',
    detailGammaHtml.indexOf('Source Gamma') >= 0 &&
    detailGammaHtml.indexOf('>Rilis<') >= 0 && detailGammaHtml.indexOf('1997') >= 0);
  check('Detail Gamma: komik terkait Naruto bisa diklik (chip #/detail/kiryuu/naruto)',
    detailGammaHtml.indexOf('Naruto') >= 0 &&
    detailGammaHtml.indexOf('#/detail/kiryuu/naruto') >= 0);
  check('Detail Gamma: chapter berupa nomor (#/read?ch=1200)',
    detailGammaHtml.indexOf('Daftar Chapter (3)') >= 0 &&
    detailGammaHtml.indexOf('#/read/kiryuu/one-piece?ch=1200') >= 0);
  check('tanpa undefined/null + tanpa host upstream di Detail Gamma',
    noBadStrings(detailGammaHtml));

  console.log('== Sumber lain: awalan "Komik " di judul /detail ==');
  check('normTitle membuang awalan "Komik " (detail vs list)',
    sandbox.normTitle('Komik Solo Leveling') === 'solo leveling' &&
    sandbox.normTitle('Komik Tsukimino Karma wa Akumade Boku no Pet Nanoni') ===
      sandbox.normTitle('Tsukimino Karma wa Akumade Boku no Pet nanoni'));
  // Detail dibuka dari Cari "naruto": searchIndex berisi Naruto (kedua
  // sumber) — altSourcesHtml dengan judul berawalan "Komik " harus tetap
  // menemukan chip sumber lain langsung, tanpa tombol.
  const altDirect = sandbox.altSourcesHtml('Komik Naruto', 'komikindo');
  check('altSourcesHtml("Komik Naruto") langsung menampilkan chip Source Beta',
    altDirect.indexOf('Source Beta') >= 0 && altDirect.indexOf('Cari di sumber lain') < 0);
  // Jalur tombol: detail Solo Leveling tidak ada di searchIndex, jadi
  // findAltSources harus mencari dengan judul BERSIH (tanpa "Komik ") dan
  // menemukan item yang sama persis di Source Beta.
  fetchLog.length = 0;
  sandbox.findAltSources('Komik Solo Leveling', 'komikindo');
  await flush();
  check('findAltSources mencari dengan q bersih (tanpa "Komik ")',
    logged('/komikkita/search?') &&
    fetchLog.some(function (u) { return u.indexOf('q=Solo%20Leveling') >= 0; }) &&
    !fetchLog.some(function (u) { return u.indexOf('q=Komik') >= 0; }));
  check('findAltSources menemukan chip Source Beta untuk judul yang sama',
    elements['alt-sources'].innerHTML.indexOf('Source Beta') >= 0 &&
    elements['alt-sources'].innerHTML.indexOf('#/detail/komikkita/solo-leveling') >= 0);

  console.log('== Read: navigation dari /read (Source Alpha) ==');
  sandbox.renderRead(sandbox.state.token, 'komikindo', 'solo-leveling', { ch: 'ch-2-indo' });
  await flush();
  const readHtml = elements['view'].innerHTML;
  check('Read memanggil /read/{chapter_slug}',
    logged('/komikindo/read/ch-2-indo?'));
  check('Read: 3 gambar halaman tampil',
    (readHtml.match(/Halaman /g) || []).length === 3);
  check('Read: tombol prev/next dari navigation API',
    readHtml.indexOf('?ch=ch-1-indo') >= 0 && readHtml.indexOf('?ch=ch-3-indo') >= 0 &&
    readHtml.indexOf('Chapter sebelumnya') >= 0 && readHtml.indexOf('Chapter berikutnya') >= 0);
  check('Read: judul series + Source Alpha tampil',
    readHtml.indexOf('Solo Leveling') >= 0 && readHtml.indexOf('Source Alpha') >= 0);
  const hist1 = sandbox.getHistory();
  check('Read menyimpan riwayat baca (chapter slug + label)',
    hist1.length >= 1 && hist1[0].chapter === 'ch-2-indo' &&
    hist1[0].chapterLabel === 'Chapter 2' && hist1[0].seriesSlug === 'solo-leveling');
  check('tanpa undefined/null di Read', noBadStrings(readHtml));

  console.log('== Read: fallback nav dari detailCache (Source Beta) ==');
  sandbox.renderDetail(sandbox.state.token, 'komikkita', 'one-piece');
  await flush();
  check('Detail Kita: metadata kosong (artist/rilis) tidak dirender',
    elements['view'].innerHTML.indexOf('>Artist<') < 0 &&
    elements['view'].innerHTML.indexOf('>Rilis<') < 0 &&
    elements['view'].innerHTML.indexOf('Eiichiro Oda') >= 0);
  sandbox.renderRead(sandbox.state.token, 'komikkita', 'one-piece', { ch: 'ch-2' });
  await flush();
  const readKitaHtml = elements['view'].innerHTML;
  check('Read Kita memanggil /read/{chapter_slug}',
    logged('/komikkita/read/ch-2?'));
  check('Read Kita: 2 gambar + series_title tampil',
    (readKitaHtml.match(/Halaman /g) || []).length === 2 &&
    readKitaHtml.indexOf('One Piece') >= 0);
  check('Read Kita: nav fallback dari detailCache (ch-1 lama, ch-3 baru)',
    readKitaHtml.indexOf('?ch=ch-1') >= 0 && readKitaHtml.indexOf('?ch=ch-3') >= 0);
  check('tanpa undefined/null di Read Kita', noBadStrings(readKitaHtml));

  console.log('== Read Gamma: /read dua segmen (nomor chapter) ==');
  sandbox.renderRead(sandbox.state.token, 'kiryuu', 'one-piece', { ch: '1199' });
  await flush();
  const readGammaHtml = elements['view'].innerHTML;
  check('Read Gamma memanggil /read/{series}/{chapter}',
    logged('/kiryuu/read/one-piece/1199?'));
  check('Read Gamma: 2 gambar halaman (path proxy bersih) tampil',
    (readGammaHtml.match(/Halaman /g) || []).length === 2 &&
    readGammaHtml.indexOf('api.vharasc.dev/api/v1/kiryuu/image/img/') >= 0);
  check('Read Gamma: tombol prev/next nomor chapter dari navigation API',
    readGammaHtml.indexOf('?ch=1198') >= 0 && readGammaHtml.indexOf('?ch=1200') >= 0 &&
    readGammaHtml.indexOf('Chapter sebelumnya') >= 0 && readGammaHtml.indexOf('Chapter berikutnya') >= 0);
  check('Read Gamma: judul series + Source Gamma tampil',
    readGammaHtml.indexOf('One Piece') >= 0 && readGammaHtml.indexOf('Source Gamma') >= 0);
  const histGamma = sandbox.getHistory();
  check('Read Gamma menyimpan riwayat baca (chapter nomor 1199)',
    histGamma.length >= 1 && histGamma[0].chapter === '1199' &&
    histGamma[0].chapterLabel === 'Chapter 1199' && histGamma[0].seriesSlug === 'one-piece');
  check('tanpa undefined/null + tanpa host upstream di Read Gamma', noBadStrings(readGammaHtml));

  console.log('== Read Delta: chapter desimal (136.5) ==');
  sandbox.renderRead(sandbox.state.token, 'ikiru', 'demon-x-angel-can-t-get-along', { ch: '136.5' });
  await flush();
  const readDeltaHtml = elements['view'].innerHTML;
  check('Read Delta memanggil /read/{series}/{chapter} desimal utuh',
    logged('/ikiru/read/demon-x-angel-can-t-get-along/136.5?'));
  check('Read Delta: 2 gambar + nav desimal prev/next',
    (readDeltaHtml.match(/Halaman /g) || []).length === 2 &&
    readDeltaHtml.indexOf('?ch=136.4') >= 0 && readDeltaHtml.indexOf('?ch=136.6') >= 0);
  check('Read Delta: judul series + Source Delta tampil',
    readDeltaHtml.indexOf('Demon x Angel') >= 0 && readDeltaHtml.indexOf('Source Delta') >= 0);
  const histDelta = sandbox.getHistory();
  check('Read Delta menyimpan riwayat baca (chapter desimal 136.5)',
    histDelta.length >= 1 && histDelta[0].chapter === '136.5' &&
    histDelta[0].chapterLabel === 'Chapter 136.5');
  check('tanpa undefined/null + tanpa host upstream di Read Delta', noBadStrings(readDeltaHtml));

  console.log('== Hero Riwayat setelah membaca ==');
  sandbox.renderHome(sandbox.state.token);
  await flush();
  const homeHtml2 = elements['view'].innerHTML;
  check('Hero menampilkan entri terakhir dibaca (Delta + Lanjut)',
    homeHtml2.indexOf('dev-hero') >= 0 && homeHtml2.indexOf('Demon x Angel') >= 0 &&
    homeHtml2.indexOf('Lanjut') >= 0 && homeHtml2.indexOf('Chapter 136.5') >= 0 &&
    homeHtml2.indexOf('Source Delta') >= 0);
  check('Carousel Riwayat tampil', homeHtml2.indexOf('dev-hist-row') >= 0);

  console.log('== Pengaturan + testKey ==');
  sandbox.renderSettings(sandbox.state.token);
  const setHtml = elements['view'].innerHTML;
  check('Pengaturan: VharComic 1.1-prototype + tombol Cek Pembaruan + Buka halaman aplikasi',
    setHtml.indexOf('VharComic') >= 0 && setHtml.indexOf('1.1-prototype') >= 0 &&
    setHtml.indexOf('Cek Pembaruan') >= 0 && setHtml.indexOf('Buka halaman aplikasi') >= 0 &&
    setHtml.indexOf('tidak ada cek pembaruan') < 0);
  check('Pengaturan: sumber tampil sebagai keempat alias',
    setHtml.indexOf('Source Alpha') >= 0 && setHtml.indexOf('Source Beta') >= 0 &&
    setHtml.indexOf('Source Gamma') >= 0 && setHtml.indexOf('Source Delta') >= 0 &&
    setHtml.indexOf('KomikIndo') < 0 && setHtml.indexOf('KomikKita') < 0 &&
    setHtml.indexOf('Kiryuu') < 0 && setHtml.indexOf('Ikiru') < 0);
  fetchLog.length = 0;
  docStub.getElementById('settings-key').value = 'TESTKEY';
  sandbox.testKey();
  await flush();
  check('testKey memanggil komikindo /latest',
    logged('/komikindo/latest?'));
  check('testKey melaporkan "Source Alpha"',
    elements['key-test-result'].textContent.indexOf('Source Alpha') >= 0);

  console.log('== Collapse Pengaturan + Akun ==');
  check('Pengaturan: keenam kartu dirender tertutup (Akun, API key, Sumber aktif, Data lokal, Log Error, Tentang)',
    (setHtml.match(/setting-card collapsed/g) || []).length === 6);
  check('Pengaturan: tiap kartu punya header collapse (chevron) + isi terbungkus',
    (setHtml.match(/class="set-head"/g) || []).length === 6 &&
    (setHtml.match(/class="set-body"/g) || []).length === 6 &&
    (setHtml.match(/aria-expanded="false"/g) || []).length === 6);
  check('CSS collapse ada (isi tertutup + chevron berputar saat terbuka)',
    appCss.indexOf('.setting-card.collapsed .set-body') >= 0 &&
    appCss.indexOf('.setting-card:not(.collapsed) .set-chev') >= 0);
  const fakeCard = makeEl('fake-card');
  fakeCard.classList.add('setting-card');
  fakeCard.classList.add('collapsed');
  fakeCard.innerHTML = '<input id="fake-otp" value="123456">';
  const fakeHead = makeEl('fake-head');
  fakeHead.parentNode = fakeCard;
  const expandedMarks = [];
  fakeHead.setAttribute = function (k, v) { expandedMarks.push(k + '=' + v); };
  sandbox.toggleSettingCard(fakeHead);
  check('toggleSettingCard membuka kartu tertutup tanpa mengubah isi kartu',
    !fakeCard.classList.contains('collapsed') &&
    fakeCard.innerHTML === '<input id="fake-otp" value="123456">' &&
    expandedMarks.indexOf('aria-expanded=true') >= 0);
  sandbox.toggleSettingCard(fakeHead);
  check('toggleSettingCard kedua kali menutup kartu lagi',
    fakeCard.classList.contains('collapsed') &&
    expandedMarks.indexOf('aria-expanded=false') >= 0);
  sandbox.state.auth.mode = 'login';
  sandbox.renderAccount(sandbox.state.token);
  const accHtml = elements['view'].innerHTML;
  check('Akun (belum login): kartu form Login juga collapsible + tertutup',
    accHtml.indexOf('setting-card collapsed') >= 0 && accHtml.indexOf('<h2>Login</h2>') >= 0);
  const keyCardHtml = sandbox.keyInfoCardHtml({ tier: 'free', is_active: true, monthly_requests: 10, monthly_limit: 1000, expires_at: null, last_used: null });
  check('kartu info key (Akun, belum login) juga collapsible + tertutup',
    keyCardHtml.indexOf('setting-card collapsed') >= 0 && keyCardHtml.indexOf('API key tersimpan') >= 0);

  console.log('== Cek Pembaruan (rilis: aktif, force update, fail-open) ==');
  fetchLog.length = 0;
  latestPayload = { success: true, data: { version_code: 6, version_name: '1.1-prototype', changelog: 'Sama.' } };
  latestFetchFails = false;
  sandbox.updateCheckDone = false;
  await sandbox.checkForUpdate(false);
  await flush(10);
  check('checkForUpdate(false) startup: fetch ke /app/comic/latest (bukan /app/latest)',
    logged('/app/comic/latest') && !logged('/app/latest'));
  check('startup: versi sama (code 6) -> tanpa force update',
    sandbox.isForceUpdateShown() === false);
  fetchLog.length = 0;
  latestPayload = { success: true, data: { version_code: 7, version_name: '1.2-prototype', changelog: 'Perbaikan thumbnail.' } };
  await sandbox.checkForUpdate(true);
  await flush(10);
  check('checkForUpdate(true) manual: versi baru (code 7) -> fetch + popup force tampil',
    logged('/app/comic/latest') &&
    elements['update-ver'].textContent === 'v1.2-prototype' &&
    elements['update-changelog'].textContent === 'Perbaikan thumbnail.' &&
    elements['update-btn'].textContent === 'Unduh v1.2-prototype' &&
    sandbox.isForceUpdateShown() === true);
  elements['update-popup'].classList.add('hidden');
  sandbox.forceUpdateShown = false;
  fetchLog.length = 0;
  latestFetchFails = true;
  await sandbox.checkForUpdate(true);
  await flush(10);
  check('checkForUpdate(true) saat offline: fail-open, tanpa popup, toast koneksi',
    sandbox.isForceUpdateShown() === false &&
    elements['toast'].textContent.indexOf('Tidak bisa memeriksa pembaruan') >= 0);
  latestFetchFails = false;
  fetchLog.length = 0;
  sandbox.updateCheckDone = false;
  sandbox.splashState.videoDone = true;
  sandbox.splashState.dataReady = true;
  sandbox.splashState.hidden = false;
  sandbox.doHideSplash();
  await flush(10);
  check('doHideSplash (startup) memanggil cek ke /app/comic/latest',
    logged('/app/comic/latest'));
  sandbox.showForceUpdate({ version_name: '1.2-prototype', version_code: 7, changelog: 'Dua sumber baru.' });
  check('showForceUpdate mengisi popup (ver + changelog + tombol) dan menampilkannya',
    elements['update-ver'].textContent === 'v1.2-prototype' &&
    elements['update-changelog'].textContent === 'Dua sumber baru.' &&
    elements['update-btn'].textContent === 'Unduh v1.2-prototype' &&
    sandbox.isForceUpdateShown() === true);

  console.log('== Regresi: iframe Turnstile hosted ==');
  sandbox.state.auth.mode = 'register';
  sandbox.renderAccount(sandbox.state.token);
  check('form register mengandung iframe #turnstile-frame ke /auth/turnstile-widget',
    elements['view'].innerHTML.indexOf('id="turnstile-frame"') >= 0 &&
    elements['view'].innerHTML.indexOf('src="https://api.vharasc.dev/auth/turnstile-widget"') >= 0);
  fireMessage('https://evil.example', { type: 'turnstile-token', token: 'tok-jahat' });
  check('pesan dari origin asing -> token tetap null',
    sandbox.state.auth.turnstile.token === null);
  fireMessage('https://api.vharasc.dev', { type: 'turnstile-token', token: 'tok-xyz' });
  check('pesan dari api.vharasc.dev -> token tersimpan + ready',
    sandbox.state.auth.turnstile.token === 'tok-xyz' &&
    sandbox.state.auth.turnstile.ready === true);
  docStub.getElementById('auth-email').value = 'coba@mail.com';
  docStub.getElementById('auth-username').value = 'coba_user';
  docStub.getElementById('auth-password').value = 'rahasia123';
  registerBody = null;
  sandbox.doRegister();
  await flush();
  check('POST /auth/register membawa turnstile_token dari iframe',
    registerBody && registerBody.turnstile_token === 'tok-xyz');

  console.log('\n' + passed + ' lolos, ' + failed + ' gagal');
  process.exit(failed ? 1 : 0);
})().catch(function (e) { console.log('ERROR: ' + (e && e.stack || e)); process.exit(1); });
