// Penghubung ke Firebase (cloud). Siswa tidak perlu mengubah file ini.
import { firebaseConfig } from "./config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export {
  doc, collection, setDoc, updateDoc, deleteDoc, getDocs, onSnapshot,
  query, where, orderBy, limit, increment,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const app = initializeApp(firebaseConfig);

// Cache lokal: data tetap tersimpan di perangkat saat offline, lalu dikirim saat online lagi
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

export const auth = getAuth(app);
export const siap = signInAnonymously(auth).catch((e) => {
  console.warn("Login anonim belum berhasil (mungkin offline):", e);
});

export const configTerisi = !String(firebaseConfig.apiKey).startsWith("ISI_");
