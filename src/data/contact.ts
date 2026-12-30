// How a shop owner reaches SNA Tech from the public website. The same details as snatech.co.uk.
const hello = 'Hi SNA Tech, I run a barber shop and would like to see ChairQueue.';
export const contact = {
  email: 'info@snatech.co.uk',
  mailto: `mailto:info@snatech.co.uk?subject=${encodeURIComponent('ChairQueue demo')}&body=${encodeURIComponent(`${hello}\n\nMy name:\nMy mobile:\nBest time to call:\n`)}`,
  whatsapp: `https://wa.me/447903748878?text=${encodeURIComponent(hello)}`,
  whatsappNumber: '07903 748878',
  social: [
    ['Instagram', 'https://www.instagram.com/snatechltd/'],
    ['Facebook', 'https://www.facebook.com/snatechltd'],
    ['LinkedIn', 'https://www.linkedin.com/company/snatech/'],
    ['X', 'https://x.com/snatechltd'],
  ] as [string, string][],
};
