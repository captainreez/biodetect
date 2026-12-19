// =====================================================================
//  BIODETECT Agrobot — FIRMWARE ESP32-S3 N16R8   v1.0  (10 Des 2026)
//
//  Tugas : menerima perintah dari HP lewat Bluetooth LE, mengikuti garis,
//          berhenti di penanda tanaman, menyalakan pompa, melapor kondisi.
//
//  Dasar : firmware uji-meja 9 Des 2026 (Bluetooth + model sudah lulus uji meja).
//          Protokol Bluetooth TIDAK BERUBAH (app.js dan Guide tetap cocok).
//
//  Saklar MODE_MEJA (di bawah):
//    0 = ROBOT ASLI. Semua keluaran ke perangkat keras sungguhan.      <- untuk dirakit di robot
//    1 = UJI MEJA. Bluetooth ASLI, tetapi motor/pompa/buzzer hanya DICETAK
//        di Serial Monitor, sensor garis TIRUAN, tombol darurat = tombol BOOT.
//
//  Papan  : Tools > Board "ESP32S3 Dev Module" | PSRAM "Disabled" | Flash Size "16MB (128Mb)"
//           Flash Mode "QIO 80MHz" | Partition "16M Flash (3MB APP/9.9MB FATFS)"
//           USB CDC On Boot "Disabled" | Upload Speed 921600 (turunkan ke 460800 bila gagal)
//           Core esp32 versi 3.3.12. Serial Monitor: port bertanda COM, 115200, Newline.
//
//  DAFTAR BUNYI BUZZER (cocokkan dengan Guide):
//    1 bip pendek (0,12 detik) = robot baru menyala (boot)
//    1 bip pendek              = HP baru tersambung
//    1 bip panjang (0,7 detik) = tombol DARURAT ditekan
//    1 bip panjang             = TERSESAT (15 detik tidak menemukan penanda)
//  LED: menyala tetap = HP tersambung | berkedip pelan = menunggu HP.
//
//  STATUS UJI (jujur):
//    - Dikompilasi : lihat laporan kompilasi (arduino-cli, core 3.3.12).
//    - Diuji di robot asli : BELUM. Angka KECEPATAN adalah tebakan untuk motor ±7 V.
// =====================================================================
#define MODE_MEJA 0   // 0 = robot asli, 1 = uji meja (aksi dicetak ke Serial)
#define TANPA_BLE 0   // DIAGNOSA saja: 1 = Bluetooth dimatikan. Normal = 0.
#define VERSI_FIRMWARE "1.0"

#if !TANPA_BLE
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#endif

// ----------------------------- PIN (ESP32-S3) -------------------------
// Peta pin ini sudah dicek ada di papan (foto 9 Des 2026), tetapi BELUM diuji dengan kabel sungguhan.
const int ENA = 4,  IN1 = 5,  IN2 = 6;    // motor kiri
const int ENB = 7,  IN3 = 15, IN4 = 16;   // motor kanan
const int S_KIRI = 1, S_TENGAH = 2, S_KANAN = 8;  // sensor garis (kaki D0)
const int PIN_POMPA = 10;                 // ke modul MOSFET D4184 (WAJIB ada resistor 10 kOhm dari kaki ini ke GND)
#if MODE_MEJA
const int PIN_DARURAT = 0;                // MODE MEJA: tombol BOOT di papan (tekan = LOW)
#else
const int PIN_DARURAT = 11;               // robot asli: tombol darurat merah ke GND
#endif
const int PIN_BUZZER = 12;                // buzzer AKTIF (berbunyi sendiri bila diberi tegangan)
const int PIN_LED = 13;                   // LED status (pakai resistor 330 Ohm)
const int PIN_BATERAI = 9;                // titik tengah pembagi 100k / 22k (ADC1)
// Hindari GPIO 0 (kecuali tombol BOOT di mode meja), 3, 19, 20, 26-32 (flash), 33-37 (PSRAM), 45, 46.

