# Visualize Music — Mobile-First 2D/3D Music Visualizer

Aplikasi web visualisasi musik 2D & 3D **Mobile-First** (90% dioptimalkan untuk smartphone Android & iOS, juga responsif di desktop) dengan biaya infrastruktur **Rp 0/bulan** menggunakan **GitHub Pages** (Frontend) dan **Hugging Face Spaces Docker Gratis** (Backend Streamer HTTP 206 + Ekstraktor Kurva Vokal 16 kHz Mono).

## Fitur Utama
- **7 Gaya Visualisasi 2D & 3D**:
  - 2D: *Neon Spectrum*, *Radial Halo*, *Aurora Waves*.
  - 3D Interaktif (Sentuh 360° + Pinch-to-Zoom): *Plasma Orb*, *Synth Horizon*, *Supernova*, *Warp Tunnel*.
- **Mode Irama vs Khusus Vokal**: Analisis frekuensi *real-time* via Web Audio API sejak detik ke-0, dilengkapi pemindaian kurva vokal 16 kHz Mono di belakang layar (*border shimmer* halus tanpa teks teknis yang mengganggu).
- **1-Tap Clipboard Paste & Auto-Hide**: Tempel link YouTube / YouTube Music dengan 1 ketukan, bar atas otomatis tersembunyi setelah 4 detik pemutaran (ketuk kanvas 1x untuk tampil/sembunyi; ketuk 2x kiri/kanan untuk lompat akumulasi -5s / +5s).
- **Lirik Berjalan Otomatis (LRCLIB)**: Mengambil lirik sinkron otomatis dan terlipat bersih jika lagu instrumental.
- **Audio & EQ + Koleksi Lokal**: Pengatur kecepatan (`Slowed`, `Normal`, `1.2x`, `Nightcore`), Bass Boost & Vokal/Treble (`BiquadFilterNode`), serta riwayat & favorit tersimpan di `LocalStorage` HP.
- **8 Standar Anti-Bug Mobile**: Safari iOS `AudioContext` unlock, HTTP 206 Byte-Range scrubbing, Adaptive FPS Guard, Virtual Keyboard Focus Guard, 24 px Edge Dead-Zone + `overscroll-behavior: none`, Screen Wake Lock API (`visibilitychange`), Luminance Clamp <= 16% latar kustom, dan Global Scrub Release.

---

## Struktur Proyek
```text
Visualize Music/
├── .github/workflows/
│   ├── deploy-pages.yml        # Auto-deploy frontend/ ke GitHub Pages
│   └── sync-huggingface.yml    # Auto-sync backend/ ke Hugging Face Space
├── frontend/                   # Vite + React + TypeScript + TailwindCSS v4
├── backend/                    # FastAPI + Docker (Port 7860) untuk HF Spaces
├── PRD.md                      # Spesifikasi arsitektur & produk
└── UI_DESIGN_REFERENCE.html    # Acuan emas UI/UX 1:1
```

---

## Menjalankan Secara Lokal

### 1. Frontend
```bash
cd frontend
npm install
npm run dev
```
*(Di Windows PowerShell dengan ExecutionPolicy ketat, gunakan `npm.cmd install` dan `npm.cmd run dev`.)*

### 2. Backend (Opsional untuk Streaming YouTube Lokal)
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 7860 --reload
```

---

## Panduan Setup GitHub Pages & Hugging Face Spaces Gratis

### 1. Setup Hugging Face Spaces (Backend Gratis 2 vCPU, 16 GB RAM)
1. Buka [Hugging Face Spaces](https://huggingface.co/spaces) -> **Create new Space**.
2. Pilih SDK **Docker (Blank)**, Hardware **CPU basic (Free)**.
3. Upload isi folder `backend/` (atau aktifkan auto-sync dari GitHub Actions dengan menambahkan Secret `HF_TOKEN` di GitHub Repository Settings -> Secrets and variables -> Actions).
4. *(Disarankan untuk menghindari anti-bot YouTube)*: Di **Space Settings -> Variables and secrets -> New secret**, tambahkan:
   - Name: `YOUTUBE_COOKIES`
   - Value: isi file `cookies.txt` (format Netscape) yang diekspor dari browser akun YouTube pribadi Anda.

### 2. Setup GitHub Pages (Frontend Gratis)
1. Push repository ini ke branch `main` di GitHub.
2. Buka **Repository Settings -> Pages -> Build and deployment**, pilih Source: **GitHub Actions**.
3. Workflow `.github/workflows/deploy-pages.yml` akan otomatis mem-build `frontend/` dan menayangkan aplikasi di `https://<username>.github.io/<repo_name>/`.
4. Untuk mengganti URL backend kapan saja tanpa rebuild, buka laci **Audio & EQ -> Pengaturan Server Stream** di dalam aplikasi.
