# VharComic Dev — 0.5-dev

Aplikasi Android baca komik all-in-one (KomikIndo, KomikKita, Kiryuu, Ikiru —
di dalam app ditampilkan sebagai Source Alpha, Beta, Gamma, dan Delta) di atas
API `https://api.vharasc.dev` layer `/api/apps_v2/` + auth `/api/v1/auth/*`.
UI web statis (HTML/CSS/JS tanpa framework) dibundel sebagai aset lokal,
dibungkus WebView Java murni (tanpa dependensi eksternal).

- Package: `id.vharasc.comic.dev` — Nama app: VharComic Dev — versionCode 5, versionName `0.5-dev`
  (APK: `VharComic-Dev-0.5-dev-armeabi-v7a.apk`, 1.276.022 byte,
  SHA256 `4888c4c9…4e`, bisa terinstal berdampingan dengan versi rilis)

Versi dev adalah tempat eksperimen sebelum jadi rilis; cek force-update
dimatikan, tidak ada update paksa di dev.

## Changelog 0.5-dev (2026-12-03 — eksperimen Collapse/Accordion)

- Semua kartu Pengaturan + Akun jadi Collapse default tertutup (toggle hanya
  ubah class, isi form tidak hilang); pemilih platform di Latest + pemilih
  tipe komik jadi Accordion custom (ganti native `<select>`, saling menutup,
  daftar pilihan melayang).
- Pengecualian UX: di layar Akun, kartu form auth yang sesuai mode langsung
  dibuka otomatis (mis. tap "Lupa password?" → kartu itu terbuka).

Tes headless `tests/test-comic-dev-1.js`: **151/151 lolos**.

## Changelog 0.4-dev (2026-12-03 — tombol Tentang + 2 sumber baru)

- Tombol Tentang: Cek Pembaruan + Buka halaman aplikasi (cek ke
  `/app/comic/latest`, bukan `/app/latest` milik anime).
- Sumber baru: Source Gamma (Kiryuu) dan Source Delta (Ikiru);
  `/read` dua segmen `/read/{series}/{chapter}`.

## Changelog 0.3-dev (2026-12-03 — perbaikan "Cari di sumber lain")

- Judul detail KomikIndo membawa prefix "Komik " yang tidak ada di judul
  list, sehingga pencarian lintas sumber selalu kosong. Judul kini
  dinormalisasi (prefix situs diabaikan) sebelum dicari dan dibandingkan.

## Changelog 0.2-dev (2026-12-03 — perbaikan gambar halaman Read)

- Gambar halaman Read sebelumnya tampil terlalu besar / zoom; kini
  fit-width mengikuti lebar layar.

## Changelog 0.1-dev (2026-12-02 — dev pertama)

- Dibangun dari VharComic Dev berbasis VharAnime Dev: Beranda Latest +
  Tipe Komik, Detail → chapter → Read, auth API key + Turnstile iframe
  hosted, hero "Terakhir Dibaca". Dua sumber awal: Source Alpha
  (KomikIndo) dan Source Beta (KomikKita).
