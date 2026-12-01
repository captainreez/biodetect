// =====================================================================
//  BIODETECT Agrobot — FIRMWARE ESP32 DevKit V1
//  Tugas: menerima perintah dari HP lewat Bluetooth LE, mengikuti garis,
//  berhenti di penanda tanaman, menyalakan pompa, dan melapor kondisi.
//
//  Board  : "ESP32 Dev Module" (paket esp32 by Espressif, versi 2.0.11 ke atas)
//  Upload : sekali oleh mentor. Siswa cukup mengubah bagian SETELAN bila perlu.
// =====================================================================
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// ----------------------------- PIN -----------------------------------
const int ENA = 25, IN1 = 26, IN2 = 27;   // motor kiri
const int ENB = 13, IN3 = 33, IN4 = 32;   // motor kanan
const int S_KIRI = 34, S_TENGAH = 35, S_KANAN = 39; // sensor garis (D0)
const int PIN_POMPA = 23;                 // ke modul MOSFET D4184
// Pin 19 sekarang kosong (float switch tidak dipakai, keputusan mentor 1 Des 2026).
const int PIN_DARURAT = 18;               // tombol darurat ke GND
const int PIN_BUZZER = 4;
const int PIN_LED = 2;
const int PIN_BATERAI = 36;               // titik tengah pembagi 100k / 22k

// ----------------------------- SETELAN --------------------------------
const int HITAM = HIGH;          // nilai sensor saat di atas garis hitam. Bila terbalik, ganti jadi LOW.
const int KECEPATAN = 120;       // 0-255. Maks ±128 karena motor 6 V diberi baterai 11 V.
const int KECEPATAN_BELOK = 40;  // kecepatan roda bagian dalam saat berbelok
const unsigned long BATAS_MAJU_MS = 15000; // bila 15 detik tidak menemukan penanda -> berhenti (TERSESAT)
const unsigned long BATAS_SEMPROT_MS = 10000; // pengaman: pompa paling lama 10 detik
const float FAKTOR_BATERAI = (100.0 + 22.0) / 22.0;

// --------------------- UUID Bluetooth (sama dengan app.js) -------------
#define UUID_LAYANAN "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define UUID_RX      "6e400002-b5a3-f393-e0a9-e50e24dcca9e"  // HP -> ESP32
#define UUID_TX      "6e400003-b5a3-f393-e0a9-e50e24dcca9e"  // ESP32 -> HP

// ----------------------------- KEADAAN ---------------------------------
enum ModeGerak { DIAM, KELUAR_PENANDA, IKUTI_GARIS, TES };
ModeGerak modeGerak = DIAM;
unsigned long mulaiMaju = 0, tesSampai = 0, pompaSampai = 0, statusTerakhir = 0, buzzerSampai = 0;
bool pompaNyala = false, darurat = false;
volatile bool tersambung = false;
bool dulunyaTersambung = false;
int hitungPenanda = 0, arahTerakhir = 0;

BLECharacteristic *karTx = nullptr;
QueueHandle_t antrianPerintah;

// ----------------------------- MOTOR & POMPA ---------------------------
void motor(int kiri, int kanan) {           // nilai -255 .. 255
  digitalWrite(IN1, kiri >= 0 ? HIGH : LOW);  digitalWrite(IN2, kiri >= 0 ? LOW : HIGH);
  digitalWrite(IN3, kanan >= 0 ? HIGH : LOW); digitalWrite(IN4, kanan >= 0 ? LOW : HIGH);
  analogWrite(ENA, constrain(abs(kiri), 0, 255));
  analogWrite(ENB, constrain(abs(kanan), 0, 255));
}
void berhenti() { motor(0, 0); modeGerak = DIAM; }
void pompaMati() { digitalWrite(PIN_POMPA, LOW); pompaNyala = false; }
void berhentiSemua() { berhenti(); pompaMati(); }
void bunyi(unsigned long ms) { digitalWrite(PIN_BUZZER, HIGH); buzzerSampai = millis() + ms; }

// ----------------------------- KIRIM KE HP -----------------------------
void kirim(const String &pesan) {
  if (!tersambung || karTx == nullptr) return;
  karTx->setValue((uint8_t *)pesan.c_str(), pesan.length());
  karTx->notify();
  delay(5); // beri jeda kecil antar pesan
}
int bacaBateraiMv() { return (int)(analogReadMilliVolts(PIN_BATERAI) * FAKTOR_BATERAI); }
void kirimStatus() {
  kirim("STATUS:-," + String(darurat ? 1 : 0) + "," + String(bacaBateraiMv())); // tangki "-" = tidak ada sensor
}

// ----------------------------- BLUETOOTH -------------------------------
class PanggilanServer : public BLEServerCallbacks {
  void onConnect(BLEServer *s) { tersambung = true; }
  void onDisconnect(BLEServer *s) { tersambung = false; }
};
class PanggilanRx : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) {
    String isi = String(c->getValue().c_str());
    isi.trim();
    char buf[32];
    isi.toCharArray(buf, sizeof(buf));
    xQueueSend(antrianPerintah, buf, 0); // diproses di loop() agar aman
  }
};

