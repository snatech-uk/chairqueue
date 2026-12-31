// Made by scripts/functions-lib.mjs from src/data/guides.ts. Do not edit: change the .ts file.
const shops = [{ name: 'your shop' }];
const shop = shops[0];
export const customerGroups = (base)=>[
        {
            id: 'customers',
            title: 'Using the queue',
            lead: 'Take a number from your phone, wait wherever you like, and come in when it is nearly your turn.',
            film: [
                `${base}/how-it-works/`,
                'Watch the short clips'
            ],
            items: [
                [
                    'How do I join the queue?',
                    `Open the shop’s queue page (scan the code on the door or the poster, or find ${shop.name} on ChairQueue) and tap “Join the queue”. The first time, you make a free account with Google or your email, and give your first name and mobile number. With an email, we send you a link to press first, to check it is yours. You then get a ticket number.`
                ],
                [
                    'When should I head over?',
                    'Your ticket shows how many people are ahead of you and roughly what time to arrive. Turn on turn alerts and your phone tells you when you are nearly up.'
                ],
                [
                    'Choosing when my alerts come',
                    'Under “Alert me when it’s nearly my turn”, pick 10, 20, 30, 45 minutes or 1 hour, or type any number of minutes up to 180. The first alert comes that long before your turn (20 minutes if you do not choose). You can change it while you wait. If you live further away, choose a longer time.'
                ],
                [
                    'How far away can I be when I join?',
                    'Pick 5, 10, 20, 30, 45 minutes or 1 hour, or tap “Other” and type any time up to 3 hours. The shop holds your place until ten minutes after the time you gave.'
                ],
                [
                    'What do I do when I get there?',
                    'Tap “I’m here” on your ticket (or scan the code on the door). Only people in the shop are called, in number order, so do this as soon as you arrive.'
                ],
                [
                    'I am running late',
                    'Tap “Running late” on your ticket. The shop holds your place for ten more minutes. If you do not arrive, your place lapses and your phone tells you why.'
                ],
                [
                    'I cannot make it',
                    'Tap “Leave the queue”. Everyone behind you moves up. You can join again later if the queue is still open.'
                ],
                [
                    'No phone, or no account?',
                    'Just ask at the desk. The shop gives you a number there, and walk-ins and phone customers share one line, in number order.'
                ]
            ]
        },
        {
            id: 'extras',
            title: 'Loyalty card and try-on',
            lead: 'Extras some shops offer.',
            items: [
                [
                    'How does the loyalty card work?',
                    'Shops that run one stamp your card each time you pay for a haircut, when you joined with your account or gave your mobile number at the till. When the card is full, your next haircut there is free. You can see your stamps and past visits on My account.'
                ],
                [
                    'Trying a haircut on my photo',
                    'On shops that offer it, “Try a haircut” lets you take a selfie and see a cut on your own face. Members get a few free previews. Your photo is not stored.'
                ],
                [
                    'My details and my data',
                    'We ask only for your first name, mobile number and email. Using the queue adds a little more, such as today’s ticket and any loyalty visits; the Privacy notice lists all of it. You can change your details, download everything, or delete your account at any time on My account.'
                ]
            ]
        },
        {
            id: 'problems',
            title: 'If something looks wrong',
            lead: 'What the messages on your screen mean.',
            items: [
                [
                    'It says “Queue not started yet”',
                    'The shop has not opened today’s online queue. Walk in as normal, or check back a little later.'
                ],
                [
                    'It says “Queue closed”',
                    'The shop has stopped taking new customers for now, usually because it is close to closing time or very busy. If you already have a ticket, you keep your place.'
                ],
                [
                    'Alerts are blocked on my phone',
                    'Your browser is blocking notifications for ChairQueue. Allow notifications for this site in your browser or phone settings, then come back to your ticket. On an iPhone without the app, add ChairQueue to your home screen first.'
                ],
                [
                    'I lost my ticket',
                    'Open My account: if you have a ticket today, it shows “Open my ticket”. Make sure you are signed in with the same account you joined with.'
                ],
                [
                    'Forgot your password',
                    'On the sign-in screen, tap “Forgot password” and we email you a link to choose a new one.'
                ],
                [
                    'It says “Confirm your email”',
                    'You made your account with an email and password, so we sent that address a link to check it is yours. Open the email, press the link, then come back: the page carries on by itself. Nothing there? Look in your junk folder, or tap “Send it again”. With Google there is nothing to confirm.'
                ]
            ]
        }
    ];
