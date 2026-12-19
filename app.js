// =====================================================================
//  BIODETECT Agrobot — PHONE APP (the robot's eyes + brain)
//  Flow: Bluetooth to ESP32, camera, Teachable Machine model, spray decision,
//  send data to the cloud. Students do not need to edit this file.
//  UI text is English. Internal class ids (sehat, kutu_daun, latar), Bluetooth commands
//  and Firestore field names stay as they are; only what is shown on screen is translated.
// =====================================================================
import {
  db, siap, configTerisi, doc, collection, setDoc, updateDoc, deleteDoc, onSnapshot, increment,
} from "./fb.js";
import { KELAS, KELAS_KUTU, KELAS_LATAR, KODE_TANAMAN, TANAMAN_UJI, ATURAN_BAWAAN } from "./config.js";
import { muatPanduan } from "./guide.js";
import { iniDrive } from "./drive.js";

const $ = (s) => document.querySelector(s);
// Names shown on screen (internal ids stay the same, so the model and Firestore do not change)
const NAMA_KELAS = { sehat: "healthy", kutu_daun: "aphids", latar: "background" };
const nama = (k) => NAMA_KELAS[k] || k;
const TARGET_FOTO = { sehat: 150, kutu_daun: 150, latar: 80 };
const jeda = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- UUID Bluetooth (harus sama dengan firmware ESP32) ----------
const SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"; // HP -> ESP32
const TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"; // ESP32 -> HP

// ---------- Pengaturan yang tersimpan di HP ----------
let atur = { ...ATURAN_BAWAAN, modelUrl: "", izinkanJarakJauh: true };
try { atur = { ...atur, ...JSON.parse(localStorage.getItem("biodetect_atur") || "{}") }; } catch (e) { /* ignore */ }
const simpanAtur = () => localStorage.setItem("biodetect_atur", JSON.stringify(atur));

// ---------- Short message (toast) ----------
let timerPesan = null;
function pesan(teks, warna = "") {
  const el = $("#pesan");
  el.textContent = teks; el.className = warna; el.style.display = "block";
  clearTimeout(timerPesan);
  timerPesan = setTimeout(() => (el.style.display = "none"), 4500);
}

// ---------- Tab ----------
const TAB_KAMERA = ["foto", "model", "misi"];   // v6: no camera on the Drive tab (the phone that drives is not the robot's camera phone)
let drive = null; // manual driving (drive.js), set up below
document.querySelectorAll("nav.tab button").forEach((b) =>
  b.addEventListener("click", () => bukaTab(b.dataset.tab)));
let tabAktif = "robot";
function bukaTab(nama) {
  tabAktif = nama;
  document.body.dataset.tab = nama;
  if (nama !== "drive") drive?.hentikan();
  document.querySelectorAll("nav.tab button").forEach((b) => {
    const aktif = b.dataset.tab === nama;
    b.classList.toggle("aktif", aktif);
    if (aktif) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  document.querySelectorAll("section.hal").forEach((s) => s.classList.toggle("aktif", s.id === "tab-" + nama));
  const pakaiKamera = TAB_KAMERA.includes(nama);
  tampilPeringatanDepan(nama);
  $("#wadah-kamera").classList.toggle("sembunyi", !pakaiKamera);
  if (pakaiKamera) nyalakanKamera();
  drive?.perbarui();
}
// Guide: opened from the card on the Robot tab (no slot in the bottom menu)
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab-ke]");
  if (b) {
    bukaTab(b.dataset.tabKe); window.scrollTo(0, 0);
    if (b.dataset.runbook) setTimeout(() => document.getElementById("panduan-isi").__keRunbook?.(), 60);
  }
});
muatPanduan(document.getElementById("panduan-isi"), { konteks: "hp", buka: (t) => { bukaTab(t); window.scrollTo(0, 0); } });

