# Blueprint & PRD Final: Personal Mobile-First 2D/3D Music Visualizer

> [!IMPORTANT]
> **Profil Proyek Terkunci**: Aplikasi web pribadi (non-komersial, 1 pengguna utama), dioptimalkan untuk **90% akses Smartphone (Android & iOS)**, biaya infrastruktur **Rp 0/bulan**, dengan alur kerja *single-repo* dari **GitHub**.
> **Kontrak Desain UI 1:1 (Wajib Sama Persis)**: Seluruh tampilan, proporsi komponen, warna *glassmorphism*, ikonografi, laci bawah (*Bottom Sheet*), gestur sentuh, dan estetika ke-7 visualisasi **WAJIB 100% SAMA PERSIS** dengan file acuan emas `UI_DESIGN_REFERENCE.html` di dalam folder proyek ini.

---

## 1. Evaluasi PM: Keuntungan Skala Pemakaian Pribadi
Karena aplikasi ini ditujukan khusus untuk pemakaian pribadi dan tidak dikomersilkan, tiga risiko terbesar pada layanan gratis otomatis tereliminasi:
1. **Bebas Antrean CPU**: Seluruh kapasitas `2 vCPU + 16 GB RAM` di Hugging Face Spaces Gratis 100% melayani Anda seorang (ekstraksi AI kurva vokal ~5-8 detik selalu langsung diproses tanpa antre).
2. **Aman dari Rate-Limit Trafik Masif YouTube**: Pemakaian wajar harian oleh 1 orang (dilengkapi *YouTube Cookies* pribadi di *Hugging Face Secrets*) sangat jarang memicu blokir trafik masif.
3. **Tanpa Beban Database Pengguna**: Seluruh riwayat lagu, daftar favorit, dan setelan favorit cukup disimpan secara instan di browser HP (`LocalStorage` / `IndexedDB`) tanpa sistem registrasi/login.

---

## 2. Arsitektur Sistem & Alur Deploy dari GitHub

Seluruh kode dikelola cukup dalam **1 Repository GitHub** dengan pemisahan otomatis saat melakukan *push*:

```mermaid
flowchart TD
    GH["1 GitHub Repository (Monorepo)"] -->|"Auto-Deploy Frontend"| GHP["GitHub Pages (Static Hosting Gratis)"]
    GH -->|"GitHub Actions Sync folder backend/"| HFS["Hugging Face Spaces Docker Gratis (2 vCPU, 16 GB RAM)"]

    subgraph Phone["Browser Smartphone (Android Chrome / iOS Safari)"]
        UI["Fullscreen 2D/3D Canvas + Bottom Sheet UI"]
        AUD["HTML5 Audio Player + Web Audio API (EQ, Speed, FFT)"]
        STORE["LocalStorage (Riwayat, Favorit, Preset Warna)"]
    end

    GHP --> UI
    UI <--> STORE
    YT["YouTube / YouTube Music"] -->|"yt-dlp + PO-Token + Cookies"| HFS
    HFS -->|"1. Live Audio Stream (HTTP 206 Byte-Range)"| AUD
    HFS -->|"2. AI Vocal vs Beat Curve JSON (~5-8 dtk, 95% Akurat)"| UI
    AUD -->|"Gelombang Audio Real-Time (0 dtk delay)"| UI
    LRC["LRCLIB Free API"] -->|"Teks Lirik Sinkron (Timestamp)"| UI
```

