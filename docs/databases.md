# Where ChairQueue keeps things

ChairQueue has its own Firebase project, `chairqueue` (London). Nothing of it is kept in a shop's own project:
`hampton-barbers` is only Hampton Barbers' website.

| Who | What they can reach |
| --- | --- |
| **Super admin** (SNA Tech) | Everything: every shop owner, their shops, agreements, the default price list |
| **Shop owner** | Their own database only: all their shops, team, queues, takings, prices |
| **Their staff** (co-admin, desk, barber, own roles) | What their role allows, at their own shop |
| **Customer** | Their own details, tickets and loyalty cards |

## One database per shop owner

- **`(default)`** belongs to ChairQueue: who the super admin is (`site/owner`), the default price list
  (`site/template`), the list of shop owners (`businesses`) and shops (`shops`), `agreements`, which owner a staff
  login works for (`logins`), each customer's own account (`customers`), and try-on counts (`tryonUsers`).
- **One database per shop owner**, named after the business id (Hampton Barbers: `hampton-barbers`): `shops`, `staff`,
  `boards` (queue, takings, loyalty), `menus`, `bizMenus`, `tryonShops`, `aiShops` and `gbpLinks` (docs/ask-ai.md), and a copy of the details of customers who
  have used one of their shops (made when the customer first joins there; the account's `biz` list notes who has one).

The rules are `rules/platform.rules` and `rules/owner.rules`. An owner's staff are in that owner's database only, so
nothing they do can reach another owner's.

## Adding a shop owner

Super admin > Add a business. The server function `addBusiness` makes the database (London, locked against
deletion, weekly backup kept 14 weeks), puts the owner rules on it and lists the business. Then add its first shop,
send the agreement, and make the signed partner the shop owner. A Firebase project holds up to 100 databases.

## Commands

| Command | What it does |
| --- | --- |
| `node scripts/project/setup.mjs --account …` | Checks the project's settings; `--write` puts right what is missing |
| `node scripts/project/rules.mjs --account … --write` | Puts the rules on every database (do this after changing either file) |
| `npm run deploy:functions` | Publishes the server functions (Node 24 to build them) |
| `node scripts/project/move.mjs --account …` | The one-off copy from the old project; a dry run unless `--write` |
| `npm run build:test`, then `npm run test:…` | Tests, on the emulators. `SLOT=1` (2, 3…) runs several side by side |