// ----------------------------- SETELAN (boleh disetel mentor) ----------
const int HITAM = HIGH;          // nilai sensor saat di atas garis hitam. Bila robot lari terbalik, ganti jadi LOW.
const int KECEPATAN = 200;       // kecepatan roda saat lurus, 0-255. TEBAKAN untuk suplai ±7 V. BELUM DIUJI.
const int KECEPATAN_BELOK = 70;  // kecepatan roda bagian dalam saat berbelok, 0-255. TEBAKAN. BELUM DIUJI.
const int PWM_MAKS = 220;        // batas atas tenaga ke motor, 0-255 (pelindung motor TT 3-6 V). BELUM DIUJI.
const unsigned long SOFT_START_MS = 300;       // lama roda "menaik pelan" dari diam ke kecepatan penuh (milidetik)
const unsigned long BATAS_MAJU_MS = 15000;     // lama maju tanpa menemukan penanda sebelum TERSESAT (milidetik). HARUS < 20000
const unsigned long BATAS_SEMPROT_MS = 10000;  // pengaman: pompa paling lama menyala (milidetik). HARUS <= 10000
const float FAKTOR_BATERAI = (100.0 + 22.0) / 22.0;  // pembagi tegangan. Kalibrasi: lihat panduan (perintah 'kalibrasi 11.80')
const unsigned long DEBOUNCE_MS = 30;          // tombol darurat harus stabil selama ini agar dianggap benar (milidetik)
const unsigned long BIP_PENDEK_MS = 120;       // lama bip pendek (milidetik)
const unsigned long BIP_PANJANG_MS = 700;      // lama bip panjang (milidetik)

// ---- Bagian di bawah ini JANGAN diubah (terkait aplikasi) ----
const unsigned long STATUS_MS = 2000;          // aplikasi memakai laporan STATUS tiap 2 detik
const unsigned long JEDA_KIRIM_MS = 15;        // jeda antar pesan Bluetooth agar tidak menumpuk
static_assert(BATAS_MAJU_MS < 20000, "BATAS_MAJU_MS harus < 20000: aplikasi menunggu TIBA paling lama 20 detik");
static_assert(BATAS_SEMPROT_MS <= 10000, "BATAS_SEMPROT_MS maksimal 10000");

// --------------------- UUID Bluetooth (sama dengan app.js) -------------
#define UUID_LAYANAN "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define UUID_RX      "6e400002-b5a3-f393-e0a9-e50e24dcca9e"  // HP -> ESP32
#define UUID_TX      "6e400003-b5a3-f393-e0a9-e50e24dcca9e"  // ESP32 -> HP

// ----------------------------- KEADAAN ---------------------------------
enum ModeGerak { DIAM, KELUAR_PENANDA, IKUTI_GARIS, TES };
ModeGerak modeGerak = DIAM;
unsigned long mulaiMaju = 0, tesSampai = 0, pompaSampai = 0, statusTerakhir = 0, buzzerSampai = 0;
unsigned long kirimTerakhir = 0, iklanLagiPada = 0;
bool pompaNyala = false, darurat = false, daruratVirtual = false, menungguIklan = false;
volatile bool tersambung = false;
bool dulunyaTersambung = false;
int hitungPenanda = 0, arahTerakhir = 0;

#if !TANPA_BLE
BLECharacteristic *karTx = nullptr;
#endif
struct Perintah { char sumber; char isi[32]; };   // sumber: 'H' = HP (Bluetooth), 'S' = Serial
QueueHandle_t antrianPerintah;

// ----------------------------- PWM (kompatibel core 2.x dan 3.x) -------
#if ESP_ARDUINO_VERSION_MAJOR >= 3
void pwmSiap() { ledcAttach(ENA, 5000, 8); ledcAttach(ENB, 5000, 8); ledcWrite(ENA, 0); ledcWrite(ENB, 0); }
void pwmTulis(int pin, int v) { ledcWrite(pin, v); }
#else
void pwmSiap() { ledcSetup(0, 5000, 8); ledcAttachPin(ENA, 0); ledcSetup(1, 5000, 8); ledcAttachPin(ENB, 1); }
void pwmTulis(int pin, int v) { ledcWrite(pin == ENA ? 0 : 1, v); }
#endif

