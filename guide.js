// =====================================================================
//  BIODETECT Agrobot — GUIDE (step-by-step, interactive)
//  One module used by BOTH the phone app and the dashboard.
//  Ticks are saved on the device (localStorage), so each device keeps its own progress.
//  Students do not need to edit this file.
// =====================================================================
import { ATURAN_BAWAAN } from "./config.js";
const KUNCI = "biodetect_guide_v1";
const KUNCI_MISI = "biodetect_runbook_v1";
const IK = (n) => `<svg class="ik" aria-hidden="true"><use href="ikon.svg#i-${n}"/></svg>`;
const PERANGKAT = {
  robot: ["Robot", "bot"],
  hp: ["Phone app", "smartphone"],
  dash: ["Dashboard", "monitor"],
  tm: ["Teachable Machine", "cpu"],
};
const TM_URL = "https://teachablemachine.withgoogle.com/";

// Each stage: id, title, short (for the flow strip), why, steps [{id, di, text}], buka [{di, tab, label}], tips [text]
const TAHAP = [
  { id: "t0", judul: "Get ready", pendek: "Prepare", icon: "check",
    why: "Five minutes of checking saves a lot of trouble later.",
    langkah: [
      { id: "a", di: "robot", t: "Charge the robot battery. Switch the robot <b>off</b> while you prepare." },
      { id: "b", di: "robot", t: "Fill the tank with <b>plain water</b> up to the marked line. There is no tank sensor, so always check with your eyes before every test." },
      { id: "c", di: "robot", t: "Twist the red <b>emergency button</b> until it pops up. A pressed button stops the robot." },
      { id: "d", di: "robot", t: "Put the phone in the holder on the pole. The back camera must look at the plant." },
      { id: "e", di: "robot", t: "Stick the tape line on the floor. Put each plant on its floor marker." },
      { id: "f", di: "hp", t: "On the phone, open <b>Chrome</b>. Turn on <b>Bluetooth</b> and <b>Location</b>. Allow the camera." },
    ],
    tips: ["Safety first: keep hands away from wheels and the nozzle when the robot is on.", "Use water only while testing. The real biopesticide is handled by the biopesticide mentor."],
  },
  { id: "t1", judul: "Connect the robot", pendek: "Connect", icon: "bluetooth",
    why: "The phone gives orders to the robot over Bluetooth.",
    langkah: [
      { id: "a", di: "robot", t: "Switch the robot <b>on</b>." },
      { id: "b", di: "hp", t: "Open the <b>Robot</b> tab and tap <b>Connect Robot</b>." },
      { id: "c", di: "hp", t: "Choose <b>BIODETECT-ROBOT</b> in the list." },
      { id: "d", di: "hp", t: "Check the status tiles: Bluetooth says <b>Connected</b> and the battery shows a voltage." },
    ],
    buka: [{ di: "hp", tab: "robot", label: "Open Robot tab" }],
    tips: ["Robot not in the list? Switch it off and on, and check that Bluetooth and Location are on.", "If the tile <b>Emergency button</b> says Pressed, twist the red button up first."],
  },
  { id: "t2", judul: "Test the robot", pendek: "Test", icon: "sliders-horizontal",
    why: "Check that every part works before you run a real mission.",
    langkah: [
      { id: "a", di: "hp", t: "Open the <b>Calibrate</b> tab. Lift the robot or give it space, then tap <b>Test motors</b>. The wheels should turn for a moment." },
      { id: "b", di: "hp", t: "Tap <b>Spray 1 second</b> with the nozzle pointing at a cup or tray. Water should come out." },
      { id: "c", di: "hp", t: "Tap <b>Read line sensors</b> and move the robot over the tape. The left, middle and right values change." },
      { id: "d", di: "hp", t: "Measure the pump flow: aim the nozzle into a measuring cup, tap <b>Spray 10 seconds</b>, then read the volume. Flow = volume ÷ 10. Type it in <b>Pump flow</b>." },
      { id: "e", di: "hp", t: "Tick <b>Allow Start/Stop from the dashboard</b> if the dashboard may start the robot. Tap <b>Save Settings</b>." },
    ],
    buka: [{ di: "hp", tab: "kalibrasi", label: "Open Calibrate tab" }],
    tips: ["Nothing moves? Check the emergency button and the battery tile.", "Line sensors read the wrong way round? Tell the mentor (a setting in the robot program)."],
  },
  { id: "t3", judul: "Collect photos", pendek: "Photos", icon: "camera",
    why: "The model learns from your photos. Good photos give a good model.",
    langkah: [
      { id: "a", di: "hp", t: "Open the <b>Photos</b> tab. Use the <b>back camera</b>, the same camera the robot uses." },
      { id: "b", di: "hp", t: "Choose the <b>plant code</b> (for example S03 or K03)." },
      { id: "c", di: "hp", t: "Look at the leaves with a magnifier. Choose the class: <b>healthy</b>, <b>aphids</b> (only if you can SEE the aphid colony) or <b>background</b> (no plant)." },
      { id: "d", di: "hp", t: "Tap <b>Take Photo</b>. Take photos from 4 sides of the plant." },
      { id: "e", di: "hp", t: "Delete blurry or wrongly labelled photos with <b>Delete</b>." },
      { id: "f", di: "hp", t: "Reach the targets: <b>150 healthy, 150 aphids, 80 background</b>. Keep the classes balanced." },
    ],
    buka: [{ di: "hp", tab: "foto", label: "Open Photos tab" }, { di: "dash", tab: "dataset", label: "See photo counts" }],
    tips: ["Take photos at the same time of day, in the same shady place.", "Plants S07, S08, K07 and K08 are <b>test plants</b>. Their photos are never used for training."],
  },
  { id: "t4", judul: "Train the model", pendek: "Train", icon: "cpu",
    why: "Teachable Machine turns your photos into a model that can tell aphids from healthy leaves.",
    langkah: [
      { id: "a", di: "dash", t: "Open the <b>Dataset</b> page and tap <b>Download for training (ZIP)</b>. Unzip it. You get one folder per class." },
      { id: "b", di: "tm", t: "Open Teachable Machine, choose <b>Image Project → Standard</b>. Make 3 classes named <b>sehat</b>, <b>kutu_daun</b> and <b>latar</b>. (These exact names are needed by the app.)" },
      { id: "c", di: "tm", t: "Upload each folder into the class with the same name. Click <b>Train Model</b>." },
      { id: "d", di: "tm", t: "Click <b>Export Model → Tensorflow.js → Upload my model</b>. Copy the link." },
    ],
    buka: [{ di: "dash", tab: "dataset", label: "Open Dataset page" }, { di: "tm", url: TM_URL, label: "Open Teachable Machine" }],
    tips: ["Training needs internet and a laptop. Do it once, then the phone keeps the model.", "In the app, <b>sehat</b> = healthy, <b>kutu_daun</b> = aphids and <b>latar</b> = background."],
  },
  { id: "t5", judul: "Load the model on the phone", pendek: "Model", icon: "cpu",
    why: "The phone must hold the model so the robot can decide by itself, even without internet.",
    langkah: [
      { id: "a", di: "hp", t: "Open the <b>Model</b> tab and paste the link." },
      { id: "b", di: "hp", t: "Tap <b>Load &amp; Save Model</b>. The <b>Model</b> light at the top turns on." },
      { id: "c", di: "hp", t: "Point the camera at a plant and tap <b>Guess Now</b>. Check that the guess makes sense." },
      { id: "d", di: "dash", t: "Open <b>Evaluation</b>, paste the same link and tap <b>Test Model</b>. This gives <b>H1 Model accuracy</b> on the test plants (target ≥ 85%)." },
    ],
    buka: [{ di: "hp", tab: "model", label: "Open Model tab" }, { di: "dash", tab: "evaluasi", label: "Open Evaluation page" }],
    tips: ["Load the model once while online. After that it works offline.", "Accuracy below 85%? Take more photos of the class the model gets wrong, then train again."],
  },
  { id: "t6", judul: "Run a mission", pendek: "Mission", icon: "route",
    why: "You will do this again and again, so it has its own complete runbook at the top of this page.",
    langkah: [
      { id: "a", di: "hp", t: "Open the <b>Mission runbook</b> and follow it from the first phase to the last. It covers the course, connecting, checks, the run itself, problems, and the finish." },
    ],
    buka: [{ di: "web", runbook: true, label: "Go to Mission runbook" }],
    tips: ["For H3 (liquid saved), run the same plants twice: once <b>Adaptive</b>, once <b>Spray all</b>."],
  },
  { id: "t7", judul: "Watch and check the results", pendek: "Results", icon: "chart-column",
    why: "The dashboard shows what the robot did, and whether the project targets are reached.",
    langkah: [
      { id: "a", di: "dash", t: "Open the <b>Live</b> page on a laptop. The robot phone must say <b>Online</b>." },
      { id: "b", di: "dash", t: "Watch the plants appear with the model's guess and the spray decision." },
      { id: "c", di: "dash", t: "Open <b>Results</b>. Choose the mission and read <b>H1, H2, H3</b>. Green means the target is reached." },
      { id: "d", di: "dash", t: "Tap <b>Download table (Excel/CSV)</b> to keep the numbers for the report." },
    ],
    buka: [{ di: "dash", tab: "langsung", label: "Open Live page" }, { di: "dash", tab: "hasil", label: "Open Results page" }],
    tips: ["Dashboard says Offline? The phone needs internet and the BIODETECT app must stay open.", "A target “Not reached yet” is not a failure. It tells you what to improve."],
  },
  { id: "t8", judul: "Pitching day", pendek: "Pitch", icon: "presentation",
    why: "You run everything yourselves. Prepare so that nothing surprises you.",
    langkah: [
      { id: "a", di: "robot", t: "Charge the robot, the phone and the laptop. Bring a power bank." },
      { id: "b", di: "hp", t: "Open the app once while online so everything is saved on the phone. The robot works without internet." },
      { id: "c", di: "robot", t: "Do a quick test: connect, test motors, spray 1 second, run a 2-plant mission." },
      { id: "d", di: "dash", t: "On the laptop, open the dashboard and tap <b>Presentation mode</b>. Press <b>Esc</b> to leave." },
      { id: "e", di: "dash", t: "Backup plan: if the robot has a problem, use the <b>Demo</b> page. Upload plant photos and the model shows the decision the robot would take." },
    ],
    buka: [{ di: "dash", tab: "hasil", label: "Open Results page" }, { di: "dash", tab: "demo", label: "Open Demo page" }],
    tips: ["Say honestly what is proven by tests and what is not. The effect of the biopesticide is tested by the biopesticide mentor."],
  },
];


