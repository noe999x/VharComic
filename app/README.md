# VharComic — prototipe v1.1

Aplikasi Android baca komik all-in-one (KomikIndo, KomikKita, Kiryuu, Ikiru —
di dalam app ditampilkan sebagai Source Alpha, Beta, Gamma, dan Delta) di atas
API `https://api.vharasc.dev` layer `/api/apps_v2/` + auth `/api/v1/auth/*`.
UI web statis (HTML/CSS/JS tanpa framework) dibundel sebagai aset lokal,
dibungkus WebView Java murni (tanpa dependensi eksternal).

- Package: `id.vharasc.comic` — Nama app: VharComic — versionCode 6, versionName `1.1-prototype`
  (APK: `VharComic-1.1-prototype-armeabi-v7a.apk`, 1.308.790 byte,
  SHA256 `b45f32e5…a13`, sertifikat sama dengan v1.0 sehingga install menimpa)

## Changelog v1.1 (2026-12-03 — Collapse/Accordion + tombol Tentang aktif + 2 sumber baru)

Promosi dari Dev 0.5-dev (code 5 + 1).

- **Collapse Pengaturan + Akun:** semua kartu Pengaturan dan Akun default
  tertutup; toggle hanya mengubah class, isi form tidak hilang. Pengecualian:
  kartu form auth yang sesuai mode langsung dibuka otomatis (mis. tap
  "Lupa password?" langsung membuka kartu itu).
- **Accordion pemilih platform + tipe:** pemilih platform di Latest dan pemilih
  tipe komik (Manga/Manhwa/Manhua) jadi accordion custom menggantikan
  `<select>` native; saling menutup, daftar pilihan melayang.
- **Tombol Tentang aktif:** Cek Pembaruan (cek ke `/app/comic/latest`) dan
  Buka halaman aplikasi (`https://api.vharasc.dev/app`) — di v1.0 keduanya
  belum ada karena endpoint versi komik belum tersedia. Cek pembaruan aktif
  (force update, fail-open bila offline).
- **Dua sumber baru:** Source Gamma (Kiryuu) dan Source Delta (Ikiru);
  `/read` keduanya dua segmen `/read/{series}/{chapter}` karena chapter
  berupa nomor, bukan slug. Total empat sumber.

Tes headless `tests/test-comic-1.js`: **160/160 lolos** (dijalankan dengan
aset biner lengkap; di clone baru tanpa aset biner, cek ikon lolos setelah
aset diunggah — lihat README root).

## Changelog v1.0 (2026-12-03 — rilis pertama)

- Dua sumber awal: Source Alpha (KomikIndo) dan Source Beta (KomikKita),
  di atas layer apps_v2 (11 endpoint per platform).
- Beranda: Latest dengan dropdown platform, section Tipe Komik
  (Manga/Manhwa/Manhua) mengikuti platform yang dipilih di Latest, hero
  "Terakhir Dibaca", carousel Riwayat.
- Alur Detail → daftar chapter → Read (pembaca gambar); judul terkait di
  halaman Detail bisa diklik; "Cari di sumber lain" mencocokkan judul antar
  sumber (prefix "Komik " di judul list diabaikan saat membandingkan).
- Registrasi + login API key di dalam app, verifikasi OTP, captcha Turnstile
  via iframe hosted (`/auth/turnstile-widget`).
- Cek pembaruan belum aktif di v1.0 (menunggu endpoint versi komik
  `/app/comic/latest`); Tentang hanya menampilkan versi.
- APK: `VharComic-1.0-prototype-armeabi-v7a.apk`, 1.308.790 byte,
  SHA256 `ab25383a…793a`, versionCode 4.
