import {
  doc,
  getDocFromServer,
  runTransaction,
  type Firestore,
} from "firebase/firestore";
import type { Profile } from "./cloud";
export async function ensureProfile(
  db: Firestore,
  uid: string,
  prefs: Omit<Profile, "number">,
) {
  const ref = doc(db, "profiles", uid),
    counter = doc(db, "system", "profiles");
  for (let attempt = 0; ; attempt++) {
    let expected = 0;
    try {
      return await runTransaction(db, async (tx) => {
        const current = await tx.get(ref);
        if (current.exists()) return current.data() as Profile;
        const number = ((await tx.get(counter)).data()?.last ?? 0) + 1;
        expected = number;
        const value: Profile = { number, ...prefs };
        tx.set(counter, { last: number });
        tx.set(ref, value);
        return value;
      });
    } catch (e: any) {
      if (e.code !== "permission-denied" || !expected || attempt >= 5) throw e;
      // A competing registration can advance the counter before rules evaluate the write.
      const latest = await getDocFromServer(counter);
      if ((latest.data()?.last ?? 0) < expected) throw e;
      await new Promise((resolve) =>
        setTimeout(resolve, 25 + Math.random() * 100),
      );
    }
  }
}
