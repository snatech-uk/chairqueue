// All shop facts live here. Sources: the shop's Google profile, Facebook page and its 2022 website.
export const site = {
  name: 'Hampton Barbers',
  since: 2009,
  description:
    'Hampton Barbers is the walk-in barber shop in Hampton Vale, Peterborough. Skin fades, gents cuts, beard trims and kids cuts, seven days a week since 2009. No appointment needed.',
  phone: '01733 247848',
  phoneHref: 'tel:+441733247848',
  address: { street: '110 Four Chimneys Crescent', locality: 'Hampton Vale', city: 'Peterborough', postcode: 'PE7 8FH' },
  geo: { lat: 52.5325525, lng: -0.2769699 },
  mapsUrl: 'https://www.google.com/maps?cid=17490830983241398359',
  directionsUrl: 'https://www.google.com/maps/dir/?api=1&destination=Hampton+Barbers%2C+110+Four+Chimneys+Crescent%2C+Peterborough+PE7+8FH',
  mapEmbed: 'https://www.google.com/maps?cid=17490830983241398359&output=embed',
  reviewsUrl: 'https://search.google.com/local/reviews?placeid=ChIJwYVzwAPxd0gRV_h_3hvqu_I',
  rating: { value: '4.2', count: 121 },
  facebook: 'https://www.facebook.com/hamptonbarberspboro/',
  instagram: 'https://www.instagram.com/hamptonbarberspboro/',
  company: 'Hampton Barbers Ltd. Registered in England and Wales, company no. 07208206.',
  // day: 0 = Sunday. Times are 24h, Europe/London.
  hours: [
    { day: 1, label: 'Monday', short: 'Mon', open: '09:00', close: '20:00' },
    { day: 2, label: 'Tuesday', short: 'Tue', open: '09:00', close: '20:00' },
    { day: 3, label: 'Wednesday', short: 'Wed', open: '09:00', close: '20:00' },
    { day: 4, label: 'Thursday', short: 'Thu', open: '09:00', close: '20:00' },
    { day: 5, label: 'Friday', short: 'Fri', open: '09:00', close: '20:00' },
    { day: 6, label: 'Saturday', short: 'Sat', open: '08:00', close: '18:00' },
    { day: 0, label: 'Sunday', short: 'Sun', open: '10:00', close: '16:00' },
  ],
};

