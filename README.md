# ChairQueue

Live walk-in queues, shop websites and staff tools for barber shops, by SNA Tech. Built with Astro (static output) and Firebase. Live at https://chairqueue.com/

- `npm run dev` to work locally
- `npm run deploy` to build and publish to GitHub Pages (gh-pages branch)
- Shop details, prices and themes are in `src/data/site.ts`
- Themes are CSS variables in `src/styles/global.css`; preview with `?theme=heritage|fresh|street|club`
- Live-domain build: `SITE_URL=https://hamptonbarbers.co.uk BASE_PATH=/ PUBLIC_DEMO=false npm run build`

Prices are from the shop's 2022 price list and need the owner's confirmation. Photos are the shop's own.

## Firebase

ChairQueue has its own Firebase project, `chairqueue`, with one database for ChairQueue itself and one for
each shop owner. How it fits together, how to add an owner and how to publish rules: [docs/databases.md](docs/databases.md).

- Builds use the public settings in `.env.production`. Tests never touch a real project (`demo-chairqueue` on the emulators).
- `/admin/` edits a shop's price list. Edits are a draft in the browser until "Publish to the website" is pressed.

## Walk-in homepage and holiday hours

The demo root still lists the four options. A production build uses the redesigned Fresh homepage at the root.

Use the admin’s **Special hours and shop notice** section for a closure or a change to hours on a specific UK date. Draft updates appear on this browser, and published updates appear on all four designs. Deploy the updated Firestore rules before publishing a special date or notice.
