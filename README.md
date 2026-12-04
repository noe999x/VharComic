# VharComic

[![Rilis Terbaru](https://img.shields.io/github/v/release/noe999x/VharComic)](https://github.com/noe999x/VharComic/releases)
[![Lisensi](https://img.shields.io/github/license/noe999x/VharComic)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Android-3DDC84)](https://www.android.com/)
[![Bahasa Utama](https://img.shields.io/github/languages/top/noe999x/VharComic)](https://github.com/noe999x/VharComic)
[![Komit Terakhir](https://img.shields.io/github/last-commit/noe999x/VharComic)](https://github.com/noe999x/VharComic/commits/main)

Aplikasi Android baca komik all-in-one — Manga, Manhwa, dan Manhua subtitle Indonesia dalam satu aplikasi, dengan data dari [api.vharasc.dev](https://api.vharasc.dev).

VharComic adalah proyek hobi non-komersial: gratis, tanpa iklan, tanpa biaya langganan. Aplikasi masih prototipe — yang terpenting bisa dipakai. Untuk memakai aplikasi ini, kamu butuh API key gratis dari api.vharasc.dev (daftar dan verifikasi OTP langsung di dalam app).

Kode sumber aplikasi ini terbuka — silakan periksa sendiri sebelum menginstal. APK di Releases dibangun dari kode sumber di repo ini.

## Memulai

Yang Dibutuhkan

- Perangkat Android.
- Koneksi internet.
- API key gratis dari [api.vharasc.dev](https://api.vharasc.dev).

Cara Instal

1. Buka halaman [Releases](../../releases).
2. Unduh APK terbaru.
3. Instal APK di perangkat Android kamu.
4. Buka VharComic.
5. Daftar atau masuk untuk mendapatkan API key.
6. Selesaikan proses verifikasi OTP.
7. Mulai baca komik favoritmu!

API Key

VharComic membutuhkan API key pribadi untuk terhubung ke API VharaSC.

API key gratis dan bisa didapatkan lewat aplikasi atau [api.vharasc.dev](https://api.vharasc.dev).

Jaga kerahasiaan API key kamu dan jangan dibagikan ke publik.

## Fitur

- Baca multi-sumber — Empat sumber komik dalam satu aplikasi (di dalam app ditampilkan sebagai Source Alpha, Beta, Gamma, dan Delta).
- Manga, Manhwa & Manhua — Jelajahi komik berdasarkan tipe, genre, ongoing, dan completed.
- Detail ke chapter ke pembaca — Buka detail judul, pilih chapter, lalu baca gambarnya langsung di app.
- Pencarian & Penemuan — Mencari judul dan menjelajah antar sumber.
- Riwayat Baca — Melanjutkan bacaan terakhir (jika tersedia).
- Autentikasi API Key — Autentikasi menggunakan API key pribadi.
- Antarmuka Ringan — Antarmuka berbasis WebView.
- Gratis & Kode Sumber Terbuka — Gratis digunakan dan kode sumber tersedia secara terbuka.

## Preview

![Beranda VharComic](docs/preview-home.png)

## Struktur Repo

```
VharComic/
├── app/                  # Versi rilis — 1.1-prototype (id.vharasc.comic)
│   ├── app/
│   │   └── src/main/
│   │       ├── AndroidManifest.xml
│   │       ├── assets/app/   # Antarmuka web: index.html, app.js, app.css
│   │       ├── java/         # MainActivity (WebView)
│   │       └── res/          # Layout, tema, ikon launcher
│   ├── build.sh          # Build manual (tanpa Gradle)
│   ├── tests/            # Tes headless Node
│   └── README.md         # Riwayat versi rilis
├── app-dev/              # Versi dev — 0.5-dev (id.vharasc.comic.dev)
│   └── ...               # Struktur sama seperti app/
├── LICENSE
└── README.md
```

## Build

Tanpa Gradle — pipeline manual `aapt2 compile/link` → `javac` → `d8` → `zipalign` → `apksigner` (Gradle tidak bisa jalan di VM ini karena sandbox memblokir TCP loopback untuk proses Java). Butuh Android SDK + JDK 17.

```sh
cd app            # atau app-dev
export KEYSTORE_PASS='...'   # kata sandi keystore rilis
./build.sh
```

File keystore (`vharanime-release.keystore`) tidak ada di repo ini — letakkan di samping `build.sh` sebelum build. APK hasil build juga tidak di-commit.

## Aset biner (tidak ikut di repo)

Ikon launcher, avatar header, video splash (`hero-waking.mp4`), poster popup (`popup-poster-vharcomic.webp`) dan gambar pendukung lainnya adalah file biner — tidak ikut ter-commit di repo ini. Untuk build lengkap, aset biner diunggah manual ke jalurnya masing-masing di `app/src/main/assets/app/` (dan `app-dev/...` yang sama). Beberapa tes headless memeriksa keberadaan aset-aset itu — tes tersebut lolos penuh setelah aset diunggah.

## Rilis

Unduh APK terbaru di [Releases](../../releases). Semua pembaruan bersifat wajib (force update): saat versi baru tersedia, aplikasi akan meminta kamu memperbarui sebelum bisa dipakai.

## Kontribusi

Kontribusi dipersilakan — lewat Issues maupun Pull Request.

Kamu juga boleh membuat aplikasi dengan brand sendiri memakai API dari [api.vharasc.dev](https://api.vharasc.dev), asalkan dalam batas normal dan non-komersial: pakai API key gratis sendiri, patuhi batas pemakaian yang tertera di api.vharasc.dev, dan jangan dipakai untuk keperluan komersial.

## Lisensi

MIT — lihat [LICENSE](LICENSE).