export const staffGroups = (base)=>[
        {
            id: 'barbers',
            title: 'Barbers',
            lead: 'Your own chair on your phone: see who is next, call them, and finish the cut.',
            film: [
                `${base}/how-it-works/shop/?for=barber`,
                'Watch the barbers’ clips'
            ],
            items: [
                [
                    'Getting started',
                    'Open the barber panel and sign in with the login your shop owner gave you. A shared phone asks “Who are you?” once, then remembers. Tap “Start my shift” so customers can be sent to your chair.'
                ],
                [
                    'Calling the next customer',
                    'When your chair is free, tap “Call”. The next person in the shop is sent to your chair and their number shows on the shop TV. Called the wrong person? Tap “Undo call”.'
                ],
                [
                    'Finishing a cut',
                    'Tap “Finish and take payment”, pick the service and how they paid (cash or online), then save. The takings and the customer’s loyalty card update by themselves.'
                ],
                [
                    'Breaks and the end of the day',
                    'Tap “Take a break” and nobody is sent to your chair; “Back from my break” when you return. “End my shift” at the end of the day.'
                ],
                [
                    'Someone did not come',
                    'If a called customer does not sit down, tap “Didn’t come”. The next person can then be called.'
                ],
                [
                    'Adding a walk-in from your phone',
                    'Type their first name (or leave it empty) under “Next up” and tap “Add walk-in”. They get the next number.'
                ]
            ]
        },
        {
            id: 'desk',
            title: 'Front desk',
            lead: 'The queue desk runs the whole shop from one tablet or laptop.',
            film: [
                `${base}/how-it-works/shop/`,
                'Watch the queue desk clips'
            ],
            items: [
                [
                    'Opening the queue each morning',
                    'Open the queue desk and tap “Open today’s queue”. Ticket numbers start again from 1 every day.'
                ],
                [
                    'Walk-ins',
                    'Type a first name (optional) next to “Waiting” and tap “Add walk-in”. Walk-ins and phone customers share one line, in number order.'
                ],
                [
                    'Customers on their way',
                    'Online customers show as “On the way” until they arrive. When they come in, tap “Arrived” (or they tap “I’m here” themselves).'
                ],
                [
                    'Seating someone',
                    'Tap “Call” on a free chair for the next person, or “Seat” on a person to put them in a chair yourself.'
                ],
                [
                    'Finishing and taking payment',
                    'Tap “Finish” on the chair, choose the service and cash or online, and save. A full loyalty card shows as a free haircut.'
                ],
                [
                    'Taking one person out of the queue',
                    'Tap the “⋯” button beside their number and choose “Remove from the queue”. Only that person is removed, and everyone else keeps their place.'
                ],
                [
                    'A haircut at no charge',
                    'When you finish the cut, choose the service and tap “No charge” in place of cash or online. Loyalty stamps are added by the till when the haircut is saved. They cannot be added by hand.'
                ],
                [
                    'Stopping the queue',
                    'Near closing time or when the shop is full, tap “Stop the queue”. Nobody new can join from a phone or the door code and the shop TV says the queue is closed. Everyone already waiting keeps their place, and you can still add walk-ins. It opens again by itself the next day, or tap “Reopen the queue”.'
                ],
                [
                    'A message for customers',
                    'Under Settings, “Short message for customers” shows on everyone’s phone and the shop TV, for example “Back from lunch at 2pm”.'
                ],
                [
                    'Setting up the shop TV',
                    'Under Settings, “Screens for this shop” has the link for the shop TV. Open it full screen on the TV’s browser. It updates by itself.'
                ],
                [
                    'Starting again',
                    'Under Settings, “Clear the queue” removes everyone waiting and in the chairs. Use it only if the queue has got into a muddle.'
                ]
            ]
        },
        {
            id: 'owners',
            title: 'Shop owners',
            lead: 'Set up your team once, then check takings whenever you like.',
            film: [
                `${base}/how-it-works/shop/`,
                'Watch the full film'
            ],
            items: [
                [
                    'Adding barbers',
                    'On the queue desk, open Barbers and tap “Add a barber”. Each barber has a name and a chair number.'
                ],
                [
                    'Giving your staff their own login',
                    'On the queue desk, open Barbers, then “Staff logins”. Add a first name and email and choose a barber or the front desk tablet. Tap “Invite” to send them a ready-made message with the sign-in link and this guide. Remove a login there when someone leaves.'
                ],
                [
                    'Takings and reports',
                    'Open “Takings and reports” from the menu. Switch between day, week and month, and see each barber’s cuts and takings.'
                ],
                [
                    'Changing your prices, special hours and notice',
                    'Open “Prices” from the menu. Edit your price list, your special opening dates and the notice customers see, then tap “Publish”. Nothing changes for customers until you publish.'
                ],
                [
                    'Your partner agreement',
                    'Open “Partner agreement” from the menu to read and sign it. You will see a reminder on your screens while one is waiting.'
                ],
                [
                    'Asking about your shop (Ask AI)',
                    'If SNA Tech has switched it on for your shop, “Ask AI” is in your menu. Ask in plain words, for example “How did this week compare with last week?”, or paste in a review or an email and ask for a reply. It can look at your takings, queue and prices. It never changes anything by itself: for the queue message, minutes per cut, how busy the shop looks, stopping or reopening online joining, the price of a service, special hours for a date and the notice on your page, it can prepare the change on a card, and nothing is saved until you tap Apply. Price, hours and notice changes you apply are listed under “Changes made from Ask AI” on that page, each with an Undo button. AI can be wrong, so check figures that matter on Takings, and leave out customers’ personal details.'
                ],
                [
                    'Answering Google reviews',
                    'If SNA Tech has switched it on, open “Reviews” and connect the Google account that manages the shop’s Business Profile (once, on the website). Your reviews show there. Press Reply, write it yourself or ask for a draft, then press “Post to Google”. Nothing is posted until you do.'
                ]
            ]
        },
        {
            id: 'super',
            title: 'Super admin',
            lead: 'For SNA Tech, who runs ChairQueue: every shop and every shop owner.',
            items: [
                [
                    'Adding a new shop',
                    'In Super admin, open “Add a new shop”: its name, area, web address (chairqueue.com/queue/…, which cannot change later), address and phone. It starts as “being set up”, so customers cannot join it yet. Its own pages (customer page, shop TV, door poster) go online by themselves, usually within a few hours.'
                ],
                [
                    'Adding a shop owner',
                    'Send the shop owner their partner agreement (the shop’s “Write the agreement” button). They open chairqueue.com/agreement/, sign in with that email (Google, or an email login they confirm) and sign. Countersign it, then press “Make … the shop owner” on the shop in Super admin. That login can run its own shop, add its barbers and staff logins and see its takings. It cannot see other shops.'
                ],
                [
                    'Choosing a shop’s features',
                    'In Super admin, under “Features, offers and details”: the online queue (on, or walk-ins at the desk only), the member discount, the loyalty card and haircut try-on. When everything is ready, press “Make this shop live”, or set it to Paused to hide it from customers.'
                ],
                [
                    'Changing prices',
                    'Open “Prices and shop updates” from the menu. Edit the price list and special hours, preview it, then tap “Publish”. Nothing changes on the website until you publish.'
                ],
                [
                    'Loyalty card and first-visit offer',
                    'In Super admin, under “Features, offers and details”, set how many paid haircuts earn a free one (0 turns it off) and the member discount.'
                ],
                [
                    'The door poster',
                    'In Super admin, “Door poster” prints a poster with the shop’s QR code. Customers scan it to join or to say they have arrived.'
                ],
                [
                    'Partner agreements',
                    'Open “Partner agreement” from the menu to write and send one, and to countersign it once the shop owner has signed.'
                ],
                [
                    'Switching on Ask AI or Google reviews for a shop',
                    'Under Shops, open “Features, offers and details” on the shop’s card. Both are off for every shop until you switch them on. For Ask AI you can set the most questions a month (200 if you leave it at 0); the card shows how many were asked and the rough cost. Your own Ask AI covers every shop and never uses up a shop’s questions.'
                ]
            ]
        },
        {
            id: 'fixes',
            title: 'Fixes',
            lead: 'Quick fixes for the most common problems.',
            items: [
                [
                    '“This login has not been added yet”',
                    'You are signed in with an email nobody has added. Ask your shop owner to add it under Barbers, Staff logins, then sign in again.'
                ],
                [
                    'The screen says “Offline”',
                    'The device has lost its internet connection. Check the Wi-Fi, then refresh the page.'
                ],
                [
                    'Customers cannot join',
                    'Check the queue desk: the queue must be open today (“Open today’s queue”) and not stopped. A full queue (40 people) also stops new joins.'
                ],
                [
                    'Two screens changed the same thing',
                    'ChairQueue only ever keeps one: if two people call or finish the same customer at once, the second screen is told it was already done. Nothing is counted twice.'
                ],
                [
                    'Forgot your password',
                    'On any sign-in screen, tap “Forgot password” and we email you a link to choose a new one.'
                ],
                [
                    'Still stuck?',
                    'Contact SNA Tech, who build and look after ChairQueue, at snatech.co.uk.'
                ]
            ]
        }
    ];