// ---------------------------------------------------------------------
//  MISSION RUNBOOK: repeated every run. Ticks can be cleared with "New run".
//  Facts come from app.js (mission logic) and the robot firmware:
//  line following, plant marker = all 3 sensors black, give-up after ~15 s, pump max 10 s.
// ---------------------------------------------------------------------
const MISI = [
  { id: "r1", judul: "Set up the course", pendek: "Course", icon: "route",
    why: "A good course is half of a good mission. Do this before you switch anything on.",
    langkah: [
      { id: "a", di: "robot", t: "Stick one tape line on a flat floor that is not shiny. It can be straight or gently curved.",
        ok: "The line is continuous, with no gaps or lifted corners." },
      { id: "b", di: "robot", t: "At every plant, stick a short <b>cross tape</b> over the line, like a plus sign (+). This is the <b>plant marker</b>. The robot stops when all three line sensors see black.",
        ok: "One cross marker per plant, and a clear straight line between markers." },
      { id: "c", di: "robot", t: "Put each plant beside its marker on the <b>right side</b> of the robot (the camera side). The camera should be 150–250 mm from the plant. 200 mm or more is safest so the wheels do not touch the pot." },
      { id: "d", di: "robot", t: "Number the plants in driving order on little cards: <b>plant 1 = the first marker the robot reaches</b>. You need these numbers later." },
      { id: "e", di: "robot", t: "Check the light: even shade, no sun spot on the leaves, same kind of light as when you took the training photos." },
      { id: "f", di: "robot", t: "Fill the tank with <b>plain water</b> up to the marked line. There is no tank sensor, so look with your own eyes." },
      { id: "g", di: "robot", t: "Put the robot <b>on the line, before marker 1</b>, pointing forward. The phone must be in the holder with the back camera facing the plant side. Keep the floor around it clear." },
    ],
    tips: ["The robot gives up after about 15 seconds without finding a marker, so do not put markers too far apart.", "Assumptions to confirm with the mentor: tape width about 18–20 mm, sensors 5–10 mm above the floor."],
  },
  { id: "r2", judul: "Power up and connect", pendek: "Connect", icon: "bluetooth",
    why: "The phone must hold a safe connection to the robot, and the model must be ready.",
    langkah: [
      { id: "a", di: "robot", t: "Twist the red <b>emergency button</b> up until it pops out. Then switch the robot <b>on</b>.", ok: "A short beep." },
      { id: "b", di: "hp", t: "Open the <b>BIODETECT</b> app from the home screen. Keep the screen on and Bluetooth on." },
      { id: "c", di: "hp", t: "<b>Robot</b> tab → <b>Connect Robot</b> → choose <b>BIODETECT-ROBOT</b>.",
        ok: "The <b>Robot</b> light at the top turns green. Bluetooth says <b>Connected</b>.",
        jika: "Not in the list? Switch the robot off and on, and check Bluetooth and Location." },
      { id: "d", di: "hp", t: "Read the status tiles.", ok: "Battery shows a voltage with a green tick. <b>Emergency</b> says <b>Safe</b>. <b>Tank</b> says <b>Check by eye</b> (that is normal).",
        jika: "Battery red or orange: charge it before the mission. Emergency says Pressed: twist the red button up." },
      { id: "e", di: "hp", t: "Check the <b>Model</b> light at the top.", ok: "The Model light is on. The model is saved on the phone and loads by itself when the app opens.",
        jika: "Light is grey: open the <b>Model</b> tab, paste the link, tap <b>Load &amp; Save Model</b> (internet needed once)." },
      { id: "f", di: "dash", t: "Optional: open the dashboard <b>Live</b> page on the laptop.", ok: "Robot phone says <b>Online</b>.", jika: "Offline: turn on mobile data on the phone and keep the app open." },
    ],
    buka: [{ di: "hp", tab: "robot", label: "Open Robot tab" }, { di: "hp", tab: "model", label: "Open Model tab" }, { di: "dash", tab: "langsung", label: "Open Live page" }],
  },
  { id: "r3", judul: "Quick pre-flight check (1 minute)", pendek: "Check", icon: "gauge",
    why: "One minute here finds most problems before the robot drives away.",
    langkah: [
      { id: "a", di: "hp", t: "<b>Calibrate</b> tab → <b>Test motors</b>. Keep hands clear.", ok: "The wheels turn for a moment.", jika: "Nothing moves: check the emergency button and the battery tile." },
      { id: "b", di: "hp", t: "Put the robot on the tape and tap <b>Read line sensors</b>.", ok: "On the line it reads <b>0 - 1 - 0</b> (middle sensor black). On a cross marker it reads <b>1 - 1 - 1</b>.",
        jika: "Always 0-0-0, or the numbers look reversed? Tell the mentor (sensor height or the robot program setting)." },
      { id: "c", di: "hp", t: "Tap <b>Spray 1 second</b> with the nozzle over a tray.", ok: "Water comes out for about 1 second." },
      { id: "d", di: "hp", t: "Check the <b>Adaptive spray rules</b> on the same tab. Defaults: short spray from <b>" + Math.round(ATURAN_BAWAAN.ambangRendah * 100) + "%</b> for " + ATURAN_BAWAAN.msSingkat + " ms, full spray from <b>" + Math.round(ATURAN_BAWAAN.ambangTinggi * 100) + "%</b> for " + ATURAN_BAWAAN.msPenuh + " ms. The pump flow must be the value you measured. Tap <b>Save Settings</b> if you changed something." },
      { id: "e", di: "hp", t: "Tick <b>Allow Start/Stop from the dashboard</b> only if the dashboard will start the mission." },
      { id: "f", di: "hp", t: "Open the <b>Mission</b> tab and look at the camera picture.", ok: "The plant is inside the frame and the leaves are sharp. It is the <b>back</b> camera.",
        jika: "Plant too small or blurry: move the plant or robot. Wrong camera: do not switch during a mission; switch before." },
    ],
    buka: [{ di: "hp", tab: "kalibrasi", label: "Open Calibrate tab" }, { di: "hp", tab: "misi", label: "Open Mission tab" }],
  },
  { id: "r4", judul: "Set up the mission", pendek: "Setup", icon: "sliders-horizontal",
    why: "These three settings decide what the robot does and how it is scored.",
    langkah: [
      { id: "a", di: "hp", t: "On the <b>Mission</b> tab, set <b>Number of plants</b> = the number of cross markers on your line (1–30)." },
      { id: "b", di: "hp", t: "Choose the <b>Mode</b>: <b>Adaptive</b> for the real test (the model decides). <b>Spray all</b> is the comparison run (it sprays every plant)." },
      { id: "c", di: "hp", t: "Type the plant numbers that are <b>REALLY infested</b> (from your notes), for example <b>2,5,7</b>. Type <b>0</b> if all are healthy. Leave it empty only if you do not want scoring.",
        ok: "Fill this in <b>before</b> the robot runs. It is the truth that H2 (targeting accuracy) is scored against.", jika: "Never fill it in after you see the robot's guesses." },
      { id: "d", di: "dash", t: "Optional: keep the dashboard <b>Live</b> page open to watch." },
      { id: "e", di: "robot", t: "Last look: water to the line, tape clear, robot on the line before marker 1, emergency button within reach. Everyone steps back." },
    ],
    buka: [{ di: "hp", tab: "misi", label: "Open Mission tab" }],
  },
  { id: "r5", judul: "Start and watch", pendek: "Run", icon: "play",
    why: "From now on the robot works by itself. Your job is to watch and be ready to stop it.",
    langkah: [
      { id: "a", di: "hp", t: "Tap <b>START</b> (or <b>Start</b> on the dashboard, if allowed).", ok: "The status bar shows three steps: <b>Drive → Detect → Spray</b> and a message like “Driving to plant 1 of 5…”.",
        jika: "“Connect the robot first” or “Load the model first”: go back to the connect phase." },
      { id: "b", di: "hp", t: "For every plant you will see the same cycle (see the picture above). The robot stops at the marker, the phone waits about 1 second, takes a photo, the model guesses, and the phone decides." },
      { id: "c", di: "hp", t: "A card appears for each plant with the photo, the guess (healthy / aphids / background), the confidence %, and the decision. The counters <b>Sprayed</b>, <b>Skipped</b> and <b>Liquid</b> go up." },
      { id: "d", di: "robot", t: "Do not touch the robot, the plants or the phone. Do not switch cameras. The app keeps the screen awake by itself; keep Chrome in front." },
      { id: "e", di: "dash", t: "On the dashboard <b>Live</b> page the same cards appear a few seconds later (needs internet)." },
    ],
    buka: [{ di: "hp", tab: "misi", label: "Open Mission tab" }, { di: "dash", tab: "langsung", label: "Open Live page" }],
    tips: ["Your hand should stay near the red <b>EMERGENCY STOP</b> bar or the red button on the robot."],
  },
  { id: "r7", judul: "Mission finished", pendek: "Finish", icon: "chart-column",
    why: "Check what happened and save the numbers while you remember the details.",
    langkah: [
      { id: "a", di: "hp", t: "Wait for the message.", ok: "“Mission complete. Total liquid ≈ … ml.” and a green message. The robot stays at the last marker." },
      { id: "b", di: "hp", t: "Compare every card with the truth. Write down the wrong ones: plant number, what the model said, what was real." },
      { id: "c", di: "dash", t: "Open <b>Results</b> on the dashboard and pick the newest mission (top of the list). Read <b>H2 Targeting accuracy</b> and <b>H3 Liquid saved</b>.",
        ok: "Green = target reached. “Not reached yet” just tells you what to improve.", jika: "Nothing there? The phone needs internet to send the data. It sends by itself when it is online again." },
      { id: "d", di: "dash", t: "Tap <b>Download table (Excel/CSV)</b> and save it with the date in the file name." },
      { id: "e", di: "robot", t: "Comparison run: put the robot back at the start, refill the water to the line, set the mode to <b>Spray all</b>, use the same plants in the same order, and run again. Measure the real water used with the pump flow value." },
      { id: "f", di: "robot", t: "Write in your notebook: date, number of plants, mode, light, camera distance, who ran it, and any problems." },
    ],
    buka: [{ di: "dash", tab: "hasil", label: "Open Results page" }],
  },
  { id: "r8", judul: "Shut down and reset", pendek: "Reset", icon: "power",
    why: "Leave everything ready for the next run.",
    langkah: [
      { id: "a", di: "robot", t: "Switch the robot <b>off</b>." },
      { id: "b", di: "robot", t: "Empty or refill the tank for the next run. Charge the robot battery and the phone." },
      { id: "c", di: "robot", t: "Take the plants back to their shade. Keep the tape and the number cards for next time." },
      { id: "d", di: "hp", t: "Tap <b>New run</b> at the top of the runbook to clear the ticks for the next mission." },
    ],
  },
];

