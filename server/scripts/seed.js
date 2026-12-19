// Fresh local demo data. Running `npm run seed` wipes every planner-owned
// collection and creates three realistic demo planners from scratch.
//
// All three accounts share the master password from SEED_PASSWORD in
// server/.env, and each has its own clients, vendors, events, tasks,
// vendor assignments and Action Center items.
import '../src/config/env.js';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import ActionItem from '../src/models/ActionItem.js';
import Client from '../src/models/Client.js';
import Event from '../src/models/Event.js';
import EventVendor from '../src/models/EventVendor.js';
import Task from '../src/models/Task.js';
import User from '../src/models/User.js';
import Vendor from '../src/models/Vendor.js';
import { regenerateActionsForUser } from '../src/services/actionService.js';

const masterPassword = process.env.SEED_PASSWORD;
const DAY = 24 * 60 * 60 * 1000;

// A date `days` from today at 10:00 local time, so demo events look natural.
function daysFromNow(days) {
  const date = new Date(Date.now() + days * DAY);
  date.setHours(10, 0, 0, 0);
  return date;
}

// Delete all existing records so the seed always starts from a clean slate.
async function wipeDatabase() {
  await Promise.all([
    ActionItem.deleteMany({}),
    EventVendor.deleteMany({}),
    Task.deleteMany({}),
    Event.deleteMany({}),
    Vendor.deleteMany({}),
    Client.deleteMany({}),
    User.deleteMany({})
  ]);
}

// Creates one planner account plus all of its owned demo records.
async function seedPlanner(spec) {
  const user = await User.create({
    name: spec.name,
    email: spec.email,
    password: masterPassword,
    businessName: spec.businessName,
    plannerProfile: {
      eventTypeIds: spec.eventTypeIds,
      onboardingCompletedAt: new Date(),
      timeZone: 'Asia/Kolkata',
      currency: 'INR'
    }
  });
  const userId = user._id;

  // Clients are keyed so events can refer to them by a readable name.
  const clientsByKey = {};
  for (const [key, data] of Object.entries(spec.clients)) {
    clientsByKey[key] = await Client.create({ userId, ...data });
  }

  const vendorsByKey = {};
  for (const [key, data] of Object.entries(spec.vendors)) {
    vendorsByKey[key] = await Vendor.create({ userId, ...data });
  }

  const eventsByKey = {};
  let taskCount = 0;
  let assignmentCount = 0;

  for (const eventSpec of spec.events) {
    const { key, client, inDays, tasks = [], vendors = [], ...eventFields } = eventSpec;

    const event = await Event.create({
      userId,
      clientId: clientsByKey[client]._id,
      startAt: daysFromNow(inDays),
      ...eventFields
    });
    eventsByKey[key] = event;

    // Tasks stored under an event may be open, completed or overdue.
    if (tasks.length) {
      await Task.create(tasks.map((task) => {
        const { dueInDays, ...taskFields } = task;
        return {
          userId,
          eventId: event._id,
          ...taskFields,
          ...(dueInDays === undefined ? {} : { dueAt: daysFromNow(dueInDays) })
        };
      }));
      taskCount += tasks.length;
    }

    // Assignments link a catalog vendor to this event with its own price.
    if (vendors.length) {
      await EventVendor.create(vendors.map((assignment) => {
        const { vendor, category, status, amount, notes } = assignment;
        return {
          userId,
          eventId: event._id,
          vendorId: vendorsByKey[vendor]._id,
          serviceCategoryId: category,
          status,
          agreedAmount: amount,
          notes: notes || ''
        };
      }));
      assignmentCount += vendors.length;
    }
  }

  // Rules create the Action Center suggestions for this planner's data.
  const generated = await regenerateActionsForUser(userId);

  // A couple of hand-written actions show the manual source alongside rules.
  for (const action of spec.manualActions || []) {
    const { event, client, dueInDays, ...actionFields } = action;
    await ActionItem.create({
      userId,
      dedupeKey: `manual:${crypto.randomUUID()}`,
      source: 'manual',
      type: 'manual',
      ...actionFields,
      eventId: event ? eventsByKey[event]._id : null,
      clientId: client ? clientsByKey[client]._id : null,
      dueAt: dueInDays === undefined ? null : daysFromNow(dueInDays)
    });
  }

  return {
    clients: Object.keys(spec.clients).length,
    vendors: Object.keys(spec.vendors).length,
    events: spec.events.length,
    tasks: taskCount,
    assignments: assignmentCount,
    actions: generated.total + (spec.manualActions || []).length
  };
}

