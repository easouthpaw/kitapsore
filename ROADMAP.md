# KitapSöre roadmap

The current release is **0.8.0, local alpha**. The milestones below describe intended scope. Dates depend on testing and access to physical devices and external services.

## Verified locally

- **0.8 · Development setup.** Reproducible installation, asset checks, unit tests, browser checks, and a production build.
- **0.81 · Library safety.** ZIP backups, legacy imports, conflict resolution, and recovery after interrupted writes. The optional v4 storage mode retains a compatible v3 copy.

## In progress

### 0.85 · Cataloging physical books

Shelf navigation, combined filters, collections, the author catalog, edition selection, ISBN scanning, photo correction, and OCR are available in the alpha.

- Check the edition card, copy-specific notes, history, and undo after deletion.
- Validate camera permission handling and barcode capture on real phones over HTTPS.
- Evaluate OCR on printed Kazakh, Russian, and English pages under varied lighting.
- Verify live Google Books responses when quota permits. Check local editions and translations against publisher records.

The milestone is complete when a reader can add a real book manually, by search, or by scan, distinguish editions and individual copies, correct the record, and find it again after restarting.

## Planned

| Milestone | Outcome |
| --- | --- |
| 0.9 | Verify registration, sign-in, recovery, and account isolation. |
| 0.92 | Complete reading history, rereading, goals, quotations, loans, and statistics. |
| 0.95 | Publish only explicitly selected shelf data and verify that private fields stay local. |
| 0.99 | Review accessibility, privacy, asset rights, backup recovery, and real-device behavior. |
| 1.0 | Prepare a supported HTTPS deployment with documented operation and recovery procedures. |

Cross-device library synchronization is a separate post-1.0 goal. Accounts currently do not synchronize books.

See [PROJECT.md](PROJECT.md) for the detailed Russian-language development record.
