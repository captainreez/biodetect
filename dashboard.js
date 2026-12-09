// =====================================================================
//  BIODETECT Agrobot — DASHBOARD WEB (Live, Results, Dataset, Evaluation, Demo)
//  All text on screen is English. Internal ids and Firestore fields stay Indonesian.
//  Students do not need to edit this file.
// =====================================================================
import {
  db, siap, configTerisi, doc, collection, setDoc, getDocs, onSnapshot, query, where, orderBy, limit,
} from "./fb.js";
import { KELAS, KELAS_KUTU, KELAS_LATAR, TANAMAN_UJI, ATURAN_BAWAAN } from "./config.js";

import { muatPanduan } from "./guide.js";
const $ = (s) => document.querySelector(s);
const TARGET_FOTO = { sehat: 150, kutu_daun: 150, latar: 80 }; // same as the phone app
const persen = (x) => (x == null || isNaN(x) ? "–" : (x * 100).toFixed(1) + "%");
const persen0 = (x) => (x == null || isNaN(x) ? "–" : Math.round(x * 100) + "%");
const TARGET = { h1: 0.85, h2: 0.80, h3: 0.40 }; // targets from the project abstract
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let timerPesan = null;
function pesan(teks, warna = "") {
  const el = $("#pesan");
  el.textContent = teks; el.className = warna; el.style.display = "block";
  clearTimeout(timerPesan);
  timerPesan = setTimeout(() => (el.style.display = "none"), 4500);
}

// ---------- Tab ----------
document.querySelectorAll("nav.tab button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("nav.tab button").forEach((x) => x.classList.toggle("aktif", x === b));
  document.querySelectorAll("section.hal").forEach((s) => s.classList.toggle("aktif", s.id === "tab-" + b.dataset.tab));
  $("#judul-hal").textContent = b.textContent.trim();
  if (b.dataset.tab === "hasil") muatDaftarMisi();
}));
const lampuNet = () => ($("#l-net").className = "lampu " + (navigator.onLine ? "ok" : "waspada"));
window.addEventListener("online", lampuNet); window.addEventListener("offline", lampuNet); lampuNet();

muatPanduan($("#panduan-isi"), { konteks: "dash", buka: (t) => document.querySelector(`nav.tab button[data-tab="${t}"]`).click() });
$("#btn-runbook").addEventListener("click", () => {
  document.querySelector('nav.tab button[data-tab="panduan"]').click();
  setTimeout(() => $("#panduan-isi").__keRunbook?.(), 60);
});
if (!configTerisi) $("#peringatan-config").classList.remove("sembunyi");

function setUbin(id, teks, kelas) { const el = $(id); el.querySelector("b").textContent = teks; el.className = kelas || ""; }
const kelasLabel = (k) => (k === KELAS_KUTU ? "kutu" : k === KELAS_LATAR ? "latar" : "sehat");
const NAMA_KELAS = { sehat: "healthy", kutu_daun: "aphids", latar: "background" };
const nama = (k) => NAMA_KELAS[k] || k;
const KET = { penuh: "Full spray", singkat: "Short spray", merata: "Sprayed (all)", tidak: "Not sprayed", bukan_tanaman: "Not a plant" };
const ketLabel = (k) => (k === "penuh" || k === "merata" ? "semprot" : k === "singkat" ? "singkat" : "latar");
const STATUS_MISI = { berjalan: "running", selesai: "done", dihentikan: "stopped", gagal: "failed" };
const waktu = (ms) => new Date(ms).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

// Kartu KPI: id = "k-" (Results) atau "p-" (Presentation). nilai 0..1 atau null.
function setKpi(id, nilai, target, teksNilai) {
  const el = document.getElementById(id); if (!el) return;
  const ok = nilai != null && !isNaN(nilai) ? nilai >= target : null;
  el.className = "kpi" + (ok === true ? " tercapai" : ok === false ? " belum" : "");
  el.querySelector(".kpi-nilai").textContent = teksNilai ?? persen0(nilai);
  el.querySelector(".kpi-status").textContent = ok === true ? "Reached" : ok === false ? "Not reached yet" : "No data yet";
}
function isiKpi(awal, r) {
  setKpi(awal + "h1", h1Tersimpan(), TARGET.h1);
  setKpi(awal + "h2", r ? r.ketepatan : null, TARGET.h2);
  setKpi(awal + "h3", r ? r.hemat : null, TARGET.h3);
}
const h1Tersimpan = () => { const v = parseFloat(localStorage.getItem("biodetect_h1")); return isNaN(v) ? null : v; };
let ringkasTerakhir = null, misiTerakhir = null;