// ----------------------------- SENSOR GARIS ----------------------------
#if MODE_MEJA
bool garisVirtual[3] = {false, true, false};   // kiri, tengah, kanan (tiruan, awal 010)
bool autoGaris = true;                         // true: garis tiruan berubah sendiri setelah MAJU
int  baterai_mV = 12000;                       // tiruan
bool sensorHitam(int i) { return garisVirtual[i]; }
#else
const int PIN_SENSOR[3] = {S_KIRI, S_TENGAH, S_KANAN};
bool sensorHitam(int i) { return digitalRead(PIN_SENSOR[i]) == HITAM; }
#endif

// ----------------------------- MOTOR, POMPA, BUZZER --------------------
// kiri/kanan: -255 .. 255. Soft-start: bila roda baru mulai dari diam, tenaga dinaikkan pelan
// selama SOFT_START_MS supaya robot tidak menyentak. Fungsi ini harus dipanggil terus tiap putaran loop.
void motor(int kiri, int kanan) {
  static bool bergerak = false;
  static unsigned long mulaiGerak = 0;
  if (kiri == 0 && kanan == 0) bergerak = false;
  else if (!bergerak) { bergerak = true; mulaiGerak = millis(); }
  unsigned long lewat = millis() - mulaiGerak;
  int persen = (!bergerak || lewat >= SOFT_START_MS) ? 100 : (int)(100UL * lewat / SOFT_START_MS);
  int pk = constrain(abs(kiri), 0, PWM_MAKS) * persen / 100;
  int pn = constrain(abs(kanan), 0, PWM_MAKS) * persen / 100;
#if MODE_MEJA
  static int kiriLama = 12345, kananLama = 12345;           // cetak hanya bila berubah
  if (kiri != kiriLama || kanan != kananLama) {
    kiriLama = kiri; kananLama = kanan;
    const char *arti = (kiri == 0 && kanan == 0) ? "BERHENTI" : (kiri < 0 && kanan < 0) ? "mundur"
                     : (kiri == kanan) ? "lurus" : (kiri < kanan) ? "belok kiri" : "belok kanan";
    Serial.printf("[AKSI] MOTOR kiri=%d kanan=%d (%s)  [PWM nyata maks %d/%d, soft-start %lu ms]\n",
                  kiri, kanan, arti, constrain(abs(kiri), 0, PWM_MAKS), constrain(abs(kanan), 0, PWM_MAKS), SOFT_START_MS);
  }
#else
  digitalWrite(IN1, kiri > 0 ? HIGH : LOW);  digitalWrite(IN2, kiri < 0 ? HIGH : LOW);
  digitalWrite(IN3, kanan > 0 ? HIGH : LOW); digitalWrite(IN4, kanan < 0 ? HIGH : LOW);
  pwmTulis(ENA, pk);
  pwmTulis(ENB, pn);
#endif
}
void berhenti() { motor(0, 0); modeGerak = DIAM; }
void pompaMati() {
#if MODE_MEJA
  if (pompaNyala) Serial.println("[AKSI] POMPA MATI");
#endif
  digitalWrite(PIN_POMPA, LOW);
  pompaNyala = false;
}
void berhentiSemua() { berhenti(); pompaMati(); }
void bunyi(unsigned long ms) {
#if MODE_MEJA
  Serial.printf("[AKSI] BUZZER %lu ms\n", ms);
#endif
  digitalWrite(PIN_BUZZER, HIGH);
  buzzerSampai = millis() + ms;
}

