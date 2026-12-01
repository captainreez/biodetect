// =====================================================================
//  BIODETECT Agrobot — DASHBOARD WEB (pemantauan, hasil, dataset, evaluasi, demo)
//  Siswa tidak perlu mengubah file ini.
// =====================================================================
import {
  db, siap, configTerisi, doc, collection, setDoc, getDocs, onSnapshot, query, where, orderBy, limit,
} from "./fb.js";
import { KELAS, KELAS_KUTU, KELAS_LATAR, TANAMAN_UJI, ATURAN_BAWAAN } from "./config.js";

const $ = (s) => document.querySelector(s);
const persen = (x) => (x == null || isNaN(x) ? "–" : (x * 100).toFixed(1) + "%");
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
  if (b.dataset.tab === "hasil") muatDaftarMisi();
}));
const lampuNet = () => ($("#l-net").className = "lampu " + (navigator.onLine ? "ok" : "waspada"));
window.addEventListener("online", lampuNet); window.addEventListener("offline", lampuNet); lampuNet();

if (!configTerisi) $("#peringatan-config").classList.remove("sembunyi");

function setUbin(id, teks, kelas) { const el = $(id); el.querySelector("b").textContent = teks; el.className = kelas || ""; }
const kelasLabel = (k) => (k === KELAS_KUTU ? "kutu" : k === KELAS_LATAR ? "latar" : "sehat");
const KET = { penuh: "💧 Semprot penuh", singkat: "💧 Semprot singkat", merata: "💧 Semprot (merata)", tidak: "— Tidak disemprot", bukan_tanaman: "— Bukan tanaman" };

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
    <div>Tanaman diproses<b>${r.n} / ${m.jumlah ?? "–"}</b></div>
    <div>Mode<b>${esc(m.mode ?? "–")}</b></div>
    <div>Disemprot<b>${r.disemprot}</b></div>
    <div>Total cairan<b>${r.totalMl.toFixed(1)} ml</b></div>
    <div class="${r.hemat != null ? "ok" : ""}">Hemat vs merata<b>${persen(r.hemat)}</b></div>
    <div>Ketepatan sasaran<b>${persen(r.ketepatan)}</b></div>
    <div>Keberhasilan deteksi<b>${persen(r.deteksi)}</b></div>
    <div>Akurasi identifikasi<b>${persen(r.identifikasi)}</b></div>`;
}
function kartuTanaman(d) {
  return `<div class="tkartu ${d.durasi_ms > 0 ? "semprot" : "tidak"}">${d.foto ? `<img src="${d.foto}" alt="">` : ""}
    <div class="isi"><b>Tanaman ${d.no}</b><br><span class="label ${kelasLabel(d.kelas)}">${esc(d.kelas)}</span> ${Math.round((d.yakin || 0) * 100)}%<br>
    ${KET[d.keputusan] || esc(d.keputusan)}<br><span class="kecil">${d.ml ?? 0} ml${d.benar_terserang === true ? " · asli: terserang" : d.benar_terserang === false ? " · asli: sehat" : ""}</span></div></div>`;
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
  setUbin("#u-bt", d.bt ? "Tersambung" : "Belum", d.bt ? "ok" : "bahaya");
  const v = d.baterai_mV ? d.baterai_mV / 1000 : null;
  setUbin("#u-baterai", v ? v.toFixed(1) + " V" : "–", v == null ? "" : v < 9.6 ? "bahaya" : v < 10.5 ? "waspada" : "ok");
  setUbin("#u-tangki", d.tangki == null ? "Cek manual" : d.tangki ? "Terisi" : "KOSONG", d.tangki == null ? "" : d.tangki ? "ok" : "bahaya");
  setUbin("#u-darurat", d.darurat == null ? "–" : d.darurat ? "DITEKAN" : "Aman", d.darurat == null ? "" : d.darurat ? "bahaya" : "ok");
  const fase = { siap: "Siap", berjalan: "Berjalan", memotret: "Memotret", menyemprot: "Menyemprot" }[d.fase] || "–";
  setUbin("#u-fase", d.jumlah && d.fase !== "siap" ? `${fase} (${d.tanaman_ke}/${d.jumlah})` : fase, "");
  $("#pesan-robot").textContent = online ? (d.pesan || "") : "HP robot belum online. Buka aplikasi BIODETECT di HP.";
}
setInterval(tampilStatus, 5000);

let lepasTanaman = null, misiLangsungId = null;
if (configTerisi) {
  siap.then(() => {
    onSnapshot(doc(db, "robot", "status"), (s) => { statusTerakhir = s.data() || {}; tampilStatus(); }, (e) => console.warn(e));
    onSnapshot(query(collection(db, "misi"), orderBy("mulai_ms", "desc"), limit(1)), (s) => {
      if (s.empty) return;
      const mDoc = s.docs[0], m = mDoc.data();
      $("#judul-misi").textContent = `Misi terbaru — ${new Date(m.mulai_ms).toLocaleString("id-ID")} (${m.status})`;
      if (misiLangsungId === mDoc.id) { window.__misiLangsung = m; return; }
      misiLangsungId = mDoc.id; window.__misiLangsung = m;
      if (lepasTanaman) lepasTanaman();
      lepasTanaman = onSnapshot(query(collection(db, "misi", mDoc.id, "tanaman"), orderBy("no")), (t) => {
        const baris = t.docs.map((x) => x.data());
        $("#kartu-langsung").innerHTML = baris.map(kartuTanaman).join("");
        $("#ringkas-langsung").innerHTML = ubinRingkas(window.__misiLangsung, hitungRingkas(window.__misiLangsung, baris));
      });
    }, (e) => console.warn(e));
  });
}

async function kirimPerintah(data) {
  if (!configTerisi) return pesan("Firebase belum diatur", "merah");
  try {
    await siap;
    await setDoc(doc(db, "robot", "perintah"), { ...data, id: Date.now() });
    pesan(data.cmd === "mulai" ? "Perintah MULAI terkirim" : "Perintah STOP terkirim", "hijau");
  } catch (e) { pesan("Gagal mengirim perintah: " + e.message, "merah"); }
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
    `<option value="${m.id}">${new Date(m.mulai_ms).toLocaleString("id-ID")} · ${esc(m.mode)} · ${m.jumlah} tanaman · ${esc(m.status)}</option>`).join("");
  if (pilihan && daftarMisi.some((m) => m.id === pilihan)) $("#pilih-misi").value = pilihan;
  if (daftarMisi.length) tampilHasil($("#pilih-misi").value);
}
async function tampilHasil(id) {
  misiDipilih = daftarMisi.find((m) => m.id === id);
  if (!misiDipilih) return;
  const s = await getDocs(query(collection(db, "misi", id, "tanaman"), orderBy("no")));
  barisHasil = s.docs.map((d) => d.data());
  const r = hitungRingkas(misiDipilih, barisHasil);
  $("#ringkas-hasil").innerHTML = ubinRingkas(misiDipilih, r);
  $("#ket-hasil").textContent =
    `Semprot merata untuk ${misiDipilih.jumlah} tanaman diperkirakan ${r.mlMerata.toFixed(1)} ml ` +
    `(${misiDipilih.ms_penuh} ms × ${misiDipilih.debit_ml_s} ml/detik per tanaman). ` +
    (r.ketepatan == null ? "Ketepatan sasaran tidak dihitung karena tanaman yang sebenarnya terserang tidak diisi." : "");
  $("#tabel-hasil").innerHTML = `<tr><th>No</th><th>Foto</th><th>Tebakan</th><th class="angka">Yakin</th><th>Keputusan</th>
      <th class="angka">Lama (ms)</th><th class="angka">Cairan (ml)</th><th>Sebenarnya</th><th>Tepat?</th></tr>` +
    barisHasil.map((d) => {
      const tepat = d.benar_terserang == null ? "–" : (d.durasi_ms > 0) === d.benar_terserang ? "✅" : "❌";
      return `<tr><td>${d.no}</td><td>${d.foto ? `<img class="mini" src="${d.foto}" alt="">` : ""}</td>
        <td><span class="label ${kelasLabel(d.kelas)}">${esc(d.kelas)}</span></td><td class="angka">${Math.round((d.yakin || 0) * 100)}%</td>
        <td>${KET[d.keputusan] || esc(d.keputusan)}</td><td class="angka">${d.durasi_ms}</td><td class="angka">${d.ml}</td>
        <td>${d.benar_terserang == null ? "–" : d.benar_terserang ? "terserang" : "sehat"}</td><td>${tepat}</td></tr>`;
    }).join("");
}
$("#pilih-misi").addEventListener("change", (e) => tampilHasil(e.target.value));
$("#btn-muat-misi").addEventListener("click", muatDaftarMisi);
$("#btn-csv").addEventListener("click", () => {
  if (!misiDipilih) return pesan("Pilih misi dulu", "merah");
  const koma = (x) => String(x ?? "").replace(".", ","); // Excel Indonesia memakai koma desimal
  const isi = [["no", "tebakan", "yakin", "keputusan", "lama_ms", "cairan_ml", "sebenarnya_terserang"].join(";")]
    .concat(barisHasil.map((d) => [d.no, d.kelas, koma(d.yakin), d.keputusan, d.durasi_ms, koma(d.ml),
      d.benar_terserang == null ? "" : d.benar_terserang ? "ya" : "tidak"].join(";")));
  unduh(new Blob(["﻿" + isi.join("\r\n")], { type: "text/csv" }),
    `biodetect_misi_${new Date(misiDipilih.mulai_ms).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`);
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
    $("#dataset-kelas").innerHTML = KELAS.map((k) => `<div>${k}<b>${d[k] || 0}</b></div>`).join("");
    const perKode = {};
    Object.entries(d).forEach(([kunci, n]) => {
      const m = kunci.match(/^kode_(.+?)_(sehat|kutu_daun|latar)$/);
      if (!m) return;
      perKode[m[1]] = perKode[m[1]] || {};
      perKode[m[1]][m[2]] = n;
    });
    $("#dataset-kode").innerHTML = `<tr><th>Tanaman</th>${KELAS.map((k) => `<th class="angka">${k}</th>`).join("")}<th>Peran</th></tr>` +
      Object.keys(perKode).sort().map((k) => `<tr><td>${k}</td>${KELAS.map((c) => `<td class="angka">${perKode[k][c] || 0}</td>`).join("")}
        <td>${TANAMAN_UJI.includes(k) ? "<b>UJI</b>" : "latihan"}</td></tr>`).join("");
  }, (e) => console.warn(e)));
}
async function unduhDataset(uji) {
  if (!configTerisi) return pesan("Firebase belum diatur", "merah");
  $("#info-unduh").textContent = "Mengambil foto dari cloud… (bisa beberapa menit)";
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
    if (!n) { $("#info-unduh").textContent = "Belum ada foto untuk diunduh."; return; }
    const blob = await zip.generateAsync({ type: "blob" });
    unduh(blob, uji ? "biodetect_foto_uji.zip" : "biodetect_foto_latihan.zip");
    $("#info-unduh").textContent = `${n} foto diunduh.`;
  } catch (e) { $("#info-unduh").textContent = "Gagal: " + e.message; }
}
$("#btn-unduh-latih").addEventListener("click", () => unduhDataset(false));
$("#btn-unduh-uji").addEventListener("click", () => unduhDataset(true));

// =====================================================================
//  EVALUASI (model berjalan di browser laptop)
// =====================================================================
$("#info-tanaman-uji").textContent = `Model diuji pada semua foto dari tanaman uji: ${TANAMAN_UJI.join(", ")}. Foto ini tidak pernah dipakai melatih.`;
$("#e-url").value = localStorage.getItem("biodetect_dash_model") || "";
let model = null, modelUrlDimuat = "";
async function siapkanModel() {
  let url = $("#e-url").value.trim();
  if (!url) throw new Error("Tempel tautan model dulu");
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
  if (!configTerisi) return pesan("Firebase belum diatur", "merah");
  try {
    $("#info-uji").textContent = "Memuat model…";
    await siapkanModel();
    $("#info-uji").textContent = "Mengambil foto uji…";
    await siap;
    const s = await getDocs(query(collection(db, "dataset"), where("kode", "in", TANAMAN_UJI)));
    if (s.empty) { $("#info-uji").textContent = "Belum ada foto dari tanaman uji."; return; }
    const cm = {}; KELAS.forEach((a) => { cm[a] = {}; KELAS.forEach((b) => (cm[a][b] = 0)); });
    let i = 0;
    for (const d of s.docs) {
      const f = d.data();
      const h = await tebakGambar(await muatGambar(f.foto));
      if (cm[f.kelas] && cm[f.kelas][h.kelas] !== undefined) cm[f.kelas][h.kelas]++;
      if (++i % 10 === 0) $("#info-uji").textContent = `Menguji… ${i}/${s.size}`;
    }
    tampilEvaluasi(cm);
    $("#info-uji").textContent = `Selesai: ${s.size} foto diuji.`;
  } catch (e) { $("#info-uji").textContent = "Gagal: " + e.message; }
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
  $("#metrik-utama").innerHTML = `
    <div class="${benar / total >= 0.85 ? "ok" : "waspada"}">Accuracy<b>${persen(benar / total)}</b></div>
    <div>Precision kutu<b>${persen(kutu?.p)}</b></div>
    <div class="${(kutu?.r ?? 0) >= 0.85 ? "ok" : "waspada"}">Recall kutu<b>${persen(kutu?.r)}</b></div>
    <div>F1 kutu<b>${persen(kutu?.f1)}</b></div>
    <div>Jumlah foto uji<b>${total}</b></div>`;
  $("#tabel-cm").innerHTML = `<tr><th>Asli \\ Tebakan</th>${KELAS.map((k) => `<th>${k}</th>`).join("")}</tr>` +
    KELAS.map((r) => `<tr><th>${r}</th>${KELAS.map((c) => `<td class="${r === c ? "benar" : ""}">${cm[r][c]}</td>`).join("")}</tr>`).join("");
  $("#tabel-kelas").innerHTML = `<tr><th>Kelas</th><th class="angka">Jumlah</th><th class="angka">Precision</th><th class="angka">Recall</th><th class="angka">F1</th></tr>` +
    perKelas.map((x) => `<tr><td>${x.k}</td><td class="angka">${x.n}</td><td class="angka">${persen(x.p)}</td><td class="angka">${persen(x.r)}</td><td class="angka">${persen(x.f1)}</td></tr>`).join("");
}

// =====================================================================
//  DEMO (cadangan bila robot bermasalah)
// =====================================================================
function putuskanDemo(h) {
  const a = ATURAN_BAWAAN;
  if (h.kelas === KELAS_KUTU && h.yakin >= a.ambangTinggi) return "💧 Semprot penuh";
  if (h.kelas === KELAS_KUTU && h.yakin >= a.ambangRendah) return "💧 Semprot singkat";
  if (h.kelas === KELAS_LATAR) return "— Bukan tanaman";
  return "— Tidak disemprot";
}
$("#demo-file").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  if (!files.length) return;
  try { await siapkanModel(); } catch (er) { return pesan(er.message + " (isi di halaman Evaluasi)", "merah"); }
  for (const f of files) {
    const url = URL.createObjectURL(f);
    const img = await muatGambar(url);
    // potong tengah menjadi persegi, sama seperti aplikasi HP
    const c = document.createElement("canvas"); const s = Math.min(img.width, img.height);
    c.width = c.height = 224;
    c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 224, 224);
    const h = await tebakGambar(c);
    const div = document.createElement("div");
    div.className = "tkartu";
    div.innerHTML = `<img src="${url}" alt=""><div class="isi"><span class="label ${kelasLabel(h.kelas)}">${esc(h.kelas)}</span> ${Math.round(h.yakin * 100)}%<br>
      ${h.semua.map((x) => `<span class="kecil">${esc(x.className)} ${Math.round(x.probability * 100)}%</span>`).join("<br>")}<br><b>${putuskanDemo(h)}</b></div>`;
    $("#demo-hasil").prepend(div);
  }
});
