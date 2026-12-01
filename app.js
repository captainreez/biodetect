// =====================================================================
//  BIODETECT Agrobot — APLIKASI HP (mata + otak robot)
//  Alur: Bluetooth ke ESP32, kamera, model Teachable Machine, keputusan semprot,
//  kirim data ke cloud. Siswa tidak perlu mengubah file ini.
// =====================================================================
import {
  db, siap, configTerisi, doc, collection, setDoc, updateDoc, deleteDoc, onSnapshot, increment,
} from "./fb.js";
import { KELAS, KELAS_KUTU, KELAS_LATAR, KODE_TANAMAN, TANAMAN_UJI, ATURAN_BAWAAN } from "./config.js";

const $ = (s) => document.querySelector(s);
const jeda = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- UUID Bluetooth (harus sama dengan firmware ESP32) ----------
const SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"; // HP -> ESP32
const TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"; // ESP32 -> HP

// ---------- Pengaturan yang tersimpan di HP ----------
let atur = { ...ATURAN_BAWAAN, modelUrl: "", izinkanJarakJauh: true };
try { atur = { ...atur, ...JSON.parse(localStorage.getItem("biodetect_atur") || "{}") }; } catch (e) { /* abaikan */ }
const simpanAtur = () => localStorage.setItem("biodetect_atur", JSON.stringify(atur));

// ---------- Pesan singkat di bawah layar ----------
let timerPesan = null;
function pesan(teks, warna = "") {
  const el = $("#pesan");
  el.textContent = teks; el.className = warna; el.style.display = "block";
  clearTimeout(timerPesan);
  timerPesan = setTimeout(() => (el.style.display = "none"), 4500);
}

// ---------- Tab ----------
const TAB_KAMERA = ["foto", "model", "misi"];
document.querySelectorAll("nav.tab button").forEach((b) =>
  b.addEventListener("click", () => bukaTab(b.dataset.tab)));
function bukaTab(nama) {
  document.querySelectorAll("nav.tab button").forEach((b) => b.classList.toggle("aktif", b.dataset.tab === nama));
  document.querySelectorAll("section.hal").forEach((s) => s.classList.toggle("aktif", s.id === "tab-" + nama));
  const pakaiKamera = TAB_KAMERA.includes(nama);
  $("#wadah-kamera").classList.toggle("sembunyi", !pakaiKamera);
  if (pakaiKamera) nyalakanKamera();
}

// =====================================================================
//  KAMERA
// =====================================================================
let streamKamera = null;
async function nyalakanKamera() {
  if (streamKamera) return true;
  try {
    streamKamera = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    const v = $("#kamera");
    v.srcObject = streamKamera;
    await v.play();
    return true;
  } catch (e) {
    pesan("Kamera tidak bisa dibuka: " + e.message, "merah");
    return false;
  }
}
// Potong bagian tengah gambar menjadi persegi (sama dengan kotak putus-putus di layar)
function potongKotak(ukuran) {
  const v = $("#kamera");
  const w = v.videoWidth, h = v.videoHeight;
  if (!w || !h) throw new Error("Kamera belum siap");
  const s = Math.min(w, h);
  const c = document.createElement("canvas");
  c.width = c.height = ukuran;
  c.getContext("2d").drawImage(v, (w - s) / 2, (h - s) / 2, s, s, 0, 0, ukuran, ukuran);
  return c;
}

// =====================================================================
//  MODEL (Teachable Machine)
// =====================================================================
let model = null;
const rapikanUrl = (u) => { u = (u || "").trim(); return !u ? "" : (u.endsWith("/") ? u : u + "/"); };

async function muatModel(url) {
  url = rapikanUrl(url);
  if (!url) throw new Error("Tautan model masih kosong");
  /* global tmImage */
  const m = await tmImage.load(url + "model.json", url + "metadata.json");
  const label = m.getClassLabels();
  model = m;
  tampilLampu();
  return { label, kurang: KELAS.filter((k) => !label.includes(k)) };
}
async function tebak(gambar) {
  const hasil = await model.predict(gambar);
  hasil.sort((a, b) => b.probability - a.probability);
  const semua = {};
  hasil.forEach((h) => (semua[h.className] = +h.probability.toFixed(4)));
  return { kelas: hasil[0].className, yakin: hasil[0].probability, semua };
}