export const fmt = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`;
};

// Suggested prices based on typical Peterborough barber prices in late 2026. The owner must confirm them.
export type Item = { name: string; price: string; note: string };
export type Category = { name: string; items: Item[] };
export const menu: Category[] = [
  { name: 'Cuts', items: [
    { name: 'Gents Cut', price: '£17' },
    { name: 'Gents Skin Fade', price: '£20', note: 'Zero or taper fade.' },
    { name: 'Crew Cut', price: '£12' },
    { name: 'Crew Cut with Foil', price: '£14' },
    { name: 'Restyle', price: '£22' },
  ] },
  { name: 'Beards', items: [
    { name: 'Beard Shape Up', price: '£12' },
    { name: 'Beard Trim with Cut Throat', price: '£14' },
  ] },
  { name: 'Children and over 65s', items: [
    { name: 'Children 6 to 15', price: '£14' },
    { name: 'Children up to 5', price: '£12' },
    { name: 'Skin Fade up to 15', price: '£17' },
    { name: 'Over 65s', price: '£12' },
  ] },
  { name: 'Extras', items: [
    { name: 'Waxing: Ear or Nose', price: '£3.50', note: 'Each.' },
    { name: 'Head Wash', price: '£6' },
    { name: 'Hair Colour & Wash', price: '£15', note: 'Hair colour not included.' },
  ] },
];

// Example photos for each style (free Unsplash licence, not taken at Hampton Barbers).
export type Style = { key: string; name: string; tags: string[]; blurb: string; by: string; byUrl: string; pos?: string };
export const styles: Style[] = [
  { key: 'skin-fade', name: 'Skin Fade', tags: ['Fades'], blurb: 'Faded down to the skin at the back and sides, blending into length on top.', by: 'Victor Sirbu', byUrl: 'https://unsplash.com/@victorsirbu04', pos: '50% 35%' },
  { key: 'textured-fade', name: 'Textured Fade', tags: ['Fades'], blurb: 'A fade with choppy, textured length on top. Styles in seconds with a little clay.', by: 'Langanis Studio', byUrl: 'https://unsplash.com/@langanisstudio', pos: '45% 40%' },
  { key: 'afro-taper', name: 'Taper on Curly Hair', tags: ['Fades'], blurb: 'A clean taper at the sides that keeps natural curls full on top.', by: 'Obi', byUrl: 'https://unsplash.com/@obionyeador', pos: '50% 45%' },
  { key: 'crew-cut', name: 'Crew Cut', tags: ['Fades'], blurb: 'Short and neat all round, a touch longer on top. Always tidy, no effort.', by: 'Mitchell Orr', byUrl: 'https://unsplash.com/@mitchorr', pos: '55% 35%' },
  { key: 'short-back-sides', name: 'Short Back and Sides', tags: ['Scissor cuts'], blurb: 'The British classic: short and clean round the ears, length kept on top.', by: 'Stephan Louis', byUrl: 'https://unsplash.com/@stephanlouis', pos: '50% 22%' },
  { key: 'textured-crop', name: 'Textured Crop', tags: ['Scissor cuts'], blurb: 'Short fringe pushed forward with lots of texture. Low on upkeep.', by: 'Thomas Marquize', byUrl: 'https://unsplash.com/@tomarquize', pos: '50% 25%' },
  { key: 'quiff', name: 'Quiff', tags: ['Scissor cuts'], blurb: 'Short sides with volume swept up and back at the front.', by: 'Damian Barczak', byUrl: 'https://unsplash.com/@barczakshoots', pos: '50% 25%' },
  { key: 'pompadour', name: 'Slick Back', tags: ['Scissor cuts'], blurb: 'Longer on top and combed back, finished with scissors and comb.', by: 'André Reis', byUrl: 'https://unsplash.com/@andrereispt', pos: '55% 30%' },
  { key: 'beard-sculpt', name: 'Beard Shape-Up', tags: ['Beards & shaves'], blurb: 'Sharp cheek and neck lines on a full beard, matched to your fade.', by: 'Ahmad Ebadi', byUrl: 'https://unsplash.com/@ebadi__ahmad', pos: '50% 30%' },
  { key: 'beard-trim', name: 'Beard Trim', tags: ['Beards & shaves'], blurb: 'Length taken down and tidied with scissors and clippers.', by: 'Mr Shave', byUrl: 'https://unsplash.com/@mrshave', pos: '50% 30%' },
  { key: 'cut-throat-shave', name: 'Cut-Throat Finish', tags: ['Beards & shaves'], blurb: 'Edges finished with a straight razor for the crispest line.', by: 'Antonio Reynoso', byUrl: 'https://unsplash.com/@infantleon', pos: '50% 40%' },
  { key: 'kids-cut', name: 'Kids Cut', tags: ['Kids'], blurb: 'Patient barbers and a smart cut for school, from under 5s upwards.', by: 'Ibrahim Guetar', byUrl: 'https://unsplash.com/@himo_beast1996', pos: '50% 30%' },
];

// Customer reviews. Word-for-word quotes from Google reviews that the shop showed on its
// own 2022 website, plus one recent Google review. Names shortened to first name and initial.
export const reviews = [
  { text: 'Been going here since I was 7 years old, 25 now.', name: 'Google review' },
  { text: 'Never been anywhere else since… excellent service.', name: 'Simon W.' },
  { text: 'Does both my sons hairs amazing! He’s very patient and polite also.', name: 'Emma C.' },
  { text: 'Very friendly and professional service. Staff are well trained and well mannered.', name: 'Hansley M.' },
  { text: 'Very good barbers. Went for a beard trim and service was outstanding.', name: 'Grant M.' },
  { text: 'Friendly efficient staff.', name: 'Ioannis D.' },
];

// Style photos for each design (free Unsplash licence). Fresh uses the credits in `styles` above.
export const styleShots: Record<string, Record<string, { by: string; byUrl: string }>> = {
  "heritage": {
    "skin-fade": {
      "by": "Agustin Fernandez",
      "byUrl": "https://unsplash.com/@agustinfernandez"
    },
    "textured-fade": {
      "by": "Megan Bagshaw",
      "byUrl": "https://unsplash.com/@megbagshaw"
    },
    "afro-taper": {
      "by": "Gulom Nazarov",
      "byUrl": "https://unsplash.com/@modelyano"
    },
    "crew-cut": {
      "by": "Behrouz Sasani",
      "byUrl": "https://unsplash.com/@behrouzsasani"
    },
    "short-back-sides": {
      "by": "Hannah Skelly",
      "byUrl": "https://unsplash.com/@ivelisseskelly"
    },
    "textured-crop": {
      "by": "Matheus Farias",
      "byUrl": "https://unsplash.com/@karmatheux"
    },
    "quiff": {
      "by": "John T.",
      "byUrl": "https://unsplash.com/@shamstopu"
    },
    "pompadour": {
      "by": "Alex Sheldon",
      "byUrl": "https://unsplash.com/@slavewire"
    },
    "beard-sculpt": {
      "by": "Lesly Juarez",
      "byUrl": "https://unsplash.com/@jblesly"
    },
    "beard-trim": {
      "by": "Nathon Oski",
      "byUrl": "https://unsplash.com/@onatecan"
    },
    "cut-throat-shave": {
      "by": "Arthur Humeau",
      "byUrl": "https://unsplash.com/@_aaarthy"
    },
    "kids-cut": {
      "by": "Tommy van Kessel",
      "byUrl": "https://unsplash.com/@tommyvankessel"
    }
  },
  "street": {
    "skin-fade": {
      "by": "Tá Focando",
      "byUrl": "https://unsplash.com/@tafocandofotoefilme"
    },
    "textured-fade": {
      "by": "Hesam Link",
      "byUrl": "https://unsplash.com/@hesamjr"
    },
    "afro-taper": {
      "by": "John Arano",
      "byUrl": "https://unsplash.com/@johnarano"
    },
    "crew-cut": {
      "by": "Behrooz Rahimi",
      "byUrl": "https://unsplash.com/@behroozrahimi"
    },
    "short-back-sides": {
      "by": "Amir Javadzadeh",
      "byUrl": "https://unsplash.com/@awmirjim"
    },
    "textured-crop": {
      "by": "Megan Bagshaw",
      "byUrl": "https://unsplash.com/@megbagshaw"
    },
    "quiff": {
      "by": "Le Thanh Son",
      "byUrl": "https://unsplash.com/@notoriousfan3012"
    },
    "pompadour": {
      "by": "Laszlo Barta",
      "byUrl": "https://unsplash.com/@slie_design"
    },
    "beard-sculpt": {
      "by": "Behrouz Sasani",
      "byUrl": "https://unsplash.com/@behrouzsasani"
    },
    "beard-trim": {
      "by": "César Badilla Miranda",
      "byUrl": "https://unsplash.com/@xbmpro"
    },
    "cut-throat-shave": {
      "by": "Allef Vinicius",
      "byUrl": "https://unsplash.com/@seteph"
    },
    "kids-cut": {
      "by": "Kawê Rodrigues",
      "byUrl": "https://unsplash.com/@kawerodriguess"
    }
  },
  "club": {
    "skin-fade": {
      "by": "Salah Regouane",
      "byUrl": "https://unsplash.com/@salaheregouane"
    },
    "textured-fade": {
      "by": "Megan Bagshaw",
      "byUrl": "https://unsplash.com/@megbagshaw"
    },
    "afro-taper": {
      "by": "Luke Thornton",
      "byUrl": "https://unsplash.com/@lukethorntonofficial"
    },
    "crew-cut": {
      "by": "Or Hakim",
      "byUrl": "https://unsplash.com/@orhakim"
    },
    "short-back-sides": {
      "by": "Nathan Fertig",
      "byUrl": "https://unsplash.com/@nathanfertig"
    },
    "textured-crop": {
      "by": "Thomas Marquize",
      "byUrl": "https://unsplash.com/@tomarquize"
    },
    "quiff": {
      "by": "Bojan Mano",
      "byUrl": "https://unsplash.com/@bojandubov"
    },
    "pompadour": {
      "by": "Alex Sheldon",
      "byUrl": "https://unsplash.com/@slavewire"
    },
    "beard-sculpt": {
      "by": "Eugene Chystiakov",
      "byUrl": "https://unsplash.com/@eugenechystiakov"
    },
    "beard-trim": {
      "by": "Mitchell Orr",
      "byUrl": "https://unsplash.com/@mitchorr"
    },
    "cut-throat-shave": {
      "by": "Victor Sirbu",
      "byUrl": "https://unsplash.com/@victorsirbu04"
    },
    "kids-cut": {
      "by": "Tommy van Kessel",
      "byUrl": "https://unsplash.com/@tommyvankessel"
    }
  }
};

// Opening and about photos for each design (free Unsplash licence). Shop photos are the shop's own.
export const pageCredits: Record<string, { by: string; byUrl: string }[]> = {
  "heritage": [
    {
      "by": "Redd Francisco",
      "byUrl": "https://unsplash.com/@reddfrancisco"
    },
    {
      "by": "André Reis",
      "byUrl": "https://unsplash.com/@andrereispt"
    },
    {
      "by": "Andrea Donato",
      "byUrl": "https://unsplash.com/@andreadonato"
    }
  ],
  "street": [
    {
      "by": "Agustin Fernandez",
      "byUrl": "https://unsplash.com/@agustinfernandez"
    }
  ],
  "fresh": [
    {
      "by": "Michael DeMoya",
      "byUrl": "https://unsplash.com/@demoya"
    }
  ],
  "club": [
    {
      "by": "Reza Ghaemi",
      "byUrl": "https://unsplash.com/@irezaghaemi"
    },
    {
      "by": "Jonathan Cooper",
      "byUrl": "https://unsplash.com/@theshuttervision"
    },
    {
      "by": "André Reis",
      "byUrl": "https://unsplash.com/@andrereispt"
    }
  ]
};

// The shops on ChairQueue. Each has its own website, its own queue and its own staff.
// Kings and Rivergate are on hold (13 Dec 2026): ChairQueue runs for Hampton Barbers only for now.
// Their details stay here, and their database records are untouched; to bring one back, remove
// its `onHold` and rename its page back from src/pages/_<path>.astro to src/pages/<path>.astro.
// These are the starting details: the super admin can change the name, address, phone and
// opening hours of any shop from the owner's panel, and every page then shows the new ones.
// `geo` (latitude, longitude) lets a customer's phone check itself in when it reaches the shop.
// `status`: shops the super admin adds start as 'setup' (staff can get ready, customers cannot
// join yet), then go 'live'; a shop can be 'paused'. Only live shops are listed to customers.
// `biz` is the shop owner's business it belongs to, and the name of the database that holds it.
export type Shop = { id: string; biz?: string; path: string; name: string; area: string; place: string; phone: string; hours: string; directionsUrl: string; geo: [number, number] | null; look: 'heritage' | 'club' | 'street'; accent: string; onHold?: boolean; website?: string; status?: 'setup' | 'live' | 'paused'; added?: boolean };
// The browser tests build the site with these two shops switched on (npm run build:test), so
// journeys across several shops are checked. The published site never sets this.
const HOLD = !import.meta.env?.PUBLIC_CQ_TEST_SHOPS;
export const allShops: Shop[] = [
  { id: 'hampton-vale', biz: 'hampton-barbers', path: 'hampton-barbers', name: 'Hampton Barbers', area: 'Hampton Vale', place: '110 Four Chimneys Crescent, Hampton Vale, Peterborough PE7 8FH', phone: site.phone, hours: '', directionsUrl: site.directionsUrl, geo: [site.geo.lat, site.geo.lng], look: 'heritage', accent: '#d9b76e', website: 'https://hamptonbarbers.uk/' },
  { id: 'kings', biz: 'kings', path: 'kings-barbers', name: 'Kings Barbers', area: 'Orton', place: 'Orton, Peterborough', phone: '', hours: '', directionsUrl: '', geo: null, look: 'club', accent: '#e0a15f', onHold: HOLD },
  { id: 'rivergate', biz: 'rivergate', path: 'rivergate-barbers', name: 'Rivergate Barbers', area: 'Rivergate', place: 'Rivergate Shopping Centre, Peterborough', phone: '', hours: '', directionsUrl: '', geo: null, look: 'street', accent: '#c8f542', onHold: HOLD },
];
// Shops the super admin has added from the Super admin screen since. They are read from the
// database when the site is built (see astro.config.mjs), so each gets its own queue page,
// shop TV, door poster and try-on page at the next site update.
type AddedShop = { id: string; biz: string; name: string; area: string; place: string; phone: string; hours: string; directionsUrl: string; website: string; status: 'setup' | 'live' | 'paused' };
declare const __CQ_ADDED_SHOPS__: AddedShop[] | undefined;
const ACCENTS = ['#d9b76e', '#e0a15f', '#7cc4a4', '#8fb4ff', '#e58fa8', '#c8f542'];
const added: Shop[] = (typeof __CQ_ADDED_SHOPS__ === 'undefined' ? [] : __CQ_ADDED_SHOPS__)
  .filter((a) => !allShops.some((s) => s.id === a.id))
  .map((a, i) => ({ id: a.id, biz: a.biz, path: a.id, name: a.name, area: a.area, place: a.place, phone: a.phone, hours: a.hours, directionsUrl: a.directionsUrl, geo: null, look: 'heritage', accent: ACCENTS[i % ACCENTS.length], website: a.website || `/queue/${a.id}/`, status: a.status, added: true }));
// Every shop (live, being set up, or paused): every staff page, panel and queue uses this list.
export const shops: Shop[] = [...allShops.filter((s) => !s.onHold), ...added];
// The shops customers see listed (front page, their account, "our shops right now").
// The made-up shop for the app stores' reviewers (functions/review.js): never listed to customers.
export const REVIEW_SHOP = 'app-review';
// Stands in for a shop the app does not know yet (added after this copy of the app was made).
// public/any-shop.js puts the real shop's id, from the page's address, in its place.
export const anyShop: Shop = { id: 'any-shop', path: 'any-shop', name: 'Barber shop', area: '', place: '', phone: '', hours: '', directionsUrl: '', geo: null, look: 'heritage', accent: '#d7263d', website: '/queue/any-shop/' };
export const listedShops: Shop[] = shops.filter((s) => (s.status ?? 'live') === 'live' && s.id !== REVIEW_SHOP);
// The product the shops run on, and who makes it.
export const product = { name: 'ChairQueue', mark: 'CQ', by: 'SNA Tech', byUrl: 'https://snatech.co.uk' };
// A shop's own website: its own address when it has one (Hampton Barbers: hamptonbarbers.uk,
// a separate project), otherwise its page here on ChairQueue.
export const websiteOf = (s: Shop, base = '') => s.website ?? `${base}/${s.path}/`;
export const shopById = (id: string) => allShops.find((s) => s.id === id) ?? shops[0];

export const designs = [
  { id: 'heritage', name: 'Heritage', blurb: 'Old-fashioned barber’s card: centred, charcoal and brass, framed photo plates and slow ink-like motion.' },
  { id: 'fresh', name: 'Fresh', blurb: 'Bright and friendly: bold photos, a filterable style gallery, bouncy pop-in motion.' },
  { id: 'street', name: 'Street', blurb: 'Loud black-and-lime poster: giant type, hard wipes, a hover-to-reveal style list.' },
  { id: 'club', name: 'Club', blurb: 'Calm and upmarket: green and cream, arched lookbook photos, soft slow focus-in motion.' },
];