### Alur Kerja Saat Memutar Lagu (Hybrid Progressive Flow)
```mermaid
sequenceDiagram
    participant U as Pengguna (HP)
    participant FE as Frontend (GitHub Pages)
    participant BE as Backend (HF Spaces Gratis)
    participant L as LRCLIB API

    U->>FE: Paste Link YouTube / YouTube Music + Tap Play
    FE->>FE: Unlock iOS/Android AudioContext tepat pada sentuhan jari
    par Putar Musik Instan (Detik ke-0)
        FE->>BE: Request Stream Audio (HTTP 206 Range)
        BE-->>FE: Aliran suara langsung berbunyi + Visualisasi Irama aktif
    and Ambil Lirik Otomatis
        FE->>L: Cari lirik sinkron berdasarkan Judul & Artis
        L-->>FE: Tampilkan overlay lirik berjalan di layar
    and Proses AI Kurva Vokal di Belakang Layar
        FE->>BE: Request Kurva Energi Vokal Murni (16 kHz Mono AI)
        BE-->>FE: Kirim JSON Kurva Vokal (~60 KB) dalam ~5-8 detik
    end
    U->>FE: Pilih Mode "Khusus Vokal" / Putar Kamera 3D dengan jari
    FE->>FE: Visualisasi mengunci 95% presisi suara penyanyi (diam saat instrumen saja)
```

---

## 3. Spesifikasi Fitur Terkunci (MVP Scope)

### A. Input & Pemutar Audio (Tanpa Simpan File ke Memori HP)
- **Sumber Input & 1-Tap Paste**: Fokus penuh pada link **YouTube** (`youtube.com/watch?v=...`, `youtu.be/...`) dan **YouTube Music** (`music.youtube.com/...`), dilengkapi tombol ikon **1-Tap Clipboard Paste** (otomatis menimpa link lama dan memutar lagu baru tanpa perlu membuka keyboard HP) serta fitur **Auto-Hide Bar Atas** setelah musik berjalan 4 detik (muncul/sembunyi kembali dengan 1 ketukan di kanvas).
- **Kontrol Waktu Ramah Jempol (`>= 44 x 44 px`)**: Seekbar presisi dilengkapi **Floating Time Tooltip** `32-35 px` di atas titik jempol saat digeser, 5 tombol utama lega (`Repeat 44 px`, `↺ 5s 44 px`, `Play/Pause Bulat Bercahaya 54 px`, `5s ↻ 44 px`, `Lirik 44 px` — ketukan beruntun pada tombol `5s` otomatis terakumulasi jadi `10s`, `15s`), serta gestur **Double-Tap Kiri/Kanan Kanvas** ala YouTube Mobile.
- **Playback Speed & Mode Viral**: Pengatur kecepatan `0.75x` hingga `1.4x` (`Slowed`, `Normal`, `1.2x`, `Nightcore`).
- **Mini Equalizer & Bass Boost**: Filter audio bawaan (`Web Audio API BiquadFilterNode`: `lowshelf 180 Hz` untuk Bass Boost dan `peaking 1400 Hz` untuk Vokal & Treble).
- **Lirik Berjalan Otomatis & Empty-State Anggun**: Mengambil lirik ber-timestamp (`LRC`) dari API gratis `LRCLIB` tanpa teks awalan berisik. Jika lagu instrumental/remix tidak memiliki lirik di `LRCLIB`, slot lirik otomatis terlipat bersih (`display: none`) tanpa pesan error dan tombol lirik meredup halus.
- **Koleksi Riwayat & Favorit Tanpa Login**: Tersimpan di `LocalStorage` browser HP lengkap dengan filter **`Semua | ★ Favorit`**, tombol bintang langsung per baris lagu, dan tombol **`Bersihkan Riwayat`** (menghapus riwayat biasa tanpa menghapus lagu favorit).

### B. Engine Pemisah Gerakan "Irama vs Khusus Vokal"
- **Mode Full / Irama (Beat & Bass)**: Tersedia instan sejak detik pertama lagu diputar menggunakan analisis frekuensi `Web Audio API` langsung di browser HP.
- **Mode Khusus Vokal (AI Stem Curve ~95% + Shimmer Micro-Feedback)**: Diproses secara *progressive* di belakang layar oleh container Hugging Face (`16 kHz Mono`). Selama ~5-8 detik pemindaian awal, tombol `Vokal` menampilkan **animasi pendar garis tepi (*border shimmer*)** tanpa teks teknis yang mengganggu layar, lalu terkunci solid begitu siap.
- **Slider Sensitivitas Visual**: Penggeser manual (`0.5x - 2.5x Gain`) untuk menyesuaikan tinggi lonjakan grafik pada lagu pelan maupun keras.

