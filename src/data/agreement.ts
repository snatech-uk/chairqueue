// The ChairQueue partner agreement between SNA Tech Ltd and a partner shop. The owner fills in
// the blanks on /agreement/ and the finished text is saved, frozen, with the agreement record:
// what a partner signs is exactly the text they read. Changing this template changes only
// agreements made afterwards; agreements already sent or signed keep their own copy.
// The wording follows the draft "ChairQueue partner agreement: Hampton Barbers" (Claude Docs).
export const AGREEMENT_VERSION = '2026-12-31';
// The first shop on ChairQueue: only its agreement has the founding partner wording and price.
export const FOUNDING_SHOP = 'hampton-vale';

export type AgreementFields = {
  shopName: string;        // trading name, e.g. Hampton Barbers
  shopAddress: string;
  shopEmail: string;
  shopPhone: string;
  businessName: string;    // legal name of the partner's business
  ownerName: string;       // the person who signs for the partner
  providerAddress: string; // SNA Tech Ltd's registered office
  signerName: string;      // who signs for SNA Tech
  startDate: string;       // e.g. 15 December 2026
  firstPayment: string;    // e.g. 1 January 2027
  payDay: string;          // e.g. 1st
  setupFee: number;        // pounds
  monthlyFee: number;      // pounds
  tryOnLimit: number;      // AI try-ons a month
};

export const defaultFields = (shop: { name: string; place: string; phone: string }): AgreementFields => ({
  shopName: shop.name, shopAddress: shop.place, shopEmail: '', shopPhone: shop.phone,
  businessName: '', ownerName: '', providerAddress: '', signerName: 'Saeed Murrad, Director',
  startDate: '', firstPayment: '', payDay: '1st', setupFee: 200, monthlyFee: 150, tryOnLimit: 100,
});

const gbp = (n: number) => `£${n.toLocaleString('en-GB', { maximumFractionDigits: 2 })}`;

