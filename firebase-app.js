import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyARgVT6oBruzuw8AaVgrIGmYJB80TAkTjg",
  authDomain: "grandpaekow-b2a85.firebaseapp.com",
  projectId: "grandpaekow-b2a85",
  storageBucket: "grandpaekow-b2a85.firebasestorage.app",
  messagingSenderId: "1042797387963",
  appId: "1:1042797387963:web:c8ed3133933eb600c6899e",
  measurementId: "G-P443STFB36"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

function tributeFromDoc(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    name: data.name,
    relationship: data.relationship,
    message: data.message,
    date: data.date,
    createdAt: data.createdAt
  };
}

export async function loadFirebaseState() {
  const tributeQuery = query(collection(db, "tributes"), orderBy("createdAt", "desc"), limit(100));
  const [tributeSnapshots, candleSnapshot] = await Promise.all([
    getDocs(tributeQuery),
    getDoc(doc(db, "meta", "candles"))
  ]);

  return {
    tributes: tributeSnapshots.docs.map(tributeFromDoc),
    candles: Number(candleSnapshot.data()?.count || 0)
  };
}

export async function saveFirebaseTribute({ name, relationship, message }) {
  const date = new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date());
  const tribute = {
    name,
    relationship,
    message,
    date,
    createdAt: serverTimestamp()
  };

  await addDoc(collection(db, "tributes"), tribute);
  const freshState = await loadFirebaseState();
  return freshState.tributes;
}

export async function lightFirebaseCandle() {
  const candleRef = doc(db, "meta", "candles");

  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(candleRef);
    if (!snapshot.exists()) {
      transaction.set(candleRef, {
        count: 1,
        updatedAt: serverTimestamp()
      });
      return;
    }

    transaction.update(candleRef, {
      count: increment(1),
      updatedAt: serverTimestamp()
    });
  });

  const snapshot = await getDoc(candleRef);
  return Number(snapshot.data()?.count || 0);
}

export async function seedFirebaseIfEmpty(seedTributes) {
  const current = await loadFirebaseState();
  if (current.tributes.length > 0) return current;

  await Promise.all(seedTributes.map(tribute => addDoc(collection(db, "tributes"), {
    ...tribute,
    createdAt: serverTimestamp()
  })));

  await setDoc(doc(db, "meta", "candles"), { count: 0, updatedAt: serverTimestamp() }, { merge: true });
  return loadFirebaseState();
}
