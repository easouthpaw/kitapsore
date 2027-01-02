# KitapSöre roadmap

The current release is **0.8.0, local alpha**. The milestones below describe intended scope. Dates depend on testing and access to physical devices and external services.

## Verified locally

- **0.8 · Development setup.** Reproducible installation, asset checks, unit tests, browser checks, and a production build.
- **0.81 · Library safety.** ZIP backups, legacy imports, conflict resolution, and recovery after interrupted writes. The optional v4 storage mode retains a compatible v3 copy.

## In progress

### 0.85 · Cataloging physical books

Shelf navigation, combined filters, collections, the author catalog, edition selection, ISBN scanning, photo correction, and OCR are available in the alpha. Local tests cover copy details, personal notes, reading cycles and undo after deletion.

- Validate camera permission handling and barcode capture on real phones over HTTPS.
- Evaluate OCR on printed Kazakh, Russian, and English pages under varied lighting.
- Verify live Google Books responses when quota permits. Check local editions and translations against publisher records.

The milestone is complete when a reader can add a real book manually, by search, or by scan, distinguish editions and individual copies, correct the record, and find it again after restarting.

### 0.9 · Account recovery and isolation

Local emulator tests cover simultaneous registrations, email verification, password resets, Google sign-in, sign-out across tabs and deletion with reauthentication. See [account cleanup](docs/ACCOUNT-CLEANUP.md) for the remaining server checks.

- Verify real email delivery and Google sign-in on a test domain in two browsers.
- Exercise expired sessions, email changes and linking sign-in methods without losing a reader number.
- Verify cleanup retries, marker expiry and revocation of any published content before enabling hosted deletion.

### 0.92 · Reading journal

The journal records page changes and rereading cycles. Readers can filter past events and track an annual book goal. A failed save can be retried, and a draft can be downloaded when an edit conflicts with another tab.

- Support correcting start and finish dates with consistent totals across time zones.
- Improve quote editing, note recovery, privacy controls and loan history.
- Test long histories, keyboard navigation and both interface languages on physical devices.

## Planned

| Milestone | Outcome |
| --- | --- |
| 0.95 | Publish only explicitly selected shelf data and verify that private fields stay local. |
| 0.99 | Review accessibility, privacy, asset rights, backup recovery, and real-device behavior. |
| 1.0 | Prepare a supported HTTPS deployment with documented operation and recovery procedures. |

Cross-device library synchronization is a separate post-1.0 goal. Accounts currently do not synchronize books.

See [PROJECT.md](PROJECT.md) for the detailed Russian-language development record.