// ----------------------------- KIRIM KE HP (antrean, tidak memblokir) ---
// Pesan disimpan dulu di antrean, lalu dikirim satu per satu oleh layaniKirim() di loop().
// Bila antrean penuh, laporan STATUS dibuang lebih dulu; TIBA / SELESAI_SEMPROT / DARURAT tidak dibuang.
const int KIRIM_MAKS = 12;
struct Keluar { char isi[24]; bool penting; };
Keluar antreanKeluar[KIRIM_MAKS];
int jumlahKeluar = 0;
void kosongkanKirim() { jumlahKeluar = 0; }
void kirim(const String &pesan, bool catat = true) {
  if (catat) Serial.println(String(">> HP: ") + pesan + (tersambung ? "" : "   (HP belum tersambung, tidak terkirim)"));
#if !TANPA_BLE
  if (!tersambung || karTx == nullptr) return;
  bool penting = !pesan.startsWith("STATUS");
  if (jumlahKeluar >= KIRIM_MAKS) {                       // penuh: buang STATUS tertua, kalau tak ada buang yang tertua
    int buang = 0;
    for (int i = 0; i < jumlahKeluar; i++) if (!antreanKeluar[i].penting) { buang = i; break; }
    for (int i = buang; i < jumlahKeluar - 1; i++) antreanKeluar[i] = antreanKeluar[i + 1];
    jumlahKeluar--;
  }
  pesan.toCharArray(antreanKeluar[jumlahKeluar].isi, sizeof(antreanKeluar[jumlahKeluar].isi));
  antreanKeluar[jumlahKeluar].penting = penting;
  jumlahKeluar++;
#endif
}
void layaniKirim(unsigned long kini) {
#if !TANPA_BLE
  if (!tersambung) { kosongkanKirim(); return; }          // pesan lama tak berguna bila HP sudah putus
  if (jumlahKeluar == 0 || karTx == nullptr || kini - kirimTerakhir < JEDA_KIRIM_MS) return;
  karTx->setValue((uint8_t *)antreanKeluar[0].isi, strlen(antreanKeluar[0].isi));
  karTx->notify();
  for (int i = 0; i < jumlahKeluar - 1; i++) antreanKeluar[i] = antreanKeluar[i + 1];
  jumlahKeluar--;
  kirimTerakhir = kini;
#endif
}

int bacaBateraiMv() {
#if MODE_MEJA
  return baterai_mV;
#else
  uint32_t jumlah = 0;                                    // rata-rata 16 bacaan agar angka tidak loncat-loncat
  for (int i = 0; i < 16; i++) jumlah += analogReadMilliVolts(PIN_BATERAI);
  return (int)((jumlah / 16.0f) * FAKTOR_BATERAI + 0.5f);
#endif
}
void kirimStatus(bool catat = true) {
  if (!catat && jumlahKeluar >= 4) return;                // laporan rutin dilewati bila antrean sedang sibuk
  kirim("STATUS:-," + String(darurat ? 1 : 0) + "," + String(bacaBateraiMv()), catat); // tangki "-" = tidak ada sensor
}

// ----------------------------- ANTRIAN PERINTAH ------------------------
void antrikan(char sumber, String isi) {
  isi.trim();
  isi.toUpperCase();
  if (isi.length() == 0 || isi.length() >= sizeof(Perintah::isi)) return;   // kosong atau kepanjangan: abaikan
  Perintah p; p.sumber = sumber;
  isi.toCharArray(p.isi, sizeof(p.isi));
  xQueueSend(antrianPerintah, &p, 0);   // diproses di loop() agar aman
}

// ----------------------------- BLUETOOTH -------------------------------
#if !TANPA_BLE
class PanggilanServer : public BLEServerCallbacks {
  void onConnect(BLEServer *s) { tersambung = true; }
  void onDisconnect(BLEServer *s) { tersambung = false; }
};
class PanggilanRx : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) { antrikan('H', String(c->getValue().c_str())); }
};
#endif

