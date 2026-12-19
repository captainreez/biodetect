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
| `firmware/biodetect_robot/biodetect_robot.ino` | Program ESP32-S3 robot (v1.0) |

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

## C. Firmware ESP32-S3 — ±30 menit

Papan: **ESP32-S3 N16R8 DevKitC** (16 MB flash). Firmware: **v1.0** (10 Des 2026). Sudah **dikompilasi** dengan arduino-cli
(core esp32 **3.3.12**), logikanya lulus 56 uji di komputer, tetapi **belum diuji di robot asli**.

1. Pasang **Arduino IDE 2**. Di **Boards Manager**, pasang **esp32 by Espressif Systems versi 3.3.12** (versi 3.x; jangan 2.0.x).
   Pustaka Bluetooth (BLE) sudah ikut di dalamnya, tidak perlu memasang apa pun lagi.
2. Buka `firmware/biodetect_robot/biodetect_robot.ino`. **Pastikan ini berkas yang benar:** di bagian atas berkas tertulis `FIRMWARE ESP32-S3 N16R8   v1.0`.
   (Pernah terjadi: berkas lama untuk ESP32 DevKit V1 terbuka, papan boot loop terus. Berkas lama bertanda `_LAMA_` sudah dipindahkan.)
3. Menu **Tools**, atur persis seperti ini:

   | Pengaturan | Nilai |
   | --- | --- |
   | Board | **ESP32S3 Dev Module** |
   | PSRAM | **Disabled** (bukan OPI PSRAM; robot tidak memakai PSRAM) |
   | Flash Size | **16MB (128Mb)** |
   | Flash Mode | **QIO 80MHz** |
   | Partition Scheme | **16M Flash (3MB APP/9.9MB FATFS)** |
   | USB CDC On Boot | **Disabled** |
   | Upload Speed | 921600 (bila gagal, turunkan ke 460800) |
   | Core Debug Level | None |
   | Port | port **COM** dari kabel di colokan **UART/COM** (bukan colokan USB) |

   > Bila memperbarui core atau papan, periksa lagi tabel ini. Setelah pembaruan, pengaturan Tools bisa kembali ke bawaan (Flash 4MB, partisi Default).
4. Klik **Upload**. Bila macet di "Connecting…", tahan tombol **BOOT**, tekan sebentar **RST**, lepas BOOT saat upload mulai.
5. Buka **Serial Monitor** (115200, ujung baris **Newline**). Harus muncul `BIODETECT firmware v1.0 (ESP32-S3)` lalu `BIODETECT siap`.
   Robot berbunyi **satu bip pendek**. Ketik `bantuan` lalu Enter untuk daftar perintah.

**Pilih mode di baris atas berkas** (`#define MODE_MEJA`):
- `0` = **robot asli** (dipakai di robot).
- `1` = **uji meja**: Bluetooth asli, tetapi motor/pompa/buzzer hanya dicetak di Serial Monitor, sensor garis tiruan, tombol BOOT = darurat.
  Salinan siap pakai untuk uji meja ada di `uji-meja/2026-12-10/`. Jangan lupa mengembalikan ke `0` sebelum dipasang di robot.

### Mencocokkan pin sebelum menyolder
Peta pin (sudah dicek ada di papan lewat foto 9 Des 2026): ENA 4, IN1 5, IN2 6, ENB 7, IN3 15, IN4 16, sensor kiri 1, tengah 2, kanan 8,
baterai 9, pompa 10, tombol darurat 11, buzzer 12, LED 13. Cocokkan tulisan di papan dengan daftar ini satu per satu. Hindari GPIO 0, 3, 19, 20, 26-37, 45, 46.
**Wajib:** pasang resistor **10 kΩ dari pin pompa (GPIO 10) ke GND** supaya pompa tidak menyala sendiri saat robot baru dinyalakan atau di-reset.

### Menyetel robot (urutan ini, semua di blok SETELAN)
1. **`HITAM`**: tekan *Baca sensor garis* di aplikasi, geser robot di atas garis. Bila 1 dan 0 terbalik, ganti `HIGH` menjadi `LOW`.
2. **`KECEPATAN` dan `KECEPATAN_BELOK`** (angka awal 200 dan 70 adalah **tebakan**, belum diuji): taruh robot di lintasan **lurus**, baterai **penuh**.
   Turunkan `KECEPATAN` sedikit demi sedikit sampai robot tidak keluar garis. Ulangi dengan baterai **hampir habis** (±10 V). Pakai angka yang aman di keduanya.
   Bila robot terlalu pelan menikung, naikkan `KECEPATAN_BELOK`. `PWM_MAKS` (220) membatasi tenaga ke motor TT. `SOFT_START_MS` (300) = lama roda menaik pelan agar tidak menyentak.
3. **`FAKTOR_BATERAI`** (kalibrasi dengan multimeter): ukur tegangan baterai dengan multimeter, mis. 11,80 V. Di Serial Monitor ketik `kalibrasi 11.80`.
   Firmware menulis angka `FAKTOR_BATERAI` baru. Masukkan ke SETELAN, unggah ulang, lalu cek lagi dengan `bat?`. Selisih harus ≤ 0,2 V.
4. Tidak ada sensor tangki (float switch tidak dipakai). Kotak *Tangki* di aplikasi menulis **Cek manual**: siswa melihat garis takar di dinding tangki sebelum tiap uji.

### Bunyi dan lampu (yang didengar siswa)
| Kejadian | Bunyi |
| --- | --- |
| Robot baru menyala | 1 bip pendek |
| HP tersambung | 1 bip pendek |
| Tombol darurat ditekan | 1 bip panjang |
| TERSESAT (15 detik tanpa penanda) | 1 bip panjang |
| LED | menyala tetap = HP tersambung; berkedip pelan = menunggu HP |

Buzzer yang dipakai harus jenis **aktif** (berbunyi sendiri bila diberi tegangan). Buzzer pasif tidak berbunyi.

> Firmware ini **belum diuji pada perangkat keras sungguhan** (roda, pompa, sensor, baterai). Uji bertahap: roda diangkat dulu, lalu pompa dengan air, lalu lintasan.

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
5. Firebase, `config.js`, `firestore.rules`, dan protokol Bluetooth **tidak berubah**. Firmware diganti ke versi ESP32-S3 v1.0 (lihat bagian C).
