// Gives the new project the picture service's key (haircut try-on), straight from the old project's
// safe to the new one's. The key is never shown or saved on this computer. Run by Saeed:
//   node scripts/project/copy-key.mjs --account <google account>
import { call, LONDON, must, PROJECT, signIn } from './google.mjs';
await signIn();
const at = (p) => `https://secretmanager.googleapis.com/v1/projects/${p}/secrets`;
if ((await call('GET', `${at(PROJECT)}/FAL_KEY/versions/latest`)).ok) { console.log('The key is already there. Nothing to do.'); process.exit(0); }
const { payload } = await must('GET', `${at('hampton-barbers')}/FAL_KEY/versions/latest:access`, null, 'hampton-barbers');
await call('POST', `${at(PROJECT)}?secretId=FAL_KEY`, { replication: { userManaged: { replicas: [{ location: LONDON }] } } });
await must('POST', `${at(PROJECT)}/FAL_KEY:addVersion`, { payload: { data: payload.data } });
console.log('Done: the new project has the picture service’s key.');
