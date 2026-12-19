// =====================================================================
//  BIODETECT Agrobot — DRIVE tab (manual control from the phone)
//  Hold a button: the phone sends DRIVE:<left>,<right> (-100..100) every 150 ms.
//  Let go: DRIVE:0,0. The robot also stops by itself if the commands stop (watchdog in the firmware).
//  Hold "spray": POMPA:<ms> every 150 ms; let go: POMPA:0.
//  Needs robot firmware v1.3 or newer. The robot answers MANUAL on its first accepted DRIVE.
//  v6 (19 Dec): "Turn radius" slider for the curve buttons, stronger spin on the spot ("Spin power" slider),
//  a HORN button (sends KLAKSON; needs firmware v1.4, older firmware just ignores it).
//  Wheel numbers below are PERCENT of manual power; the firmware turns them into PWM (petaManual).
//  Students do not need to edit this file.
// =====================================================================
const KECEPATAN = { pelan: 40, sedang: 65, cepat: 90 };          // % of full manual power
// Wheel factors [left, right] (multiplied by the speed). "k" = how fast the INNER wheel runs compared with the OUTER wheel.
// Spin on the spot and the curves are built in vektor() from the two sliders, so only straight moves are fixed here.
const ARAH = { f: [1, 1], b: [-1, -1] };
// Turn radius slider (0..100): 0 = tightest curve (inner wheel runs backward), 100 = widest curve (inner wheel almost as fast as outer).
// k = K_MIN + (K_MAX - K_MIN) * slider / 100. The slider value is a guess to be tuned on the real robot.
const K_MIN = -0.6, K_MAX = 0.9;
const RADIUS_AWAL = 30;               // default slider position (the old fixed curve was about 80)
const PUTAR_MIN = 80, PUTAR_MAX = 160, PUTAR_AWAL = 140;   // spin power in % of the chosen speed (capped at 100% power)
const MIN_RODA = 10;                  // an inner wheel below this % is switched off (a few % would only heat the motor)
const JEDA_KIRIM_MS = 150;       // must stay well under the firmware watchdog (500 ms)
const JEDA_SENSOR_MS = 700;
const BATAS_SEMPROT_MS = 10000;  // same safety limit as the firmware

