# KitapSöre

**A free, local-first home library and reading journal in Kazakh and Russian.**

Catalog the books you own, recognize them by their spines, and keep notes about each copy. KitapSöre runs in the browser and works in guest mode without an account. The current release is a local alpha.

[Запуск на Windows](README.ru.md) · [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

![Kazakh interface showing the sample library in cover view](docs/screenshots/shelf-kk.png)

## From a physical shelf to a searchable collection

- **Find the right edition.** Enter a book manually, scan an ISBN, or compare catalog results. Review publisher, year, language, translator, and page count before applying a match.
- **Keep copies distinct.** Photograph covers and spines, straighten tilted photos, and arrange books in your own order.
- **Read and write in your language.** Switch between Kazakh and Russian. Search handles Kazakh letters and spacing. OCR supports Kazakh, Russian, and English with a review step.
- **Track your reading.** Record progress, quotations, reflections, and loans. Filter your history by date, title or reading status and track your annual goal.
- **Take a backup.** Export a ZIP, review import conflicts, and restore a collection in another browser profile.

![Russian interface showing book spines and a revealed cover](docs/screenshots/spines-ru.png)

## Run locally

From the repository root, use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open [KitapSöre on localhost](http://127.0.0.1:5173/). On Windows PowerShell, use `npm.cmd` if script execution is restricted.

### Try the 12-book sample

1. Open a fresh browser profile and go to [Settings](http://127.0.0.1:5173/#settings).
2. Open the sample library or import the [sample ZIP](public/KitapSore-sample.zip). Review the preview and choose merge.
3. Visit [My shelf](http://127.0.0.1:5173/#library). Switch between covers and spines, open a book, and try the author filter.

To verify the demo automatically, run `npm run build` and then `npm run test:demo` with Google Chrome installed. The test uses a temporary browser profile on port 4289. It disconnects the browser from the network, imports the sample twice, reloads the shelf, and checks all 12 covers and the author filter.

For local sign-in testing, stop the guest server and install Java 25+. Run `npm ci --prefix server/functions` once and after changes to the handler lockfile. Then run `npm run local` to start the Auth, Firestore and Functions emulators. The [Windows guide](README.ru.md) covers ports and startup details.

Account deletion is available only in the local emulator setup. Save a ZIP first if you want to keep your books. See [account cleanup](docs/ACCOUNT-CLEANUP.md) for recovery steps and deployment limits.

## How reading counts work

Enter a page number and press Enter or leave the field. Moving from page 40 back to 35 and then to 45 adds five pages. Starting a reread resets the page count for that cycle and keeps the earlier history. Each completed cycle counts once toward the annual goal.

Weekly totals start on Monday. Dates follow the device's local time. Filtering the event list leaves your whole-library totals unchanged. Select an event to open the book.

## Where your data goes

Books, photos, and private notes live in browser storage for the current site and profile. Guest and account shelves are separate. Signing in does not copy books to another device. Clearing site data can erase the library.

**Back up before changing browsers or hosting addresses.** Keep the ZIP private. It contains reading history, personal notes, and loan information. Account credentials, annual goals, and profile backgrounds are outside the library backup. Test recovery in a clean profile before removing the original.

The shelf works offline after the app loads. Online lookups send the ISBN or title and author to the selected catalog. Google Books failures can trigger an Open Library lookup. Remote cover previews and the initial OCR model download require a connection. OCR processes the image on the device.

## Build and self-host

```sh
npm run build
npm run preview
```

Use the address printed by Vite to inspect the build. For a self-hosted guest installation, serve the contents of `dist/` at the root of an HTTPS site. Use a stable origin so readers can reopen their local libraries. Authentication requires separate Firebase configuration. Review asset permissions before public deployment.

## Development and licensing

See the [asset inventory](docs/ASSETS.md) for source files, attribution, and outstanding permissions for public hosting.

The app uses React, TypeScript, Vite, Dexie, and IndexedDB. See [CONTRIBUTING.md](CONTRIBUTING.md) for the test workflow and [ROADMAP.md](ROADMAP.md) for planned work.

Original project code and documentation are available under the [MIT License](LICENSE). Third-party packages and fonts keep their own licenses, including [Onest](public/Onest-LICENSE.txt). The MIT grant does not cover third-party artwork, book covers, or catalog content shown in screenshots. Confirm redistribution rights for the supplied illustrations before publishing a build.