// Problems DURING a mission: what the app says, what it means, what to do
const MASALAH_MISI = [
  ["I need to stop NOW", "Anything looks unsafe.", "Tap the red <b>EMERGENCY STOP</b> bar, or <b>Stop</b> on the dashboard, or press the red button on the robot. The robot stops and the pump turns off."],
  ["“Emergency button pressed”", "Someone pressed the red button.", "Twist it up. Check that the tile says <b>Safe</b>. Then start a <b>new</b> mission."],
  ["“Robot Bluetooth disconnected”", "The phone lost the robot. The robot stops by itself.", "Check that the robot is on and near the phone. Tap <b>Connect Robot</b> again. Start a new mission."],
  ["“Robot cannot find the plant marker (check the line)”", "About 15 seconds passed without a marker.", "Look for a broken line, a shiny floor, a missing cross marker or a sensor that is too high. Use <b>Read line sensors</b>. Fix it and start again."],
  ["“The robot did not answer (timed out)”", "The robot did not report back in time.", "Tap STOP. Check the battery and the connection. Reconnect and start a new mission."],
  ["The robot leaves the line", "Sensors or speed are not right.", "Stop it. Check <b>Read line sensors</b> and the floor. Ask the mentor about sensor direction or speed. Do not fix it during a mission."],
  ["Water does not come out", "No tank sensor, so the tank may be empty, or a tube may be blocked.", "Stop. Check the tank by eye and the tubes. Test with <b>Spray 1 second</b>."],
  ["Nothing was sprayed on a plant that has aphids", "The model's confidence was under the short-spray rule, or it guessed healthy.", "Let the mission finish. Note the plant and its confidence. Later add more photos of that kind of plant and train again."],
  ["The mission stopped in the middle", "A stopped mission cannot continue.", "Put the robot back before marker 1, refill the water, and start a <b>new</b> mission from plant 1. The stopped one stays saved as “stopped”."],
];