// =====================================================================
//  KAMERA
// =====================================================================
let streamKamera = null;
// Which camera: "environment" = back camera (default, same as on the robot), "user" = front camera.
// The choice is remembered on this phone only (not sent to the cloud).
let arahKamera = "environment";
try { if (localStorage.getItem("biodetect_kamera") === "user") arahKamera = "user"; } catch (e) { /* ignore */ }
async function nyalakanKamera() {
  if (streamKamera) return true;
  try {
    streamKamera = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: arahKamera }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    const v = $("#kamera");
    v.srcObject = streamKamera;
    await v.play();
    return true;
  } catch (e) {
    pesan("Cannot open the camera: " + e.message, "merah");
    return false;
  }
}
function tampilPeringatanDepan(tab = tabAktif) {
  $("#peringatan-depan").classList.toggle("sembunyi", !(tab === "foto" && arahKamera === "user"));
}
async function gantiKamera() {
  if (misiBerjalan) return pesan("Stop the mission before switching the camera.", "kuning");
  const lama = arahKamera;
  arahKamera = arahKamera === "environment" ? "user" : "environment";
  try { localStorage.setItem("biodetect_kamera", arahKamera); } catch (e) { /* ignore */ }
  streamKamera?.getTracks().forEach((t) => t.stop());
  streamKamera = null;
  if (!(await nyalakanKamera())) {
    // new camera not available (e.g. phone has one camera): go back to the old one
    arahKamera = lama;
    try { localStorage.setItem("biodetect_kamera", arahKamera); } catch (e) { /* ignore */ }
    await nyalakanKamera();
  }
  tampilPeringatanDepan();
}
$("#btn-ganti-kamera").addEventListener("click", gantiKamera);
// Crop the middle of the image to a square (same as the corner frame on screen)
function potongKotak(ukuran) {
  const v = $("#kamera");
  const w = v.videoWidth, h = v.videoHeight;
  if (!w || !h) throw new Error("Camera is not ready yet");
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
  if (!url) throw new Error("The model link is empty");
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
  $("#info-model").textContent = "Loading model…";
  try {
    const { label, kurang } = await muatModel(url);
    atur.modelUrl = rapikanUrl(url); simpanAtur();
    $("#info-model").innerHTML = `Model ready. Classes: <b>${label.map(nama).join(", ")}</b>` +
      (kurang.length ? `<br><b>Warning:</b> classes not found: <b>${kurang.map(nama).join(", ")}</b>. Make the class names in Teachable Machine match exactly (${KELAS.join(", ")}).` : "");
    pesan("Model loaded", "hijau");
  } catch (e) {
    $("#info-model").textContent = "Could not load the model: " + e.message;
    pesan("Could not load the model. Check the link and the internet.", "merah");
  }
});
$("#btn-coba").addEventListener("click", async () => {
  if (!model) return pesan("Load the model first", "merah");
  try {
    const h = await tebak(potongKotak(224));
    $("#hasil-coba").innerHTML = Object.entries(h.semua)
      .map(([k, p]) => `<div>${nama(k)} — <b>${Math.round(p * 100)}%</b><div class="batang"><i style="width:${p * 100}%"></i></div></div>`)
      .join("");
  } catch (e) { pesan(e.message, "merah"); }
});
if (atur.modelUrl) {
  muatModel(atur.modelUrl)
    .then(({ label }) => ($("#info-model").innerHTML = `Model ready. Classes: <b>${label.map(nama).join(", ")}</b>`))
    .catch(() => ($("#info-model").textContent = "The saved model could not be loaded (offline?). Try tapping Load again."));
}

// =====================================================================
//  BLUETOOTH KE ESP32
// =====================================================================
let perangkat = null, karRx = null, btTersambung = false;
const pendengar = new Set();
const statusRobot = { tangki: null, darurat: null, mV: null };

async function sambungRobot() {
  if (!navigator.bluetooth) {
    pesan("Web Bluetooth is not available. Use Google Chrome on Android.", "merah");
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
    $("#btn-sambung").textContent = "Connecting…";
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
    pesan("Robot connected", "hijau");
    kirim("STATUS?").catch(() => {});
  } catch (e) {
    if (e.name !== "NotFoundError") pesan("Could not connect: " + e.message, "merah");
  }
  tampilStatusRobot();
}
function saatTerputus() {
  btTersambung = false;
  drive?.hentikan();
  tampilStatusRobot();
  pesan("Robot Bluetooth disconnected. Tap Connect Robot.", "merah");
  if (misiBerjalan) hentikanMisi("Bluetooth disconnected");
}

// Send queue so commands do not collide
let antrianTulis = Promise.resolve();
function kirim(perintah) {
  const tugas = antrianTulis.then(() => {
    if (!btTersambung || !karRx) throw new Error("The robot is not connected yet");
    return karRx.writeValueWithResponse(new TextEncoder().encode(perintah));
  });
  antrianTulis = tugas.catch(() => {});
  return tugas;
}