const planners = [
  // 1. Wedding and social-event planner in Bengaluru.
  {
    name: 'Priya Nair',
    email: 'priya@petalandpine.in',
    businessName: 'Petal & Pine Events',
    eventTypeIds: ['wedding', 'engagement_party', 'milestone_birthday', 'anniversary'],
    clients: {
      ravi: {
        name: 'Ravi Kumar',
        phone: '+919876543210',
        email: 'ravi.kumar@example.com',
        source: 'Referral',
        preferredContact: 'WhatsApp',
        address: 'Indiranagar, Bengaluru',
        notes: 'Wedding reception at The Lakehouse; menu tasting already done.',
        status: 'Booked'
      },
      ananya: {
        name: 'Ananya Sharma',
        phone: '+919845012345',
        email: 'ananya.sharma@example.com',
        source: 'Instagram',
        preferredContact: 'Phone call',
        address: 'Koramangala, Bengaluru',
        notes: '30th birthday with a pastel garden theme.',
        status: 'Booked'
      },
      priyaMenon: {
        name: 'Priya Menon',
        phone: '+919900112233',
        email: 'priya.menon@nexuscorp.example',
        company: 'Nexus Corp',
        source: 'Referral',
        preferredContact: 'Email',
        address: 'Whitefield, Bengaluru',
        notes: 'Year-end gala for 250 guests; waiting for management approval.',
        status: 'Contacted'
      },
      farah: {
        name: 'Farah Khan',
        phone: '+919845067890',
        source: 'WhatsApp',
        preferredContact: 'WhatsApp',
        address: 'Frazer Town, Bengaluru',
        notes: 'Housewarming completed; happy to refer friends.',
        status: 'Booked'
      },
      arjun: {
        name: 'Arjun Reddy',
        phone: '+919880024680',
        email: 'arjun.reddy@example.com',
        source: 'Referral',
        preferredContact: 'WhatsApp',
        address: 'HSR Layout, Bengaluru',
        notes: 'Engagement party for Arjun and Divya.',
        status: 'Booked'
      },
      karthik: {
        name: 'Karthik Iyer',
        phone: '+919900456789',
        email: 'karthik.iyer@example.com',
        source: 'Other',
        preferredContact: 'Phone call',
        address: 'Jayanagar, Bengaluru',
        notes: 'Silver anniversary enquiry for his parents.',
        status: 'New'
      }
    },
    vendors: {
      royal: {
        name: 'Royal Caterers',
        serviceCategoryIds: ['catering'],
        phone: '+919800000001',
        email: 'hello@royalcaterers.example',
        website: 'https://royalcaterers.example',
        address: 'MG Road, Bengaluru',
        notes: 'Multi-cuisine team known for South Indian and Mughlai menus.'
      },
      bloom: {
        name: 'Bloom & Branch',
        serviceCategoryIds: ['decor', 'florist'],
        phone: '+919800000002',
        email: 'studio@bloombranch.example',
        website: 'https://bloombranch.example',
        address: 'Indiranagar, Bengaluru',
        notes: 'Fresh floral decor and stage styling.'
      },
      frame: {
        name: 'Frame Story Studio',
        serviceCategoryIds: ['photography', 'videography'],
        phone: '+919800000003',
        email: 'book@framestory.example',
        website: 'https://framestory.example',
        address: 'Jayanagar, Bengaluru',
        notes: 'Candid wedding photography and cinematic films.'
      },
      lake: {
        name: 'The Lakehouse',
        serviceCategoryIds: ['venue'],
        phone: '+919800000004',
        email: 'events@lakehouse.example',
        website: 'https://lakehouse.example',
        address: 'Sarjapur Road, Bengaluru',
        notes: 'Lawn and banquet hall; capacity 500 guests.'
      },
      soundwave: {
        name: 'SoundWave AV',
        serviceCategoryIds: ['sound_lighting'],
        phone: '+919800000005',
        email: 'av@soundwave.example',
        address: 'Peenya, Bengaluru',
        notes: 'Stage lighting, LED walls and sound systems.'
      },
      kavya: {
        name: 'Glow by Kavya',
        serviceCategoryIds: ['makeup'],
        phone: '+919800000006',
        email: 'hello@glowbykavya.example',
        website: 'https://glowbykavya.example',
        address: 'Indiranagar, Bengaluru',
        notes: 'Bridal and party makeup team.'
      },
      rhythm: {
        name: 'Rhythm Collective',
        serviceCategoryIds: ['entertainment'],
        phone: '+919800000007',
        email: 'booking@rhythmcollective.example',
        address: 'HSR Layout, Bengaluru',
        notes: 'Live band and DJ collective.'
      }
    },
    events: [
      {
        key: 'wedding',
        client: 'ravi',
        title: 'Ravi & Meera Wedding',
        eventTypeId: 'wedding',
        subEventTypeId: 'ceremony',
        status: 'confirmed',
        inDays: 12,
        venue: { name: 'The Lakehouse', address: 'Sarjapur Road, Bengaluru' },
        budget: { amount: 800000, spent: 400000, currency: 'INR' },
        notes: 'Traditional muhurtham followed by an evening reception for 350 guests.',
        tasks: [
          { title: 'Confirm final guest count with the couple', dueInDays: 3, priority: 'high' },
          { title: 'Finalise the lunch menu with Royal Caterers', dueInDays: 6 },
          { title: 'Send invitation proofs for printing', dueInDays: 9 },
          { title: 'Book guest transport from the airport', dueInDays: 10 },
          { title: 'Book the venue and confirm the address', status: 'completed', priority: 'high' },
          { title: 'Confirm the officiant and muhurtham timings', status: 'completed' }
        ],
        vendors: [
          { vendor: 'royal', category: 'catering', status: 'booked', amount: 250000, notes: 'Menu tasting approved; final count due a week before.' },
          { vendor: 'bloom', category: 'decor', status: 'booked', amount: 90000, notes: 'Marigold and jasmine theme; setup starts at 6 am.' },
          { vendor: 'frame', category: 'photography', status: 'considering', amount: 60000, notes: 'Comparing two packages; waiting for the couple to choose.' }
        ]
      },
      {
        key: 'birthday',
        client: 'ananya',
        title: 'Ananya 30th Birthday',
        eventTypeId: 'milestone_birthday',
        status: 'planning',
        inDays: 25,
        venue: { name: 'The Terrace, Indiranagar', address: 'Indiranagar, Bengaluru' },
        budget: { amount: 150000, spent: 40000, currency: 'INR' },
        notes: 'Pastel garden theme with a dessert counter for 80 guests.',
        tasks: [
          { title: 'Send the digital invite to the guest list', dueInDays: 4, priority: 'high' },
          { title: 'Confirm cake design and flavour', dueInDays: 8 },
          { title: 'Book the DJ for the evening', dueInDays: 12, priority: 'high' }
        ],
        vendors: [
          { vendor: 'bloom', category: 'decor', status: 'contacted', amount: 35000, notes: 'Quoted for a balloon arch, table florals and fairy lights.' },
          { vendor: 'rhythm', category: 'entertainment', status: 'considering', amount: 25000 }
        ]
      },
      {
        key: 'gala',
        client: 'priyaMenon',
        title: 'Nexus Corp Year-End Gala',
        eventTypeId: 'gala_dinner',
        status: 'inquiry',
        inDays: 40,
        venue: { name: 'The Grand Orchid', address: 'Old Airport Road, Bengaluru' },
        budget: { amount: 500000, spent: 0, currency: 'INR' },
        notes: 'Black-tie dinner for 250 guests; confirmation expected after the board meeting.'
      },
      {
        key: 'engagement',
        client: 'arjun',
        title: 'Arjun & Divya Engagement',
        eventTypeId: 'engagement_party',
        status: 'confirmed',
        inDays: 9,
        venue: { name: 'The Lakehouse Lawn', address: 'Sarjapur Road, Bengaluru' },
        budget: { amount: 300000, spent: 120000, currency: 'INR' },
        notes: 'Evening ring ceremony followed by dinner for 120 guests.',
        tasks: [
          { title: 'Confirm the mehndi artist for the morning function', dueInDays: 4, priority: 'high' },
          { title: 'Order return gifts for guests', dueInDays: 5 },
          { title: 'Confirm photographer availability', status: 'completed' }
        ],
        vendors: [
          { vendor: 'royal', category: 'catering', status: 'contacted', amount: 120000, notes: 'Awaiting the final per-plate quote.' },
          { vendor: 'bloom', category: 'decor', status: 'considering', amount: 45000, notes: 'Trial stage layout pending.' },
          { vendor: 'frame', category: 'photography', status: 'booked', amount: 45000 }
        ]
      },
      {
        key: 'anniversary',
        client: 'karthik',
        title: 'Iyer 25th Wedding Anniversary',
        eventTypeId: 'anniversary',
        status: 'planning',
        inDays: 20,
        venue: { name: 'Royal Orchid Hall', address: 'Jayanagar, Bengaluru' },
        budget: { amount: 200000, spent: 215000, currency: 'INR' },
        notes: 'Family celebration with a live Carnatic music performance. Venue and catering crossed the budget.',
        tasks: [
          { title: 'Share revised menu options with the family', dueInDays: -2, priority: 'high' },
          { title: 'Book the vocalist and accompanists', dueInDays: 6 }
        ],
        vendors: [
          { vendor: 'lake', category: 'venue', status: 'booked', amount: 80000, notes: 'Hall booked for the evening; basic AV included.' },
          { vendor: 'royal', category: 'catering', status: 'booked', amount: 135000, notes: 'Advance paid; final headcount pending.' }
        ]
      },
      {
        key: 'housewarming',
        client: 'farah',
        title: 'Farah Khan Housewarming',
        eventTypeId: 'housewarming',
        status: 'completed',
        inDays: -18,
        venue: { name: 'Khan Residence', address: 'Frazer Town, Bengaluru' },
        budget: { amount: 90000, spent: 87000, currency: 'INR' },
        notes: 'Griha pravesh followed by lunch for 60 guests.',
        tasks: [
          { title: 'Share thank-you note with the family', status: 'completed' }
        ],
        vendors: [
          { vendor: 'bloom', category: 'decor', status: 'booked', amount: 18000 },
          { vendor: 'royal', category: 'catering', status: 'booked', amount: 52000 }
        ]
      }
    ],
    manualActions: [
      {
        event: 'wedding',
        client: 'ravi',
        title: 'Call Ravi about the final headcount',
        description: 'Confirm the guest count before the caterer locks the order.',
        priority: 'high',
        dueInDays: 2
      },
      {
        event: 'anniversary',
        client: 'karthik',
        title: 'Ask Royal Caterers for a revised quote',
        description: 'Catering is over budget; request a discount on the extra counter.',
        priority: 'normal',
        dueInDays: 3
      }
    ]
  },

  // 2. Wedding planner in Mumbai with a bigger guest-list business.
  {
    name: 'Rohan Kapoor',
    email: 'rohan@kapoorweddings.in',
    businessName: 'Kapoor & Co. Weddings',
    eventTypeIds: ['wedding', 'engagement_party', 'milestone_birthday', 'retirement_party'],
    clients: {
      aditya: {
        name: 'Aditya Rao',
        phone: '+919820011223',
        email: 'aditya.rao@example.com',
        source: 'Referral',
        preferredContact: 'WhatsApp',
        address: 'Bandra West, Mumbai',
        notes: 'Reception for 400 guests; bride is Sneha.',
        status: 'Booked'
      },
      nikhil: {
        name: 'Nikhil Shah',
        phone: '+919820044556',
        email: 'nikhil.shah@example.com',
        company: 'Shah Textiles',
        source: 'Instagram',
        preferredContact: 'WhatsApp',
        address: 'Andheri West, Mumbai',
        notes: 'Sangeet and wedding functions across two days.',
        status: 'Booked'
      },
      meenal: {
        name: 'Meenal Deshpande',
        phone: '+919820077889',
        email: 'meenal.deshpande@example.com',
        source: 'WhatsApp',
        preferredContact: 'WhatsApp',
        address: 'Thane West, Mumbai',
        notes: 'Planning a 60th birthday for her mother.',
        status: 'Contacted'
      },
      dev: {
        name: 'Dev Malhotra',
        phone: '+919820099001',
        source: 'Other',
        preferredContact: 'Phone call',
        address: 'Powai, Mumbai',
        notes: 'Retirement party at his residence for close colleagues.',
        status: 'Booked'
      },
      raghav: {
        name: 'Raghav Bhatia',
        phone: '+919821011224',
        email: 'raghav.bhatia@example.com',
        source: 'Referral',
        preferredContact: 'Phone call',
        address: 'Juhu, Mumbai',
        notes: 'Reception completed last week; asked for the highlight film.',
        status: 'Booked'
      },
      kavita: {
        name: 'Kavita Joshi',
        phone: '+919821022345',
        email: 'kavita.joshi@example.com',
        source: 'Instagram',
        preferredContact: 'WhatsApp',
        address: 'Dadar West, Mumbai',
        notes: 'Enquiry for a destination wedding in Lonavala next season.',
        status: 'New'
      }
    },
    vendors: {
      spice: {
        name: 'Spice Route Catering',
        serviceCategoryIds: ['catering'],
        phone: '+919800000101',
        email: 'events@spiceroute.example',
        website: 'https://spiceroute.example',
        address: 'Lower Parel, Mumbai',
        notes: 'Maharashtrian and North Indian wedding menus.'
      },
      marigold: {
        name: 'Marigold Decor Co.',
        serviceCategoryIds: ['decor', 'florist'],
        phone: '+919800000102',
        email: 'hello@marigolddecor.example',
        website: 'https://marigolddecor.example',
        address: 'Khar West, Mumbai',
        notes: 'Traditional and contemporary wedding decor.'
      },
      candid: {
        name: 'Candid Clicks Photography',
        serviceCategoryIds: ['photography', 'videography'],
        phone: '+919800000103',
        email: 'book@candidclicks.example',
        website: 'https://candidclicks.example',
        address: 'Bandra West, Mumbai',
        notes: 'Candid wedding photography and short films.'
      },
      grandbay: {
        name: 'The Grand Bay Banquet',
        serviceCategoryIds: ['venue'],
        phone: '+919800000104',
        email: 'sales@grandbay.example',
        website: 'https://grandbay.example',
        address: 'Worli, Mumbai',
        notes: 'Sea-facing banquet hall for up to 600 guests.'
      },
      beats: {
        name: '3Beats Events',
        serviceCategoryIds: ['sound_lighting', 'entertainment'],
        phone: '+919800000105',
        email: 'shows@3beatsevents.example',
        address: 'Andheri East, Mumbai',
        notes: 'DJ, sound and lighting for weddings and sangeets.'
      },
      ritu: {
        name: 'Ritu Makeovers',
        serviceCategoryIds: ['makeup'],
        phone: '+919800000106',
        email: 'hello@ritumakeovers.example',
        website: 'https://ritumakeovers.example',
        address: 'Santacruz West, Mumbai',
        notes: 'Bridal and family makeup.'
      }
    },
    events: [
      {
        key: 'adityaWedding',
        client: 'aditya',
        title: 'Aditya & Sneha Wedding',
        eventTypeId: 'wedding',
        subEventTypeId: 'reception',
        status: 'confirmed',
        inDays: 18,
        venue: { name: 'The Grand Bay Banquet', address: 'Worli, Mumbai' },
        budget: { amount: 1500000, spent: 900000, currency: 'INR' },
        notes: 'Grand wedding with a sea-facing reception for 400 guests.',
        tasks: [
          { title: 'Send the final guest list to the caterer', dueInDays: 3, priority: 'high' },
          { title: 'Finalise the dinner menu tasting', dueInDays: 5 },
          { title: 'Book a mehndi artist for the bride', dueInDays: -1, priority: 'high' },
          { title: 'Arrange hotel rooms for out-of-town guests', dueInDays: 10 },
          { title: 'Confirm the wedding pandit and timings', status: 'completed' }
        ],
        vendors: [
          { vendor: 'spice', category: 'catering', status: 'booked', amount: 600000, notes: 'Menu finalised; tasting scheduled.' },
          { vendor: 'marigold', category: 'decor', status: 'booked', amount: 300000, notes: 'Stage and mandap decor approved.' },
          { vendor: 'candid', category: 'photography', status: 'contacted', amount: 150000, notes: 'Awaiting the final quote for a two-day shoot.' },
          { vendor: 'grandbay', category: 'venue', status: 'booked', amount: 400000 }
        ]
      },
      {
        key: 'nikhilWedding',
        client: 'nikhil',
        title: 'Nikhil & Pooja Sangeet & Wedding',
        eventTypeId: 'wedding',
        subEventTypeId: 'sangeet',
        status: 'planning',
        inDays: 11,
        venue: { name: 'The Grand Bay Banquet', address: 'Worli, Mumbai' },
        budget: { amount: 1200000, spent: 650000, currency: 'INR' },
        notes: 'Two-day celebration; sangeet choreography practice in progress.',
        tasks: [
          { title: 'Confirm the sangeet choreographer and practice slots', dueInDays: 2, priority: 'high' },
          { title: 'Print welcome signs and seating cards', dueInDays: 6 },
          { title: 'Finalise the bridal entry song', dueInDays: 9 }
        ],
        vendors: [
          { vendor: 'spice', category: 'catering', status: 'considering', amount: 480000, notes: 'Waiting on a pure-vegetarian menu quote.' },
          { vendor: 'marigold', category: 'decor', status: 'contacted', amount: 220000, notes: 'Rangoli and floral theme discussed.' },
          { vendor: 'beats', category: 'sound_lighting', status: 'booked', amount: 95000 },
          { vendor: 'ritu', category: 'makeup', status: 'booked', amount: 60000, notes: 'Bridal and family makeup for both days.' }
        ]
      },
      {
        key: 'meenalBirthday',
        client: 'meenal',
        title: 'Sarita Deshpande 60th Birthday',
        eventTypeId: 'milestone_birthday',
        status: 'inquiry',
        inDays: 27,
        venue: { name: 'Client residence, Thane', address: 'Thane West, Mumbai' },
        budget: { amount: 180000, spent: 0, currency: 'INR' },
        notes: 'Intimate family lunch for 50 guests; final date yet to be confirmed.',
        tasks: [
          { title: 'Share venue and decor options with Meenal', dueInDays: 6, priority: 'high' }
        ]
      },
      {
        key: 'devRetirement',
        client: 'dev',
        title: 'Dev Malhotra Retirement Party',
        eventTypeId: 'retirement_party',
        status: 'planning',
        inDays: 14,
        venue: { name: 'Client residence, Powai', address: 'Powai, Mumbai' },
        budget: { amount: 120000, spent: 135000, currency: 'INR' },
        notes: 'Evening get-together for 80 colleagues and family. Catering and tenting came in over budget.',
        vendors: [
          { vendor: 'beats', category: 'entertainment', status: 'booked', amount: 45000, notes: 'Sound system and a retro DJ set.' },
          { vendor: 'spice', category: 'catering', status: 'booked', amount: 90000, notes: 'Live chaat counter added on request.' }
        ]
      },
      {
        key: 'raghavReception',
        client: 'raghav',
        title: 'Raghav & Ishita Reception',
        eventTypeId: 'wedding',
        subEventTypeId: 'reception',
        status: 'completed',
        inDays: -10,
        venue: { name: 'The Grand Bay Banquet', address: 'Worli, Mumbai' },
        budget: { amount: 900000, spent: 880000, currency: 'INR' },
        notes: 'Completed smoothly; the couple asked for the highlight film.',
        tasks: [
          { title: 'Share the final photo album with the couple', status: 'completed' }
        ],
        vendors: [
          { vendor: 'grandbay', category: 'venue', status: 'booked', amount: 350000 },
          { vendor: 'candid', category: 'photography', status: 'booked', amount: 120000 },
          { vendor: 'spice', category: 'catering', status: 'booked', amount: 310000 }
        ]
      }
    ],
    manualActions: [
      {
        event: 'adityaWedding',
        client: 'aditya',
        title: 'Send the after-party DJ shortlist to Aditya',
        description: 'The couple wants two options for the reception after-party.',
        priority: 'normal',
        dueInDays: 4
      }
    ]
  },

  // 3. Corporate and public-event studio in Chennai.
  {
    name: 'Meera Iyer',
    email: 'meera@meridianstudio.in',
    businessName: 'Meridian Event Studio',
    eventTypeIds: ['conference', 'product_launch', 'seminar', 'annual_day', 'corporate_offsite'],
    clients: {
      karthikZ: {
        name: 'Karthik Subramanian',
        phone: '+919840011223',
        email: 'karthik@zephyranalytics.example',
        company: 'Zephyr Analytics',
        source: 'Referral',
        preferredContact: 'Email',
        address: 'Guindy, Chennai',
        notes: 'Annual customer summit; two sponsors already confirmed.',
        status: 'Booked'
      },
      shalini: {
        name: 'Shalini Rao',
        phone: '+919840044556',
        email: 'shalini.rao@novafintech.example',
        company: 'Nova Fintech',
        source: 'Referral',
        preferredContact: 'Email',
        address: 'OMR, Chennai',
        notes: 'Product launch for 150 customers and press.',
        status: 'Booked'
      },
      vignesh: {
        name: 'Vignesh Prasad',
        phone: '+919840077889',
        email: 'vignesh@chennaitechforum.example',
        company: 'Chennai Tech Forum',
        source: 'Other',
        preferredContact: 'Email',
        address: 'Adyar, Chennai',
        notes: 'Monthly technical roundtable; nonprofit rates apply.',
        status: 'Contacted'
      },
      deepa: {
        name: 'Deepa Krishnan',
        phone: '+919840099001',
        email: 'deepa@bluepeaklogistics.example',
        company: 'BluePeak Logistics',
        source: 'Referral',
        preferredContact: 'Phone call',
        address: 'Ambattur, Chennai',
        notes: 'Annual team offsite for 80 employees.',
        status: 'Booked'
      },
      harish: {
        name: 'Harish Nair',
        phone: '+919841011224',
        email: 'harish.nair@asterhealth.example',
        company: 'Aster Health',
        source: 'WhatsApp',
        preferredContact: 'Phone call',
        address: 'Perungudi, Chennai',
        notes: 'Annual day for 200 employees with awards and cultural shows.',
        status: 'Contacted'
      }
    },
    vendors: {
      marina: {
        name: 'Marina Bay Convention Centre',
        serviceCategoryIds: ['venue'],
        phone: '+919800000201',
        email: 'sales@marinabay.example',
        website: 'https://marinabay.example',
        address: 'Mahabalipuram Road, Chennai',
        notes: 'Convention centre with three breakout halls and an 800-seat auditorium.'
      },
      southspice: {
        name: 'South Spice Catering',
        serviceCategoryIds: ['catering'],
        phone: '+919800000202',
        email: 'events@southspice.example',
        website: 'https://southspice.example',
        address: 'T. Nagar, Chennai',
        notes: 'South Indian and continental buffets.'
      },
      lumen: {
        name: 'Lumen Stage & Sound',
        serviceCategoryIds: ['sound_lighting'],
        phone: '+919800000203',
        email: 'hello@lumenstage.example',
        website: 'https://lumenstage.example',
        address: 'Guindy, Chennai',
        notes: 'Stage, truss, lighting and line-array sound.'
      },
      pixelforge: {
        name: 'PixelForge AV',
        serviceCategoryIds: ['videography'],
        phone: '+919800000204',
        email: 'projects@pixelforge.example',
        address: 'Nungambakkam, Chennai',
        notes: 'Event videography and live-stream production.'
      },
      kite: {
        name: 'Kite Printing House',
        serviceCategoryIds: ['printing'],
        phone: '+919800000205',
        email: 'orders@kiteprinting.example',
        website: 'https://kiteprinting.example',
        address: 'Chintadripet, Chennai',
        notes: 'Badges, standees, signage and event stationery.'
      },
      livewire: {
        name: 'LiveWire Entertainment',
        serviceCategoryIds: ['entertainment'],
        phone: '+919800000206',
        email: 'bookings@livewire.example',
        address: 'Velachery, Chennai',
        notes: 'Hosts, live bands and dance troupes.'
      },
      transcabs: {
        name: 'TransChennai Cabs',
        serviceCategoryIds: ['transport'],
        phone: '+919800000207',
        email: 'desk@transchennai.example',
        address: 'Chennai Airport',
        notes: 'Airport transfers and event shuttle vans.'
      }
    },
    events: [
      {
        key: 'summit',
        client: 'karthikZ',
        title: 'Zephyr Analytics Annual Summit',
        eventTypeId: 'conference',
        status: 'confirmed',
        inDays: 21,
        venue: { name: 'Marina Bay Convention Centre', address: 'Mahabalipuram Road, Chennai' },
        budget: { amount: 900000, spent: 520000, currency: 'INR' },
        notes: 'One-day customer summit with 12 speakers, 300 attendees and a partner expo.',
        tasks: [
          { title: 'Confirm the keynote speaker and session title', dueInDays: 4, priority: 'high' },
          { title: 'Print badges, standees and signage', dueInDays: 8 },
          { title: 'Lock the AV run sheet with PixelForge', dueInDays: 12 },
          { title: 'Send the sponsor deck to confirmed partners', status: 'completed' }
        ],
        vendors: [
          { vendor: 'marina', category: 'venue', status: 'booked', amount: 300000 },
          { vendor: 'southspice', category: 'catering', status: 'booked', amount: 180000, notes: 'Working lunch and two tea breaks.' },
          { vendor: 'pixelforge', category: 'videography', status: 'contacted', amount: 85000, notes: 'Quote for two-camera recording and live stream.' },
          { vendor: 'lumen', category: 'sound_lighting', status: 'booked', amount: 120000 }
        ]
      },
      {
        key: 'launch',
        client: 'shalini',
        title: 'Nova Fintech Product Launch',
        eventTypeId: 'product_launch',
        status: 'planning',
        inDays: 10,
        venue: { name: 'The Rooftop, Nungambakkam', address: 'Nungambakkam, Chennai' },
        budget: { amount: 600000, spent: 240000, currency: 'INR' },
        notes: 'Evening launch with product demos, a press conference and dinner for 150 guests.',
        tasks: [
          { title: 'Send press invites and the media kit', dueInDays: 2, priority: 'high' },
          { title: 'Confirm demo units and staging', dueInDays: 5 },
          { title: 'Approve the launch film script', dueInDays: -2, priority: 'high' }
        ],
        vendors: [
          { vendor: 'pixelforge', category: 'videography', status: 'considering', amount: 70000, notes: 'Launch film plus a same-day edit.' },
          { vendor: 'southspice', category: 'catering', status: 'contacted', amount: 110000, notes: 'Cocktail and dinner menu under discussion.' },
          { vendor: 'lumen', category: 'sound_lighting', status: 'booked', amount: 85000 }
        ]
      },
      {
        key: 'roundtable',
        client: 'vignesh',
        title: 'Chennai Tech Forum AI Roundtable',
        eventTypeId: 'seminar',
        status: 'inquiry',
        inDays: 29,
        venue: { name: 'Forum Community Hall', address: 'Adyar, Chennai' },
        budget: { amount: 150000, spent: 0, currency: 'INR' },
        notes: 'Half-day roundtable for 40 invited participants; sponsorship still to be confirmed.',
        tasks: [
          { title: 'Confirm panel speakers for the roundtable', dueInDays: 6, priority: 'high' }
        ]
      },
      {
        key: 'annualDay',
        client: 'harish',
        title: 'Aster Health Annual Day',
        eventTypeId: 'annual_day',
        status: 'planning',
        inDays: 13,
        venue: { name: 'Aster Health Campus', address: 'Perungudi, Chennai' },
        budget: { amount: 350000, spent: 380000, currency: 'INR' },
        notes: 'Awards, cultural performances and dinner for 200 employees. Stage production went over budget.',
        vendors: [
          { vendor: 'lumen', category: 'sound_lighting', status: 'booked', amount: 140000, notes: 'Stage, truss and lighting.' },
          { vendor: 'southspice', category: 'catering', status: 'booked', amount: 160000, notes: 'Dinner buffet for 200.' },
          { vendor: 'livewire', category: 'entertainment', status: 'booked', amount: 80000, notes: 'Host and two dance performances.' }
        ]
      },
      {
        key: 'offsite',
        client: 'deepa',
        title: 'BluePeak Logistics Annual Offsite',
        eventTypeId: 'corporate_offsite',
        status: 'completed',
        inDays: -15,
        venue: { name: 'Shoreline Resort', address: 'ECR, Chennai' },
        budget: { amount: 420000, spent: 400000, currency: 'INR' },
        notes: 'Two-day offsite with team-building activities and a beach dinner.',
        tasks: [
          { title: 'Send feedback form and invoices to BluePeak', status: 'completed' }
        ],
        vendors: [
          { vendor: 'transcabs', category: 'transport', status: 'booked', amount: 45000 },
          { vendor: 'southspice', category: 'catering', status: 'booked', amount: 210000 }
        ]
      }
    ],
    manualActions: [
      {
        event: 'summit',
        client: 'karthikZ',
        title: 'Share the updated floor plan with the venue',
        description: 'The expo needs two extra booths near the main hall entrance.',
        priority: 'high',
        dueInDays: 3
      }
    ]
  }
];

async function main() {
  if (!masterPassword) {
    throw new Error('SEED_PASSWORD is missing. Add a master password to server/.env first.');
  }
  if (masterPassword.length < 8) {
    throw new Error('SEED_PASSWORD must be at least 8 characters long.');
  }

  await connectDB();
  console.log('Wiping existing EventSync data...');
  await wipeDatabase();

  console.log('\nCreating fresh demo planners...');
  for (const planner of planners) {
    const counts = await seedPlanner(planner);
    console.log(`\n${planner.name} — ${planner.businessName}`);
    console.log(`  Email:       ${planner.email}`);
    console.log(`  Password:    ${masterPassword}`);
    console.log(`  Clients:     ${counts.clients}`);
    console.log(`  Vendors:     ${counts.vendors}`);
    console.log(`  Events:      ${counts.events}`);
    console.log(`  Tasks:       ${counts.tasks}`);
    console.log(`  Assignments: ${counts.assignments}`);
    console.log(`  Actions:     ${counts.actions}`);
  }

  console.log('\nAll three accounts use the same master password.');
  console.log('Start the API with `npm run dev`, then log in from the client.');
}

try {
  await main();
} catch (error) {
  console.error('Seed failed:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