// ----------------------------- SERIAL ----------------------------------
// Perintah protokol (MAJU, SEMPROT:1200, STOP, STATUS?, SENSOR?, TES_MOTOR) bisa diketik di Serial Monitor.
// Perintah khusus MODE MEJA: garis 010 | bat 10500 | otomatis on/off | darurat | lepas | bantuan
// Perintah khusus ROBOT ASLI (untuk mentor): bat? | kalibrasi 11.80
String barisSerial = "";
void bantuanMeja() {
  Serial.println("--- PERINTAH ---");
  Serial.println("Protokol : MAJU | SEMPROT:1200 | STOP | STATUS? | SENSOR? | TES_MOTOR");
#if MODE_MEJA
  Serial.println("Mode meja: garis 010 (kiri,tengah,kanan; 1=hitam) | bat 10500 (mV) | otomatis on/off | darurat | lepas | bantuan");
#else
  Serial.println("Mentor   : bat? (lihat tegangan baterai) | kalibrasi 11.80 (tulis angka multimeter, dapat FAKTOR_BATERAI baru)");
#endif
}
void tanganiBaris(String s) {
  s.trim();
  if (s.length() == 0) return;
  String u = s; u.toUpperCase();
  if (u == "BANTUAN" || u == "HELP" || u == "?") { bantuanMeja(); return; }
#if MODE_MEJA
  if (u.startsWith("GARIS")) {
    String a = s.substring(5); a.trim();
    if (a.length() == 3 && strspn(a.c_str(), "01") == 3) {
      for (int i = 0; i < 3; i++) garisVirtual[i] = (a[i] == '1');
      Serial.println("[MEJA] garis tiruan = " + a);
    } else Serial.println("[MEJA] format: garis 010");
    return;
  }
  if (u.startsWith("BAT")) {
    int v = s.substring(3).toInt();
    if (v >= 6000 && v <= 14000) { baterai_mV = v; Serial.printf("[MEJA] baterai tiruan = %d mV\n", v); }
    else Serial.println("[MEJA] format: bat 10500 (6000-14000)");
    return;
  }
  if (u.startsWith("OTOMATIS")) {
    autoGaris = !u.endsWith("OFF");
    Serial.println(String("[MEJA] garis otomatis ") + (autoGaris ? "ON" : "OFF"));
    return;
  }
  if (u == "DARURAT") { daruratVirtual = true;  Serial.println("[MEJA] darurat tiruan DITEKAN"); return; }
  if (u == "LEPAS")   { daruratVirtual = false; Serial.println("[MEJA] darurat tiruan DILEPAS"); return; }
#else
  if (u == "BAT?") {
    Serial.printf("Pin baterai = %lu mV, baterai = %d mV (FAKTOR_BATERAI %.3f)\n",
                  (unsigned long)analogReadMilliVolts(PIN_BATERAI), bacaBateraiMv(), FAKTOR_BATERAI);
    return;
  }
  if (u.startsWith("KALIBRASI")) {
    float volt = s.substring(9).toFloat();
    int mv = bacaBateraiMv();
    if (volt > 5.0f && volt < 20.0f && mv > 0) {
      Serial.printf("Terbaca %d mV, multimeter %.2f V. Ubah FAKTOR_BATERAI dari %.3f menjadi %.3f lalu unggah ulang.\n",
                    mv, volt, FAKTOR_BATERAI, FAKTOR_BATERAI * (volt * 1000.0f / mv));
    } else Serial.println("Format: kalibrasi 11.80  (angka dari multimeter, dalam Volt)");
    return;
  }
#endif
  antrikan('S', u);
}
void bacaSerial() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') { tanganiBaris(barisSerial); barisSerial = ""; }
    else if (barisSerial.length() < 40) barisSerial += c;
  }
}

