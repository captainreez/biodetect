# BIODETECT Agrobot — Panduan Setup (untuk Mentor)

Panduan ini dikerjakan **sekali saja** oleh mentor, ±60–90 menit. Setelah selesai, siswa cukup memakai
**aplikasi HP** dan **dashboard web** tanpa menyentuh kode.

## Isi paket

| File / folder | Fungsi |
| --- | --- |
| `index.html`, `app.js` | Aplikasi HP: sambung robot, kumpul foto, model, kalibrasi, misi |
| `dashboard.html`, `dashboard.js` | Dashboard web: pantau langsung, hasil, dataset, evaluasi, demo |
| `config.js` | **Satu-satunya file yang diisi mentor** (kode Firebase) |
| `guide.js` | Tab **Guide** (panduan interaktif + Mission runbook) di HP dan dashboard |
| `tokens.css`, `komponen.css`, `ikon.svg`, folder `fonts\`, folder `aset\` | Tampilan v2: warna, komponen, ikon, font, logo BIODETECT x YPSA (jangan dipisah dari folder) |
| `fb.js`, `sw.js`, `manifest.json`, `icon.svg` | Pendukung, tidak perlu diubah (`style.css` lama sudah tidak dipakai) |
| `firestore.rules` | Aturan keamanan database (ditempel di Firebase) |
| `firmware/biodetect_robot/biodetect_robot.ino` | Program ESP32 robot |

---

## A. Firebase (cloud) — ±20 menit

> Akun mahasiswa/Google Workspace kadang diblokir admin untuk Firebase. Bila muncul pesan "tidak diizinkan",
> pakai Gmail pribadi.

1. Buka **console.firebase.google.com**, lalu klik **Create a project**. Beri nama `biodetect`. Google Analytics boleh dimatikan.
2. Menu **Build → Firestore Database → Create database**. Pilih lokasi **asia-southeast2 (Jakarta)** dan mode **production**.
3. Di tab **Rules**, hapus isinya, tempel isi file `firestore.rules`, lalu klik **Publish**.
4. Menu **Build → Authentication → Get started → Sign-in method**. Aktifkan **Anonymous**.
5. Klik ikon ⚙️ **Project settings**, lalu di bagian **Your apps** klik ikon **`</>`** (Web). Beri nama `biodetect-web`. Hosting **tidak perlu** dicentang.
6. Salin isi `firebaseConfig` yang muncul ke file **`config.js`**, menggantikan semua tulisan `ISI_...`.

Paket gratis (Spark) sudah cukup: foto disimpan dalam ukuran kecil di database, jadi tidak memakai Cloud Storage.

## B. GitHub Pages (tempat aplikasi web) — ±15 menit, bersama tim

1. Tim membuat akun di **github.com** (misalnya `biodetect-team4`).
2. Klik **New repository**, beri nama `biodetect`, pilih **Public**, lalu **Create**.
3. Klik **Add file → Upload files**. Seret **semua file** paket ini (termasuk `config.js` yang sudah diisi), lalu **Commit changes**.
4. Buka **Settings → Pages**. Pada *Source* pilih **Deploy from a branch**, branch **main**, folder **/ (root)**, lalu **Save**.
5. Tunggu 1–2 menit. Alamatnya menjadi:
   - Aplikasi HP: `https://NAMA-AKUN.github.io/biodetect/`
   - Dashboard: `https://NAMA-AKUN.github.io/biodetect/dashboard.html`

Catatan keamanan: kode `config.js` memang akan terlihat publik, dan itu normal untuk aplikasi web Firebase.
Database dilindungi oleh aturan `firestore.rules`. Untuk proyek sekolah ini sudah cukup. Jangan menyimpan data pribadi di aplikasi.

## C. Firmware ESP32 — ±20 menit

1. Pasang **Arduino IDE 2**. Di **Boards Manager**, pasang **esp32 by Espressif Systems** (versi 2.0.11 ke atas).
2. Buka `firmware/biodetect_robot/biodetect_robot.ino`.
3. Pilih board **ESP32 Dev Module** dan port COM yang muncul saat ESP32 dicolok, lalu klik **Upload**.
   Bila upload macet di "Connecting…", tahan tombol **BOOT** di ESP32 sampai upload mulai.
