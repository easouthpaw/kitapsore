# Deleting a test account

This feature runs only with the local demo projects. Use fictional accounts. Install the handler with `npm ci --prefix server/functions` before starting `npm run local`.

## Before deleting

Open Settings. To keep your library, download a ZIP and check that the file is present before continuing. The ZIP contains your books, images and notes. It does not restore your account number, profile background or reading goals.

Choose **Delete account**, select whether you saved the ZIP or want to discard the library, and confirm your identity with your current password or the same Google account. Cancelling the confirmation leaves the account intact.

## What happens

1. The client asks Firebase Auth to delete the reauthenticated user. Firestore rules prevent direct client deletion of profiles.
2. An [Auth deletion event](https://firebase.google.com/docs/functions/auth-events) triggers `removeReader`. One Firestore batch removes the profile and writes a marker at `removedReaders/{uid}`. Rules block the old session from reading the counter or allocating a new number. The counter never moves backwards.
3. The browser clears that reader's books, images, import undo data, background, goals and cached profile. Guest data and other owners' libraries remain available. Copies on other devices and previous ZIP downloads remain under the reader's control.

The server and browser finish independently. If local cleanup fails, use the retry button in the same browser and origin. The app stores the pending UID after Auth confirms deletion. With writable local storage, the retry survives a reload. If storage is blocked, retry before closing the tab. A lost response or a crash before the marker is saved can still require manual recovery.

## Verification and deployment limits

Run `npm run build` and `npm run test:integration` with Java 25+ and Chrome. The isolated suite uses fake accounts, checks access denial, exercises both sign-in methods, replays a deletion and simulates a failed browser cleanup.

The handler requests [event retries](https://firebase.google.com/docs/functions/retries). Manual replay in the emulator verifies idempotence. Hosted retry delivery and monitoring still need a staging test. The marker contains only an expiry timestamp set two hours after the event, with the UID as its document ID. No automatic expiry is configured locally. Emulator exports can retain markers and earlier snapshots.

Before enabling this in a hosted build, configure and verify marker expiration, event delivery, alerts and recovery for missed events. Verify that the Auth event reaches the intended database. Add revocation for any hosted publications before enabling sharing. No production service is provisioned by the local setup.