// ----------------------------- PERINTAH --------------------------------
bool diPenanda() { return sensorHitam(0) && sensorHitam(1) && sensorHitam(2); }
void prosesPerintah(String p) {
  if (p == "MAJU") {
    if (darurat) { kirim("DARURAT"); return; }
    pompaMati();
    modeGerak = diPenanda() ? KELUAR_PENANDA : IKUTI_GARIS; // bila masih di penanda, keluar dulu
    hitungPenanda = 0;
    mulaiMaju = millis();
    kirim("JALAN");
  } else if (p.startsWith("SEMPROT:")) {
    String angka = p.substring(8);
    if (angka.length() == 0 || angka.length() > 6 || strspn(angka.c_str(), "0123456789") != angka.length()) return; // bukan angka: abaikan
    unsigned long ms = (unsigned long)angka.toInt();
    if (darurat) { kirim("DARURAT"); return; }
    if (ms == 0) { kirim("SELESAI_SEMPROT"); return; }
    ms = min(ms, BATAS_SEMPROT_MS);
    berhenti();                         // robot diam saat menyemprot
    digitalWrite(PIN_POMPA, HIGH);
    pompaNyala = true;
    pompaSampai = millis() + ms;
#if MODE_MEJA
    Serial.printf("[AKSI] POMPA NYALA %lu ms\n", ms);
#endif
  } else if (p == "STOP") {
    berhentiSemua();
    kirim("BERHENTI");
  } else if (p == "STATUS?") {
    kirimStatus();
  } else if (p == "SENSOR?") {
    kirim("SENSOR:" + String((int)sensorHitam(0)) + String((int)sensorHitam(1)) + String((int)sensorHitam(2)));
  } else if (p == "TES_MOTOR") {
    if (darurat) { kirim("DARURAT"); return; }
    pompaMati();
    modeGerak = TES;
    tesSampai = millis() + 600;
  } else {
    Serial.println("[?] perintah tidak dikenal, diabaikan: " + p);   // perintah salah tidak berefek apa pun
  }
}

// ----------------------------- GARIS TIRUAN (hanya MODE MEJA) ----------
// Meniru robot yang berjalan: keluar dari penanda lama (1 detik), lalu tiba di penanda berikut (3 detik).
void garisTiruan(unsigned long kini) {
#if MODE_MEJA
  if (!autoGaris || modeGerak == DIAM || modeGerak == TES) return;
  unsigned long t = kini - mulaiMaju;
  if (modeGerak == KELUAR_PENANDA && t >= 1000 && diPenanda()) {
    garisVirtual[0] = false; garisVirtual[1] = true; garisVirtual[2] = false;   // 010
  } else if (modeGerak == IKUTI_GARIS && t >= 3000 && !diPenanda()) {
    garisVirtual[0] = garisVirtual[1] = garisVirtual[2] = true;                 // 111 = penanda
  }
#endif
}

// ----------------------------- IKUTI GARIS -----------------------------
void ikutiGaris() {
  if (modeGerak == DIAM) return;
  if (modeGerak == TES) {                 // roda maju sebentar (0,6 detik) untuk uji dari aplikasi
    if (millis() >= tesSampai) berhenti(); else motor(KECEPATAN, KECEPATAN);
    return;
  }
  if (millis() - mulaiMaju > BATAS_MAJU_MS) { berhenti(); kirim("TERSESAT"); bunyi(BIP_PANJANG_MS); return; }

  bool L = sensorHitam(0);
  bool C = sensorHitam(1);
  bool R = sensorHitam(2);

  if (modeGerak == KELUAR_PENANDA) {      // maju lurus sampai lepas dari penanda lama
    motor(KECEPATAN, KECEPATAN);
    if (!(L && C && R)) modeGerak = IKUTI_GARIS;
    return;
  }
  if (L && C && R) {                      // penanda tanaman (garis melintang)
    if (++hitungPenanda >= 3) { berhenti(); kirim("TIBA"); }
    return;
  }
  hitungPenanda = 0;
  if (C && !L && !R)      { motor(KECEPATAN, KECEPATAN); arahTerakhir = 0; }
  else if (L && !R)       { motor(KECEPATAN_BELOK, KECEPATAN); arahTerakhir = -1; } // garis di kiri -> belok kiri
  else if (R && !L)       { motor(KECEPATAN, KECEPATAN_BELOK); arahTerakhir = 1; }  // garis di kanan -> belok kanan
  else if (!L && !C && !R) {                                                        // garis hilang -> ikuti arah terakhir
    if (arahTerakhir < 0) motor(KECEPATAN_BELOK, KECEPATAN);
    else if (arahTerakhir > 0) motor(KECEPATAN, KECEPATAN_BELOK);
    else motor(KECEPATAN, KECEPATAN);
  } else motor(KECEPATAN, KECEPATAN);
}

