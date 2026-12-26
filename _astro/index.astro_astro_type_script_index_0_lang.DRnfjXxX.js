import{R as e,o as t}from"./store.DG3hRsLi.js";import{B as n,E as r,H as i,O as a,R as o,T as s,Y as c,c as ee,f as l,g as u,n as d,q as f}from"./cloud.BEQq6xqu.js";import{n as p,t as m}from"./signin.CeE_j6MU.js";import{i as te,l as h,u as g}from"./shops.BFDV0m0r.js";var _=e=>t(e).replace(/\*\*(.+?)\*\*/g,`<strong>$1</strong>`),v=e=>e.trim().replace(/^\|/,``).replace(/\|$/,``).split(`|`).map(e=>e.trim());function y(e){let t=e.replace(/\r/g,``).split(`
`),n=[],r=0;for(;r<t.length;){let e=t[r];if(!e.trim()){r++;continue}let i=/^(#{1,3}) (.*)$/.exec(e);if(i){let e=i[1].length;n.push(`<h${e+1}>${_(i[2])}</h${e+1}>`),r++;continue}if(e.trim().startsWith(`|`)){let e=[];for(;r<t.length&&t[r].trim().startsWith(`|`);)e.push(t[r++]);let[i,,...a]=e;n.push(`<div class="md-table"><table><thead><tr>${v(i).map(e=>`<th scope="col">${_(e)}</th>`).join(``)}</tr></thead><tbody>${a.map(e=>`<tr>${v(e).map(e=>`<td>${_(e)}</td>`).join(``)}</tr>`).join(``)}</tbody></table></div>`);continue}let a=/^\d+\. /,o=/^- /;if(a.test(e)||o.test(e)){let i=a.test(e)?`ol`:`ul`,s=i===`ol`?a:o,c=[];for(;r<t.length&&s.test(t[r]);)c.push(`<li>${_(t[r++].replace(s,``))}</li>`);n.push(`<${i}>${c.join(``)}</${i}>`);continue}let s=[];for(;r<t.length&&t[r].trim()&&!/^(#{1,3} |\||\d+\. |- )/.test(t[r].trim());)s.push(t[r++]);n.push(`<p>${_(s.join(` `))}</p>`)}return n.join(`
`)}var b=`2026-12-13`,ne=e=>({shopName:e.name,shopAddress:e.place,shopEmail:``,shopPhone:e.phone,businessName:``,ownerName:``,providerAddress:``,signerName:`Saeed Murrad, Director`,startDate:``,firstPayment:``,payDay:`1st`,setupFee:200,monthlyFee:150,tryOnLimit:100}),x=e=>`£${e.toLocaleString(`en-GB`,{maximumFractionDigits:2})}`;function S(e){return`# ChairQueue partner agreement: ${e.shopName}

${e.shopName} pays a one-time setup fee of **${x(e.setupFee)}** and then **${x(e.monthlyFee)} a month** for the ChairQueue system, the website, social media management and basic SEO, all together.

## 1. Who this agreement is between

| | Provider | Partner |
| --- | --- | --- |
| Business | SNA Tech Ltd, trading as SNA Tech, maker of ChairQueue | ${e.businessName}, trading as ${e.shopName} |
| Company / owner | Company no. 17568099 | ${e.ownerName} |
| Address | ${e.providerAddress} | ${e.shopAddress} |
| Contact | info@snatech.co.uk | ${[e.shopEmail,e.shopPhone].filter(Boolean).join(`, `)} |

In this agreement, "we" means SNA Tech and "you" means ${e.shopName}.

**Why this price.** We have known each other for a long time, and ${e.shopName} is the founding partner of ChairQueue: the first shop to use it. Because of that, the setup fee covers only our costs and the monthly fee is far below what these services cost separately. This price is for ${e.shopName} only.

## 2. What is included

Everything below is included in the ${x(e.monthlyFee)} a month, for the shop at ${e.shopAddress}.

| Service | What you get |
| --- | --- |
| ChairQueue subscription | The walk-in queue: customers join from their phone or the door code; the queue desk; each barber's own panel; the shop TV board and door poster; payments recorded as cash or online; daily, weekly and monthly takings and each barber's share; staff logins; customer alerts; AI haircut try-on (with a fair monthly limit, see section 4). New features are added as we release them. |
| Website | Your shop website: hosting, security updates, and your changes to prices, opening hours and notices. |
| Domain | We register and renew your website's domain for you. |
| Social media management | Your Facebook and Instagram pages: about 8 posts a month, including Reels, with captions and hashtags. TikTok is added once the account is set up. |
| Basic SEO | Your Google Business Profile kept up to date, the website's page titles, descriptions and local search details, and a check every month that the shop shows up in local search. |
| Support | Help by WhatsApp or email on working days, Monday to Friday. |

**Not included:** money spent on paid ads; a TV, tablet or printer for the shop; photo or video shoots at the shop; any other shop. We can add any of these later by written agreement.

## 3. Fees

You pay **${x(e.setupFee)} once** for setup and **${x(e.monthlyFee)} a month** for everything in section 2. Bought separately in the UK market, the same services cost roughly £1,500 or more to set up and £650 or more a month.

**Setup fee: ${x(e.setupFee)}, at cost.** It covers only what we spent building the website and setting up the system: buying the domain, hosting, and the time of our development team in Pakistan. We make no profit on it.

| What you get | Typical UK market price | Your price |
| --- | --- | --- |
| Website built for the shop (a small business site of about 5 pages, by a freelancer) | £1,500 to £3,000 one time | Included in the ${x(e.setupFee)} setup |
| ChairQueue system (compare: Booksy booking app) | about £40 a month + £5 for each extra barber, + VAT | Included in the ${x(e.monthlyFee)} a month |
| Social media management (freelancer, basic posting) | £250 to £500 a month | Included |
| Local SEO for one shop | £300 to £800 a month | Included (basic SEO) |
| Website hosting and maintenance (freelancer) | £50 to £200 a month | Included |

Market prices are published UK price ranges, checked on 13 December 2026. No VAT is added to our fees while SNA Tech Ltd is not VAT registered.

**The founding partner price is fixed for 12 months.** After that, we may change the monthly fee with 60 days' written notice, and you may end the agreement before the new price starts.

## 4. Payment, term and ending

1. **Setup fee:** paid when you sign. We switch the system on for your shop once it is paid.
2. **Monthly fee:** paid in advance on the ${e.payDay} of each month, by standing order to SNA Tech Ltd's business account. Our bank details are on each invoice.
3. **Late payment:** if a payment is more than 14 days late, we will remind you. If it is more than 30 days late, we may pause the service until it is paid.
4. **Start date:** ${e.startDate}. The first monthly payment is due on ${e.firstPayment}.
5. **Term:** 12 months from the start date, then month to month.
6. **Ending the agreement:** after the first 12 months, either of us can end it with 30 days' written notice (an email is enough).
7. **When it ends, we hand everything over:** your domain, the website files, admin access to your Facebook, Instagram and TikTok pages, and a copy of your takings records. The ChairQueue system itself stops for your shop.
8. **AI haircut try-on:** each try-on costs us money with our AI provider, so it has a monthly limit of ${e.tryOnLimit} try-ons for your shop. If your customers use more, we will agree a small extra charge with you first.

## 5. What each of us does

| SNA Tech will | ${e.shopName} will |
| --- | --- |
| Keep ChairQueue and the website running, and fix problems as soon as we reasonably can | Tell us about price, opening hour or staff changes |
| Make your price, hours and notice changes within 2 working days | Send photos and news for social media, and reply to approval requests within 2 working days |
| Post on your social pages and keep your Google Business Profile up to date | Ask customers' permission before filming or photographing them for posts |
| Set up staff logins, the TV board and the door poster | Keep staff passwords private, and tell us when a staff member leaves so we can remove their login |
| Keep your shop's data safe, and use it only to run your service | Pay the fees on time |

We do our best to keep ChairQueue available at all times, but the internet or a provider can fail. If a fault stops the queue for a whole working day, we will take that day off your next monthly fee.

## 6. Ownership, customer data and the partner name

**What you own:** the ${e.shopName} name and logo, your photos, your website's domain, your social media pages, and your takings records.

**What we own:** the ChairQueue software and its design. You may use it while this agreement runs; this agreement does not transfer the software to you.

**Customer data (UK GDPR):**

- You are the controller of your customers' data: it is your shop's data. We are your processor: we handle it only to run your service and only on your instructions.
- ChairQueue keeps only each customer's first name, email address and mobile number. It never asks for a date of birth, an address or card details.
- Customers can see, download, correct or delete their own details in their ChairQueue account at any time. Details unused for two years are removed.
- We keep the data on Google Cloud servers in London, protect it with sign-in and access rules, and tell you without delay if it is ever exposed.
- SNA Tech is registered with the Information Commissioner's Office, registration number ZC299623.
- When this agreement ends, we give you a copy of your data and then delete it from ChairQueue within 30 days, unless the law requires us to keep it.

**Partner name:** you agree that we may say "${e.shopName} is proud to partner with ChairQueue" on your website, on the ChairQueue website and in our social posts, and use your shop as an example for other shops. You can withdraw this permission at any time by email.

## 7. Liability, changes and signatures

1. **Liability:** each of us is responsible only for direct losses we cause. SNA Tech's total liability in any 12 months is limited to the fees you paid in those 12 months. Neither of us is liable for lost profits or lost business. Nothing here limits liability that the law does not allow to be limited.
2. **Changes:** any change to this agreement must be in writing and accepted by both of us. Accepting it in your ChairQueue account counts as writing.
3. **The whole agreement:** this document is the whole agreement between us about these services.
4. **Law:** this agreement is governed by the law of England and Wales, and its courts decide any dispute. We will always try to settle any problem by talking first.
5. **Signing:** each of us signs electronically in ChairQueue: ${e.ownerName} for ${e.shopName}, and ${e.signerName} for SNA Tech Ltd. You can read the signed copy at any time in your ChairQueue account, and we keep a copy too.
`}var C=e=>[[`businessName`,`the business’s legal name`],[`ownerName`,`the owner’s full name`],[`shopAddress`,`the shop’s address`],[`providerAddress`,`SNA Tech’s registered office address`],[`signerName`,`who signs for SNA Tech`],[`startDate`,`the start date`],[`firstPayment`,`the first payment date`],[`payDay`,`the payment day`]].filter(([t])=>!String(e[t]??``).trim()).map(([,e])=>e),w=document.querySelector(`[data-agree]`),T=w.dataset.base??``,E=JSON.parse(w.dataset.shops),D=(e,t=w)=>t.querySelector(e),O=D(`[data-status]`),k=D(`[data-account]`),A=D(`[data-new]`),j=D(`[data-list]`),M=D(`[data-items]`),N=D(`[data-new-form]`),P=D(`[data-new-msg]`),F=D(`[data-preview-doc]`);p(k,{formId:`ag-signin`});var I=e=>e?new Date(e).toLocaleString(`en-GB`,{timeZone:`Europe/London`,day:`numeric`,month:`long`,year:`numeric`,hour:`2-digit`,minute:`2-digit`}):``,re=e=>e.status===`active`?`<span class="u-chip u-chip--ok">Signed by both</span>`:e.status===`signed`?`<span class="u-chip u-chip--info">Signed by the partner</span>`:e.status===`withdrawn`?`<span class="u-chip">Withdrawn</span>`:`<span class="u-chip u-chip--wait">Waiting for signature</span>`,L=null,R=`none`,z=``,B=[],V=``,H=e=>`<section class="ag__sigs" aria-label="Signatures">
    <h2>Signatures</h2>
    <dl>
      <div><dt>For ${t(g(e.shop))}</dt><dd>${e.signed?`<b>${t(e.signed.name)}</b> signed electronically on ${t(I(e.signed.at))}, signed in as ${t(e.signed.email)}.`:`Not signed yet. To be signed by ${t(e.ownerName)} (${t(e.partnerEmail)}).`}</dd></div>
      <div><dt>For SNA Tech Ltd</dt><dd>${e.counter?`<b>${t(e.counter.name)}</b> signed electronically on ${t(I(e.counter.at))}.`:`Not signed yet.`}</dd></div>
    </dl>
    <p class="ag__fp">Sent on ${t(I(e.createdAt))}. Template ${t(e.version)}. Fingerprint of this text (SHA-256): <code>${t(e.hash)}</code></p>
  </section>`,U=e=>R!==`partner`&&R!==`signer`||e.status!==`sent`?``:L?.email.toLowerCase()===e.partnerEmail?`<form class="u-panel ag__sign" data-sign="${e.id}">
      <h2>Sign this agreement</h2>
      <label class="ag__tick"><input type="checkbox" name="ok" required /> I have read the whole agreement above and I agree to it on behalf of ${t(g(e.shop))}.</label>
      <label class="u-field">Your full name <input class="u-input" name="name" maxlength="80" autocomplete="name" value="${t(e.ownerName)}" required /></label>
      <p class="u-hint">Pressing Sign is your electronic signature. We record your name, your login (${t(L?.email??``)}), the date and time, and the fingerprint of this exact text.</p>
      <button type="submit" class="u-btn u-btn--primary u-btn--lg">Sign the agreement</button>
      <p class="u-msg" data-sign-msg role="status" hidden></p>
    </form>`:`<p class="ag__note">This agreement is for <b>${t(e.partnerEmail)}</b> to sign. Sign in with that login to sign it.</p>`,W=e=>R===`owner`?`<div class="ag__acts">
    ${e.status===`signed`?`<form class="ag__counter" data-counter="${e.id}"><label class="u-field">Your name <input class="u-input" name="name" maxlength="80" value="Saeed Murrad, Director" required /></label><button type="submit" class="u-btn u-btn--primary">Countersign for SNA Tech</button></form>`:``}
    ${e.status===`sent`?`<button type="button" class="u-btn" data-copy="${e.id}">Copy the signing link</button><button type="button" class="u-btn u-btn--danger" data-withdraw="${e.id}">Withdraw</button>`:``}
  </div>`:``,G=(e,n)=>`<details class="u-panel ag__item" data-item="${e.id}" ${n?`open`:``}>
    <summary><span class="ag__sum"><b>${t(e.title)}</b><small>${R===`owner`?`${t(g(e.shop))} · ${t(e.partnerEmail)} · `:``}sent ${t(I(e.createdAt))}</small></span>${re(e)}</summary>
    <div class="ag__in">
      <div class="ag__tools"><button type="button" class="u-btn u-btn--sm" data-print="${e.id}">Print or save as PDF</button></div>
      <article class="ag__doc" data-doc="${e.id}">${y(e.body)}${H(e)}</article>
      ${U(e)}
      ${W(e)}
    </div>
  </details>`,K=()=>{let e=R===`owner`?B:B.filter(e=>e.status!==`withdrawn`);D(`[data-list-h]`).textContent=R===`owner`?`All agreements`:e.length>1?`Your agreements`:`Your agreement`;let t=R===`owner`?e.find(e=>e.status===`signed`)?.id:(e.find(e=>e.status===`sent`)??e[0])?.id;M.innerHTML=e.length?e.map(e=>G(e,e.id===t)).join(``):`<p class="u-empty">${R===`owner`?`No agreements yet. Write one above.`:`There is no agreement for your shop yet. SNA Tech will send it to you here.`}</p>`,j.hidden=!1,R===`owner`&&!B.length&&(A.open=!0)},q=async()=>{try{B=R===`signer`?await s(L.email):await u(R===`partner`?z:void 0),K()}catch(e){O.textContent=l(e)?`This login cannot open the agreements.`:`Could not load the agreements. Check the connection and try again.`}},J=()=>{let e=new FormData(N),t=t=>String(e.get(t)??``).trim(),n=t=>Math.max(0,Math.round(Number(e.get(t)??0))||0);return{shop:t(`shop`),partnerEmail:t(`partnerEmail`).toLowerCase(),shopName:t(`shopName`),shopAddress:t(`shopAddress`),shopEmail:t(`shopEmail`),shopPhone:t(`shopPhone`),businessName:t(`businessName`),ownerName:t(`ownerName`),providerAddress:t(`providerAddress`),signerName:t(`signerName`),startDate:t(`startDate`),firstPayment:t(`firstPayment`),payDay:t(`payDay`),setupFee:n(`setupFee`),monthlyFee:n(`monthlyFee`),tryOnLimit:n(`tryOnLimit`)}},Y=e=>{let t=h(e),n=ne({name:t.name,place:t.place,phone:t.phone});for(let[e,t]of Object.entries(n)){let n=N.elements.namedItem(e);n&&n.type!==`select-one`&&(n.value=String(t))}},X=e=>{P.textContent=e,P.hidden=!e},Z=D(`[data-shop-pick]`),Q=new URLSearchParams(location.search).get(`shop`)??``,$=()=>{let e=Z.value||Q,n=[...new Set([...E,...te()])];Z.innerHTML=n.map(e=>`<option value="${t(e)}">${t(g(e))}</option>`).join(``),n.includes(e)&&(Z.value=e),N.contains(document.activeElement)&&document.activeElement!==Z||Y(Z.value)};Z.addEventListener(`change`,()=>Y(Z.value)),$(),document.addEventListener(`hb-shops`,$),Q&&(A.open=!0),D(`[data-preview]`).addEventListener(`click`,()=>{F.innerHTML=`<p class="ag__prev-label">Preview: this is the text the partner will sign.</p>${y(S(J()))}`,F.hidden=!1,F.scrollIntoView({behavior:matchMedia(`(prefers-reduced-motion: reduce)`).matches?`auto`:`smooth`,block:`start`})}),N.addEventListener(`submit`,async e=>{e.preventDefault();let t=J(),n=C(t);if(n.length)return X(`Fill in ${n.join(`, `)}.`);if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t.partnerEmail))return X(`The owner’s email does not look right.`);if(!B.some(e=>e.shop===t.shop&&e.status!==`withdrawn`&&e.status!==`active`)||confirm(`This shop already has an agreement waiting to be signed. Send another one as well?`)){X(`Sending…`);try{await o({shop:t.shop,title:`ChairQueue partner agreement: ${t.shopName}`,version:b,body:S(t),partnerEmail:t.partnerEmail,ownerName:t.ownerName}),X(`Sent. Send ${t.ownerName} the link chairqueue.com/agreement/: they sign in there with ${t.partnerEmail} (Google, or an email and password) and sign. Once you have countersigned, make them the shop owner on Super admin.`),F.hidden=!0,await q()}catch(e){X(l(e)?`Only the owner can send agreements.`:`Could not send. Check the connection and try again.`)}}}),M.addEventListener(`submit`,async e=>{let t=e.target;e.preventDefault();let n=String(new FormData(t).get(`name`)??``).trim(),r=t.querySelector(`[data-sign-msg]`),a=e=>{r?(r.textContent=e,r.hidden=!e):e&&alert(e)};if(n.length<2)return a(`Type your full name.`);if(t.dataset.sign){if(!t.elements.namedItem(`ok`).checked)return a(`Tick the box to confirm you have read and agree to it.`);let e=B.find(e=>e.id===t.dataset.sign);a(`Signing…`);try{await i(e,n),await q(),O.textContent=`Signed. Thank you. SNA Tech will countersign, and you can read the agreement here at any time.`,O.scrollIntoView({block:`center`})}catch(e){a(e.code===`text-changed`?`This text does not match the one sent. Reload the page and try again.`:l(e)?`This login cannot sign this agreement.`:`Could not sign. Check the connection and try again.`)}}else if(t.dataset.counter)try{await ee(t.dataset.counter,n),await q(),O.innerHTML=`Countersigned. The agreement is now signed by both. Next: <a class="u-link" href="${T}/super/">make them the shop owner on Super admin</a>.`}catch{alert(`Could not countersign. Check the connection and try again.`)}}),M.addEventListener(`click`,async t=>{let n=t.target.closest(`[data-print],[data-withdraw],[data-copy]`);if(n){if(n.dataset.print)V=n.dataset.print,w.querySelectorAll(`.ag__item`).forEach(e=>e.classList.toggle(`is-print`,e.dataset.item===V)),w.querySelector(`[data-item="${V}"]`).open=!0,window.print();else if(n.dataset.withdraw){if(!confirm(`Withdraw this agreement? It stays on record as withdrawn and can no longer be signed.`))return;try{await c(n.dataset.withdraw),await q()}catch{alert(`Could not withdraw it. Try again.`)}}else if(n.dataset.copy){let t=`${e()}${T}/agreement/`;navigator.clipboard.writeText(t).then(()=>{n.textContent=`Link copied`},()=>prompt(`Copy this link:`,t))}}}),window.addEventListener(`afterprint`,()=>w.querySelectorAll(`.ag__item.is-print`).forEach(e=>e.classList.remove(`is-print`))),r(async e=>{L=e?{uid:e.uid,email:e.email}:null,R=`none`,B=[],A.hidden=!0,j.hidden=!0,M.innerHTML=``;let n=D(`[data-nav]`);if(n.hidden=!0,!e){O.textContent=`Sign in to read your agreement.`,k.innerHTML=`<div class="u-gate"><h2>Sign in to see your agreement</h2><p class="u-hint">For shop owners who partner with ChairQueue. Use the login SNA Tech made for you.</p>${m({formId:`ag-signin`})}</div>`;return}O.textContent=`Checking this login…`,k.innerHTML=``;let r=await f();if(r.role===`owner`?R=`owner`:r.role===`staff`&&r.staff?.role===`admin`&&(R=`partner`,z=r.staff.shop),R===`none`&&e.email){if(!e.verified&&!await a().catch(()=>!1)){O.textContent=`Confirm your email to see your agreement.`,k.innerHTML=`<div class="u-gate"><h2>Confirm your email</h2><p>You are signed in as <strong>${t(e.email)}</strong>. If SNA Tech sent your partner agreement to this email, confirm it is yours: we email you a link, you press it, then come back here.</p><p class="ag__acts"><button type="button" class="u-btn u-btn--primary" data-verify>Email me the link</button><button type="button" class="u-btn" data-recheck>I have pressed the link</button></p><p class="u-msg" data-verify-msg role="status" hidden></p><p class="u-hint">Or sign out and sign in with Google using this email. <button type="button" class="u-link" data-out>Sign out</button></p></div>`;return}try{(await s(e.email)).length&&(R=`signer`)}catch{}}R===`none`?(O.textContent=`This login has no agreement to see.`,k.innerHTML=`<p>Agreements are for shop owners. You are signed in as <strong>${t(e.email)}</strong>. <button type="button" class="u-link" data-out>Sign out</button></p>`):(n.innerHTML=R===`owner`?`<a href="${T}/super/">Super admin</a><a href="${T}/admin/live/">Queue desk</a>`:R===`partner`?`<a href="${T}/admin/live/">Queue desk</a><a href="${T}/admin/reports/">Reports</a>`:``,n.hidden=R===`signer`,O.textContent=R===`owner`?`Write, send and countersign partner agreements.`:`Your partner agreement with SNA Tech.`,k.innerHTML=``,A.hidden=R!==`owner`,await q(),R!==`owner`&&B.some(e=>e.status===`sent`)?O.textContent=`Please read your agreement and sign it at the end.`:R===`signer`&&(O.textContent=`Thank you for signing. Once SNA Tech has countersigned, your login becomes the shop owner’s: sign in at chairqueue.com/admin/live/ to add your barbers.`))}),k.addEventListener(`click`,async t=>{let r=t.target;if(r.closest(`[data-out]`))return void d();let i=k.querySelector(`[data-verify-msg]`),o=e=>{i&&(i.textContent=e,i.hidden=!e)};if(r.closest(`[data-verify]`))try{await n(`${e()}${T}/agreement/`),o(`Sent. Open the email, press the link, then come back here and press “I have pressed the link”.`)}catch{o(`Could not send the email just now. Wait a minute and try again.`)}else r.closest(`[data-recheck]`)&&(o(`Checking…`),await a().catch(()=>!1)?location.reload():o(`Not confirmed yet. Press the link in the email first (check your spam folder too).`))});