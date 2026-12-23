// Is this copy of the app ready to send to the stores? Lists what is still a stand-in, and puts the
// details that live in more than one file in step.
//   npm run app:check                          (stops with an error while anything is missing)
//   npm run app:check -- --links <TEAM ID> <SHA-256 of the Play signing key>
//                                              (writes the files that let web links open the app)
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const PLIST = 'ios/App/App/GoogleService-Info.plist', GOOGLE = 'android/app/google-services.json', PROJ = 'ios/App/App.xcodeproj/project.pbxproj';
const APPLE_LINKS = 'public/.well-known/apple-app-site-association', ANDROID_LINKS = 'public/.well-known/assetlinks.json';
const missing = [];
const read = (f) => readFile(f, 'utf8').catch(() => '');

const at = process.argv.indexOf('--links');
if (at > 0) {
  const [team, sha] = process.argv.slice(at + 1);
  if (!/^[A-Z0-9]{10}$/.test(team ?? '') || !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(sha ?? '')) { console.error('Give the 10-character Apple Team ID, then the SHA-256 fingerprint (AA:BB:…) from Play Console > App integrity.'); process.exit(1); }
  await mkdir('public/.well-known', { recursive: true });
  await writeFile(APPLE_LINKS, `${JSON.stringify({ applinks: { details: [{ appIDs: [`${team}.com.chairqueue.app`], components: ['/queue/*', '/try/*', '/account/*'].map((p) => ({ '/': p })) }] } }, null, 2)}\n`);
  await writeFile(ANDROID_LINKS, `${JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'com.chairqueue.app', sha256_cert_fingerprints: [sha] } }], null, 2)}\n`);
  console.log('Wrote the web link files. They work once the website is published.');
}

const plist = await read(PLIST);
const reversed = /<key>REVERSED_CLIENT_ID<\/key>\s*<string>([^<]+)</.exec(plist)?.[1] ?? '';
if (!reversed || /placeholder/i.test(plist)) missing.push(`${PLIST} is a stand-in: download the real one from Firebase > Project settings > the iPhone app`);
else {
  const proj = await read(PROJ), next = proj.replace(/GOOGLE_REVERSED_CLIENT_ID = [^;]+;/g, `GOOGLE_REVERSED_CLIENT_ID = "${reversed}";`);
  if (next !== proj) { await writeFile(PROJ, next); console.log('Google sign-in address updated in the iPhone project.'); }
}
if (/placeholder/i.test(await read(GOOGLE))) missing.push(`${GOOGLE} is a stand-in: download the real one from Firebase > Project settings > the Android app`);
if (!/DEVELOPMENT_TEAM = [A-Z0-9]{10}/.test(await read(PROJ))) missing.push('The iPhone project has no Apple team: open it in Xcode (npx cap open ios), App > Signing & Capabilities, choose the team for both App and QueueWidget');
if (!(await read(APPLE_LINKS)) || !(await read(ANDROID_LINKS))) missing.push('Web links do not open the app yet: npm run app:check -- --links <TEAM ID> <SHA-256>');
for (const k of ['PUBLIC_FB_API_KEY', 'PUBLIC_FB_PROJECT_ID', 'PUBLIC_FB_AUTH_DOMAIN', 'PUBLIC_FB_APP_ID']) if (!process.env[k] && !new RegExp(`^${k}=.+`, 'm').test(await read('.env'))) missing.push(`${k} is not set (.env): the app would have no live data`);
if (missing.length) { console.error(`Not ready for the stores yet:\n${missing.map((m) => `  - ${m}`).join('\n')}`); process.exit(1); }
console.log('Ready to build for the stores.');
