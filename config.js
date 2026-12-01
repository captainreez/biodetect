// =====================================================================
//  BIODETECT Agrobot — PENGATURAN PROYEK
//  Bagian ini DIISI SEKALI oleh mentor (lihat PANDUAN-SETUP.md, langkah A6).
// =====================================================================

// Salin dari Firebase Console > Project settings > Your apps > SDK setup and configuration
export const firebaseConfig = {
  apiKey: "AIzaSyBOHSpEygYPZWdIHDWfppe-4tu-gYrrd1o",
  authDomain: "biodetect-5e026.firebaseapp.com",
  projectId: "biodetect-5e026",
  storageBucket: "biodetect-5e026.firebasestorage.app",
  messagingSenderId: "129561361129",
  appId: "1:129561361129:web:6b6affcdb1941fe9f14e78",
};

// Nama kelas HARUS sama persis dengan nama kelas di Teachable Machine
export const KELAS = ["sehat", "kutu_daun", "latar"];
export const KELAS_KUTU = "kutu_daun";
export const KELAS_LATAR = "latar";

// Kode tanaman. S = kontrol sehat, K = diberi kutu, LATAR = foto tanpa tanaman
export const KODE_TANAMAN = [
  "S01", "S02", "S03", "S04", "S05", "S06", "S07", "S08",
  "K01", "K02", "K03", "K04", "K05", "K06", "K07", "K08",
  "LATAR",
];

// Tanaman khusus ujian model: fotonya TIDAK ikut diunduh untuk latihan
export const TANAMAN_UJI = ["S07", "S08", "K07", "K08"];

// Nilai bawaan aturan semprot (bisa diubah di halaman Kalibrasi aplikasi HP)
export const ATURAN_BAWAAN = {
  ambangRendah: 0.60, // keyakinan kutu_daun >= ini -> semprot singkat
  ambangTinggi: 0.85, // keyakinan kutu_daun >= ini -> semprot penuh
  msSingkat: 600,     // lama semprot singkat (milidetik)
  msPenuh: 1200,      // lama semprot penuh (milidetik)
  debit: 8,           // ml per detik, diukur saat kalibrasi
};
