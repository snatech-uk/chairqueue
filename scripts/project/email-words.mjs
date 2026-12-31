// The words of the "choose a password" email that Google sends for ChairQueue (new logins and
// forgotten passwords). Shows what is there now; with --save it puts the words below in place.
//   node scripts/project/email-words.mjs --account <address signed in to the Firebase CLI> [--save]
import { has, must, PROJECT, signIn } from './google.mjs';

const subject = 'Choose your ChairQueue password';
const body = `<p>Hello,</p>
<p>Use this link to choose the password for your ChairQueue login (%EMAIL%):</p>
<p><a href="%LINK%">Choose my password</a></p>
<p>Then sign in at <a href="https://chairqueue.com/signin/">chairqueue.com</a> with this email address and your new password.</p>
<p>If you did not expect this email, you can ignore it. Nothing changes until the link is used.</p>
<p>ChairQueue, by SNA Tech</p>`;

const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config`;
await signIn();
const show = (c) => { const t = c.notification?.sendEmail?.resetPasswordTemplate ?? {}; console.log(`From: ${t.senderDisplayName ?? '(not set)'}\nSubject: ${t.subject ?? '(Google’s own)'}\n${t.body ?? ''}\n`); };
show(await must('GET', url));
if (has('--save')) {
  const mask = ['senderDisplayName', 'subject', 'body', 'bodyFormat'].map((f) => `notification.sendEmail.resetPasswordTemplate.${f}`).join(',');
  await must('PATCH', `${url}?updateMask=${mask}`, { notification: { sendEmail: { resetPasswordTemplate: { senderDisplayName: 'ChairQueue', subject, body, bodyFormat: 'HTML' } } } });
  console.log('Saved. It now reads:\n');
  show(await must('GET', url));
}