### C. Koleksi 7 Gaya Visualisasi (2D & 3D) + Interaksi Layar HP
| Kategori | Nama Gaya di UI | Karakteristik Visual (Wajib Sama Persis dengan `UI_DESIGN_REFERENCE.html`) |
| :--- | :--- | :--- |
| **2D** | **1. Neon Spectrum** | Kapsul spektrum gradasi simetris dengan garis laser horizontal dan pantulan kaca di bawah. |
| **2D** | **2. Radial Halo** | Cincin equalizer melingkar berputar halus dengan piringan emblem neon & gelombang kejut luar. |
| **2D** | **3. Aurora Waves** | Tiga lapis pita gelombang cahaya halus bercahaya lembut. |
| **3D** | **4. Plasma Orb** | Bola jaring energi 3D dengan titik-titik simpul cahaya yang berubah bentuk organik mengikuti vokal/bass. |
| **3D** | **5. Synth Horizon** | Matahari neon bercahaya di cakrawala dengan lembah pegunungan grid 3D bergerak maju. |
| **3D** | **6. Supernova** | Inti cahaya bintang terang dikelilingi spiral ratusan partikel galaksi 3D yang berputar & berdenyut. |
| **3D** | **7. Warp Tunnel** | Lorong oktagon neon 3D berputar dengan garis sinar *warp* memanjang ke kedalaman layar. |

- **Atmosfer Latar**: Partikel cahaya *ambient bokeh* melayang lembut di latar panggung gelap.
- **Auto-Color & Kustomisasi Warna Ganda**: Otomatis menyerasikan tema warna awal dengan sampul (*thumbnail*) lagu YouTube yang baru dimuat, dilengkapi 5 palet neon instan (`Cyber`, `Sunset`, `Aurora`, `Sakura`, `Gold`), tombol bulat ganti warna cepat 1-tap, serta **2 pemilih warna bebas (`Objek` & `Latar`)**.
- **Touch-Interactive 3D Camera**: Pada keempat mode 3D, pengguna HP dapat menyentuh & menggeser kanvas untuk memutar kamera `360°` serta mencubit dua jari (*pinch-to-zoom* / *wheel zoom*) dengan tombol *Reset Sudut 3D* yang hanya muncul saat posisi kamera digeser.
- **Tata Letak Smartphone & Ganti Gaya Cepat (`‹ ›`)**: **Aliran Flexbox 3-Zona Bebas Tumpang-Tindih** di atas **100% Fullscreen Canvas** (mendukung layar vertikal 9:16 maupun horizontal 16:9 via `@container`), dilengkapi tombol panah **`‹` dan `›`** di bar bawah untuk berpindah cepat antar 7 gaya visual tanpa harus membuka laci **Slide-Up Bottom Sheet**.

---

## 4. Daftar Mitigasi Bug Kritis (Standar Engineering & Mobile UX)

> [!TIP]
> Kedelapan pengaman di bawah ini wajib dipasang sejak baris kode pertama agar aplikasi bebas bug teknis maupun bug interaksi jari di iPhone dan Android:

