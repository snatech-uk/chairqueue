# ChairQueue on Google Play: everything to copy into Play Console

**Draft, 1 January 2027.**

## 1. Create the app

| Field | Answer |
| --- | --- |
| App name | ChairQueue |
| Default language | English (United Kingdom) |
| App or game, price | App, free |

Read and accept Google's declarations yourself.

## 2. Internal testing (do this first)

1. **Test and release > Testing > Internal testing > Create new release**.
2. Keep Google's own app signing (Play App Signing) switched on.
3. Upload `D:\SNA Tech\ChairQueue-1.0-code1-release.aab`.
4. Release name: `1.0 (1)`. Release notes:

```text
<en-GB>
First version of ChairQueue: see the wait, join the queue and get an alert when it is nearly your turn.
</en-GB>
```

5. On the **Testers** tab, add the testers' Gmail addresses, save, then roll out to internal testing.
6. Open the tester link on the phone and install from Google Play. Remove the earlier test app first.

Google sign-in will not work in this version until Google's signing key is added to Firebase. Email and password will.
Copy the SHA-1 and SHA-256 under **App signing key certificate** (on the app signing page) for that step.

## 3. Store listing

**Short description** (limit 80 characters)

```text
See the wait at your barber, join the queue and get an alert near your turn.
```

**Full description** (limit 4,000 characters)

```text
ChairQueue lets you join your barber's walk-in queue from your phone, so you can wait wherever you like.

FOR CUSTOMERS
• See how long the wait is before you leave home
• Join the queue and get a ticket number
• Follow your place in the queue live
• Turn on alerts to hear when it is nearly your turn
• Check how long it will take you to get to the shop
• Running late? Tell the shop, or leave the queue, with one tap
• Scan the code on the shop door
• Collect loyalty stamps at shops that offer them
• Try a haircut on your own photo at shops that offer it (18 and over)

FOR BARBER SHOPS
• Run the queue from a phone, tablet or computer
• Add walk-ins, call the next customer and record the payment
• Give each barber and the front desk their own login
• See the day's takings

YOUR PRIVACY
• No adverts and no advertising trackers
• The shop screen shows ticket numbers, never names
• Location, camera and alerts are used only if you allow them
• Delete your account at any time

You can only join the queue at shops that use ChairQueue, and while their queue is open. The queue takes no payment: you pay at the shop.

ChairQueue is made by SNA Tech in the UK.
```

| Field | Answer |
| --- | --- |
| Category | Lifestyle |
| Contact email | [CONFIRM: a shared SNA Tech address. It is shown publicly] |
| Website | https://chairqueue.com |
| Privacy policy | https://chairqueue.com/privacy/ |

**Pictures**, all in `docs\play-store\assets`. People, shop and figures in them are made up.

| Picture | File |
| --- | --- |
| App icon | `icon-512.png` |
| Feature graphic | `feature-graphic-1024x500.png` |
| Phone screenshots | `screenshot-1-wait.png`, `screenshot-2-ticket.png`, `screenshot-3-barber.png` |
| Tablet screenshots (optional) | `tablet-1-queue-desk.png`, `tablet-2-takings.png` |

They come from the website's version of the same screens. Google recommends at least four phone screenshots, so add one or
more real ones from the phone before the public release, showing no real customer's name.

## 4. App content

| Question | Suggested answer |
| --- | --- |
| Ads | No |
| Advertising ID | No |
| App access | Some functionality is restricted: give the reviewer logins (section 6) |
| Target age | 18 and over |
| News, government, health or financial app | No |
| Content rating | Utility or other app type. No violence, sexual content, gambling or drugs. Location is not shared with other users. Answer the AI question Yes if asked: haircut previews and Ask AI are made with AI |

## 5. Data safety

Whoever submits this declares it is accurate. It covers everything the app can collect, including optional features.

| Overview question | Answer |
| --- | --- |
| Collects or shares user data? | Yes |
| Encrypted in transit? | Yes |
| Account creation | Username and password; OAuth (Google) |
| Delete account link | https://chairqueue.com/delete-account/ |

| Data type | Required? | Purpose | What it is |
| --- | --- | --- | --- |
| Name | Required | App functionality, Account management | First name on the ticket and account |
| Email address | Required | App functionality, Account management | Sign-in |
| User IDs | Required | App functionality, Account management | Account code |
| Phone number | Required | App functionality | So the shop can ring about a place in the queue |
| Precise location | Optional | App functionality | Travel time only. Sent rounded to about 100 m, which is finer than Google's "approximate". Not kept: tick "processed ephemerally" |
| Photos | Optional | App functionality | Haircut preview. Not stored by ChairQueue |
| Purchase history | Optional | App functionality | Loyalty card visits and stamps |
| Other user-generated content | Optional | App functionality | Reports about a preview, and shop owners' Ask AI questions |
| Device or other IDs | Optional | App functionality | The phone's address for turn alerts |

**Shared with third parties:** suggested answer No, because Google, fal.ai and Anthropic handle data only to provide the
service on ChairQueue's behalf. Check this against their current terms before submitting.

Not collected: bank or card details, contacts, messages, calendar, browsing history, fingerprints or faces.

## 6. Reviewer logins (before the public release, not for internal testing)

Never give Google a real customer's or shop's login. The developer runs `node scripts/app/review-demo.mjs`, after adding
the business "App review" (id `app-review`) in super admin. It makes a hidden demo shop and prints four logins once: type
them straight into Play Console, never into a file or chat. Instructions box:

```text
ChairQueue is a walk-in queue for barber shops. All logins are for a demo shop with made-up data. There is no one-time code.

Customer: sign in, then open https://chairqueue.com/queue/app-review/ to join the queue and see the ticket.
Barber, front desk and shop owner: sign in to see the screens for running the shop.

Location, camera and notifications are optional and the app works without them.
```

### Customer login on its own (started 1 January 2027)

The username and password are in the company password manager. This repository is public: never write either here.

```text
This is a customer account. Use email and password, not Continue with Google. There is no one-time code.

1. Open the app and tap Sign in. Enter the email and password.
2. The Shops tab lists barber shops. Open SNA Test Shop, our test shop, to see the wait and join the queue.
3. My ticket shows your place. Loyalty and More show the other customer screens.

Location, camera and notifications are optional.
```

This covers the customer side only. Barber, front desk and shop owner screens need the demo shop's logins above.