// The finished agreement as simple markdown (headings, paragraphs, lists, tables, bold, links).
export function agreementText(f: AgreementFields, founding = false): string {
  return `# ChairQueue partner agreement: ${f.shopName}

${f.shopName} pays a one-time setup fee of **${gbp(f.setupFee)}** and then **${gbp(f.monthlyFee)} a month** for the ChairQueue system, the website, social media management and basic SEO, all together.

## 1. Who this agreement is between

| | Provider | Partner |
| --- | --- | --- |
| Business | SNA Tech Ltd, trading as SNA Tech, maker of ChairQueue | ${f.businessName}, trading as ${f.shopName} |
| Company / owner | Company no. 17568099 | ${f.ownerName} |
| Address | ${f.providerAddress} | ${f.shopAddress} |
| Contact | info@snatech.co.uk | ${[f.shopEmail, f.shopPhone].filter(Boolean).join(', ')} |

In this agreement, "we" means SNA Tech and "you" means ${f.shopName}.

${founding ? `**Why this price.** We have known each other for a long time, and ${f.shopName} is the founding partner of ChairQueue: the first shop to use it. Because of that, the setup fee covers only our costs and the monthly fee is far below what these services cost separately. This price is for ${f.shopName} only.` : `**This price** is for ${f.shopName} only.`}

## 2. What is included

Everything below is included in the ${gbp(f.monthlyFee)} a month, for the shop at ${f.shopAddress}.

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

You pay **${gbp(f.setupFee)} once** for setup and **${gbp(f.monthlyFee)} a month** for everything in section 2. Bought separately in the UK market, the same services cost roughly £1,500 or more to set up and £650 or more a month.

**Setup fee: ${gbp(f.setupFee)}, at cost.** It covers only what we spent building the website and setting up the system: buying the domain, hosting, and the time of our development team in Pakistan. We make no profit on it.

| What you get | Typical UK market price | Your price |
| --- | --- | --- |
| Website built for the shop (a small business site of about 5 pages, by a freelancer) | £1,500 to £3,000 one time | Included in the ${gbp(f.setupFee)} setup |
| ChairQueue system (compare: Booksy booking app) | about £40 a month + £5 for each extra barber, + VAT | Included in the ${gbp(f.monthlyFee)} a month |
| Social media management (freelancer, basic posting) | £250 to £500 a month | Included |
| Local SEO for one shop | £300 to £800 a month | Included (basic SEO) |
| Website hosting and maintenance (freelancer) | £50 to £200 a month | Included |

Market prices are published UK price ranges, checked on 13 December 2026. No VAT is added to our fees while SNA Tech Ltd is not VAT registered.

**${founding ? 'The founding partner price' : 'Your price'} is fixed for 12 months.** After that, we may change the monthly fee with 60 days' written notice, and you may end the agreement before the new price starts.

## 4. Payment, term and ending

1. **Setup fee:** paid when you sign. We switch the system on for your shop once it is paid.
2. **Monthly fee:** paid in advance on the ${f.payDay} of each month, by standing order to SNA Tech Ltd's business account. Our bank details are on each invoice.
3. **Late payment:** if a payment is more than 14 days late, we will remind you. If it is more than 30 days late, we may pause the service until it is paid.
4. **Start date:** ${f.startDate}. The first monthly payment is due on ${f.firstPayment}.
5. **Term:** 12 months from the start date, then month to month.
6. **Ending the agreement:** after the first 12 months, either of us can end it with 30 days' written notice (an email is enough).
7. **When it ends, we hand everything over:** your domain, the website files, admin access to your Facebook, Instagram and TikTok pages, and a copy of your takings records. The ChairQueue system itself stops for your shop.
8. **AI haircut try-on:** each try-on costs us money with our AI provider, so it has a monthly limit of ${f.tryOnLimit} try-ons for your shop. If your customers use more, we will agree a small extra charge with you first.

## 5. What each of us does

| SNA Tech will | ${f.shopName} will |
| --- | --- |
| Keep ChairQueue and the website running, and fix problems as soon as we reasonably can | Tell us about price, opening hour or staff changes |
| Make your price, hours and notice changes within 2 working days | Send photos and news for social media, and reply to approval requests within 2 working days |
| Post on your social pages and keep your Google Business Profile up to date | Ask customers' permission before filming or photographing them for posts |
| Set up staff logins, the TV board and the door poster | Keep staff passwords private, and tell us when a staff member leaves so we can remove their login |
| Keep your shop's data safe, and use it only to run your service | Pay the fees on time |

We do our best to keep ChairQueue available at all times, but the internet or a provider can fail. If a fault stops the queue for a whole working day, we will take that day off your next monthly fee.

## 6. Ownership, customer data and the partner name

**What you own:** the ${f.shopName} name and logo, your photos, your website's domain, your social media pages, and your takings records.

**What we own:** the ChairQueue software and its design. You may use it while this agreement runs; this agreement does not transfer the software to you.

**Customer data (UK GDPR):**

- You are the controller of your customers' data: it is your shop's data. We are your processor: we handle it only to run your service and only on your instructions.
- ChairQueue keeps only each customer's first name, email address and mobile number. It never asks for a date of birth, an address or card details.
- Customers can see, download, correct or delete their own details in their ChairQueue account at any time. Details unused for two years are removed.
- We keep the data on Google Cloud servers in London, protect it with sign-in and access rules, and tell you without delay if it is ever exposed.
- **Ask AI and Google reviews** are optional and off unless we switch them on for your shop. With Ask AI on, your questions, and the takings, queue and price figures needed to answer them, are sent to our AI provider, Anthropic, outside the UK, to write the answer. Barbers' names are replaced first and your customers' account details are never sent. If you connect your Google Business Profile, ChairQueue shows its reviews and posts only the replies you press Post on; you can disconnect it at any time. Ask AI has a monthly limit of questions for your shop.
- SNA Tech is registered with the Information Commissioner's Office, registration number ZC299623.
- When this agreement ends, we give you a copy of your data and then delete it from ChairQueue within 30 days, unless the law requires us to keep it.

**Partner name:** you agree that we may say "${f.shopName} is proud to partner with ChairQueue" on your website, on the ChairQueue website and in our social posts, and use your shop as an example for other shops. You can withdraw this permission at any time by email.

## 7. Liability, changes and signatures

1. **Liability:** each of us is responsible only for direct losses we cause. SNA Tech's total liability in any 12 months is limited to the fees you paid in those 12 months. Neither of us is liable for lost profits or lost business. Nothing here limits liability that the law does not allow to be limited.
2. **Changes:** any change to this agreement must be in writing and accepted by both of us. Accepting it in your ChairQueue account counts as writing.
3. **The whole agreement:** this document is the whole agreement between us about these services.
4. **Law:** this agreement is governed by the law of England and Wales, and its courts decide any dispute. We will always try to settle any problem by talking first.
5. **Signing:** each of us signs electronically in ChairQueue: ${f.ownerName} for ${f.shopName}, and ${f.signerName} for SNA Tech Ltd. You can read the signed copy at any time in your ChairQueue account, and we keep a copy too.
`;
}

// Blanks the owner must fill in before the agreement can be sent.
export const missingFields = (f: AgreementFields): string[] => {
  const need: [keyof AgreementFields, string][] = [['businessName', 'the business’s legal name'], ['ownerName', 'the owner’s full name'], ['shopAddress', 'the shop’s address'], ['providerAddress', 'SNA Tech’s registered office address'], ['signerName', 'who signs for SNA Tech'], ['startDate', 'the start date'], ['firstPayment', 'the first payment date'], ['payDay', 'the payment day']];
  return need.filter(([k]) => !String(f[k] ?? '').trim()).map(([, label]) => label);
};