const MASALAH = [
  ["“Web Bluetooth not available”", "You are not in Chrome, or Chrome is old.", "Open the app in the newest Google Chrome."],
  ["Robot is not in the Bluetooth list", "Robot is off, or Location / Nearby devices is not allowed.", "Switch the robot on. Allow Location and “Nearby devices” for Chrome."],
  ["Camera is black", "Camera permission was denied.", "Tap the padlock next to the address → Permissions → Camera → Allow."],
  ["Dashboard says the robot phone is Offline", "The phone has no internet, or the app is closed.", "Turn on mobile data. Open the BIODETECT app on the phone."],
  ["“Firebase is not set up”", "The mentor has not filled in config.js yet.", "Ask the mentor. The robot can still work without it."],
  ["Model does not load", "Wrong link, or it was never loaded while online.", "Paste the link again from Teachable Machine while online."],
  ["Robot stops: “marker not found”", "Tape broken, shiny floor, or sensor too high.", "Fix the tape. Keep the sensor 5–10 mm above the floor."],
  ["The app does not show the newest version", "The phone keeps an old copy.", "Close the app and open it again while online (sometimes twice)."],
];

const ALAT = (typeof localStorage !== "undefined") ? localStorage : null;
const muat = (k) => { try { return JSON.parse(ALAT.getItem(k)) || {}; } catch { return {}; } };
const simpan = (k, o) => { try { ALAT.setItem(k, JSON.stringify(o)); } catch { /* storage blocked: ticks stay in memory only */ } };