// ----------------------------- TOMBOL DARURAT (debounce) ---------------
bool tombolMentah = false, tombolStabil = false;
unsigned long tombolBerubah = 0;
bool tombolDitekan(unsigned long kini) {
  bool mentah = (digitalRead(PIN_DARURAT) == LOW);
  if (mentah != tombolMentah) { tombolMentah = mentah; tombolBerubah = kini; }
  if (tombolStabil != tombolMentah && kini - tombolBerubah >= DEBOUNCE_MS) tombolStabil = tombolMentah;
  return tombolStabil;
}

// ----------------------------- SETUP -----------------------------------
void setup() {
  // 1. PALING PERTAMA: pompa, motor, buzzer dimatikan (sebelum apa pun) supaya tidak ada gerak/semprot saat menyala.
  pinMode(PIN_POMPA, OUTPUT);  digitalWrite(PIN_POMPA, LOW);
  pinMode(ENA, OUTPUT); digitalWrite(ENA, LOW);
  pinMode(ENB, OUTPUT); digitalWrite(ENB, LOW);
  pinMode(IN1, OUTPUT); digitalWrite(IN1, LOW);
  pinMode(IN2, OUTPUT); digitalWrite(IN2, LOW);
  pinMode(IN3, OUTPUT); digitalWrite(IN3, LOW);
  pinMode(IN4, OUTPUT); digitalWrite(IN4, LOW);
  pinMode(PIN_BUZZER, OUTPUT); digitalWrite(PIN_BUZZER, LOW);
  pinMode(PIN_LED, OUTPUT);    digitalWrite(PIN_LED, LOW);
  pinMode(S_KIRI, INPUT); pinMode(S_TENGAH, INPUT); pinMode(S_KANAN, INPUT);
  pinMode(PIN_DARURAT, INPUT_PULLUP);
  pwmSiap();
  analogSetPinAttenuation(PIN_BATERAI, ADC_11db);   // ukur sampai ±3,1 V di pin (cukup untuk baterai 3S lewat pembagi)

  // 2. Baru nyalakan Serial
  Serial.begin(115200);
  delay(1000);                                   // beri waktu Serial Monitor tersambung (hanya saat boot)
  Serial.println();
  Serial.println("BIODETECT firmware v" VERSI_FIRMWARE " (ESP32-S3)");
  Serial.println("[BOOT] 1 pompa/motor dimatikan, pin siap");

  antrianPerintah = xQueueCreate(8, sizeof(Perintah));
  Serial.println("[BOOT] 2 antrian siap");

#if !TANPA_BLE
  Serial.println("[BOOT] 3 mulai Bluetooth...");
  BLEDevice::init("BIODETECT-ROBOT");
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new PanggilanServer());
  BLEService *layanan = server->createService(UUID_LAYANAN);
  karTx = layanan->createCharacteristic(UUID_TX, BLECharacteristic::PROPERTY_NOTIFY);
  karTx->addDescriptor(new BLE2902());
  BLECharacteristic *karRx = layanan->createCharacteristic(
      UUID_RX, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  karRx->setCallbacks(new PanggilanRx());
  layanan->start();
  BLEAdvertising *iklan = BLEDevice::getAdvertising();
  iklan->addServiceUUID(UUID_LAYANAN);
  iklan->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("[BOOT] 4 Bluetooth menyiarkan");
#else
  Serial.println("[BOOT] 3 Bluetooth DIMATIKAN (TANPA_BLE)");
#endif

#if MODE_MEJA
  Serial.println("MODE MEJA: Bluetooth asli, aksi motor/pompa/buzzer hanya DICETAK. Ketik 'bantuan' lalu Enter.");
#else
  Serial.println("MODE ROBOT ASLI. Ketik 'bantuan' lalu Enter untuk daftar perintah.");
#endif
  Serial.println("BIODETECT siap. Bluetooth: BIODETECT-ROBOT. Menunggu HP tersambung...");
  bunyi(BIP_PENDEK_MS);                          // 1 bip pendek = robot menyala
}

