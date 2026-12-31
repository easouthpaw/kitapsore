import { ensureProfile } from "./allocate";
import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  onIdTokenChanged,
  deleteUser,
  connectAuthEmulator,
  type User,
} from "firebase/auth";
import {
  getFirestore,
  doc,
  updateDoc,
  deleteDoc,
  connectFirestoreEmulator,
} from "firebase/firestore";
const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
});
const auth = getAuth(app),
  db = getFirestore(app);
if (
  import.meta.env.DEV &&
  ["demo-kitapsore","demo-kitapsore-ci"].includes(import.meta.env.VITE_FIREBASE_PROJECT_ID)
) {
  const testing=import.meta.env.VITE_FIREBASE_PROJECT_ID==="demo-kitapsore-ci";
  connectAuthEmulator(auth, testing?"http://127.0.0.1:9299":"http://127.0.0.1:9099");
  connectFirestoreEmulator(db, "127.0.0.1", testing?8280:8080);
}
export type Profile = {
  number: number;
  name: string;
  language: "kk" | "ru";
  dark: boolean;
  avatar: number;
};
export type Session = { uid: string; email: string; profile?: Profile };
export function watch(fn: (s: Session | null) => void, fail: () => void, changing: () => void) {
  let seq = 0;
  let uid: string | undefined;
  return onIdTokenChanged(auth, async (u) => {
    const n = ++seq;
    if (uid !== u?.uid) changing();
    uid = u?.uid;
    if (!u) return fn(null);
    const session = { uid: u.uid, email: u.email || "" };
    if (!u.emailVerified) return fn(session);
    try {
      const token = await u.getIdTokenResult();
      if (n !== seq) return;
      if (token.claims.email_verified !== true) return fn(session);
    } catch {
      if (n === seq) fail();
      return;
    }
    const key = "ks-profile:" + u.uid;
    if (!navigator.onLine && localStorage[key]) {
      try {
        return fn({ ...session, profile: JSON.parse(localStorage[key]) });
      } catch {
        return fail();
      }
    }
    try {
      const profile = await ensureProfile(db, u.uid, {
        name: (u.displayName?.trim() || "KitapSöre").slice(0, 60),
        language: localStorage.lang === "ru" ? "ru" : "kk",
        dark: localStorage["ms-theme"] === "dark",
        avatar: 0,
      });
      if (seq === n) {
        localStorage[key] = JSON.stringify(profile);
        fn({ ...session, profile });
      }
    } catch {
      if (seq === n) fail();
    }
  });
}
function user(): User {
  if (!auth.currentUser) throw Error();
  return auth.currentUser;
}
export const google = () => signInWithPopup(auth, new GoogleAuthProvider());
export const login = (email: string, pw: string) =>
  signInWithEmailAndPassword(auth, email, pw);
export async function register(email: string, pw: string) {
  const { user } = await createUserWithEmailAndPassword(auth, email, pw);
  await sendEmailVerification(user);
}
export const reset = (email: string) => sendPasswordResetEmail(auth, email);
export const resend = () => sendEmailVerification(user());
export async function refresh() {
  await user().reload();
  await user().getIdToken(true);
}
export async function logout() {
  if (auth.currentUser)
    localStorage.removeItem("ks-profile:" + auth.currentUser.uid);
  await signOut(auth);
}
export async function edit(
  uid: string,
  data: Partial<Omit<Profile, "number">>,
) {
  await updateDoc(doc(db, "profiles", uid), data);
  const key = "ks-profile:" + uid;
  if (localStorage[key])
    localStorage[key] = JSON.stringify({
      ...JSON.parse(localStorage[key]),
      ...data,
    });
}
export async function remove() {
  const u = user();
  if (Date.now() - Date.parse(u.metadata.lastSignInTime || "1970") > 120000)
    throw Error("reauth");
  await deleteDoc(doc(db, "profiles", u.uid));
  await deleteUser(u);
  localStorage.removeItem("ks-profile:" + u.uid);
}