function peta() {
  return `<div class="peta-sistem" role="img" aria-label="System map: the robot phone talks to the robot by Bluetooth, and sends data to the cloud for the dashboard. Without internet, the phone and the robot still work.">
    <div class="p-kotak">${IK("smartphone")}<b>Robot phone</b><span>camera + model + decision</span></div>
    <div class="p-garis"><i>Bluetooth</i></div>
    <div class="p-kotak">${IK("bot")}<b>Robot</b><span>drives, stops, sprays</span></div>
    <div class="p-garis redup"><i>Internet (optional)</i></div>
    <div class="p-kotak redup">${IK("monitor")}<b>Cloud + Dashboard</b><span>watch + Start / Stop</span></div>
  </div>
  <p class="kecil" style="margin-top:var(--j2)"><b>No internet?</b> The phone and the robot still work. The cloud is only for watching.</p>`;
}

// What happens for EVERY plant during a mission (matches app.js jalankanMisi)
function siklus() {
  const r = ATURAN_BAWAAN;
  const langkah = [
    ["route", "Drive", "The robot follows the tape until all 3 sensors see the cross marker, then stops."],
    ["scan-search", "Detect", "The phone waits about 1 second, takes a photo, and the model guesses: healthy, aphids or background."],
    ["gauge", "Decide", `Aphids ≥ ${Math.round(r.ambangTinggi * 100)}% → full spray (${r.msPenuh} ms). Aphids ≥ ${Math.round(r.ambangRendah * 100)}% → short spray (${r.msSingkat} ms). Otherwise no spray.`],
    ["spray-can", "Spray", "Only if the decision says so. The pump stops by itself after the time."],
    ["chevron-right", "Next plant", "A card is saved, then the cycle repeats until the last plant."],
  ];
  return `<ol class="siklus">${langkah.map((l, i) => `<li><span class="no">${i + 1}</span>${IK(l[0])}<b>${l[1]}</b><span>${l[2]}</span></li>`).join("")}</ol>
    <p class="kecil">These are the default rules. The real values are on the <b>Calibrate</b> tab. “Spray all” mode skips the model and sprays every plant.</p>`;
}