$("#model-url").value = atur.modelUrl || "";
$("#btn-muat-model").addEventListener("click", async () => {
  const url = $("#model-url").value;
  $("#info-model").textContent = "Memuat model…";
  try {
    const { label, kurang } = await muatModel(url);
    atur.modelUrl = rapikanUrl(url); simpanAtur();
    $("#info-model").innerHTML = `✅ Model siap. Kelas: <b>${label.join(", ")}</b>` +
      (kurang.length ? `<br>⚠️ Kelas tidak ditemukan: <b>${kurang.join(", ")}</b>. Samakan nama kelas di Teachable Machine.` : "");
    pesan("Model berhasil dimuat", "hijau");
  } catch (e) {
    $("#info-model").textContent = "❌ Gagal memuat model: " + e.message;
    pesan("Gagal memuat model. Periksa tautan dan internet.", "merah");
  }
});
$("#btn-coba").addEventListener("click", async () => {
  if (!model) return pesan("Muat model dulu", "merah");
  try {
    const h = await tebak(potongKotak(224));
    $("#hasil-coba").innerHTML = Object.entries(h.semua)
      .map(([k, p]) => `<div>${k} — <b>${Math.round(p * 100)}%</b><div class="batang"><i style="width:${p * 100}%"></i></div></div>`)
      .join("");
  } catch (e) { pesan(e.message, "merah"); }
});
if (atur.modelUrl) {
  muatModel(atur.modelUrl)
    .then(({ label }) => ($("#info-model").innerHTML = `✅ Model siap. Kelas: <b>${label.join(", ")}</b>`))
    .catch(() => ($("#info-model").textContent = "Model tersimpan belum bisa dimuat (offline?). Coba ketuk Muat lagi."));
}

// =====================================================================
//  BLUETOOTH KE ESP32
// =====================================================================
let perangkat = null, karRx = null, btTersambung = false;
const pendengar = new Set();
const statusRobot = { tangki: null, darurat: null, mV: null };

async function sambungRobot() {
  if (!navigator.bluetooth) {
    pesan("Bluetooth web tidak tersedia. Pakai Google Chrome di Android.", "merah");
    return;
  }
  try {
    if (!perangkat) {
      perangkat = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: "BIODETECT" }, { services: [SERVICE] }],
        optionalServices: [SERVICE],
      });
      perangkat.addEventListener("gattserverdisconnected", saatTerputus);
    }
    $("#btn-sambung").textContent = "Menyambungkan…";
    const server = await perangkat.gatt.connect();
    const svc = await server.getPrimaryService(SERVICE);
    karRx = await svc.getCharacteristic(RX);
    const tx = await svc.getCharacteristic(TX);
    await tx.startNotifications();
    tx.addEventListener("characteristicvaluechanged", (ev) => {
      new TextDecoder().decode(ev.target.value)
        .split("\n").map((s) => s.trim()).filter(Boolean).forEach(terimaPesan);
    });
    btTersambung = true;
    pesan("Robot tersambung", "hijau");
    kirim("STATUS?").catch(() => {});
  } catch (e) {
    if (e.name !== "NotFoundError") pesan("Gagal menyambung: " + e.message, "merah");
  }
  tampilStatusRobot();
}
function saatTerputus() {
  btTersambung = false;
  tampilStatusRobot();
  pesan("Bluetooth robot terputus. Ketuk Sambungkan Robot.", "merah");
  if (misiBerjalan) hentikanMisi("Bluetooth terputus");
}

// Antrian kirim agar perintah tidak bertabrakan
let antrianTulis = Promise.resolve();
function kirim(perintah) {
  const tugas = antrianTulis.then(() => {
    if (!btTersambung || !karRx) throw new Error("Robot belum tersambung");
    return karRx.writeValueWithResponse(new TextEncoder().encode(perintah));
  });
  antrianTulis = tugas.catch(() => {});
  return tugas;
}

function terimaPesan(m) {
  if (m.startsWith("STATUS:")) {
    const [t, d, mv] = m.slice(7).split(",");
    statusRobot.tangki = t === "1" ? true : t === "0" ? false : null; // "-" = tanpa sensor
    statusRobot.darurat = d === "1";
    statusRobot.mV = Number(mv) || null;
    tampilStatusRobot();
  } else if (m.startsWith("SENSOR:")) {
    const s = m.slice(7);
    $("#info-sensor").textContent = `Sensor garis (kiri-tengah-kanan, 1 = hitam): ${s.split("").join(" - ")}`;
  } else if (m === "DARURAT") {
    statusRobot.darurat = true; tampilStatusRobot();
    pesan("Tombol darurat ditekan!", "merah");
    if (misiBerjalan) hentikanMisi("Tombol darurat ditekan");
  } else if (m === "TANGKI_KOSONG") {
    statusRobot.tangki = false; tampilStatusRobot();
    pesan("Tangki hampir kosong. Isi ulang cairan.", "kuning");
    if (misiBerjalan) hentikanMisi("Tangki kosong");
  } else if (m === "TERSESAT") {
    pesan("Robot tidak menemukan penanda tanaman.", "merah");
    if (misiBerjalan) hentikanMisi("Robot tidak menemukan penanda tanaman (cek garis)");
  }
  pendengar.forEach((f) => f(m));
}

