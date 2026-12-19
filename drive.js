// =====================================================================
//  BIODETECT Agrobot — DRIVE tab (manual control from the phone)
//  Hold a button: the phone sends DRIVE:<left>,<right> (-100..100) every 150 ms.
//  Let go: DRIVE:0,0. The robot also stops by itself if the commands stop (watchdog in the firmware).
//  Hold "spray": POMPA:<ms> every 150 ms; let go: POMPA:0.
//  Needs robot firmware v1.3 or newer. The robot answers MANUAL on its first accepted DRIVE.
//  Students do not need to edit this file.
// =====================================================================
const KECEPATAN = { pelan: 40, sedang: 65, cepat: 90 };          // % of full manual power
// Direction -> [left wheel factor, right wheel factor] (multiplied by the speed)
const ARAH = {
  f: [1, 1], b: [-1, -1], l: [-0.8, 0.8], r: [0.8, -0.8],       // forward, back, spin left, spin right
  fl: [0.4, 1], fr: [1, 0.4], bl: [-0.4, -1], br: [-1, -0.4],   // gentle curves
};
const JEDA_KIRIM_MS = 150;       // must stay well under the firmware watchdog (500 ms)
const JEDA_SENSOR_MS = 700;
const BATAS_SEMPROT_MS = 10000;  // same safety limit as the firmware