// Fast path for manual driving: "latest command wins" (old DRIVE/POMPA commands are dropped, never queued up),
// written without waiting for an answer so the robot feels responsive. STOP still goes through kirim().
const tertunda = {};
let driveSibuk = false;
function kirimDrive(perintah) {
  tertunda[perintah.split(":")[0]] = perintah;
  if (driveSibuk) return;
  driveSibuk = true;
  antrianTulis = antrianTulis.then(async () => {
    try {
      for (let ada = true; ada;) {
        ada = false;
        for (const k of Object.keys(tertunda)) {
          const c = tertunda[k]; delete tertunda[k]; ada = true;
          if (!btTersambung || !karRx) { for (const x of Object.keys(tertunda)) delete tertunda[x]; ada = false; break; }
          const data = new TextEncoder().encode(c);
          try { await (karRx.writeValueWithoutResponse ? karRx.writeValueWithoutResponse(data) : karRx.writeValueWithResponse(data)); }
          catch (e) { /* the next command replaces this one */ }
        }
      }
    } finally { driveSibuk = false; }
  });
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
    $("#info-sensor").textContent = `Line sensors (left-center-right, 1 = black): ${s.split("").join(" - ")}`;
  } else if (m === "DARURAT") {
    statusRobot.darurat = true; tampilStatusRobot();
    pesan("Emergency button pressed!", "merah");
    if (misiBerjalan) hentikanMisi("Emergency button pressed");
  } else if (m === "TANGKI_KOSONG") {
    statusRobot.tangki = false; tampilStatusRobot();
    pesan("Tank almost empty. Refill the liquid.", "kuning");
    if (misiBerjalan) hentikanMisi("Tank empty");
  } else if (m === "TERSESAT") {
    pesan("The robot cannot find the plant marker.", "merah");
    if (misiBerjalan) hentikanMisi("Robot cannot find the plant marker (check the line)");
  }
  pendengar.forEach((f) => f(m));
}

