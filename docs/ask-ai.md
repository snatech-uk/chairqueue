# Ask AI and Google reviews: setting up

Two switches decide whether a shop has one:

1. **For ChairQueue as a whole**: a setting and a key, below. Until then the server functions are not deployed.
2. **For each shop**: Super admin > Shops > the shop's card > Features, offers and details. Off by default.

Settings go in `functions/.env.chairqueue` (plain text, no keys). Keys go in Firebase secrets, never in a
file, a chat or an email.

## Ask AI

1. Make an account for SNA Tech at https://platform.claude.com, add billing and set a monthly spending limit.
   The model (`claude-opus-5-6`) needs the standard 30-day data retention; it does not run under zero retention.
2. Make an API key there, then run `firebase functions:secrets:set ANTHROPIC_API_KEY --project chairqueue`
   and paste it when asked.
3. `ASK_AI=1` in `functions/.env.chairqueue` (already there; without it a deploy removes the function).
4. Deploy: `node scripts/project/rules.mjs --account <google account> --write`, `npm run deploy:functions`, then `npm run deploy`.
5. Switch it on for one shop and try it.

A shop can ask 200 questions a month unless its card says otherwise; the super admin's own limit is 1,000.
Prices and limits are at the top of `functions/claude.js`. If a safety check declines an ordinary question,
Anthropic answers it with another of its models (`fallbacks: 'default'`).

## Google reviews

The shop's Google Business Profile must be verified and claimed first.

1. In Google Cloud, use a project for ChairQueue and apply for Business Profile API access:
   https://developers.google.com/my-business/content/prereqs. Say plainly that shop owners use it to read and
   answer their own reviews, and that a person posts every reply. Until it is approved Google refuses every request.
2. After approval, turn on the My Business Account Management, My Business Business Information and Google My
   Business APIs.
3. Set up the consent screen (scope `https://www.googleapis.com/auth/business.manage`) and make an OAuth client of
   type "Web application" with the redirect address `https://chairqueue.com/admin/reviews/`, exactly.
4. `firebase functions:secrets:set GOOGLE_REVIEWS --project chairqueue` with JSON
   `{"client_id": "…", "client_secret": "…"}`.
5. Add `REVIEWS_GOOGLE=1` to `functions/.env.chairqueue`, deploy the functions, and switch it on for a shop.

If Google does not let shop owners' accounts give this permission, the shop can add SNA Tech's Google account as a
manager of its profile, and the super admin connects it from the Reviews screen.

Changing the client secret ends every shop's connection (it also locks the stored keys): each shop connects again.

## What it can prepare (and never does itself)

For four queue settings it can prepare a change: the short message customers see, minutes per cut, how busy the
shop looks, and stopping or reopening online joining. The server checks the shop and the value and saves nothing
(`suggesters` in `functions/ask.js`). The page shows a card with the value now and the new value; Apply saves it in
the browser with `actStaff` and `setOptions`, under the person's own login, so the database rules decide. A card made
before someone else changed the setting is refused. It cannot call, move or remove anyone in the queue, or touch
sales, percentages, loyalty cards, prices or logins.

It can also prepare three changes to what a shop has published on its Prices page: the price of one service
(`suggest_price`), special hours for one date (`suggest_special_hours`) and the website notice (`suggest_notice`).
Apply runs `applyPublished` in `src/lib/cloud.ts`: one transaction that reads the published record, refuses if the
value is no longer what the card showed, writes the whole record back (list, dates and notice) and adds a line to
`menus/{shop}/changes` (who, when, before and after). Lines can only be added (`rules/owner.rules`). The page lists
the latest under "Changes made from Ask AI"; Undo applies the reverse the same way and is refused if the value has
changed again. Where a business shares one price list, the card says the price changes at all its shops. A shop that
has never published its Prices page must do that once first. The card warns when the Prices page has unpublished
edits on this device. Publishing this needs the rules put on every database first
(`node scripts/project/rules.mjs --account <google account> --write`), then the functions, then the site.

### Cards with several changes (off until switched on)

Four more tools put up to 20 changes of one kind on one card, each with its own tick box: prices
(`suggest_price_list`), new services in a category that is already there (`suggest_new_services`), special dates
(`suggest_special_dates`), and which barbers are working, on a break or off (`suggest_barbers`). They are in
`functions/cards.js`. The server checks every change, leaves out the ones it cannot prepare and tells the model why.
Apply saves the ticked ones together or, if any has changed since, none of them. Prices, services and dates each get
a line in the history and can be undone one at a time.

They are **off** unless `ASK_AI_LISTS=1` is in `functions/.env.chairqueue`. Off, the model is not told that they exist.
To switch them on: publish the site first (the page has to know the new cards), add the setting, deploy the
functions, and say so in the owners' guide (`src/data/guides.ts`). They need no change to the database rules. They
reach the super admin at once, and each shop that has Ask AI on.

It never removes a service or a category, moves anyone in the queue, or touches sales, percentages, loyalty cards or
logins, and it sends no message to anyone.

### Once only

Every card has an id of its own. What a card saves in the history is filed under that id, so a second tap, or a tap
sent again after a lost connection, finds it there and saves nothing twice. An Undo works the same way.

## Weekly summary

`weekly_summary` works out one whole week (Monday to Sunday) against the week before on the server: takings,
haircuts, average paid haircut, average wait, busiest day and hour, how customers joined, discounts and free
haircuts. The model only words it. The Ask AI page has a "Give me last week's summary" button. It is asked for,
not sent: nothing is emailed or pushed, and it counts as one question.

## What is stored

| Where | What | Who can read it |
| --- | --- | --- |
| the shop owner's database, `aiShops/{shop}/months/{YYYY-MM}` | how many questions, and their cost | the super admin |
| the shop owner's database, `gbpLinks/{shop}` | Google's key for the profile, encrypted, and the profile's name | the server only |
| the main database, `aiShops/_super/months/{YYYY-MM}` | the super admin's own questions | the server only |
| the main database, `gbpStates/{hash}` | a connection being made, for ten minutes | the server only |

No question, answer, review or reply is stored.

## Tests

`npm run build:test`, then `npm run test:ask`. Claude and Google are replaced by stand-ins.

To try real questions on a made-up shop (local emulators only, nothing real is read or changed):
`ANTHROPIC_API_KEY=… node scripts/run-questions.mjs` (with `ASK_AI_LISTS=1` in front to try the cards with several
changes too). It asks about 30 questions, including another owner's
shop and trick text in a pasted review, and saves each answer, the look-ups behind it and every figure no
look-up gave to `.check/ask-questions/results.md`. Without the key a stand-in answers, which checks the set-up only.

## What it can look up

Shops, takings, the live queue, prices and the staff guide; and, as numbers only, loyalty card totals,
discounts given, and how customers joined (walk-in, online or the door code). It is never given a customer's
name, email, mobile number or card.
