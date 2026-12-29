// Prints the new project's web settings (public: every visitor's browser receives them).
//   node scripts/project/web-config.mjs --account <google account>
import { must, PROJECT, signIn } from './google.mjs';
await signIn();
const FB = 'https://firebase.googleapis.com/v1beta1';
const app = (await must('GET', `${FB}/projects/${PROJECT}/webApps`)).apps.find((a) => a.state !== 'DELETED');
const c = await must('GET', `${FB}/projects/${PROJECT}/webApps/${app.appId}/config`);
console.log(`PUBLIC_FB_API_KEY=${c.apiKey}\nPUBLIC_FB_AUTH_DOMAIN=${c.authDomain}\nPUBLIC_FB_PROJECT_ID=${c.projectId}\nPUBLIC_FB_APP_ID=${c.appId}`);