export function iniDrive(o) {
  const $ = o.$;
  const el = {
    tab: $("#tab-drive"), status: $("#d-status"), teks: $("#d-status-teks"), baterai: $("#d-baterai"),
    pad: $("#dpad"), semprot: $("#d-semprot"), info: $("#d-semprot-info"), reset: $("#d-semprot-reset"),
    kec: document.querySelectorAll("#d-kecepatan button"), sensor: document.querySelectorAll("#d-sensor i"),
  };
  let kec = "sedang";
  try { const s = localStorage.getItem("biodetect_drive_kec"); if (KECEPATAN[s]) kec = s; } catch (e) { /* ignore */ }
  let arah = null, ivArah = null, ivSemprot = null, tampilSemprot = null;
  let mulaiSemprot = 0, totalSemprotMs = 0, semprotAktif = false;
  let manualOk = false, cekVersi = null, sudahMemberiTahuVersi = false;
  const aktifTab = () => document.body.dataset.tab === "drive";

  // ---------- Is driving allowed right now? ----------
  function keadaan() {
    const s = o.keadaan();
    if (!s.bt) return { ok: false, alasan: "Connect the robot first (Robot tab).", jenis: "kunci" };
    if (s.misi) return { ok: false, alasan: "A mission is running. Stop it before driving by hand.", jenis: "kunci" };
    if (s.darurat) return { ok: false, alasan: "Emergency button is pressed. Twist it up first.", jenis: "bahaya" };
    return { ok: true, alasan: "Ready. Hold a button to move. Let go to stop.", jenis: "siap" };
  }

  // ---------- Driving ----------
  function vektor(a) {
    const [fk, fn] = ARAH[a], s = KECEPATAN[kec];
    return [Math.round(s * fk), Math.round(s * fn)];
  }
  function kirimArah() {
    if (!arah) return;
    const [k, n] = vektor(arah);
    o.kirimDrive(`DRIVE:${k},${n}`);
  }
  function tandai(a, hidup) {
    el.pad.querySelectorAll("button[data-d]").forEach((b) => b.classList.toggle("tekan", hidup && b.dataset.d === a));
  }
  function mulaiArah(a) {
    const k = keadaan();
    if (!k.ok) { o.pesan(k.alasan, k.jenis === "bahaya" ? "merah" : "kuning"); return; }
    if (semprotAktif) return;
    if (arah === a) return;
    selesaiArah(false);
    arah = a; tandai(a, true);
    kirimArah();
    ivArah = setInterval(kirimArah, JEDA_KIRIM_MS);
    if (!manualOk && !cekVersi) {         // does this robot understand DRIVE? (firmware v1.3+ answers MANUAL)
      cekVersi = setTimeout(() => {
        cekVersi = null;
        if (!manualOk && !sudahMemberiTahuVersi) {
          sudahMemberiTahuVersi = true;
          o.pesan("The robot did not answer. Its software may be older than v1.3 (no manual driving). Ask the mentor.", "kuning");
        }
      }, 1500);
    }
  }
  function selesaiArah(kirimNol = true) {
    clearInterval(ivArah); ivArah = null;
    const tadi = arah; arah = null; tandai(tadi, false);
    if (tadi && kirimNol) o.kirimDrive("DRIVE:0,0");
  }

  // ---------- Spraying ----------
  function tulisSemprot() {
    const ms = totalSemprotMs + (semprotAktif ? performance.now() - mulaiSemprot : 0);
    const ml = (ms / 1000) * (Number(o.debit()) || 0);
    el.info.textContent = `Sprayed: ${(ms / 1000).toFixed(1)} s (about ${ml.toFixed(ml < 10 ? 1 : 0)} ml)`;
  }
  function mulaiSemprotTahan() {
    const k = keadaan();
    if (!k.ok) { o.pesan(k.alasan, k.jenis === "bahaya" ? "merah" : "kuning"); return; }
    if (semprotAktif) return;
    selesaiArah(true);
    semprotAktif = true; mulaiSemprot = performance.now();
    el.semprot.classList.add("tekan");
    const kirimPompa = () => {
      if (performance.now() - mulaiSemprot >= BATAS_SEMPROT_MS) {
        selesaiSemprot(); o.pesan("Spray limit is 10 seconds. Let go, then press again.", "kuning"); return;
      }
      o.kirimDrive("POMPA:400");
    };
    kirimPompa();
    ivSemprot = setInterval(kirimPompa, JEDA_KIRIM_MS);
    tampilSemprot = setInterval(tulisSemprot, 100);
  }
  function selesaiSemprot(kirimNol = true) {
    if (!semprotAktif) return;
    clearInterval(ivSemprot); clearInterval(tampilSemprot);
    totalSemprotMs += performance.now() - mulaiSemprot;
    semprotAktif = false;
    el.semprot.classList.remove("tekan");
    if (kirimNol) o.kirimDrive("POMPA:0");
    tulisSemprot();
  }

  function hentikan() { selesaiArah(true); selesaiSemprot(true); }

  // ---------- Buttons (touch and mouse) ----------
  function pasangTahan(tombol, mulai, selesai) {
    tombol.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      try { tombol.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      mulai();
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((ev) => tombol.addEventListener(ev, selesai));
    tombol.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  el.pad.querySelectorAll("button[data-d]").forEach((b) => {
    const a = b.dataset.d;
    if (a === "stop") {
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); hentikan(); o.kirimDrive("DRIVE:0,0"); });
      b.addEventListener("contextmenu", (e) => e.preventDefault());
    } else pasangTahan(b, () => mulaiArah(a), () => { if (arah === a) selesaiArah(true); });
  });
  pasangTahan(el.semprot, mulaiSemprotTahan, () => selesaiSemprot(true));
  el.reset.addEventListener("click", (e) => { e.preventDefault(); totalSemprotMs = 0; if (semprotAktif) mulaiSemprot = performance.now(); tulisSemprot(); });

  // Keyboard (handy for testing on a laptop): arrows or WASD
  const TOMBOL = { arrowup: "f", w: "f", arrowdown: "b", s: "b", arrowleft: "l", a: "l", arrowright: "r", d: "r" };
  document.addEventListener("keydown", (e) => {
    if (!aktifTab() || e.repeat || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const a = TOMBOL[e.key.toLowerCase()];
    if (a) { e.preventDefault(); mulaiArah(a); }
    else if (e.key === " ") { e.preventDefault(); mulaiSemprotTahan(); }
  });
  document.addEventListener("keyup", (e) => {
    const a = TOMBOL[e.key.toLowerCase()];
    if (a && arah === a) selesaiArah(true);
    else if (e.key === " ") selesaiSemprot(true);
  });

  // Speed
  function tulisKec() {
    el.kec.forEach((b) => { const on = b.dataset.k === kec; b.setAttribute("aria-checked", on); b.classList.toggle("pilih", on); });
  }
  el.kec.forEach((b) => b.addEventListener("click", () => {
    kec = b.dataset.k; tulisKec();
    try { localStorage.setItem("biodetect_drive_kec", kec); } catch (e) { /* ignore */ }
  }));
  tulisKec();

  // Safety nets: leaving the page, hiding the app, or a lost touch always stops the robot
  document.addEventListener("visibilitychange", () => { if (document.hidden) hentikan(); });
  window.addEventListener("blur", hentikan);
  window.addEventListener("pagehide", hentikan);

  // ---------- Robot messages and line-sensor view ----------
  o.pendengar.add((m) => {
    if (m === "MANUAL") { manualOk = true; clearTimeout(cekVersi); cekVersi = null; }
    else if (m.startsWith("SENSOR:")) {
      const s = m.slice(7);
      el.sensor.forEach((p, i) => p.classList.toggle("hitam", s[i] === "1"));
    }
  });
  setInterval(() => {
    const k = keadaan();
    if (aktifTab() && k.ok && !arah && !semprotAktif && !document.hidden) o.kirim("SENSOR?").catch(() => {});
  }, JEDA_SENSOR_MS);

  // ---------- Screen state (called by app.js) ----------
  function perbarui() {
    const k = keadaan(), s = o.keadaan();
    el.status.dataset.s = k.jenis;
    el.teks.textContent = k.alasan;
    el.pad.dataset.kunci = k.ok ? "0" : "1";
    el.semprot.dataset.kunci = k.ok ? "0" : "1";
    el.semprot.setAttribute("aria-disabled", !k.ok);
    el.pad.querySelectorAll("button").forEach((b) => b.setAttribute("aria-disabled", !k.ok));
    el.baterai.textContent = s.mV ? (s.mV / 1000).toFixed(1) + " V" : "– V";
    el.baterai.dataset.s = !s.mV ? "" : s.mV < 9600 ? "bahaya" : s.mV < 10500 ? "waspada" : "ok";
    if (!s.bt) { manualOk = false; el.sensor.forEach((p) => p.classList.remove("hitam")); }
    if (!k.ok) hentikan();
  }
  tulisSemprot();
  return { hentikan, perbarui };
}