// Tunggu pesan tertentu dari robot (misalnya TIBA)
function tungguPesan(cocok, batasMs) {
  return new Promise((ok, gagal) => {
    const f = (m) => { if (cocok(m)) { selesai(); ok(m); } };
    const t = setTimeout(() => { selesai(); gagal(new Error("Robot tidak menjawab (waktu habis)")); }, batasMs);
    const cek = setInterval(() => { if (mintaBerhenti) { selesai(); gagal(new Error(alasanBerhenti || "Dihentikan")); } }, 150);
    function selesai() { clearTimeout(t); clearInterval(cek); pendengar.delete(f); }
    pendengar.add(f);
  });
}

$("#btn-sambung").addEventListener("click", sambungRobot);
$("#btn-lupa").addEventListener("click", (e) => {
  e.preventDefault();
  if (perangkat?.gatt?.connected) perangkat.gatt.disconnect();
  perangkat = null; btTersambung = false; tampilStatusRobot();
  sambungRobot();
});
$("#btn-stop-robot").addEventListener("click", () => hentikanMisi("STOP ditekan"));

// =====================================================================
//  TAMPILAN STATUS
// =====================================================================
function setUbin(id, teks, kelas) {
  const el = $(id);
  el.querySelector("b").textContent = teks;
  el.className = kelas || "";
}
function tampilStatusRobot() {
  setUbin("#u-bt", btTersambung ? "Tersambung" : "Belum", btTersambung ? "ok" : "bahaya");
  const v = statusRobot.mV ? statusRobot.mV / 1000 : null;
  setUbin("#u-baterai", v ? v.toFixed(1) + " V" : "–", v == null ? "" : v < 9.6 ? "bahaya" : v < 10.5 ? "waspada" : "ok");
  setUbin("#u-tangki", statusRobot.tangki == null ? "Cek manual" : statusRobot.tangki ? "Terisi" : "KOSONG",
    statusRobot.tangki == null ? "" : statusRobot.tangki ? "ok" : "bahaya");
  setUbin("#u-darurat", statusRobot.darurat == null ? "–" : statusRobot.darurat ? "DITEKAN" : "Aman",
    statusRobot.darurat == null ? "" : statusRobot.darurat ? "bahaya" : "ok");
  $("#btn-sambung").textContent = btTersambung ? "✅ Robot tersambung" : "🔗 Sambungkan Robot";
  tampilLampu();
  laporStatus();
}
function tampilLampu() {
  $("#l-bt").className = "lampu " + (btTersambung ? "ok" : "mati");
  $("#l-model").className = "lampu " + (model ? "ok" : "mati");
  $("#l-net").className = "lampu " + (navigator.onLine ? "ok" : "waspada");
}
window.addEventListener("online", tampilLampu);
window.addEventListener("offline", tampilLampu);

// =====================================================================
//  LAPORAN KE CLOUD (status langsung untuk dashboard)
// =====================================================================
const laporan = { fase: "siap", misi_id: null, tanaman_ke: 0, jumlah: 0, pesan: "" };
let laporTerakhir = 0;
function laporStatus(tambahan = {}) {
  Object.assign(laporan, tambahan);
  if (!configTerisi) return;
  laporTerakhir = Date.now();
  siap.then(() =>
    setDoc(doc(db, "robot", "status"), {
      ...laporan,
      bt: btTersambung,
      tangki: statusRobot.tangki,
      darurat: statusRobot.darurat,
      baterai_mV: statusRobot.mV,
      model: !!model,
      terakhir_ms: Date.now(),
    }, { merge: true })
  ).catch((e) => console.warn("Lapor status gagal:", e));
}
// Detak jantung tiap 15 detik agar dashboard tahu HP masih hidup
setInterval(() => { if (Date.now() - laporTerakhir > 14000) laporStatus(); }, 5000);