export function iniDrive(o) {
  const $ = o.$;
  const el = {
    tab: $("#tab-drive"), status: $("#d-status"), teks: $("#d-status-teks"), baterai: $("#d-baterai"),
    pad: $("#dpad"), semprot: $("#d-semprot"), info: $("#d-semprot-info"), reset: $("#d-semprot-reset"),
    kec: document.querySelectorAll("#d-kecepatan button"), sensor: document.querySelectorAll("#d-sensor i"),
    klakson: $("#d-klakson"), radius: $("#d-radius"), radiusInfo: $("#d-radius-info"), putar: $("#d-putar"), putarInfo: $("#d-putar-info"),
  };
  let kec = "sedang";
  try { const s = localStorage.getItem("biodetect_drive_kec"); if (KECEPATAN[s]) kec = s; } catch (e) { /* ignore */ }
  const angkaTersimpan = (kunci, min, max, awal) => {
    try { const v = Number(localStorage.getItem(kunci)); if (localStorage.getItem(kunci) !== null && Number.isFinite(v) && v >= min && v <= max) return v; } catch (e) { /* ignore */ }
    return awal;
  };
  let radius = angkaTersimpan("biodetect_drive_radius", 0, 100, RADIUS_AWAL);
  let putar = angkaTersimpan("biodetect_drive_putar", PUTAR_MIN, PUTAR_MAX, PUTAR_AWAL);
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
  const batas = (x) => Math.max(-100, Math.min(100, Math.round(x)));
  const kRadius = () => K_MIN + (K_MAX - K_MIN) * radius / 100;
  const roda = (x) => (Math.abs(x) < MIN_RODA ? 0 : batas(x));     // tiny inner-wheel values are switched off
  function vektor(a) {
    const s = KECEPATAN[kec], k = kRadius();
    switch (a) {
      case "l": { const p = batas(s * putar / 100); return [-p, p]; }      // spin left on the spot
      case "r": { const p = batas(s * putar / 100); return [p, -p]; }      // spin right on the spot
      case "fl": return [roda(s * k), s];                                  // forward, curving left (left wheel is the inner one)
      case "fr": return [s, roda(s * k)];
      case "bl": return [roda(-s * k), -s];                                // backward, curving left
      case "br": return [-s, roda(-s * k)];
      default: { const [fk, fn] = ARAH[a]; return [batas(s * fk), batas(s * fn)]; }
    }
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

  // ---------- Horn (firmware v1.4+: the robot plays a funny horn on its buzzer) ----------
  let timerKlakson = null;
  function bunyiKlakson() {
    const k = keadaan();
    if (!k.ok) { o.pesan(k.alasan, k.jenis === "bahaya" ? "merah" : "kuning"); return; }
    o.kirimDrive("KLAKSON");
    el.klakson.classList.add("tekan");
    clearTimeout(timerKlakson);
    timerKlakson = setTimeout(() => el.klakson.classList.remove("tekan"), 250);
  }
  el.klakson.addEventListener("pointerdown", (e) => { e.preventDefault(); bunyiKlakson(); });
  el.klakson.addEventListener("contextmenu", (e) => e.preventDefault());
  el.reset.addEventListener("click", (e) => { e.preventDefault(); totalSemprotMs = 0; if (semprotAktif) mulaiSemprot = performance.now(); tulisSemprot(); });

  // Keyboard (handy for testing on a laptop): arrows or WASD
  const TOMBOL = { arrowup: "f", w: "f", arrowdown: "b", s: "b", arrowleft: "l", a: "l", arrowright: "r", d: "r" };
  document.addEventListener("keydown", (e) => {
    if (!aktifTab() || e.repeat || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const a = TOMBOL[e.key.toLowerCase()];
    if (a) { e.preventDefault(); mulaiArah(a); }
    else if (e.key === " ") { e.preventDefault(); mulaiSemprotTahan(); }
    else if (e.key.toLowerCase() === "h") { e.preventDefault(); bunyiKlakson(); }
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
    kec = b.dataset.k; tulisKec(); tulisRadius(); tulisPutar();
    try { localStorage.setItem("biodetect_drive_kec", kec); } catch (e) { /* ignore */ }
  }));

  // Turn radius and spin power sliders (kept on the phone; the mentor finds the best values on the real robot)
  function tulisRadius() {
    const v = roda(KECEPATAN[kec] * kRadius());          // the real inner-wheel power for the chosen speed
    const dalam = v === 0 ? "inner wheel stopped" : v < 0 ? `inner wheel backward ${-v}%` : `inner wheel ${v}% power`;
    el.radius.value = String(radius);
    el.radiusInfo.textContent = `${radius} · ${dalam}`;
  }
  function tulisPutar() {
    el.putar.value = String(putar);
    el.putarInfo.textContent = `${putar}% · ${batas(KECEPATAN[kec] * putar / 100)}% power`;
  }
  el.radius.addEventListener("input", () => {
    radius = Number(el.radius.value); tulisRadius();
    try { localStorage.setItem("biodetect_drive_radius", String(radius)); } catch (e) { /* ignore */ }
  });
  el.putar.addEventListener("input", () => {
    putar = Number(el.putar.value); tulisPutar();
    try { localStorage.setItem("biodetect_drive_putar", String(putar)); } catch (e) { /* ignore */ }
  });
  tulisKec(); tulisRadius(); tulisPutar();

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
    el.klakson.dataset.kunci = k.ok ? "0" : "1";
    el.klakson.setAttribute("aria-disabled", !k.ok);
    el.pad.querySelectorAll("button").forEach((b) => b.setAttribute("aria-disabled", !k.ok));
    el.baterai.textContent = s.mV ? (s.mV / 1000).toFixed(1) + " V" : "– V";
    el.baterai.dataset.s = !s.mV ? "" : s.mV < 9600 ? "bahaya" : s.mV < 10500 ? "waspada" : "ok";
    if (!s.bt) { manualOk = false; el.sensor.forEach((p) => p.classList.remove("hitam")); }
    if (!k.ok) hentikan();
  }
  tulisSemprot();
  return { hentikan, perbarui };
}