function bacaTerserang(teks) {
  teks = (teks || "").trim();
  if (teks === "") return null;
  if (teks === "0") return [];
  return teks.split(/[\s,;]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

// Ringkasan satu misi: dipakai di halaman Langsung dan Hasil
function hitungRingkas(m, baris) {
  const n = baris.length;
  const totalMl = baris.reduce((a, r) => a + (r.ml || 0), 0);
  const disemprot = baris.filter((r) => r.durasi_ms > 0).length;
  const mlMerata = (m.jumlah || n) * ((m.ms_penuh || 0) / 1000) * (m.debit_ml_s || 0);
  const hemat = m.mode === "adaptif" && mlMerata > 0 && n === m.jumlah ? 1 - totalMl / mlMerata : null;
  const dinilai = baris.filter((r) => r.benar_terserang === true || r.benar_terserang === false);
  let ketepatan = null, deteksi = null, identifikasi = null;
  if (dinilai.length) {
    ketepatan = dinilai.filter((r) => (r.durasi_ms > 0) === r.benar_terserang).length / dinilai.length;
    identifikasi = dinilai.filter((r) => (r.kelas === KELAS_KUTU) === r.benar_terserang).length / dinilai.length;
    const ts = dinilai.filter((r) => r.benar_terserang);
    deteksi = ts.length ? ts.filter((r) => r.kelas === KELAS_KUTU).length / ts.length : null;
  }
  return { n, totalMl, disemprot, mlMerata, hemat, ketepatan, deteksi, identifikasi };
}
function ubinRingkas(m, r) {
  return `
    <div>Plants processed<b>${r.n} / ${m.jumlah ?? "–"}</b></div>
    <div>Mode<b>${m.mode === "adaptif" ? "Adaptive" : m.mode === "merata" ? "Spray all" : esc(m.mode ?? "–")}</b></div>
    <div>Sprayed<b>${r.disemprot}</b></div>
    <div>Total liquid<b>${r.totalMl.toFixed(1)} ml</b></div>
    <div class="${r.hemat != null ? "ok" : ""}">Liquid saved<b>${persen(r.hemat)}</b></div>
    <div>Targeting accuracy<b>${persen(r.ketepatan)}</b></div>
    <div>Detection rate<b>${persen(r.deteksi)}</b></div>
    <div>Identification accuracy<b>${persen(r.identifikasi)}</b></div>`;
}
function kartuTanaman(d) {
  return `<div class="tkartu ${d.durasi_ms > 0 ? "semprot" : "tidak"}">${d.foto ? `<img src="${d.foto}" alt="">` : ""}
    <div class="isi"><b>Plant ${d.no}</b><br><span class="label ${kelasLabel(d.kelas)}">${esc(nama(d.kelas))}</span> ${Math.round((d.yakin || 0) * 100)}%<br>
    ${KET[d.keputusan] || esc(d.keputusan)}<br><span class="kecil">${d.ml ?? 0} ml${d.benar_terserang === true ? " · truth: infested" : d.benar_terserang === false ? " · truth: healthy" : ""}</span></div></div>`;
}

// =====================================================================
//  LANGSUNG
// =====================================================================
let statusTerakhir = {};
function tampilStatus() {
  const d = statusTerakhir;
  const online = d.terakhir_ms && Date.now() - d.terakhir_ms < 45000;
  $("#l-robot").className = "lampu " + (online ? "ok" : "mati");
  setUbin("#u-online", online ? "Online" : "Offline", online ? "ok" : "bahaya");
  setUbin("#u-bt", d.bt ? "Connected" : "Not yet", d.bt ? "ok" : "bahaya");
  const v = d.baterai_mV ? d.baterai_mV / 1000 : null;
  setUbin("#u-baterai", v ? v.toFixed(1) + " V" : "–", v == null ? "" : v < 9.6 ? "bahaya" : v < 10.5 ? "waspada" : "ok");
  setUbin("#u-tangki", d.tangki == null ? "Check by eye" : d.tangki ? "Filled" : "EMPTY", d.tangki == null ? "" : d.tangki ? "ok" : "bahaya");
  setUbin("#u-darurat", d.darurat == null ? "–" : d.darurat ? "PRESSED" : "Safe", d.darurat == null ? "" : d.darurat ? "bahaya" : "ok");
  const fase = { siap: "Ready", berjalan: "Driving", memotret: "Detecting", menyemprot: "Spraying" }[d.fase] || "–";
  setUbin("#u-fase", d.jumlah && d.fase !== "siap" ? `${fase} (${d.tanaman_ke}/${d.jumlah})` : fase, "");
  if (d.terakhir_ms) $("#terakhir").textContent = "Last update: " + new Date(d.terakhir_ms).toLocaleTimeString("en-GB");
  $("#pesan-robot").textContent = online ? (d.pesan || "") : "The robot phone is not online. Open the BIODETECT app on the phone.";
}
setInterval(tampilStatus, 5000);

let lepasTanaman = null, misiLangsungId = null;
if (configTerisi) {
  siap.then(() => {
    onSnapshot(doc(db, "robot", "status"), (s) => { statusTerakhir = s.data() || {}; tampilStatus(); }, (e) => console.warn(e));
    onSnapshot(query(collection(db, "misi"), orderBy("mulai_ms", "desc"), limit(1)), (s) => {
      if (s.empty) return;
      const mDoc = s.docs[0], m = mDoc.data();
      $("#judul-misi").lastChild.textContent = `Latest mission — ${waktu(m.mulai_ms)} (${STATUS_MISI[m.status] || m.status})`;
      if (misiLangsungId === mDoc.id) { window.__misiLangsung = m; return; }
      misiLangsungId = mDoc.id; window.__misiLangsung = m;
      if (lepasTanaman) lepasTanaman();
      lepasTanaman = onSnapshot(query(collection(db, "misi", mDoc.id, "tanaman"), orderBy("no")), (t) => {
        const baris = t.docs.map((x) => x.data());
        $("#kartu-langsung").innerHTML = baris.map(kartuTanaman).join("");
        const r = hitungRingkas(window.__misiLangsung, baris);
        $("#ringkas-langsung").innerHTML = ubinRingkas(window.__misiLangsung, r);
        ringkasTerakhir = r; misiTerakhir = window.__misiLangsung;
        if (document.body.classList.contains("presentasi")) tampilPresentasi();
      });
    }, (e) => console.warn(e));
  });
}

async function kirimPerintah(data) {
  if (!configTerisi) return pesan("Firebase is not set up", "merah");
  try {
    await siap;
    await setDoc(doc(db, "robot", "perintah"), { ...data, id: Date.now() });
    pesan(data.cmd === "mulai" ? "START command sent" : "STOP command sent", "hijau");
  } catch (e) { pesan("Could not send command: " + e.message, "merah"); }
}
$("#btn-mulai").addEventListener("click", () => kirimPerintah({
  cmd: "mulai", mode: $("#d-mode").value, jumlah: Number($("#d-jumlah").value) || 10, terserang: bacaTerserang($("#d-terserang").value),
}));
$("#btn-stop").addEventListener("click", () => kirimPerintah({ cmd: "stop" }));

// =====================================================================
//  HASIL
// =====================================================================
let daftarMisi = [], barisHasil = [], misiDipilih = null;
async function muatDaftarMisi() {
  if (!configTerisi) return;
  await siap;
  const s = await getDocs(query(collection(db, "misi"), orderBy("mulai_ms", "desc"), limit(50)));
  daftarMisi = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  const pilihan = $("#pilih-misi").value;
  $("#pilih-misi").innerHTML = daftarMisi.map((m) =>
    `<option value="${m.id}">${waktu(m.mulai_ms)} · ${m.mode === "adaptif" ? "Adaptive" : "Spray all"} · ${m.jumlah} plants · ${esc(STATUS_MISI[m.status] || m.status)}</option>`).join("");
  if (pilihan && daftarMisi.some((m) => m.id === pilihan)) $("#pilih-misi").value = pilihan;
  if (daftarMisi.length) tampilHasil($("#pilih-misi").value);
}
async function tampilHasil(id) {
  misiDipilih = daftarMisi.find((m) => m.id === id);
  if (!misiDipilih) return;
  const s = await getDocs(query(collection(db, "misi", id, "tanaman"), orderBy("no")));
  barisHasil = s.docs.map((d) => d.data());
  const r = hitungRingkas(misiDipilih, barisHasil);
  ringkasTerakhir = r; misiTerakhir = misiDipilih;
  $("#ringkas-hasil").innerHTML = ubinRingkas(misiDipilih, r);
  isiKpi("k-", r);
  const kc = $("#k-cairan"); kc.querySelector(".kpi-nilai").textContent = r.totalMl.toFixed(0) + " ml";
  $("#ket-hasil").textContent =
    `Spraying all ${misiDipilih.jumlah} plants would use about ${r.mlMerata.toFixed(1)} ml ` +
    `(${misiDipilih.ms_penuh} ms × ${misiDipilih.debit_ml_s} ml/second per plant). ` +
    (r.ketepatan == null ? "Targeting accuracy is not calculated because the really infested plants were not entered. " : "") +
    (r.hemat == null ? "Liquid saved is only calculated for complete adaptive missions." : "");
  $("#tabel-hasil").innerHTML = `<tr><th>No</th><th>Photo</th><th>Model class</th><th class="angka">Confidence</th><th>Decision</th>
      <th class="angka">Time (ms)</th><th class="angka">Liquid (ml)</th><th>Truth</th><th>Correct?</th></tr>` +
    barisHasil.map((d) => {
      const tepat = d.benar_terserang == null ? "–" : (d.durasi_ms > 0) === d.benar_terserang ? '<span class="label sehat">Yes</span>' : '<span class="label kutu">No</span>';
      return `<tr><td>${d.no}</td><td>${d.foto ? `<img class="mini" src="${d.foto}" alt="">` : ""}</td>
        <td><span class="label ${kelasLabel(d.kelas)}">${esc(nama(d.kelas))}</span></td><td class="angka">${Math.round((d.yakin || 0) * 100)}%</td>
        <td><span class="label ${ketLabel(d.keputusan)}">${KET[d.keputusan] || esc(d.keputusan)}</span></td><td class="angka">${d.durasi_ms}</td><td class="angka">${d.ml}</td>
        <td>${d.benar_terserang == null ? "–" : d.benar_terserang ? "infested" : "healthy"}</td><td>${tepat}</td></tr>`;
    }).join("");
  if (document.body.classList.contains("presentasi")) tampilPresentasi();
}
$("#pilih-misi").addEventListener("change", (e) => tampilHasil(e.target.value));
$("#btn-muat-misi").addEventListener("click", muatDaftarMisi);
$("#btn-csv").addEventListener("click", () => {
  if (!misiDipilih) return pesan("Choose a mission first", "merah");
  const koma = (x) => String(x ?? "").replace(".", ","); // Indonesian Excel uses a decimal comma
  const isi = [["plant_no", "model_class", "confidence", "decision", "time_ms", "liquid_ml", "truly_infested"].join(";")]
    .concat(barisHasil.map((d) => [d.no, nama(d.kelas), koma(d.yakin), KET[d.keputusan] || d.keputusan, d.durasi_ms, koma(d.ml),
      d.benar_terserang == null ? "" : d.benar_terserang ? "yes" : "no"].join(";")));
  unduh(new Blob(["﻿" + isi.join("\r\n")], { type: "text/csv" }),
    `biodetect_mission_${new Date(misiDipilih.mulai_ms).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`);
});
function unduh(blob, nama) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nama; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// =====================================================================
//  DATASET
// =====================================================================
if (configTerisi) {
  siap.then(() => onSnapshot(doc(db, "dataset_hitung", "ringkas"), (s) => {
    const d = s.data() || {};
    $("#dataset-kelas").innerHTML = KELAS.map((k) => {
      const n = d[k] || 0, t = TARGET_FOTO[k] || 100, sisa = Math.max(0, t - n);
      return `<div class="progres ${n >= t ? "penuh" : ""}" style="--n:${n};--target:${t}"><div class="atas"><span>${esc(nama(k))}</span><b>${n} / ${t}</b></div>
        <div class="jalur"><i></i></div><div class="ket">${n >= t ? "Target reached" : sisa + " photos to go"}</div></div>`;
    }).join("");
    const perKode = {};
    Object.entries(d).forEach(([kunci, n]) => {
      const m = kunci.match(/^kode_(.+?)_(sehat|kutu_daun|latar)$/);
      if (!m) return;
      perKode[m[1]] = perKode[m[1]] || {};
      perKode[m[1]][m[2]] = n;
    });
    $("#dataset-kode").innerHTML = `<tr><th>Plant</th>${KELAS.map((k) => `<th class="angka">${esc(nama(k))}</th>`).join("")}<th>Role</th></tr>` +
      Object.keys(perKode).sort().map((k) => `<tr><td>${k}</td>${KELAS.map((c) => `<td class="angka">${perKode[k][c] || 0}</td>`).join("")}
        <td>${TANAMAN_UJI.includes(k) ? "<b>TEST</b>" : "training"}</td></tr>`).join("");
  }, (e) => console.warn(e)));
}
async function unduhDataset(uji) {
  if (!configTerisi) return pesan("Firebase is not set up", "merah");
  $("#info-unduh").textContent = "Fetching photos from the cloud… (may take a few minutes)";
  try {
    await siap;
    const s = await getDocs(collection(db, "dataset"));
    /* global JSZip */
    const zip = new JSZip();
    let n = 0;
    s.docs.forEach((d) => {
      const f = d.data();
      if (TANAMAN_UJI.includes(f.kode) !== uji || !f.foto) return;
      zip.folder(f.kelas).file(`${f.kode}_${d.id}.jpg`, f.foto.split(",")[1], { base64: true });
      n++;
    });
    if (!n) { $("#info-unduh").textContent = "No photos to download yet."; return; }
    const blob = await zip.generateAsync({ type: "blob" });
    unduh(blob, uji ? "biodetect_test_photos.zip" : "biodetect_training_photos.zip");
    $("#info-unduh").textContent = `${n} photos downloaded.`;
  } catch (e) { $("#info-unduh").textContent = "Failed: " + e.message; }
}
$("#btn-unduh-latih").addEventListener("click", () => unduhDataset(false));
$("#btn-unduh-uji").addEventListener("click", () => unduhDataset(true));

// =====================================================================
//  EVALUATION (the model runs in the laptop browser)
// =====================================================================
$("#info-tanaman-uji").textContent = `The model is tested on all photos of the test plants: ${TANAMAN_UJI.join(", ")}. These photos were never used for training.`;
$("#e-url").value = localStorage.getItem("biodetect_dash_model") || "";
let model = null, modelUrlDimuat = "";
async function siapkanModel() {
  let url = $("#e-url").value.trim();
  if (!url) throw new Error("Paste the model link first");
  if (!url.endsWith("/")) url += "/";
  if (model && modelUrlDimuat === url) return model;
  /* global tmImage */
  model = await tmImage.load(url + "model.json", url + "metadata.json");
  modelUrlDimuat = url;
  localStorage.setItem("biodetect_dash_model", url);
  return model;
}
const muatGambar = (src) => new Promise((ok, gagal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = gagal; i.src = src; });
async function tebakGambar(img) {
  const h = await model.predict(img);
  h.sort((a, b) => b.probability - a.probability);
  return { kelas: h[0].className, yakin: h[0].probability, semua: h };
}

$("#btn-uji").addEventListener("click", async () => {
  if (!configTerisi) return pesan("Firebase is not set up", "merah");
  try {
    $("#info-uji").textContent = "Loading model…";
    await siapkanModel();
    $("#info-uji").textContent = "Fetching test photos…";
    await siap;
    const s = await getDocs(query(collection(db, "dataset"), where("kode", "in", TANAMAN_UJI)));
    if (s.empty) { $("#info-uji").textContent = "No photos from test plants yet."; return; }
    const cm = {}; KELAS.forEach((a) => { cm[a] = {}; KELAS.forEach((b) => (cm[a][b] = 0)); });
    let i = 0;
    for (const d of s.docs) {
      const f = d.data();
      const h = await tebakGambar(await muatGambar(f.foto));
      if (cm[f.kelas] && cm[f.kelas][h.kelas] !== undefined) cm[f.kelas][h.kelas]++;
      if (++i % 10 === 0) $("#info-uji").textContent = `Testing… ${i}/${s.size}`;
    }
    tampilEvaluasi(cm);
    $("#info-uji").textContent = `Done: ${s.size} photos tested.`;
  } catch (e) { $("#info-uji").textContent = "Failed: " + e.message; }
});
function tampilEvaluasi(cm) {
  const total = KELAS.reduce((a, r) => a + KELAS.reduce((b, c) => b + cm[r][c], 0), 0);
  const benar = KELAS.reduce((a, k) => a + cm[k][k], 0);
  const perKelas = KELAS.map((k) => {
    const tp = cm[k][k];
    const fp = KELAS.reduce((a, r) => a + (r !== k ? cm[r][k] : 0), 0);
    const fn = KELAS.reduce((a, c) => a + (c !== k ? cm[k][c] : 0), 0);
    const p = tp + fp ? tp / (tp + fp) : null, r = tp + fn ? tp / (tp + fn) : null;
    const f1 = p != null && r != null && p + r > 0 ? (2 * p * r) / (p + r) : null;
    return { k, tp, fp, fn, p, r, f1, n: tp + fn };
  });
  const kutu = perKelas.find((x) => x.k === KELAS_KUTU);
  $("#hasil-uji").classList.remove("sembunyi");
  localStorage.setItem("biodetect_h1", String(benar / total)); // H1 = model accuracy on test plants
  isiKpi("k-", ringkasTerakhir);
  $("#metrik-utama").innerHTML = `
    <div class="${benar / total >= TARGET.h1 ? "ok" : "waspada"}">Accuracy (H1)<b>${persen(benar / total)}</b></div>
    <div>Precision (aphids)<b>${persen(kutu?.p)}</b></div>
    <div class="${(kutu?.r ?? 0) >= TARGET.h1 ? "ok" : "waspada"}">Recall (aphids)<b>${persen(kutu?.r)}</b></div>
    <div>F1 (aphids)<b>${persen(kutu?.f1)}</b></div>
    <div>Test photos<b>${total}</b></div>`;
  $("#tabel-kelas").innerHTML = `<tr><th>Class</th><th class="angka">Photos</th><th class="angka">Precision</th><th class="angka">Recall</th><th class="angka">F1</th></tr>` +
    perKelas.map((x) => `<tr><td>${esc(nama(x.k))}</td><td class="angka">${x.n}</td><td class="angka">${persen(x.p)}</td><td class="angka">${persen(x.r)}</td><td class="angka">${persen(x.f1)}</td></tr>`).join("");
}

// =====================================================================
//  DEMO (backup if the robot has a problem)
// =====================================================================
function putuskanDemo(h) {
  const a = ATURAN_BAWAAN;
  if (h.kelas === KELAS_KUTU && h.yakin >= a.ambangTinggi) return "Full spray";
  if (h.kelas === KELAS_KUTU && h.yakin >= a.ambangRendah) return "Short spray";
  if (h.kelas === KELAS_LATAR) return "Not a plant";
  return "Not sprayed";
}
$("#demo-file").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  if (!files.length) return;
  try { await siapkanModel(); } catch (er) { return pesan(er.message + " (enter it on the Evaluation page)", "merah"); }
  for (const f of files) {
    const url = URL.createObjectURL(f);
    const img = await muatGambar(url);
    // center-crop to a square, same as the phone app
    const c = document.createElement("canvas"); const s = Math.min(img.width, img.height);
    c.width = c.height = 224;
    c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 224, 224);
    const h = await tebakGambar(c);
    const div = document.createElement("div");
    div.className = "tkartu";
    div.innerHTML = `<img src="${url}" alt=""><div class="isi"><span class="label ${kelasLabel(h.kelas)}">${esc(nama(h.kelas))}</span> ${Math.round(h.yakin * 100)}%<br>
      ${h.semua.map((x) => `<span class="kecil">${esc(nama(x.className))} ${Math.round(x.probability * 100)}%</span>`).join("<br>")}<br><b>${putuskanDemo(h)}</b></div>`;
    $("#demo-hasil").prepend(div);
  }
});


// =====================================================================
//  PRESENTATION MODE (full screen for the projector; Esc to exit)
// =====================================================================
function tampilPresentasi() {
  isiKpi("p-", ringkasTerakhir);
  const r = ringkasTerakhir, m = misiTerakhir;
  $("#p-n").textContent = r ? r.n : "–";
  $("#p-semprot").textContent = r ? r.disemprot : "–";
  $("#p-cairan").textContent = r ? r.totalMl.toFixed(0) + " ml" : "–";
  $("#p-judul").textContent = r ? `Robot test results on ${r.n} plants` : "Robot test results";
}
function masukPresentasi() {
  document.body.classList.add("presentasi");
  tampilPresentasi();
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}
function keluarPresentasi() {
  document.body.classList.remove("presentasi");
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}
$("#btn-presentasi").addEventListener("click", masukPresentasi);
$("#btn-keluar-presentasi").addEventListener("click", keluarPresentasi);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.classList.contains("presentasi")) keluarPresentasi(); });
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) document.body.classList.remove("presentasi"); });
isiKpi("k-", null);