// =====================================================================
//  KUMPUL FOTO
// =====================================================================
$("#kode").innerHTML = KODE_TANAMAN.map((k) => `<option>${k}</option>`).join("");
$("#kelas").innerHTML = KELAS.map((k) => `<option>${k}</option>`).join("");
function infoKode() {
  const k = $("#kode").value;
  if (k === "LATAR") $("#kelas").value = KELAS_LATAR;
  $("#info-uji").textContent = TANAMAN_UJI.includes(k)
    ? `ℹ️ ${k} adalah tanaman UJI: fotonya dipakai untuk menguji model, tidak untuk melatih.` : "";
}
$("#kode").addEventListener("change", infoKode);
infoKode();

const fotoSesi = [];
$("#btn-foto").addEventListener("click", async () => {
  if (!configTerisi) return pesan("Firebase belum diatur (config.js).", "merah");
  try {
    const kode = $("#kode").value, kelas = $("#kelas").value;
    const foto = potongKotak(448).toDataURL("image/jpeg", 0.85);
    const ref = doc(collection(db, "dataset"));
    const data = { kelas, kode, foto, waktu_ms: Date.now(), tanggal: new Date().toISOString().slice(0, 10) };
    await siap;
    setDoc(ref, data).catch((e) => pesan("Gagal menyimpan: " + e.message, "merah"));
    ubahHitung(kelas, kode, 1);
    fotoSesi.unshift({ id: ref.id, ...data });
    if (fotoSesi.length > 12) fotoSesi.pop();
    tampilFotoSesi();
    if (navigator.vibrate) navigator.vibrate(60);
  } catch (e) { pesan(e.message, "merah"); }
});
function ubahHitung(kelas, kode, n) {
  setDoc(doc(db, "dataset_hitung", "ringkas"),
    { [kelas]: increment(n), [`kode_${kode}_${kelas}`]: increment(n) }, { merge: true })
    .catch((e) => console.warn(e));
}
function tampilFotoSesi() {
  $("#foto-terakhir").innerHTML = fotoSesi.map((f) => `
    <div class="tkartu"><img src="${f.foto}" alt="">
      <div class="isi">${f.kode} · <span class="label ${f.kelas === KELAS_KUTU ? "kutu" : f.kelas === KELAS_LATAR ? "latar" : "sehat"}">${f.kelas}</span><br>
      <button class="btn abu" data-hapus="${f.id}" style="padding:6px 10px;font-size:13px;margin-top:4px">Hapus</button></div></div>`).join("");
}
$("#foto-terakhir").addEventListener("click", (e) => {
  const id = e.target.dataset?.hapus;
  if (!id) return;
  const i = fotoSesi.findIndex((f) => f.id === id);
  if (i < 0) return;
  const f = fotoSesi[i];
  deleteDoc(doc(db, "dataset", id)).catch((er) => console.warn(er));
  ubahHitung(f.kelas, f.kode, -1);
  fotoSesi.splice(i, 1);
  tampilFotoSesi();
});
if (configTerisi) {
  onSnapshot(doc(db, "dataset_hitung", "ringkas"), (s) => {
    const d = s.data() || {};
    $("#hitung-kelas").innerHTML = KELAS.map((k) => `<div>${k}<b>${d[k] || 0}</b></div>`).join("");
  }, (e) => console.warn(e));
} else {
  $("#peringatan-config").classList.remove("sembunyi");
}

// =====================================================================
//  KALIBRASI
// =====================================================================
function isiFormAtur() {
  $("#a-rendah").value = Math.round(atur.ambangRendah * 100);
  $("#a-tinggi").value = Math.round(atur.ambangTinggi * 100);
  $("#a-singkat").value = atur.msSingkat;
  $("#a-penuh").value = atur.msPenuh;
  $("#a-debit").value = atur.debit;
  $("#a-jauh").checked = !!atur.izinkanJarakJauh;
}
isiFormAtur();
$("#btn-simpan-atur").addEventListener("click", () => {
  const r = Number($("#a-rendah").value) / 100, t = Number($("#a-tinggi").value) / 100;
  if (!(r > 0 && t >= r && t <= 1)) return pesan("Ambang tidak masuk akal: singkat harus ≤ penuh, 1–100%.", "merah");
  atur.ambangRendah = r; atur.ambangTinggi = t;
  atur.msSingkat = Math.max(0, Number($("#a-singkat").value) || 0);
  atur.msPenuh = Math.max(0, Number($("#a-penuh").value) || 0);
  atur.debit = Math.max(0, Number($("#a-debit").value) || 0);
  atur.izinkanJarakJauh = $("#a-jauh").checked;
  simpanAtur();
  pesan("Pengaturan disimpan", "hijau");
});
$("#btn-tes-motor").addEventListener("click", () => kirim("TES_MOTOR").catch((e) => pesan(e.message, "merah")));
$("#btn-tes-pompa").addEventListener("click", () => kirim("SEMPROT:1000").catch((e) => pesan(e.message, "merah")));
$("#btn-debit").addEventListener("click", () => kirim("SEMPROT:10000").catch((e) => pesan(e.message, "merah")));
$("#btn-baca-sensor").addEventListener("click", () => kirim("SENSOR?").catch((e) => pesan(e.message, "merah")));