4. Buka **Serial Monitor (115200)**. Harus muncul tulisan `BIODETECT siap`.
5. Bila nanti saat diuji robot berjalan aneh, ubah bagian **SETELAN** di atas kode:
   - `HITAM`: bila sensor terbaca terbalik (lihat tombol *Baca sensor garis* di aplikasi), ganti `HIGH` menjadi `LOW`.
   - Tidak ada sensor tangki (float switch tidak dipakai). Kotak *Tangki* di aplikasi menulis **Cek manual**: siswa melihat garis takar di dinding tangki sebelum tiap uji.
   - `KECEPATAN`: turunkan bila robot terlalu cepat atau keluar dari garis.

> Firmware ini belum diuji pada perangkat keras sungguhan. Kompilasi pertama dan uji motor dilakukan bersama tim.

## D. HP Redmi 12 — ±10 menit

1. Perbarui **Google Chrome** di Play Store.
2. Nyalakan **Bluetooth** dan **Lokasi**.
3. Buka alamat aplikasi HP di Chrome. Izinkan **Kamera**. Saat pertama menyambung robot, izinkan **Perangkat di sekitar**.
4. Ketuk menu ⋮ → **Tambahkan ke layar utama**. Ikon **BIODETECT** muncul di layar utama.
5. Agar tidak dimatikan sistem saat misi: **Setelan → Aplikasi → Chrome → Penghemat baterai → Tanpa batasan**.

## E. Uji pertama bersama tim (checklist)

- [ ] Di HP, halaman **Robot**: Sambungkan Robot → status Bluetooth "Tersambung", baterai terbaca
- [ ] Halaman **Kalibrasi**: Tes motor (roda maju sebentar), Semprot 1 detik, Baca sensor garis (kiri-tengah-kanan berubah saat digeser di garis)
- [ ] Ukur debit pompa (Semprot 10 detik ke gelas ukur), isi kolom debit, **Simpan**
- [ ] Halaman **Kumpul Foto**: ambil 1 foto. Di dashboard → **Dataset**, jumlahnya bertambah.
- [ ] Buka dashboard di laptop: status **HP robot = Online**
- [ ] Coba misi 2 tanaman mode **merata** (tanpa model): robot berhenti di tiap penanda dan menyemprot
- [ ] Coba tombol **Stop** di dashboard dan tombol darurat fisik

## F. Bila ada masalah

| Gejala | Penyebab umum | Solusi |
| --- | --- | --- |
| "Bluetooth web tidak tersedia" | Bukan Chrome, atau Chrome lama | Buka di Google Chrome versi terbaru |
| Robot tidak muncul di daftar Bluetooth | Robot mati, atau izin lokasi/perangkat sekitar ditolak | Nyalakan robot; izinkan lokasi dan "Perangkat di sekitar" untuk Chrome |
| Kamera hitam | Izin kamera ditolak | Ketuk ikon gembok di alamat → Izin → Kamera: Izinkan |
| Dashboard: HP robot "Offline" | HP tidak ada internet atau aplikasi tertutup | Nyalakan data seluler; buka aplikasi BIODETECT |
| "Firebase belum diatur" | `config.js` belum diisi | Ulangi langkah A6, lalu upload ulang `config.js` ke GitHub |
| Model gagal dimuat | Tautan salah atau belum pernah dimuat saat online | Tempel ulang tautan dari Teachable Machine saat ada internet |
| Robot berhenti dengan pesan "tidak menemukan penanda" | Garis putus, lantai mengilap, atau sensor terlalu tinggi | Perbaiki isolasi; jarak sensor ke lantai ±5–10 mm |
| Aplikasi tidak berubah setelah file di GitHub diperbarui | Masih memakai simpanan lama | Tutup aplikasi, buka lagi saat online (bisa perlu 2×) |


## G. Memperbarui ke tampilan v2 (Desember 2026)

1. Unggah **semua berkas dan folder** (termasuk `fonts/`, `aset/`, `guide.js`, `tokens.css`, `komponen.css`, `ikon.svg`) ke repository GitHub. Folder `fonts/` dan `aset/` wajib ikut, kalau tidak huruf dan logo tidak tampil.
2. Hapus `style.css` lama dari repository (sudah tidak dipakai).
3. Tunggu 1-2 menit, lalu buka alamat aplikasi di Chrome HP. Cache aplikasi sudah dinaikkan ke `biodetect-v3`; bila tampilan masih lama, tutup Chrome sepenuhnya dan buka lagi, atau hapus data situs.
4. Cek: logo BIODETECT x YPSA tampil, tab Guide terbuka, ikon di layar utama berganti.
5. Firebase, `config.js`, `firestore.rules`, protokol Bluetooth, dan firmware **tidak berubah**.
