# Contributing to KitapSöre

KitapSöre welcomes help with Kazakh and Russian wording, accessibility, edition matching, offline storage, and browser testing. See the [roadmap](ROADMAP.md) for current priorities.

## Reproduce a problem

Include the browser version, operating system, interface language, viewport size, and the steps that lead to the issue. Describe what you expected and what happened. For storage bugs, mention guest or signed-in mode, whether v4 was enabled, and whether another tab was open.

Use the [sample library](public/KitapSore-sample.zip) or made-up records. Keep private notes, real backups, email addresses, access tokens, and personal photos out of issues, logs, and screenshots. Report security or privacy issues privately to the maintainer.

## Develop locally

1. Create a focused branch from the current main branch.
2. Install Node.js 24, run `npm ci`, then `npm run dev`. See the [setup guide](README.md#run-locally).
3. Reproduce the behavior in a clean browser profile. For a bug fix, add a test that fails before the fix.
4. Keep interface changes usable in Kazakh and Russian. Check keyboard navigation, narrow screens, and reduced motion when relevant.
5. Keep changes to stored data compatible with existing libraries. Verify cancellation, rollback, and isolation between profiles.

## Check your changes

| Command | Coverage |
| --- | --- |
| `npm test` | Unit tests with Vitest |
| `npm run lint` | Biome checks |
| `npm run build` | Required assets, TypeScript, production build and PWA |
| `npm run test:demo` | Built guest app with an offline mobile viewport and the 12-book sample |
| `npm run test:integration` | Chrome and local Firebase emulators, including restart, account deletion and offline checks. Install the handler with `npm ci --prefix server/functions` first. |

Build before running the integration suite. Local browser checks use Google Chrome and the emulators require Java 25+. Stop other emulator sessions first. The first run may download emulator files.

For a live OCR check, start the guest server on port 5173 and run `node tests/ocr-live.mjs` in another terminal. It downloads language models and uses generated text.

## Submit a change

Describe the user-visible effect, tests run, and remaining limitations. Include before-and-after screenshots for visual changes. Identify the origin and reuse terms of new assets. Leave generated builds, emulator exports, and private test data out of commits.
