const { initializeApp } = require("firebase-admin/app");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const functions = require("firebase-functions/v1");

initializeApp();

// Auth deletion is the commit point. A failed or cancelled sign-in cannot
// enqueue cleanup. Replaying the same event writes the same two values.
exports.removeReader = functions
  .runWith({ failurePolicy: true })
  .auth.user()
  .onDelete(async ({ uid }, context) => {
    const db = getFirestore();
    const batch = db.batch();
    batch.delete(db.collection("profiles").doc(uid));
    // Prevent an old session from allocating another number before expiry.
    const expiresAt = Timestamp.fromMillis(
      Date.parse(context.timestamp) + 7200000,
    );
    batch.set(db.collection("removedReaders").doc(uid), { expiresAt });
    await batch.commit();
  });