// ----------------------------- LOOP ------------------------------------
void loop() {
  unsigned long kini = millis();

  bacaSerial();

  // 1. Tombol darurat dibaca PALING DULU supaya selalu menang atas perintah apa pun
  bool tombol = tombolDitekan(kini) || daruratVirtual;
  if (tombol && !darurat) { darurat = true; berhentiSemua(); kirim("DARURAT"); kirimStatus(false); bunyi(BIP_PANJANG_MS); }
  else if (!tombol && darurat) { darurat = false; Serial.println("Darurat dilepas."); kirimStatus(); }
  if (darurat) berhentiSemua();

  // 2. Perintah dari HP (atau Serial). Perintah HP yang datang saat sudah putus diabaikan.
  Perintah p;
  while (xQueueReceive(antrianPerintah, &p, 0) == pdTRUE) {
    if (p.sumber == 'H' && !tersambung) continue;
    Serial.println(String("<< ") + (p.sumber == 'H' ? "HP: " : "SERIAL: ") + p.isi);
    prosesPerintah(String(p.isi));
  }

  // 3. Koneksi: HP tersambung -> bip pendek; HP putus -> hentikan semua, buang perintah lama, siarkan ulang
  if (tersambung && !dulunyaTersambung) { Serial.println("HP tersambung."); kosongkanKirim(); kirimStatus(); bunyi(BIP_PENDEK_MS); }
  if (!tersambung && dulunyaTersambung) {
    berhentiSemua();                      // robot diam dan menunggu perintah baru dari HP
    xQueueReset(antrianPerintah);         // perintah sisa dari sambungan lama tidak boleh dijalankan
    kosongkanKirim();
    iklanLagiPada = kini + 300;           // siarkan ulang sebentar lagi (tanpa delay)
    menungguIklan = true;
    Serial.println("HP terputus, robot berhenti.");
  }
  dulunyaTersambung = tersambung;
#if !TANPA_BLE
  if (menungguIklan && (long)(kini - iklanLagiPada) >= 0) { BLEDevice::startAdvertising(); menungguIklan = false; }
#endif

  // 4. Tangki: tidak ada sensor level. Isi tangki dicek manual oleh siswa (lihat garis takar di dinding tangki).

  // 5. Pompa selesai
  if (pompaNyala && (long)(kini - pompaSampai) >= 0) { pompaMati(); kirim("SELESAI_SEMPROT"); }

  // 6. Gerak (mode meja: garis tiruan dulu)
  garisTiruan(kini);
  ikutiGaris();

  // 7. Laporan rutin tiap 2 detik (tidak dicatat di Serial agar layar tidak penuh), lalu kirim antrean
  if (tersambung && kini - statusTerakhir >= STATUS_MS) { statusTerakhir = kini; kirimStatus(false); }
  layaniKirim(kini);

  // 8. Buzzer & LED (LED menyala tetap = tersambung, berkedip = menunggu HP)
  if (buzzerSampai && (long)(kini - buzzerSampai) >= 0) { digitalWrite(PIN_BUZZER, LOW); buzzerSampai = 0; }
  digitalWrite(PIN_LED, tersambung ? HIGH : ((kini / 500) % 2));

  delay(5);   // jeda pendek 5 ms (loop ±200 kali per detik), bukan delay panjang
}
