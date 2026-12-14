# KOPDES WORKPLAN

Aplikasi rencana kerja, pembagian tugas, bukti pekerjaan, dan penilaian kinerja pegawai koperasi desa.
Satu proyek Vercel + satu database Upstash = satu koperasi. Data antar koperasi tidak pernah bercampur.

## Isi proyek
| Folder / file | Fungsi |
|---|---|
| `public/index.html` | Aplikasi (tampilan). Library sudah disalin ke `public/vendor/`, tidak butuh CDN. |
| `api/*.js` | 4 fungsi server Vercel: login, data, berkas, info login. |
| `lib/` | Logika server dan penyimpanan (Upstash Redis lewat REST, tanpa library tambahan). |
| `vercel.json` | Pengaturan Vercel. Jangan diubah. |
| `dev.js`, `test/` | Menjalankan dan menguji di komputer (`npm run dev`, `npm test`). |

Tidak ada `npm install` dan tidak ada langkah build. Vercel hanya menyajikan `public/` dan menjalankan `api/`.

## Pasang untuk satu koperasi (sekitar 10 menit)

### 1. GitHub
Buat repository **private** di GitHub, lalu dari folder ini:
```
git init && git add . && git commit -m "KOPDES WORKPLAN"
git branch -M main
git remote add origin https://github.com/AKUN-ANDA/kopdes-workplan.git
git push -u origin main
```

### 2. Vercel
1. vercel.com > **Add New > Project** > pilih repository tadi > **Import**.
2. **Framework Preset: Other**. Kosongkan Build Command dan Output Directory (sudah diatur `vercel.json`). Klik **Deploy**. (Deploy pertama akan menampilkan pesan "Konfigurasi belum lengkap", itu normal.)

### 3. Database (Upstash Redis)
Di proyek Vercel: **Storage > Create Database > Upstash Redis** (pilih region terdekat dengan fungsi Vercel Anda), lalu **Connect to Project**. Vercel mengisi `KV_REST_API_URL` dan `KV_REST_API_TOKEN` otomatis.

### 4. Environment Variables
**Settings > Environment Variables**, tambahkan (lihat `.env.example`):

| Nama | Isi |
|---|---|
| `AUTH_SECRET` | Teks acak minimal 32 karakter, **unik per koperasi**. Buat: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `MANAGER_PIN` | PIN awal manajer, 4 sampai 6 angka |
| `MANAGER_NAME` | Nama manajer |
| `KOPERASI_NAME` | Nama koperasi |

Lalu **Deployments > ... > Redeploy** (variabel baru hanya berlaku setelah redeploy).

### 5. Serahkan ke pelanggan
Buka alamat proyek (atau pasang domain di **Settings > Domains**). Login dengan akun manajer: pilih nama manajer, masukkan `MANAGER_PIN`.
Minta manajer menggantinya di menu **Pegawai**. `MANAGER_PIN` hanya dipakai sekali saat data pertama dibuat; mengubahnya di Vercel sesudahnya tidak berpengaruh.

## Banyak pelanggan
Ulangi langkah 2 sampai 5 dari **repository yang sama** untuk tiap koperasi: proyek Vercel baru, database Upstash baru, `AUTH_SECRET` baru. Setiap `git push` ke `main` memperbarui semua pelanggan sekaligus.
(Hemat: beberapa koperasi boleh memakai satu database dengan `TENANT_ID` berbeda, tetapi database terpisah lebih aman.)

## Cadangan dan pemulihan
- Aplikasi menyimpan salinan harian otomatis selama 30 hari (kunci `kw:<tenant>:bak:<tanggal>` di Upstash Data Browser).
- Manajer juga bisa **Pengaturan > Unduh cadangan** (data + bukti) dan **Pulihkan cadangan**. Sarankan rutin mingguan.
- Setelah memulihkan cadangan, PIN pegawai yang lama tetap berlaku.

## Batas yang perlu diketahui
- Ukuran bukti per berkas maksimal 4 MB (foto besar dikecilkan otomatis oleh aplikasi).
- Data utama disimpan sebagai satu dokumen: cocok untuk puluhan pegawai dan ribuan tugas.
- Layar menyegarkan diri tiap 60 detik. Perkiraan 10 pengguna aktif 8 jam per hari sekitar 5.000 perintah database per hari. Periksa batas paket Upstash terbaru di upstash.com/pricing.
- Aturan siapa boleh melihat/mengubah tugas siapa dijalankan di aplikasi, belum diperiksa penuh di server. Server sudah memblokir non-manajer mengubah pegawai, unit, dan pengaturan.
- Vercel paket Hobby untuk penggunaan non-komersial. Karena aplikasi ini dijual, gunakan paket yang mengizinkan penggunaan komersial. Cek syarat terbaru di vercel.com/pricing dan vercel.com/legal/terms.

## Bila ada masalah
| Gejala | Penyebab / solusi |
|---|---|
| "Konfigurasi belum lengkap" | Ada Environment Variable yang belum diisi (pesan menyebut yang mana). Isi lalu Redeploy. |
| "MANAGER_PIN belum diatur" | Isi `MANAGER_PIN` (4 sampai 6 angka) lalu Redeploy. |
| Login selalu "PIN salah" | PIN awal dari `MANAGER_PIN` saat deploy pertama yang berhasil. 5 kali salah dikunci 1 menit. |
| "Terjadi kesalahan di server" | Cek **Vercel > Logs**; biasanya `KV_REST_API_*` belum terhubung ke proyek ini. |
| Ingin mengulang dari nol | Hapus semua kunci `kw:<tenant>:*` di Upstash Data Browser, lalu buka aplikasi lagi (akun manajer dibuat ulang dari variabel). |

## Uji di komputer
`npm run dev` lalu buka http://localhost:3000 (PIN 123456, data di memori, hilang saat dimatikan).
`npm test` menjalankan uji lengkap, perlu `redis-server` terpasang.