const badge = (di) => PERANGKAT[di] ? `<span class="pb ${di}">${IK(PERANGKAT[di][1])}${PERANGKAT[di][0]}</span>` : "";

// One group of stages with ticks, progress and a reset button. pre = "p" (system) or "r" (mission)
function grup(el, { pre, kunci, tahap, konteks, buka, ke, namaReset, satuan }) {
  let ok = muat(kunci);
  const semua = tahap.flatMap((t) => t.langkah.map((l) => t.id + l.id));
  const tandai = (k) => !!ok[k];
  const pertama = () => semua.find((k) => !tandai(k));
  const tahapDari = (k) => tahap.find((x) => k.startsWith(x.id));
  const Q = (sel) => el.querySelector(sel);

  const tombol = (b) => {
    if (b.url) return `<a class="btn abu" href="${b.url}" target="_blank" rel="noopener">${IK("maximize")} ${b.label}</a>`;
    if (b.runbook) return `<button class="btn abu" data-ke-misi>${IK("chevron-right")} ${b.label}</button>`;
    if (b.di !== konteks) return "";
    return `<button class="btn abu" data-buka="${b.tab}">${IK("chevron-right")} ${b.label}</button>`;
  };
  const stepHtml = (t, l) => `<li><label><input type="checkbox" data-k="${t.id}${l.id}"><span class="teks">${badge(l.di)}<span>${l.t}</span>
      ${l.ok ? `<span class="ada">You should see: ${l.ok}</span>` : ""}${l.jika ? `<span class="jika">If not: ${l.jika}</span>` : ""}</span></label></li>`;

  const html = `
    <div class="kartu" id="${pre}-ringkas">
      <h2>${IK("list-checks")}${satuan.judul}</h2>
      <div class="progres" id="${pre}-bar" style="--n:0;--target:1"><div class="atas"><span id="${pre}-teks">0 of ${semua.length} steps</span><b id="${pre}-persen">0%</b></div><div class="jalur"><i></i></div></div>
      <ol class="alur" id="${pre}-alur">${tahap.map((t, i) => `<li><button data-ke="${t.id}"><span class="no">${i + 1}</span>${t.pendek}</button></li>`).join("")}</ol>
      <div class="baris" style="margin-top:var(--j3)">
        <button class="btn hijau" id="${pre}-lanjut">${IK("play")} Go to my next step</button>
        <button class="btn hantu" id="${pre}-reset">${IK("rotate-cw")}<span> ${namaReset}</span></button>
      </div>
      <p class="kecil" id="${pre}-next" style="margin-top:var(--j2)"></p>
    </div>
    ${tahap.map((t, i) => `
    <details class="tahap" id="${t.id}" data-tahap="${t.id}">
      <summary><span class="no">${i + 1}</span><span class="jdl">${t.judul}</span><span class="ket" data-ket="${t.id}"></span></summary>
      <div class="isi-tahap">
        <p class="why">${t.why}</p>
        ${t.id === "r5" ? `<div class="siklus-kotak"><h3>What happens for every plant</h3>${siklus()}</div>` : ""}
        <ol class="cek">${t.langkah.map((l) => stepHtml(t, l)).join("")}</ol>
        ${t.buka ? `<div class="baris aksi-tahap">${t.buka.map(tombol).join("")}</div>` : ""}
        ${t.tips ? `<ul class="tips">${t.tips.map((x) => `<li>${IK("info")}<span>${x}</span></li>`).join("")}</ul>` : ""}
      </div>
    </details>`).join("")}`;
  const kotak = document.createElement("div"); kotak.innerHTML = html; el.appendChild(kotak);

  function segarkan() {
    const n = semua.filter(tandai).length, tot = semua.length;
    const bar = Q(`#${pre}-bar`); bar.style.setProperty("--n", n); bar.style.setProperty("--target", tot); bar.classList.toggle("penuh", n === tot);
    Q(`#${pre}-teks`).textContent = `${n} of ${tot} steps`;
    Q(`#${pre}-persen`).textContent = Math.round((n / tot) * 100) + "%";
    kotak.querySelectorAll("input[data-k]").forEach((c) => { c.checked = tandai(c.dataset.k); c.closest("li").classList.toggle("selesai", c.checked); });
    tahap.forEach((t) => {
      const sudah = t.langkah.filter((l) => tandai(t.id + l.id)).length, penuh = sudah === t.langkah.length;
      const kt = Q(`[data-ket="${t.id}"]`); kt.textContent = penuh ? "Done" : `${sudah}/${t.langkah.length}`; kt.classList.toggle("ok", penuh);
      Q(`#${t.id}`).classList.toggle("selesai", penuh); Q(`[data-ke="${t.id}"]`).classList.toggle("selesai", penuh);
    });
    const p = pertama(), nx = Q(`#${pre}-next`);
    if (!p) nx.textContent = satuan.selesai;
    else { const t = tahapDari(p), l = t.langkah.find((x) => t.id + x.id === p); nx.innerHTML = `Next: <b>${t.judul}</b> — ${l.t.replace(/<[^>]+>/g, "")}`; }
    Q(`#${pre}-lanjut`).disabled = !p;
  }
  function bukaTahap(id, gulir) {
    kotak.querySelectorAll("details.tahap").forEach((d) => (d.open = d.id === id));
    if (gulir) Q("#" + id).scrollIntoView({ behavior: "smooth", block: "start" });
  }
  kotak.addEventListener("change", (e) => {
    const c = e.target.closest("input[data-k]"); if (!c) return;
    if (c.checked) ok[c.dataset.k] = true; else delete ok[c.dataset.k];
    simpan(kunci, ok); segarkan();
  });
  kotak.addEventListener("click", (e) => {
    const k = e.target.closest("[data-ke]"); if (k) return bukaTahap(k.dataset.ke, true);
    const b = e.target.closest("[data-buka]"); if (b) return buka(b.dataset.buka);
    if (e.target.closest("[data-ke-misi]")) return ke("misi-runbook");
    if (e.target.closest(`#${pre}-lanjut`)) { const p = pertama(); if (p) bukaTahap(tahapDari(p).id, true); return; }
    const rs = e.target.closest(`#${pre}-reset`);
    if (rs) {
      const sp = rs.querySelector("span");
      if (!rs.dataset.yakin) { rs.dataset.yakin = "1"; sp.textContent = " Tap again to clear all ticks"; setTimeout(() => { delete rs.dataset.yakin; sp.textContent = " " + namaReset; }, 4000); return; }
      delete rs.dataset.yakin; sp.textContent = " " + namaReset; ok = {}; simpan(kunci, ok); segarkan(); bukaTahap(tahap[0].id, true);
    }
  });
  segarkan();
  const p0 = pertama(); bukaTahap(p0 ? tahapDari(p0).id : tahap[0].id, false);
  return { bukaTahap };
}