1. **Anti-Bisu Safari iOS (`AudioContext Unlock`)**: Inisialisasi `AudioContext.resume()` dan pengaturan `navigator.audioSession.type = "playback"` dipicu tepat di dalam *event handler* sentuhan tombol Play pertama pengguna.
2. **Anti-Reset Saat Geser Menit (`HTTP 206 Partial Content`)**: Endpoint FastAPI di backend wajib meneruskan header `Range: bytes=start-end` ke URL stream audio agar *scrubbing* menit di HP tidak mental kembali ke `00:00`.
3. **Anti-Panas & Lag di HP (`Adaptive FPS Guard`)**: Pemantau frame rate otomatis menurunkan jumlah partikel 3D & efek *shadow/glow* secara halus jika FPS layar HP terdeteksi turun di bawah `35 FPS` selama 2 detik berturut-turut.
4. **Anti-Bentrok Keyboard Virtual HP (`Input Focus Guard`)**: Saat kolom input link aktif (`focus`), kartu player bawah dan slot lirik otomatis disembunyikan sementara agar tidak terdorong naik menabrak keyboard Android/iOS.
5. **Anti-Refresh & Anti-Swipe-Back Tidak Sengaja (`Gesture Guard`)**: Mengunci `overscroll-behavior: none` pada `html, body` serta memberi *edge dead-zone* `24 px` di sisi kiri-kanan kanvas agar gestur memutar kamera 3D tidak memicu *pull-to-refresh* atau tombol *Back* browser HP.
6. **Anti-Layar Mati Otomatis (`Screen Wake Lock API` + `visibilitychange`)**: Memanggil `navigator.wakeLock.request("screen")` selama musik berstatus `Playing` (serta menguncinya ulang otomatis saat event `visibilitychange` ketika pengguna kembali dari aplikasi lain), dan melepaskannya saat `Paused`.
7. **Lima Pengaman Interaksi Mikro Hasil Audit Final Designer**:
   - *Contrast Clamp Latar Kustom*: Membatasi kecerahan (*luminance* maksimal `16%`) pada warna latar kustom (`clampDarkStageHex`) agar lirik putih & pendar neon selalu terbaca tajam tanpa merusak warna gradasi kedua.
   - *Anti-Flicker Hapus Input*: Memakai `onPointerDown -> preventDefault()` pada tombol hapus `✕` kolom link agar fokus keyboard HP tidak pernah berkedip turun-naik.
   - *Global Scrub Release*: Menutup gelembung angka menit seekbar lewat listener global `window` (`pointerup`, `pointercancel`, `touchend`) agar tidak pernah nyangkut jika jari terpeleset keluar garis.
   - *Diskriminator `255 ms` Single-Tap vs Double-Tap Kanvas*: Ketukan tunggal membuka/menyembunyikan bar atas (*toggle*), sedangkan ketukan ganda kiri/kanan murni melompati `-5s / +5s` tanpa memunculkan bar atas yang sedang sembunyi.
   - *Fallback Halus Antrean Vokal*: Jika pengguna memilih `Vokal` saat pemindaian *border shimmer* awal masih berjalan, visualisasi tetap bergerak memakai sinyal irama sementara hingga kurva vokal siap sehingga kanvas tidak pernah membeku.
8. **Anti-Sleep & Anti-Bot Backend**: Menyimpan *YouTube Cookies* akun pribadi di *Hugging Face Space Secrets* (tidak pernah masuk ke kode GitHub) + plugin `yt-dlp` PO-Token.

---

## 5. Kontrak Paritas Visual 1:1 (`UI_DESIGN_REFERENCE.html`)

