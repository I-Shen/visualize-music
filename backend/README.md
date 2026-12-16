---
title: Visualize Music Backend
emoji: 🎵
colorFrom: cyan
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
---

# Visualize Music — Backend API (FastAPI + Docker)

Backend layanan streaming audio YouTube (`HTTP 206 Partial Content`) dan ekstraksi kurva energi vokal (`16 kHz Mono`) untuk aplikasi **Visualize Music 2D/3D Mobile-First**.

## Secrets Opsional (Hugging Face Space Settings -> Variables & Secrets)
- `YOUTUBE_COOKIES`: Isi teks format Netscape `cookies.txt` dari akun YouTube pribadi agar bebas rate-limit & anti-bot.