// Wait for a given message from the robot (for example TIBA)
function tungguPesan(cocok, batasMs) {
  return new Promise((ok, gagal) => {
    const f = (m) => { if (cocok(m)) { selesai(); ok(m); } };
    const t = setTimeout(() => { selesai(); gagal(new Error("The robot did not answer (timed out)")); }, batasMs);
    const cek = setInterval(() => { if (mintaBerhenti) { selesai(); gagal(new Error(alasanBerhenti || "Stopped")); } }, 150);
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
// (The only STOP button is #btn-stop in the bar at the bottom; it is bound in the MISSION section.)

// =====================================================================
//  STATUS DISPLAY
// =====================================================================
function setUbin(id, teks, kelas) {
  const el = $(id);
  el.querySelector("b").textContent = teks;
  el.className = kelas || "";
}
function tampilStatusRobot() {
  setUbin("#u-bt", btTersambung ? "Connected" : "Not connected", btTersambung ? "ok" : "bahaya");
  const v = statusRobot.mV ? statusRobot.mV / 1000 : null;
  setUbin("#u-baterai", v ? v.toFixed(1) + " V" : "–", v == null ? "" : v < 9.6 ? "bahaya" : v < 10.5 ? "waspada" : "ok");
  setUbin("#u-tangki", statusRobot.tangki == null ? "Check by eye" : statusRobot.tangki ? "Filled" : "EMPTY",
    statusRobot.tangki == null ? "" : statusRobot.tangki ? "ok" : "bahaya");
  setUbin("#u-darurat", statusRobot.darurat == null ? "–" : statusRobot.darurat ? "PRESSED" : "Safe",
    statusRobot.darurat == null ? "" : statusRobot.darurat ? "bahaya" : "ok");
  $("#btn-sambung").textContent = btTersambung ? "Robot connected" : "Connect Robot";
  tampilLampu();
  laporStatus();
  drive?.perbarui();
}
function tampilLampu() {
  $("#l-bt").className = "lampu " + (btTersambung ? "ok" : "mati");
  $("#l-model").className = "lampu " + (model ? "ok" : "mati");
  $("#l-net").className = "lampu " + (navigator.onLine ? "ok" : "waspada");
}
window.addEventListener("online", tampilLampu);
window.addEventListener("offline", tampilLampu);

// =====================================================================
//  CLOUD REPORT (live status for the dashboard)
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
// Heartbeat every 15 seconds so the dashboard knows the phone is alive
setInterval(() => { if (Date.now() - laporTerakhir > 14000) laporStatus(); }, 5000);

// =====================================================================
//  PHOTOS
// =====================================================================
$("#kode").innerHTML = KODE_TANAMAN.map((k) => `<option>${k}</option>`).join("");
$("#kelas").innerHTML = KELAS.map((k) => `<option value="${k}">${nama(k)}</option>`).join("");
function infoKode() {
  const k = $("#kode").value;
  if (k === "LATAR") $("#kelas").value = KELAS_LATAR;
  $("#info-uji").textContent = TANAMAN_UJI.includes(k)
    ? `${k} is a TEST plant: its photos are used to test the model, not to train it.` : "";
}
$("#kode").addEventListener("change", infoKode);
infoKode();

const fotoSesi = [];
$("#btn-foto").addEventListener("click", async () => {
  if (!configTerisi) return pesan("Firebase is not set up (config.js).", "merah");
  try {
    const kode = $("#kode").value, kelas = $("#kelas").value;
    const foto = potongKotak(448).toDataURL("image/jpeg", 0.85);
    const ref = doc(collection(db, "dataset"));
    const data = { kelas, kode, foto, waktu_ms: Date.now(), tanggal: new Date().toISOString().slice(0, 10) };
    await siap;
    setDoc(ref, data).catch((e) => pesan("Could not save: " + e.message, "merah"));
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
      <div class="isi">${f.kode} · <span class="label ${f.kelas === KELAS_KUTU ? "kutu" : f.kelas === KELAS_LATAR ? "latar" : "sehat"}">${nama(f.kelas)}</span><br>
      <button class="btn abu" data-hapus="${f.id}" style="min-height:36px;width:100%;margin-top:6px">Delete</button></div></div>`).join("");
}
$("#foto-terakhir").addEventListener("click", (e) => {
  const id = e.target.closest("[data-hapus]")?.dataset.hapus;
  if (!id) return;
  const i = fotoSesi.findIndex((f) => f.id === id);
  if (i < 0) return;
  const f = fotoSesi[i];
  deleteDoc(doc(db, "dataset", id)).catch((er) => console.warn(er));
  ubahHitung(f.kelas, f.kode, -1);
  fotoSesi.splice(i, 1);
  tampilFotoSesi();
});
// Progress bars toward the photo targets (data-n / data-target are also set for easy reading)
function tampilHitung(d) {
  $("#hitung-kelas").innerHTML = KELAS.map((k) => {
    const n = d[k] || 0, target = TARGET_FOTO[k] || 0, sisa = Math.max(0, target - n);
    return `<div class="progres${n >= target ? " penuh" : ""}" data-n="${n}" data-target="${target}" style="--n:${n};--target:${target}">
      <div class="atas"><span>${nama(k)}</span><b>${n} / ${target}</b></div><div class="jalur"><i></i></div>
      ${sisa ? `<div class="ket">${sisa} photos to go</div>` : ""}</div>`;
  }).join("");
}
tampilHitung({});
if (configTerisi) {
  siap.then(() => onSnapshot(doc(db, "dataset_hitung", "ringkas"), (s) => {
    const d = s.data() || {};
    tampilHitung(d);
  }, (e) => console.warn(e)));
} else {
  $("#peringatan-config").classList.remove("sembunyi");
}

// =====================================================================
//  CALIBRATE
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
  if (!(r > 0 && t >= r && t <= 1)) return pesan("Thresholds do not make sense: short must be ≤ full, 1–100%.", "merah");
  atur.ambangRendah = r; atur.ambangTinggi = t;
  atur.msSingkat = Math.max(0, Number($("#a-singkat").value) || 0);
  atur.msPenuh = Math.max(0, Number($("#a-penuh").value) || 0);
  atur.debit = Math.max(0, Number($("#a-debit").value) || 0);
  atur.izinkanJarakJauh = $("#a-jauh").checked;
  simpanAtur();
  pesan("Settings saved", "hijau");
});
$("#btn-tes-motor").addEventListener("click", () => kirim("TES_MOTOR").catch((e) => pesan(e.message, "merah")));
$("#btn-tes-pompa").addEventListener("click", () => kirim("SEMPROT:1000").catch((e) => pesan(e.message, "merah")));
$("#btn-debit").addEventListener("click", () => kirim("SEMPROT:10000").catch((e) => pesan(e.message, "merah")));
$("#btn-baca-sensor").addEventListener("click", () => kirim("SENSOR?").catch((e) => pesan(e.message, "merah")));

// =====================================================================
//  MISSION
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
function cekBerhenti() { if (mintaBerhenti) throw new Error(alasanBerhenti || "Stopped"); }

async function jalankanMisi({ mode = "adaptif", jumlah = 10, terserang = null } = {}) {
  if (misiBerjalan) return pesan("A mission is already running", "kuning");
  if (!btTersambung) return pesan("Connect the robot first (Robot page)", "merah");
  if (mode === "adaptif" && !model) return pesan("Load the model first (Model page)", "merah");
  jumlah = Math.max(1, Math.min(30, Math.round(Number(jumlah) || 1)));
  drive?.hentikan();
  bukaTab("misi");
  if (!(await nyalakanKamera())) return;

  misiBerjalan = true; mintaBerhenti = false; alasanBerhenti = "";
  $("#btn-mulai").disabled = true;
  try { kunciLayar = await navigator.wakeLock?.request("screen"); } catch (e) { /* ignore */ }

  const misiRef = configTerisi ? doc(collection(db, "misi")) : null;
  const info = {
    mulai_ms: Date.now(), selesai_ms: null, mode, jumlah, terserang, status: "berjalan",
    ambang_rendah: atur.ambangRendah, ambang_tinggi: atur.ambangTinggi,
    ms_singkat: atur.msSingkat, ms_penuh: atur.msPenuh, debit_ml_s: atur.debit,
    model_url: atur.modelUrl || "",
  };
  if (misiRef) siap.then(() => setDoc(misiRef, info)).catch((e) => console.warn(e));
  $("#kartu-misi").innerHTML = "";
  hitungMisi.semprot = 0; hitungMisi.lewat = 0; hitungMisi.ml = 0; tampilHitungMisi();

  let totalMl = 0, status = "selesai";
  try {
    for (let no = 1; no <= jumlah; no++) {
      cekBerhenti();
      tulisStatus(`Driving to plant ${no} of ${jumlah}…`, "berjalan", no, jumlah);
      laporStatus({ fase: "berjalan", misi_id: misiRef?.id || null, tanaman_ke: no, jumlah, pesan: `Driving to plant ${no}` });
      await kirim("MAJU");
      await tungguPesan((m) => m === "TIBA", 20000);

      cekBerhenti();
      tulisStatus(`Detecting plant ${no} of ${jumlah}…`, "memotret", no, jumlah);
      laporStatus({ fase: "memotret", pesan: `Detecting plant ${no}` });
      await jeda(800); // tunggu robot dan kamera stabil
      const foto = potongKotak(320).toDataURL("image/jpeg", 0.7);
      let h = { kelas: "-", yakin: 0, semua: {} };
      if (model) h = await tebak(potongKotak(224));
      const kep = putuskan(h, mode);

      cekBerhenti();
      if (kep.ms > 0) {
        tulisStatus(`Spraying plant ${no} of ${jumlah} (${kep.ms} ms)…`, "menyemprot", no, jumlah);
        laporStatus({ fase: "menyemprot", pesan: `Spraying plant ${no}` });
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
    tulisStatus(`Mission complete. Total liquid ≈ ${totalMl.toFixed(1)} ml.`, "selesai");
    pesan("Mission complete", "hijau");
  } catch (e) {
    status = mintaBerhenti ? "dihentikan" : "gagal";
    tulisStatus(`Mission stopped: ${alasanBerhenti || e.message}`, "berhenti");
    pesan("Mission stopped: " + (alasanBerhenti || e.message), "merah");
    kirim("STOP").catch(() => {});
  }
  if (misiRef) {
    updateDoc(misiRef, { selesai_ms: Date.now(), status, total_ml: +totalMl.toFixed(1), catatan: alasanBerhenti || "" })
      .catch((e) => console.warn(e));
  }
  laporStatus({ fase: "siap", pesan: status === "selesai" ? "Mission complete" : "Mission stopped: " + (alasanBerhenti || "") });
  misiBerjalan = false;
  $("#btn-mulai").disabled = false;
  try { await kunciLayar?.release(); } catch (e) { /* ignore */ }
}
function hentikanMisi(alasan) {
  drive?.hentikan();
  alasanBerhenti = alasan;
  if (misiBerjalan) mintaBerhenti = true;
  kirim("STOP").catch(() => {});
}
// Mission status: text + data-fase / data-n / data-jumlah, the 3-step bar and the icon.
const IKON_FASE = { siap: "i-circle-check", berjalan: "i-route", memotret: "i-scan-search", menyemprot: "i-spray-can",
  selesai: "i-circle-check", berhenti: "i-octagon-alert" };
const URUT_FASE = ["berjalan", "memotret", "menyemprot"];
function tulisStatus(t, fase = "siap", n = 0, jumlah = 0) {
  const el = $("#status-misi");
  el.textContent = t;
  el.dataset.fase = fase; el.dataset.n = n; el.dataset.jumlah = jumlah;
  $("#ikon-fase use").setAttribute("href", "ikon.svg#" + (IKON_FASE[fase] || IKON_FASE.siap));
  const idx = URUT_FASE.indexOf(fase);
  document.querySelectorAll("#langkah-misi li").forEach((li, i) => {
    li.className = fase === "selesai" ? "selesai" : fase === "siap" ? "" : idx < 0 ? li.className
      : i < idx ? "selesai" : i === idx ? "sekarang" : "";
  });
}
const hitungMisi = { semprot: 0, lewat: 0, ml: 0 };
function tampilHitungMisi() {
  $("#m-semprot").textContent = hitungMisi.semprot;
  $("#m-lewat").textContent = hitungMisi.lewat;
  $("#m-cairan").textContent = hitungMisi.ml.toFixed(hitungMisi.ml % 1 ? 1 : 0) + " ml";
}
function tambahKartu(d) {
  const kelasLabel = d.kelas === KELAS_KUTU ? "kutu" : d.kelas === KELAS_LATAR ? "latar" : "sehat";
  const ket = { penuh: "Full spray", singkat: "Short spray", merata: "Sprayed (all)",
    tidak: "Not sprayed", bukan_tanaman: "Not a plant" }[d.keputusan] || d.keputusan;
  if (d.durasi_ms > 0) hitungMisi.semprot++; else hitungMisi.lewat++;
  hitungMisi.ml += d.ml || 0;
  tampilHitungMisi();
  const div = document.createElement("div");
  div.className = "tkartu " + (d.durasi_ms > 0 ? "semprot" : "tidak");
  div.innerHTML = `<img src="${d.foto}" alt=""><div class="isi"><b>Plant ${d.no}</b><br>
    <span class="label ${kelasLabel}">${nama(d.kelas)}</span> ${Math.round(d.yakin * 100)}%<br>${ket}<br>
    <span class="kecil">${d.ml} ml</span></div>`;
  $("#kartu-misi").appendChild(div);
}

$("#btn-mulai").addEventListener("click", () =>
  jalankanMisi({ mode: $("#m-mode").value, jumlah: $("#m-jumlah").value, terserang: bacaTerserang($("#m-terserang").value) }));
$("#btn-stop").addEventListener("click", () => hentikanMisi("STOP pressed"));

// ---------- Remote commands from the dashboard ----------
if (configTerisi) {
  let pertama = true, idTerakhir = null;
  siap.then(() => onSnapshot(doc(db, "robot", "perintah"), (s) => {
    const p = s.data();
    if (pertama) { pertama = false; idTerakhir = p?.id ?? null; return; } // ignore the old command
    if (!p || p.id === idTerakhir) return;
    idTerakhir = p.id;
    if (!atur.izinkanJarakJauh) return pesan("Dashboard command ignored (turned off in Calibrate)", "kuning");
    if (p.cmd === "stop") hentikanMisi("Stopped from the dashboard");
    else if (p.cmd === "mulai") {
      pesan("START command from the dashboard", "hijau");
      jalankanMisi({ mode: p.mode || "adaptif", jumlah: p.jumlah || 10, terserang: p.terserang ?? null });
    }
  }, (e) => console.warn(e)));
}

// ---------- Manual driving (Drive tab) ----------
drive = iniDrive({
  $, kirimDrive, kirim, pesan, pendengar, debit: () => atur.debit,
  keadaan: () => ({ bt: btTersambung, misi: misiBerjalan, darurat: !!statusRobot.darurat, mV: statusRobot.mV }),
});

tampilStatusRobot();