// =====================================================================
//  MISI
// =====================================================================
let misiBerjalan = false, mintaBerhenti = false, alasanBerhenti = "";
let kunciLayar = null;

function putuskan(h, mode) {
  if (mode === "merata") return { keputusan: "merata", ms: atur.msPenuh };
  if (h.kelas === KELAS_KUTU) {
    if (h.yakin >= atur.ambangTinggi) return { keputusan: "penuh", ms: atur.msPenuh };
    if (h.yakin >= atur.ambangRendah) return { keputusan: "singkat", ms: atur.msSingkat };
  }
  if (h.kelas === KELAS_LATAR) return { keputusan: "bukan_tanaman", ms: 0 };
  return { keputusan: "tidak", ms: 0 };
}
function bacaTerserang(teks) {
  teks = (teks || "").trim();
  if (teks === "") return null;          // tidak dinilai
  if (teks === "0") return [];           // semua sehat
  return teks.split(/[\s,;]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0);
}
function cekBerhenti() { if (mintaBerhenti) throw new Error(alasanBerhenti || "Dihentikan"); }

async function jalankanMisi({ mode = "adaptif", jumlah = 10, terserang = null } = {}) {
  if (misiBerjalan) return pesan("Misi sedang berjalan", "kuning");
  if (!btTersambung) return pesan("Sambungkan robot dulu (halaman Robot)", "merah");
  if (mode === "adaptif" && !model) return pesan("Muat model dulu (halaman Model)", "merah");
  jumlah = Math.max(1, Math.min(30, Math.round(Number(jumlah) || 1)));
  bukaTab("misi");
  if (!(await nyalakanKamera())) return;

  misiBerjalan = true; mintaBerhenti = false; alasanBerhenti = "";
  $("#btn-mulai").disabled = true;
  try { kunciLayar = await navigator.wakeLock?.request("screen"); } catch (e) { /* abaikan */ }

  const misiRef = configTerisi ? doc(collection(db, "misi")) : null;
  const info = {
    mulai_ms: Date.now(), selesai_ms: null, mode, jumlah, terserang, status: "berjalan",
    ambang_rendah: atur.ambangRendah, ambang_tinggi: atur.ambangTinggi,
    ms_singkat: atur.msSingkat, ms_penuh: atur.msPenuh, debit_ml_s: atur.debit,
    model_url: atur.modelUrl || "",
  };
  if (misiRef) siap.then(() => setDoc(misiRef, info)).catch((e) => console.warn(e));
  $("#kartu-misi").innerHTML = "";

  let totalMl = 0, status = "selesai";
  try {
    for (let no = 1; no <= jumlah; no++) {
      cekBerhenti();
      tulisStatus(`Menuju tanaman ${no} dari ${jumlah}…`);
      laporStatus({ fase: "berjalan", misi_id: misiRef?.id || null, tanaman_ke: no, jumlah, pesan: `Menuju tanaman ${no}` });
      await kirim("MAJU");
      await tungguPesan((m) => m === "TIBA", 20000);

      cekBerhenti();
      tulisStatus(`Memotret tanaman ${no}…`);
      laporStatus({ fase: "memotret", pesan: `Memotret tanaman ${no}` });
      await jeda(800); // tunggu robot dan kamera stabil
      const foto = potongKotak(320).toDataURL("image/jpeg", 0.7);
      let h = { kelas: "-", yakin: 0, semua: {} };
      if (model) h = await tebak(potongKotak(224));
      const kep = putuskan(h, mode);

      cekBerhenti();
      if (kep.ms > 0) {
        tulisStatus(`Menyemprot tanaman ${no} (${kep.ms} ms)…`);
        laporStatus({ fase: "menyemprot", pesan: `Menyemprot tanaman ${no}` });
        await kirim("SEMPROT:" + kep.ms);
        await tungguPesan((m) => m === "SELESAI_SEMPROT", kep.ms + 5000);
      }
      const ml = +(kep.ms / 1000 * atur.debit).toFixed(1);
      totalMl += ml;
      const data = {
        no, kelas: h.kelas, yakin: +h.yakin.toFixed(4), skor: h.semua,
        keputusan: kep.keputusan, durasi_ms: kep.ms, ml, foto,
        benar_terserang: terserang ? terserang.includes(no) : null, waktu_ms: Date.now(),
      };
      if (misiRef) setDoc(doc(db, "misi", misiRef.id, "tanaman", String(no).padStart(2, "0")), data).catch((e) => console.warn(e));
      tambahKartu(data);
    }
    tulisStatus(`✅ Misi selesai. Total cairan ±${totalMl.toFixed(1)} ml.`);
    pesan("Misi selesai", "hijau");
  } catch (e) {
    status = mintaBerhenti ? "dihentikan" : "gagal";
    tulisStatus(`⛔ Misi berhenti: ${alasanBerhenti || e.message}`);
    pesan("Misi berhenti: " + (alasanBerhenti || e.message), "merah");
    kirim("STOP").catch(() => {});
  }
  if (misiRef) {
    updateDoc(misiRef, { selesai_ms: Date.now(), status, total_ml: +totalMl.toFixed(1), catatan: alasanBerhenti || "" })
      .catch((e) => console.warn(e));
  }
  laporStatus({ fase: "siap", pesan: status === "selesai" ? "Misi selesai" : "Misi berhenti: " + (alasanBerhenti || "") });
  misiBerjalan = false;
  $("#btn-mulai").disabled = false;
  try { await kunciLayar?.release(); } catch (e) { /* abaikan */ }
}
function hentikanMisi(alasan) {
  alasanBerhenti = alasan;
  if (misiBerjalan) mintaBerhenti = true;
  kirim("STOP").catch(() => {});
}
function tulisStatus(t) { $("#status-misi").textContent = t; }
function tambahKartu(d) {
  const kelasLabel = d.kelas === KELAS_KUTU ? "kutu" : d.kelas === KELAS_LATAR ? "latar" : "sehat";
  const ket = { penuh: "💧 Semprot penuh", singkat: "💧 Semprot singkat", merata: "💧 Semprot (merata)",
    tidak: "— Tidak disemprot", bukan_tanaman: "— Bukan tanaman" }[d.keputusan] || d.keputusan;
  const div = document.createElement("div");
  div.className = "tkartu " + (d.durasi_ms > 0 ? "semprot" : "tidak");
  div.innerHTML = `<img src="${d.foto}" alt=""><div class="isi"><b>Tanaman ${d.no}</b><br>
    <span class="label ${kelasLabel}">${d.kelas}</span> ${Math.round(d.yakin * 100)}%<br>${ket}<br>
    <span class="kecil">${d.ml} ml</span></div>`;
  $("#kartu-misi").appendChild(div);
}