Saat membangun kode aplikasi produksi (`frontend/`), dilarang mengubah atau mengimprovisasi ulang tata letak yang sudah disetujui:
- **Tanpa Bingkai Mockup Luar**: Di aplikasi produksi sebenarnya, hilangkan toolbar simulator luar dan bezel bingkai HP `#phoneFrame`—jadikan kontainer dalam (`100dvw x 100dvh`, `overflow: clip`) sebagai layar penuh aplikasi web sesungguhnya di browser smartphone maupun desktop!
- **Larangan Teks Teknis/Sampah**: Dilarang menampilkan badge status teknis seperti `"AI Vokal 95% Aktif"`, teks debug penyanyi, teks di tengah bawah seekbar, atau kata `"Berikutnya:"` pada lirik. Pertahankan antarmuka super bersih persis seperti `UI_DESIGN_REFERENCE.html`.
- **Kesamaan Komponen & Estetika**: Struktur 3-Zona Flexbox (Top 1-Tap Paste Bar, Middle Open Stage + Pure Lyrics, Bottom Frosted Glass Dock `rounded-[28px] bg-slate-950/80 backdrop-blur-2xl` dengan pendaran `box-shadow` mengikuti `--viz-primary`), ukuran tombol (`54 px` Play bulat gradasi, `44 px` tombol pendamping), panah ganti gaya `‹ ›`, serta laci bawah 3-Tab (`Visual & Warna`, `Audio & EQ`, `Koleksi`) wajib direplikasi 1:1.

---

## 6. Struktur Repository GitHub & Tahapan Pembangunan

```text
Visualize Music/
├── PRD.md                      # Dokumen spesifikasi utama proyek ini
├── UI_DESIGN_REFERENCE.html    # Acuan emas UI/UX & visualisasi 1:1 (100% Design Sign-Off)
├── .github/workflows/
│   ├── deploy-pages.yml        # Auto-deploy Frontend ke GitHub Pages
│   └── sync-huggingface.yml    # Auto-sync folder backend/ ke Hugging Face Space
├── frontend/                   # Vite + React/TypeScript + TailwindCSS
│   ├── src/audio/              # Web Audio API Engine, EQ, Speed, & AI Vocal Curve Sync
│   ├── src/visualizers/        # Engine 7 Gaya 2D/3D + Ambient Bokeh + Touch 3D Camera + FPS Guard
│   ├── src/components/         # TopPasteBar, LyricsOverlay, PlayerDock, StudioBottomSheet
│   └── src/storage/            # LocalStorage History, Favorites, & Auto-Color Extractor
└── backend/                    # Docker Container untuk Hugging Face Spaces (Port 7860)
    ├── Dockerfile              # Python 3.11 + ffmpeg + yt-dlp + AI Vocal Separation Ringan CPU
    ├── requirements.txt        # fastapi, uvicorn, yt-dlp, numpy, librosa/onnxruntime
    ├── main.py                 # FastAPI: Metadata, Stream Proxy (HTTP 206), & Endpoint AI Vocal Curve
    └── vocal_extractor.py      # Ekstraktor kurva energi vokal 16 kHz Mono + Cache
```

### Roadmap Eksekusi Langsung (4 Fase)
- **Fase 1 — Frontend Mobile Shell & Audio Engine 1:1**: Inisialisasi Vite + React + TypeScript + Tailwind di `frontend/`, replikasi 1:1 seluruh komponen UI, gestur, `LocalStorage` Koleksi, Lirik `LRCLIB`, serta `Web Audio API` (`AnalyserNode`, Bass/Vocal EQ, Speed, Wake Lock).
- **Fase 2 — Engine 7 Visualisasi 2D & 3D + Auto-Color**: Porting presisi ke-7 visualisasi (3x 2D + 4x 3D interaktif sentuh & pinch-zoom) beserta partikel *ambient bokeh*, ekstraksi warna dominan *thumbnail* YouTube, dan *Adaptive FPS Guard*.
- **Fase 3 — Backend FastAPI Streamer & AI Vocal Curve**: Pembuatan `backend/` siap Docker Hugging Face Spaces (`HTTP 206 Byte-Range` YouTube audio streamer + ekstraktor kurva energi vokal murni `16 kHz Mono` + caching).
- **Fase 4 — GitHub Actions Auto-Deploy & Panduan Setup Rahasia**: Pembuatan workflow `.github/workflows/` untuk *auto-deploy* ke GitHub Pages & Hugging Face Spaces, beserta `README.md` ringkas cara mengisi *HF Token* & *YouTube Cookies* pribadi.