export function muatPanduan(el, opsi = {}) {
  const { konteks = "web", buka = () => {} } = opsi; // konteks: "hp" or "dash"
  el.innerHTML = `
  <div class="panduan">
    <nav class="lompat" aria-label="Guide sections">
      <button data-lompat="misi-runbook">${IK("route")} Mission runbook</button>
      <button data-lompat="panduan-umum">${IK("list-checks")} Whole system, step by step</button>
      <button data-lompat="panduan-masalah">${IK("triangle-alert")} Something is wrong?</button>
    </nav>
    <section id="misi-runbook" class="blok-misi">
      <div class="kartu gelap kepala-runbook">
        <h2>${IK("route")}Mission runbook</h2>
        <p>Use this <b>every time</b> you run the robot: from setting up the course to a finished mission. It assumes the model is already trained and saved on the phone.</p>
      </div>
      <div class="kartu"><h2>${IK("bot")}How the robot handles each plant</h2>${siklus()}</div>
      <div id="g-misi"></div>
      <div class="kartu" style="margin-top:var(--j3)">
        <h2>${IK("octagon-alert")}During the mission: something went wrong?</h2>
        ${MASALAH_MISI.map((m) => `<details class="masalah"><summary>${m[0]}</summary><p><b>Why:</b> ${m[1]}</p><p><b>What to do:</b> ${m[2]}</p></details>`).join("")}
      </div>
    </section>
    <section id="panduan-umum" class="blok-umum">
      <div class="kartu"><h2>${IK("route")}How BIODETECT works</h2>${peta()}
        <p class="petunjuk">Four helpers: ${badge("robot")} ${badge("hp")} ${badge("dash")} ${badge("tm")}. Each step shows <b>where</b> to do it.</p></div>
      <div id="g-umum"></div>
    </section>
    <section id="panduan-masalah" class="kartu" style="margin-top:var(--j3)">
      <h2>${IK("triangle-alert")}Something is wrong?</h2>
      ${MASALAH.map((m) => `<details class="masalah"><summary>${m[0]}</summary><p><b>Why:</b> ${m[1]}</p><p><b>Fix:</b> ${m[2]}</p></details>`).join("")}
      <p class="kecil" style="margin-top:var(--j3)">Still stuck? Press the red emergency button, switch the robot off, and ask the mentor. Do not open the robot while it is on.</p>
    </section>
  </div>`;
  const ke = (id) => { const x = el.querySelector("#" + id); if (x) x.scrollIntoView({ behavior: "smooth", block: "start" }); };
  grup(el.querySelector("#g-misi"), { pre: "r", kunci: KUNCI_MISI, tahap: MISI, konteks, buka, ke, namaReset: "New run",
    satuan: { judul: "This run", selesai: "Run finished. Tap “New run” before the next mission." } });
  grup(el.querySelector("#g-umum"), { pre: "p", kunci: KUNCI, tahap: TAHAP, konteks, buka, ke, namaReset: "Start over",
    satuan: { judul: "Your progress", selesai: "All steps are done. Well done, team!" } });
  el.addEventListener("click", (e) => { const l = e.target.closest("[data-lompat]"); if (l) ke(l.dataset.lompat); });
  // let the host page jump straight to the runbook (for example from the Mission tab)
  el.__keRunbook = () => ke("misi-runbook");
}
