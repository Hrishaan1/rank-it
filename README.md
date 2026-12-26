# Rank It — sticker-sheet tier lists

Rank It is a mobile-first tier list maker that looks like a sticker and cut-out sheet on a print table.
It is a standalone web app and an installable PWA. There is no backend and no account: lists, tiers, items and compressed photos live in the browser's `localStorage` on the device.

- **Live app:** https://rank-it-sigma.vercel.app/
- **Source:** https://github.com/Hrishaan1/rank-it

## What it does

- **Tier lists**: create as many lists as you like. Each starts with S, A, B, C and D rows.
  - Rename a row by tapping its label (up to 8 characters).
  - Change a row's color (it skips colors other rows already use), move it up or down, remove it, or add more rows (up to 24).
  - Removing a row keeps its stickers: they move to "To be placed". Deleting a sticker or a row shows a toast with **Undo**.
- **Stickers**: type a name, or pick photos from the phone (multiple at once, also opens the camera on a phone).
  - Photos are decoded, scaled to at most 480 px on the long side, re-encoded (WebP when the browser supports it, JPEG otherwise) and saved as data URLs. They are normally 5–60 KB each and never leave the device.
  - Photos without a stored image (for example after a share link) show as text stickers with the same name.
- **Drag and drop**: move stickers between tiers, reorder inside a tier, or drop them back into the "To be placed" tray.
  - Mouse: drag a sticker from anywhere on it.
  - Touch: drag by the yellow grip at the sticker's top-left corner, or press and hold the sticker for about a quarter of a second. A normal swipe still scrolls the page.
  - While dragging, a dashed slot shows where the sticker will land. The board auto-scrolls near the top and bottom edges. `Esc` cancels a drag.
  - The drop position is based on the middle of the sticker, so picking one up and letting go without moving leaves it where it was.
- **Export PNG**: "Export PNG" draws the list on a canvas (paper, halftone dots, tape, torn sheet, white-border stickers) and shows a preview with **Download** and, where the browser supports sharing files (iPhone), **Share / Save**. On iPhone the image can also be saved by long-pressing it.
- **Share link**: the link looks like `https://…/#/s/<code>`. The code is base64url-encoded JSON with the title, tier labels, tier colors and item names — text only, no photos. Opening it shows a read-only sheet; **Save a copy & edit** adds an editable copy to the receiver's lists, **Make my own list** starts a new one.
- **PWA**: web manifest, 192/512/maskable icons, an Apple touch icon, iOS meta tags, and a service worker that precaches every built file. After one online visit the app opens offline, including lists stored on the device. On iPhone and iPad browsers, the home screen shows an "Add to Home Screen" hint until it is dismissed.

## Limits worth knowing

- `localStorage` gives about 5 MB per site. A list of text stickers holds hundreds of items; photos take most of the room (roughly 80–150 photos). When storage is full the app shows a message; delete photos or lists to free space.
- A share link carries at most 24 tiers and 500 items, each name up to 60 characters. Typical lists produce links of a few hundred characters.
- Lists live only in this browser on this device. Clearing site data deletes them. Use **Export PNG** or a share link to keep or send a ranking.

## Tech

- Vite 8, React 19 and TypeScript. Plain hand-written CSS in `src/styles.css`.
- Fonts: Shrikhand (display), Bricolage Grotesque (UI) and Caveat (handwriting), bundled from `@fontsource` so they work offline.
- No runtime libraries beyond React. Drag and drop, PWA, share codes and PNG export are small pieces of in-repo code.
- `vite.config.ts` includes a build plugin that writes `dist/sw.js` with a content hash and the exact list of built files.
- Canvas drawing for the PNG lives in `src/lib/exportPng.ts`.

## Run it

```bash
npm install
npm run dev       # http://localhost:3000
npm run build     # type check + production build into dist/
npm run preview   # serve dist/ on http://localhost:4173
```

The service worker is only registered by the production build (`npm run build && npm run preview`).

## Project layout

```
index.html                  page shell, PWA meta tags
public/manifest.webmanifest web app manifest
public/icons/               app icons (PNG) and favicon.svg
src/main.tsx                fonts, CSS, service worker registration
src/App.tsx                 state, localStorage persistence, hash routes
src/components/Home.tsx     list cards, empty-state sheet, install hint
src/components/Editor.tsx   title bar, actions, add dock, share/export dialogs
src/components/Board.tsx    tier rows, tray, pointer-based drag and drop
src/components/Sticker.tsx  sticker visuals, grip and remove buttons
src/components/SharedView.tsx  read-only view for share links
src/lib/storage.ts          localStorage read/write with validation
src/lib/images.ts           client-side photo compression
src/lib/exportPng.ts        canvas PNG renderer
src/lib/share.ts            share link encode/decode
src/lib/data.ts, util.ts    tiers, palettes, helpers
scripts/make-icons.mjs      dev-only icon renderer (needs Playwright + Chromium)
```

Routes are hash based: `#/` (home), `#/list/<id>` (editor), `#/s/<code>` (shared view).

## Icons

`public/icons/*.png` were rendered from the Shrikhand font with `scripts/make-icons.mjs` and then palette-optimized. To regenerate:

```bash
npm i -D playwright && npx playwright install chromium
node scripts/make-icons.mjs
```

## Deploy

The repo is set up for Vercel: framework Vite, build command `npm run build`, output `dist` (`vercel.json` also sends `Cache-Control: no-cache` for `/sw.js`). Production deploys from the `main` branch of the GitHub repo and is served at https://rank-it-sigma.vercel.app/ (the `*.vercel.app` deployment and branch URLs need a Vercel login; the production alias is public).