$("#btn-mulai").addEventListener("click", () =>
  jalankanMisi({ mode: $("#m-mode").value, jumlah: $("#m-jumlah").value, terserang: bacaTerserang($("#m-terserang").value) }));
$("#btn-stop").addEventListener("click", () => hentikanMisi("STOP ditekan"));

// ---------- Perintah jarak jauh dari dashboard ----------
if (configTerisi) {
  let pertama = true, idTerakhir = null;
  siap.then(() => onSnapshot(doc(db, "robot", "perintah"), (s) => {
    const p = s.data();
    if (pertama) { pertama = false; idTerakhir = p?.id ?? null; return; } // abaikan perintah lama
    if (!p || p.id === idTerakhir) return;
    idTerakhir = p.id;
    if (!atur.izinkanJarakJauh) return pesan("Perintah dashboard diabaikan (dimatikan di Kalibrasi)", "kuning");
    if (p.cmd === "stop") hentikanMisi("Dihentikan dari dashboard");
    else if (p.cmd === "mulai") {
      pesan("Perintah MULAI dari dashboard", "hijau");
      jalankanMisi({ mode: p.mode || "adaptif", jumlah: p.jumlah || 10, terserang: p.terserang ?? null });
    }
  }, (e) => console.warn(e)));
}

tampilStatusRobot();
