# The ChairQueue phone app

One app for iPhone and Android, made with [Capacitor](https://capacitorjs.com). Its screens are the same
Astro pages as the website, built into the app; only live data comes from the internet. The native parts
(tab bar, scanner, staff lock, lock screen card, Wallet) are in `ios/` and `android/`.

- App id: `com.chairqueue.app`. It can never change once the app has been published.
- iPhone: iOS 16 or later (16.2 for the lock screen place). Android: 8 or later.

## Commands

| Command | What it does |
| --- | --- |
| `npm run app:build` | Builds the screens into `dist-app/` (needs the `PUBLIC_FB_*` settings in `.env`) |
| `npm run app:sync` | Builds, then copies the screens into both native projects |
| `npm run app:check` | Lists everything still missing before the stores |
| `npm run test:app` | Clicks through the app's screens against the emulators |
| `npm run test:travel` | Checks travel times, "time to set off" and the Android lock screen card |
| `npm run test:app-alerts` | Checks what the server sends to phones |

Pull requests build both apps and open them on simulators (`.github/workflows/app.yml`). The pictures are
attached to the run as `ios-pictures` and `android-pictures`.

## 1. Firebase

1. Firebase console > Project settings > Add app: an iPhone app and an Android app, both `com.chairqueue.app`.
2. Put `GoogleService-Info.plist` in `ios/App/App/` and `google-services.json` in `android/app/`, over the stand-ins.
3. Add the SHA-1 and SHA-256 of the Play signing key (Play Console > App integrity) and of the upload key to
   the Android app in Firebase, then download `google-services.json` again. Google sign-in needs this.
4. Cloud Messaging > Apple app: upload the APNs key (`.p8`) from Apple Developer > Keys.
5. Authentication > Sign-in method: turn on Apple. For the website as well, make a Services ID at Apple,
   fill it in there, and build the website with `PUBLIC_APPLE_SIGNIN=1`.
6. Run `npm run app:check`; it also puts the Google sign-in address into the iPhone project.

## 2. Server and website

The app needs this version of the rules, functions and website to be live:

    npm run deploy:functions
    node scripts/project/rules.mjs --account <google account> --write
    npm run deploy

Travel times need Google's Routes API switched on, once:

    gcloud services enable routes.googleapis.com --project chairqueue

There is no key: the functions use their own Google account. `functions/travel.js` stops asking at 4,500
journeys a month, inside Google's free allowance, and works the time out from the distance after that (or
whenever Google does not answer). For the store privacy forms: a rounded location is sent only when the
customer asks for the travel time, used for that answer and not stored.

Set each shop's map position in Super admin, or "I'm here" and nearest shops will not know where it is.

## 3. Web links that open the app

    npm run app:check -- --links <APPLE TEAM ID> <SHA-256 of the Play signing key>

Then publish the website. `https://chairqueue.com/.well-known/apple-app-site-association` must open.

## 4. Wallet cards (optional, off until set up)

Put the settings in `functions/.env.chairqueue` (read by `functions/settings.js`) and the keys in Firebase secrets, then deploy the functions.

- **Apple**: make a Pass Type ID and its certificate. `WALLET_APPLE=1`, `APPLE_TEAM_ID`, `APPLE_PASS_TYPE`, and
  `firebase functions:secrets:set APPLE_WALLET` with JSON `{"cert": …, "key": …, "wwdr": …}` (PEM text).
- **Google**: get an issuer account in the Google Pay & Wallet console and give a service account access to it.
  `WALLET_GOOGLE=1`, `GOOGLE_WALLET_ISSUER`, and `firebase functions:secrets:set GOOGLE_WALLET` with its JSON key.

## 5. Build for the stores

**iPhone**: `npm run app:sync`, `npx cap open ios`, choose the SNA Tech team for both App and QueueWidget,
then Product > Archive > Distribute App. The team also needs Push Notifications, Time Sensitive Notifications,
Sign in with Apple and Associated Domains, which Xcode offers to switch on.

**Android**: make an upload key once and keep it, with its password, somewhere safe outside the repository.

    export CQ_KEYSTORE=/path/upload.jks CQ_KEYSTORE_PASSWORD=… CQ_KEY_ALIAS=… CQ_KEY_PASSWORD=…
    npm run app:sync && cd android && ./gradlew bundleRelease

Raise the version for every upload: `versionCode`/`versionName` in `android/app/build.gradle`, and
Version/Build in Xcode.

## 6. Store review

`node scripts/app/review-demo.mjs` makes a demo shop with one login per role and prints the passwords once.
Customers never see that shop listed, and the `reviewQueue` function keeps its queue open. Run it again with
`--remove` after approval.