// ----------------------------- PERINTAH --------------------------------
bool diPenanda() {
  return digitalRead(S_KIRI) == HITAM && digitalRead(S_TENGAH) == HITAM && digitalRead(S_KANAN) == HITAM;
}
void prosesPerintah(String p) {
  if (p == "MAJU") {
    if (darurat) { kirim("DARURAT"); return; }
    pompaMati();
    modeGerak = diPenanda() ? KELUAR_PENANDA : IKUTI_GARIS; // bila masih di penanda, keluar dulu
    hitungPenanda = 0;
    mulaiMaju = millis();
    kirim("JALAN");
  } else if (p.startsWith("SEMPROT:")) {
    unsigned long ms = (unsigned long)p.substring(8).toInt();
    if (darurat) { kirim("DARURAT"); return; }
    if (ms == 0) { kirim("SELESAI_SEMPROT"); return; }
    ms = min(ms, BATAS_SEMPROT_MS);
    berhenti();                         // robot diam saat menyemprot
    digitalWrite(PIN_POMPA, HIGH);
    pompaNyala = true;
    pompaSampai = millis() + ms;
  } else if (p == "STOP") {
    berhentiSemua();
    kirim("BERHENTI");
  } else if (p == "STATUS?") {
    kirimStatus();
  } else if (p == "SENSOR?") {
    kirim("SENSOR:" + String((int)(digitalRead(S_KIRI) == HITAM)) + String((int)(digitalRead(S_TENGAH) == HITAM)) +
          String((int)(digitalRead(S_KANAN) == HITAM)));
  } else if (p == "TES_MOTOR") {
    if (darurat) { kirim("DARURAT"); return; }
    motor(KECEPATAN, KECEPATAN);
    modeGerak = TES;
    tesSampai = millis() + 600;
  }
}

// ----------------------------- IKUTI GARIS -----------------------------
void ikutiGaris() {
  if (modeGerak == DIAM) return;
  if (modeGerak == TES) { if (millis() >= tesSampai) berhenti(); return; }
  if (millis() - mulaiMaju > BATAS_MAJU_MS) { berhenti(); kirim("TERSESAT"); bunyi(800); return; }

  bool L = digitalRead(S_KIRI) == HITAM;
  bool C = digitalRead(S_TENGAH) == HITAM;
  bool R = digitalRead(S_KANAN) == HITAM;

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

// ----------------------------- SETUP -----------------------------------
void setup() {
  Serial.begin(115200);
  pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT); pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);
  pinMode(ENA, OUTPUT); pinMode(ENB, OUTPUT);
  pinMode(PIN_POMPA, OUTPUT); pinMode(PIN_BUZZER, OUTPUT); pinMode(PIN_LED, OUTPUT);
  pinMode(S_KIRI, INPUT); pinMode(S_TENGAH, INPUT); pinMode(S_KANAN, INPUT);
  pinMode(PIN_DARURAT, INPUT_PULLUP);
  berhentiSemua();

  antrianPerintah = xQueueCreate(8, 32);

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

  Serial.println("BIODETECT siap. Menunggu HP tersambung...");
  bunyi(150);
}

// ----------------------------- LOOP ------------------------------------
void loop() {
  unsigned long kini = millis();

  // 1. Perintah dari HP
  char buf[32];
  while (xQueueReceive(antrianPerintah, buf, 0) == pdTRUE) prosesPerintah(String(buf));

  // 2. Koneksi: bila HP terputus -> hentikan semua (pengaman), lalu siarkan ulang
  if (tersambung && !dulunyaTersambung) { kirimStatus(); bunyi(100); }
  if (!tersambung && dulunyaTersambung) {
    berhentiSemua();
    delay(300);
    BLEDevice::startAdvertising();
    Serial.println("HP terputus, robot berhenti.");
  }
  dulunyaTersambung = tersambung;

  // 3. Tombol darurat
  bool tombol = digitalRead(PIN_DARURAT) == LOW;
  if (tombol && !darurat) { darurat = true; berhentiSemua(); kirim("DARURAT"); bunyi(600); }
  else if (!tombol && darurat) { darurat = false; kirimStatus(); }
  if (darurat) berhentiSemua();

  // 4. Tangki: tidak ada sensor level. Isi tangki dicek manual oleh siswa (lihat garis takar di dinding tangki).

  // 5. Pompa selesai
  if (pompaNyala && (long)(kini - pompaSampai) >= 0) { pompaMati(); kirim("SELESAI_SEMPROT"); }

  // 6. Gerak
  ikutiGaris();

  // 7. Laporan rutin tiap 2 detik
  if (tersambung && kini - statusTerakhir > 2000) { statusTerakhir = kini; kirimStatus(); }

  // 8. Buzzer & LED (LED menyala tetap = tersambung, berkedip = menunggu HP)
  if (buzzerSampai && (long)(kini - buzzerSampai) >= 0) { digitalWrite(PIN_BUZZER, LOW); buzzerSampai = 0; }
  digitalWrite(PIN_LED, tersambung ? HIGH : ((kini / 500) % 2));

  delay(5);
}
