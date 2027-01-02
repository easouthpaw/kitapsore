const integration=process.env.KS_INTEGRATION==="1"
import { initializeApp } from "firebase/app";
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  terminate,
} from "firebase/firestore";
import { strict as assert } from "node:assert";
import { ensureProfile } from "../src/allocate.ts";
const clients = [];
const client = (uid, verified = true) => {
  const db = getFirestore(
    initializeApp({ projectId: integration?"demo-kitapsore-ci":"demo-kitapsore" }, crypto.randomUUID()),
  );
  clients.push(db);
  connectFirestoreEmulator(db, "127.0.0.1", integration?8280:8080, {
    mockUserToken: { sub: uid, email_verified: verified },
  });
  return db;
};
const a = crypto.randomUUID(),
  b = crypto.randomUUID(),
  A = client(a),
  B = client(b);
const profile = (db, uid) => doc(db, "profiles", uid);
const denied = async (task) =>
  assert.rejects(task, (e) => e.code === "permission-denied");
const prefs = { name: "Reader", language: "kk", dark: false, avatar: 0 };
try {
  const [x, y] = await Promise.all([
    ensureProfile(A, a, prefs),
    ensureProfile(B, b, prefs),
  ]);
  assert.equal(Math.abs(x.number - y.number), 1);
  assert.equal((await ensureProfile(A, a, prefs)).number, x.number);
  await denied(getDoc(profile(B, a)));
  await denied(updateDoc(profile(B, a), { name: "bad" }));
  await denied(updateDoc(profile(A, a), { number: 99 }));
  await denied(setDoc(doc(A, "system", "profiles"), { last: 9999 }));
  await denied(getDoc(profile(client(a, false), a)));
  await updateDoc(profile(A, a), { name: "Updated" });
  await denied(deleteDoc(profile(A, a)));
  await denied(deleteDoc(profile(B, a)));
  await denied(setDoc(doc(A, "removedReaders", a), {}));
  const z = await ensureProfile(A, a, prefs);
  assert.equal(z.number, x.number);
  assert.equal(z.name, "Updated");
  console.log(
    "PASS concurrent profiles, stable IDs, cross-user isolation, immutable numbers, verified email, no reuse",
    x.number,
    y.number,
    z.number,
  );
} finally {
  await Promise.all(clients.map((db) => terminate(db)));
}
