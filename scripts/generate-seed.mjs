// Generates the seed migration for the ReplyDesk demo workspace.
// The data is deterministic apart from the password salt. Run once:
//   node scripts/generate-seed.mjs
// Never edit an already-applied migration; create a new corrective migration instead.

import { createHash, randomBytes, scryptSync } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

function uuid(name) {
  const h = createHash("sha1").update(`replydesk:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
function q(value) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replace(/'/g, "''")}'`;
}
function arr(values) {
  if (!values || values.length === 0) return "'{}'::text[]";
  return `ARRAY[${values.map(q).join(", ")}]::text[]`;
}
function json(value) {
  return `${q(JSON.stringify(value))}::jsonb`;
}
function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

const PW = hashPassword("demo1234");
const W = uuid("workspace:hearth-home");
const channelIds = {
  email: uuid("channel:hearth-home:email"),
  whatsapp: uuid("channel:hearth-home:whatsapp"),
  website: uuid("channel:hearth-home:website"),
};
const users = [
  { key: "owner", name: "Amara Okoye", email: "demo@replydesk.app", role: "owner", color: "#E8623F" },
  { key: "admin", name: "Tobi Adebayo", email: "admin@replydesk.app", role: "admin", color: "#2F7D6B" },
  { key: "agent", name: "Chinedu Ilo", email: "agent@replydesk.app", role: "agent", color: "#5B6ABF" },
  { key: "viewer", name: "Ifeoma Eze", email: "viewer@replydesk.app", role: "viewer", color: "#B07A3B" },
];
for (const u of users) u.id = uuid(`user:${u.email}`);

const customers = [
  { key: "adaeze", name: "Adaeze Okafor", email: "adaeze.okafor@example.com", phone: "+234 803 555 0142", location: "Lekki, Lagos", tags: ["VIP", "Repeat buyer"], metadata: { segment: "VIP", lifetime_value: "₦2.84M", preferred_channel: "Email", note: "Furnishing a new 3-bedroom apartment." } },
  { key: "tunde", name: "Tunde Bakare", email: "tunde.bakare@example.com", phone: "+234 805 555 0188", location: "Ikeja, Lagos", tags: ["Repeat buyer", "Corporate"], metadata: { segment: "Repeat", lifetime_value: "₦1.92M", company: "Bakare & Co.", preferred_channel: "WhatsApp" } },
  { key: "chioma", name: "Chioma Nwosu", email: "chioma.nwosu@example.com", phone: "+234 807 555 0119", location: "Wuse, Abuja", tags: ["High value", "At risk"], metadata: { segment: "High value", lifetime_value: "₦2.15M", preferred_channel: "Website chat", note: "Two unresolved quality issues in the last 30 days." } },
  { key: "emeka", name: "Emeka Obi", email: "emeka.obi@example.com", phone: "+234 802 555 0164", location: "GRA, Port Harcourt", tags: ["Repeat buyer"], metadata: { segment: "Repeat", lifetime_value: "₦1.48M", preferred_channel: "WhatsApp" } },
  { key: "fatima", name: "Fatima Yusuf", email: "fatima.yusuf@example.com", phone: "+234 809 555 0177", location: "Kano", tags: ["Instalment plan"], metadata: { segment: "Growth", lifetime_value: "₦640K", preferred_channel: "WhatsApp", payment_preference: "Instalments" } },
  { key: "kelechi", name: "Kelechi Eze", email: "kelechi.eze@example.com", phone: "+234 806 555 0125", location: "Independence Layout, Enugu", tags: ["Price sensitive"], metadata: { segment: "Standard", lifetime_value: "₦710K", preferred_channel: "Email" } },
  { key: "ngozi", name: "Ngozi Adeyemi", email: "ngozi.adeyemi@example.com", phone: "+234 703 555 0193", location: "Bodija, Ibadan", tags: ["Repeat buyer"], metadata: { segment: "Repeat", lifetime_value: "₦1.06M", preferred_channel: "Website chat" } },
  { key: "samuel", name: "Samuel Johnson", email: "samuel.johnson@example.com", phone: "+234 810 555 0156", location: "Victoria Island, Lagos", tags: ["High value"], metadata: { segment: "High value", lifetime_value: "₦3.12M", preferred_channel: "Email", note: "Prefers formal written communication." } },
  { key: "aisha", name: "Aisha Mohammed", email: "aisha.mohammed@example.com", phone: "+234 808 555 0131", location: "Garki, Abuja", tags: ["Repeat buyer"], metadata: { segment: "Repeat", lifetime_value: "₦980K", preferred_channel: "WhatsApp" } },
  { key: "blessing", name: "Blessing Okon", email: "blessing.okon@example.com", phone: "+234 815 555 0147", location: "Uyo, Akwa Ibom", tags: ["New customer"], metadata: { segment: "New", lifetime_value: "₦315K", preferred_channel: "Website chat" } },
  { key: "ibrahim", name: "Ibrahim Musa", email: "ibrahim.musa@example.com", phone: "+234 803 555 0198", location: "Kaduna", tags: ["New customer"], metadata: { segment: "New", lifetime_value: "₦185K", preferred_channel: "Email" } },
  { key: "grace", name: "Grace Adebayo", email: "grace.adebayo@example.com", phone: "+234 705 555 0120", location: "Yaba, Lagos", tags: ["Repeat buyer", "Warranty"], metadata: { segment: "Repeat", lifetime_value: "₦460K", preferred_channel: "WhatsApp" } },
  { key: "peter", name: "Peter Nnamdi", email: "peter.nnamdi@example.com", phone: "+234 813 555 0174", location: "Owerri, Imo", tags: ["Prospect"], metadata: { segment: "Prospect", lifetime_value: "₦0", preferred_channel: "Website chat" } },
  { key: "zainab", name: "Zainab Bello", email: "zainab.bello@example.com", phone: "+234 802 555 0183", location: "Jabi, Abuja", tags: ["Repeat buyer", "High value"], metadata: { segment: "High value", lifetime_value: "₦1.77M", preferred_channel: "Email" } },
  { key: "olumide", name: "Olumide Ajayi", email: "olumide.ajayi@example.com", phone: "+234 806 555 0190", location: "Surulere, Lagos", tags: ["New customer"], metadata: { segment: "New", lifetime_value: "₦240K", preferred_channel: "Website chat" } },
  { key: "david", name: "David Osei", email: "david.osei@example.com", phone: "+234 811 555 0109", location: "Ajah, Lagos", tags: ["At risk"], metadata: { segment: "Standard", lifetime_value: "₦520K", preferred_channel: "WhatsApp", note: "Second delivery complaint in 45 days." } },
];
for (const c of customers) c.id = uuid(`customer:${c.key}`);

// daysAgo + hoursAgo sets the first message time; offsets are minutes after the first message.
const convs = [
  {
    key: "c01", customer: "adaeze", channel: "email", daysAgo: 1, hoursAgo: 3, status: "open", priority: "high", agent: "agent", unread: 2, firstResponse: 8,
    subject: "Where is my sofa delivery?",
    messages: [
      ["customer", 0, "Hi, I ordered a lounge sofa two weeks ago (order #HH-10482) and nobody has contacted me about delivery. Can you tell me what is happening?"],
      ["agent", 8, "Hi Adaeze, thanks for reaching out. I'm checking your order with our dispatch team now and will come back to you shortly."],
      ["customer", 48, "It's been two weeks and I've had to message twice. I really need it before Saturday for a family event."],
      ["customer", 56, "Hello? Any update?"],
    ],
    notes: [["owner", 60, "Customer needs delivery before Saturday — flag to dispatch and confirm a slot."]],
  },
  {
    key: "c02", customer: "tunde", channel: "whatsapp", daysAgo: 2, hoursAgo: 1, status: "resolved", priority: "medium", agent: "agent", firstResponse: 12, csat: 4,
    subject: "Delivery timeline for dining table",
    messages: [
      ["customer", 0, "Good morning. My dining table was meant to arrive yesterday but I haven't heard anything. Where is it?"],
      ["agent", 12, "Good morning Tunde! Apologies for the wait. Your table is on the Lagos Mainland route today and will arrive between 2 and 5pm. I'll send the driver's contact shortly."],
      ["customer", 95, "It just arrived, thank you. The table looks great."],
      ["agent", 98, "Wonderful! Enjoy your new dining set, and thank you for shopping with Hearth & Home."],
    ],
  },
  {
    key: "c03", customer: "chioma", channel: "website", daysAgo: 0, hoursAgo: 3, status: "open", priority: "high", agent: null, unread: 1,
    subject: "Checkout keeps failing on card payment",
    messages: [
      ["customer", 0, "I've tried to place an order for the Oslo wardrobe three times and the checkout keeps saying 'payment failed'. My card works fine. Is your website down?"],
      ["customer", 4, "It just failed again. I really need this wardrobe this week."],
    ],
  },
  {
    key: "c04", customer: "emeka", channel: "email", daysAgo: 3, hoursAgo: 2, status: "open", priority: "high", agent: "admin", unread: 0, firstResponse: 19,
    subject: "Damaged wardrobe door on delivery",
    messages: [
      ["customer", 0, "My wardrobe arrived this morning but one of the doors is cracked and there are deep scratches on the side panel. I paid for white-glove delivery and this is really disappointing."],
      ["agent", 19, "Hi Emeka, I'm so sorry to hear this. Please send photos of the damage and your order number so we can arrange a replacement door or collection."],
      ["customer", 44, "Order is HH-10411. Photos attached. I want the door replaced, not a repair."],
      ["agent", 52, "Thank you. I've logged the replacement request with our warehouse and will confirm the pickup window by noon tomorrow."],
    ],
    notes: [["admin", 54, "Repeat buyer. Courier likely dropped the unit — flag to dispatch quality review."]],
  },
  {
    key: "c05", customer: "fatima", channel: "whatsapp", daysAgo: 4, hoursAgo: 4, status: "pending", priority: "medium", agent: "agent", unread: 0, firstResponse: 6,
    subject: "Do you offer instalment payments?",
    messages: [
      ["customer", 0, "Salam. I want to buy the Sahara 3-seater but I can't pay everything at once. Do you allow payment on delivery or instalment?"],
      ["agent", 6, "Walaikum salam Fatima! Yes, we offer 3-month instalment plans through our partner and pay-on-delivery within Lagos. Which option would you prefer?"],
      ["customer", 21, "The instalment plan. Please send me the details."],
      ["agent", 25, "I've sent the application link to your WhatsApp. Once approved, we'll reserve the sofa for 48 hours."],
    ],
  },
  {
    key: "c06", customer: "kelechi", channel: "email", daysAgo: 5, hoursAgo: 3, status: "resolved", priority: "high", agent: "admin", firstResponse: 22, csat: 2,
    subject: "Refund still not received after 10 days",
    messages: [
      ["customer", 0, "I returned the rug on the 2nd and was told my refund would reflect within 5 working days. It has now been 10 days and I still haven't received my money. Please sort this out."],
      ["agent", 22, "Hi Kelechi, I've escalated this to our finance team. The refund was approved but appears stuck with the payment processor. I'll push it through today."],
      ["customer", 66, "Thank you. I'll wait for the alert."],
      ["agent", 130, "The refund has been released and should reflect within 24 hours. I'm sorry it took this long."],
    ],
    notes: [["admin", 132, "Refund batch for 28 Nov was delayed by processor outage. Finance notified."]],
  },
  {
    key: "c07", customer: "ngozi", channel: "website", daysAgo: 6, hoursAgo: 5, status: "resolved", priority: "medium", agent: "agent", firstResponse: 5, csat: 5,
    subject: "Assembly service for wardrobe",
    messages: [
      ["customer", 0, "Does the Oslo wardrobe come assembled? I live alone and can't manage a flat-pack."],
      ["agent", 5, "Hi Ngozi! It comes flat-packed, but we offer a same-day assembly add-on for ₦15,000. I can add it to your order if you'd like."],
      ["customer", 13, "Yes please, add it. That's a relief."],
      ["customer", 180, "The gentlemen who assembled it were very professional. Thank you!"],
      ["agent", 185, "That's wonderful to hear, Ngozi. We'll pass your kind words to the assembly team!"],
    ],
  },
  {
    key: "c08", customer: "samuel", channel: "email", daysAgo: 7, hoursAgo: 2, status: "open", priority: "urgent", agent: "admin", unread: 1, firstResponse: 11,
    subject: "Charged twice for one order",
    messages: [
      ["customer", 0, "I just noticed two debits of ₦485,000 on my card for order HH-10501. I only placed one order for the oak dining set. Please refund the duplicate charge immediately."],
      ["agent", 11, "Hi Samuel, I'm sorry for the alarm. I've confirmed the duplicate authorization and escalated it to finance for same-day reversal. I'll send written confirmation shortly."],
    ],
    notes: [["admin", 14, "Duplicate charge confirmed in Paystack dashboard. Finance ticket FIN-2291 raised."]],
  },
  {
    key: "c09", customer: "aisha", channel: "whatsapp", daysAgo: 8, hoursAgo: 6, status: "pending", priority: "medium", agent: "agent", firstResponse: 7,
    subject: "Can I change my delivery address?",
    messages: [
      ["customer", 0, "Hello, I placed an order yesterday for the reading lamp and side table. I'm moving house this weekend. Can I change the delivery address?"],
      ["agent", 7, "Hi Aisha! Yes, as your order hasn't been dispatched, I can update the address. Please send the new address."],
      ["customer", 18, "Thank you. I'll send it now."],
    ],
  },
  {
    key: "c10", customer: "blessing", channel: "website", daysAgo: 9, hoursAgo: 4, status: "resolved", priority: "medium", agent: "agent", firstResponse: 3, csat: 4,
    subject: "Is the beige sofa in stock?",
    messages: [
      ["customer", 0, "Hi, is the beige 3-seater sofa in stock? I need it before the 20th."],
      ["agent", 3, "Hello Blessing! Yes, 4 units are in stock in Lagos. Order before Friday and we can deliver by the 18th."],
      ["customer", 16, "Great, just placed my order!"],
      ["agent", 18, "Thank you, Blessing. Your order is confirmed and the delivery team will call you a day before."],
    ],
  },
  {
    key: "c11", customer: "ibrahim", channel: "email", daysAgo: 10, hoursAgo: 2, status: "open", priority: "high", agent: "agent", unread: 0, firstResponse: 16,
    subject: "Refund request for unopened rug",
    messages: [
      ["customer", 0, "I bought a 5x7 rug last week but it's too small for my living room. It's still unopened. Can I return it and get a refund?"],
      ["agent", 16, "Hi Ibrahim, of course. You can return it within 14 days in its original packaging. Would you like a refund or an exchange, and should we arrange pickup?"],
      ["customer", 38, "A refund please. Pickup from Kaduna."],
      ["agent", 45, "Noted. Our logistics team will call you to schedule the pickup within 48 hours."],
    ],
  },
  {
    key: "c12", customer: "grace", channel: "whatsapp", daysAgo: 11, hoursAgo: 5, status: "resolved", priority: "low", agent: "agent", firstResponse: 15, csat: 4,
    subject: "Warranty claim for dining chairs",
    messages: [
      ["customer", 0, "Two of the dining chairs I bought in March have started wobbling. They're still under warranty, abi?"],
      ["agent", 15, "Hi Grace! Yes, they're covered by our 12-month warranty. I'll arrange for a technician to tighten or replace the joints this week."],
      ["customer", 33, "Perfect, thank you."],
      ["agent", 35, "You're welcome! The technician will call you on Thursday morning."],
    ],
  },
  {
    key: "c13", customer: "peter", channel: "website", daysAgo: 12, hoursAgo: 4, status: "open", priority: "medium", agent: null, unread: 1,
    subject: "Do you deliver to Owerri?",
    messages: [
      ["customer", 0, "Good afternoon, please do you deliver to Owerri? And how long does it take? I'm interested in the walnut TV console."],
      ["customer", 5, "Also, is there an extra charge for delivery outside Lagos?"],
    ],
  },
  {
    key: "c14", customer: "zainab", channel: "email", daysAgo: 13, hoursAgo: 6, status: "pending", priority: "high", agent: "admin", unread: 0, firstResponse: 14,
    subject: "Delivery rescheduled without notice",
    messages: [
      ["customer", 0, "My delivery was supposed to come yesterday between 10am and 2pm. Nobody called, nobody showed up, and the tracking page still says 'out for delivery'. This is the second reschedule and I'm frustrated."],
      ["agent", 14, "Hi Zainab, I'm truly sorry. I see the delivery was returned to the hub due to a vehicle issue. I'm confirming a priority slot for tomorrow morning and will call you within the hour."],
      ["customer", 42, "Please make sure someone actually calls me this time."],
      ["agent", 50, "I've noted that on your file and flagged it for the dispatch supervisor. You'll receive a call before 6pm today."],
    ],
  },
  {
    key: "c15", customer: "olumide", channel: "whatsapp", daysAgo: 14, hoursAgo: 3, status: "resolved", priority: "medium", agent: "agent", firstResponse: 18, csat: 3,
    subject: "Payment failed but money left account",
    messages: [
      ["customer", 0, "My card was debited but the website said payment failed. I can't place my order for the lamp. What do I do?"],
      ["agent", 18, "Hi Olumide, sorry about that. That's usually a temporary authorization hold — it reverses within 24 hours. I've confirmed no order was created; please try again or use bank transfer."],
      ["customer", 360, "Okay, it has been reversed now. I'll try again."],
      ["agent", 365, "Glad to hear it. Let us know if the checkout gives you any more trouble."],
    ],
  },
  {
    key: "c16", customer: "adaeze", channel: "whatsapp", daysAgo: 15, hoursAgo: 5, status: "resolved", priority: "low", agent: "agent", firstResponse: 6, csat: 5,
    subject: "Fabric swatches for the Isola sectional",
    messages: [
      ["customer", 0, "Can I get fabric swatches for the Isola sectional in olive and sand before I decide?"],
      ["agent", 6, "Of course, Adaeze! I'll send out both swatches today by courier, free of charge."],
      ["customer", 95, "Received them, thank you. I'll go with olive."],
      ["agent", 99, "Excellent choice. I'll reserve the olive fabric for your order."],
    ],
  },
  {
    key: "c17", customer: "tunde", channel: "website", daysAgo: 16, hoursAgo: 4, status: "resolved", priority: "medium", agent: "agent", firstResponse: 9, csat: 4,
    subject: "Discount on bulk office order",
    messages: [
      ["customer", 0, "We need 10 desks and 10 ergonomic chairs for our office. Do you offer a discount for bulk orders?"],
      ["agent", 9, "Hi Tunde! Yes, orders of 10 or more qualify for a 12% corporate discount, and delivery within Lagos is free. I'll email a formal quote today."],
      ["customer", 70, "Received the quote. Please go ahead."],
      ["agent", 74, "Thank you! I've passed it to our corporate sales desk to process the order."],
    ],
  },
  {
    key: "c18", customer: "chioma", channel: "email", daysAgo: 17, hoursAgo: 2, status: "open", priority: "high", agent: "agent", unread: 0, firstResponse: 10,
    subject: "Replacement sofa still not delivered",
    messages: [
      ["customer", 0, "After my first sofa arrived with a torn seam, you promised a replacement in 7 days. It has now been 12 days and no one has called me to schedule delivery. I want this resolved this week."],
      ["agent", 10, "Hi Chioma, I completely understand your frustration. I'm checking the replacement status with our warehouse now and will confirm a delivery date today."],
      ["customer", 55, "This is the second time I've had to chase you about the same issue."],
    ],
    notes: [["owner", 58, "Second quality complaint from this customer this month. Handle personally and consider goodwill credit."]],
  },
  {
    key: "c19", customer: "emeka", channel: "whatsapp", daysAgo: 18, hoursAgo: 5, status: "resolved", priority: "medium", agent: "agent", firstResponse: 10, csat: 3,
    subject: "Missing screws in bed frame",
    messages: [
      ["customer", 0, "I opened the bed frame and the screws for the headboard are missing. Can you send them?"],
      ["agent", 10, "Sorry about that Emeka! I'll dispatch the missing fitting kit by bike today."],
      ["customer", 240, "Delivered this afternoon, thanks."],
      ["agent", 245, "Great — sorry again for the hassle. Enjoy your new bed frame!"],
    ],
  },
  {
    key: "c20", customer: "fatima", channel: "email", daysAgo: 19, hoursAgo: 3, status: "open", priority: "medium", agent: "admin", unread: 0, firstResponse: 21,
    subject: "Refund not showing after return",
    messages: [
      ["customer", 0, "I returned the side table two weeks ago and filled your return form. I still haven't seen the refund of ₦86,000. Please advise."],
      ["agent", 21, "Hi Fatima, thank you for your patience. I'm confirming your return with the warehouse and will send an update from finance within 24 hours."],
      ["customer", 80, "Thank you. I'll wait for your update."],
    ],
  },
  {
    key: "c21", customer: "kelechi", channel: "website", daysAgo: 20, hoursAgo: 4, status: "resolved", priority: "medium", agent: "agent", firstResponse: 4, csat: 4,
    subject: "Can I pay on delivery in Enugu?",
    messages: [
      ["customer", 0, "Do you offer pay on delivery for Enugu? I want to order the shoe cabinet."],
      ["agent", 4, "Hi Kelechi! Pay on delivery is available in Enugu for orders under ₦250,000, and your shoe cabinet qualifies."],
      ["customer", 15, "Great, placing the order now."],
      ["agent", 18, "Perfect. Once it's placed you'll get a confirmation email with the delivery window."],
    ],
  },
  {
    key: "c22", customer: "ngozi", channel: "whatsapp", daysAgo: 21, hoursAgo: 2, status: "pending", priority: "medium", agent: null, unread: 0,
    subject: "Wardrobe dimensions and material",
    messages: [
      ["agent", 0, "Hi Ngozi! The Oslo is 200cm x 100cm x 58cm with an oak veneer finish and solid wood handles."],
      ["customer", 14, "Thanks. Does it fit through a standard 75cm doorway?"],
    ],
  },
  {
    key: "c23", customer: "aisha", channel: "email", daysAgo: 22, hoursAgo: 3, status: "resolved", priority: "high", agent: "admin", firstResponse: 25, csat: 2,
    subject: "Checkout error on website",
    messages: [
      ["customer", 0, "I've been trying to order the dining table since yesterday. Every time I click 'Pay now' it spins and then says 'Something went wrong'. Is anyone else having this problem?"],
      ["agent", 25, "Hi Aisha, I'm sorry about this. Our team is aware of an intermittent checkout issue and is working on a fix. In the meantime, I can place the order for you over the phone or send a payment link."],
      ["customer", 43, "Please send a payment link. This took way too long."],
      ["agent", 49, "Payment link sent. Once paid, your order will be confirmed automatically."],
    ],
    notes: [["admin", 51, "Checkout errors also reported by other customers today — engineering ticket ENG-318 opened."]],
  },
  {
    key: "c24", customer: "blessing", channel: "whatsapp", daysAgo: 23, hoursAgo: 5, status: "resolved", priority: "low", agent: "agent", firstResponse: 7, csat: 4,
    subject: "In stock date for rattan armchair",
    messages: [
      ["customer", 0, "Hello, the rattan armchair shows sold out. When will it be back?"],
      ["agent", 7, "Hi Blessing! The next batch arrives in 10 days. I can reserve one for you with a 20% deposit."],
      ["customer", 26, "Yes please reserve one for me."],
      ["agent", 30, "Reserved! I'll send the deposit link now so it's ready when the stock lands."],
    ],
  },
  {
    key: "c25", customer: "samuel", channel: "email", daysAgo: 24, hoursAgo: 4, status: "resolved", priority: "medium", agent: "admin", firstResponse: 14, csat: 4,
    subject: "Return policy for mattresses",
    messages: [
      ["customer", 0, "What is your return policy on mattresses? Can I return it if the firmness isn't right for me?"],
      ["agent", 14, "Hi Samuel, mattresses can be returned within 7 days if unused and in original packaging. We also offer one free firmness exchange within 30 days."],
      ["customer", 58, "That's helpful, thank you."],
      ["agent", 61, "You're welcome. Let me know if you'd like a recommendation for a firmer model."],
    ],
  },
  {
    key: "c26", customer: "david", channel: "whatsapp", daysAgo: 25, hoursAgo: 3, status: "open", priority: "high", agent: "agent", unread: 2, firstResponse: 17,
    subject: "Delivery delayed again",
    messages: [
      ["customer", 0, "Abeg, this is the second time you are shifting my delivery. First it was Tuesday, now Thursday. I paid two weeks ago. Where is my bed?"],
      ["agent", 17, "Hi David, I'm sorry about the repeated delays. I'm escalating this to our logistics lead now and will come back with a firm delivery time today."],
      ["customer", 64, "Hello? I need an answer today."],
      ["customer", 70, "This is really poor service."],
    ],
    notes: [["agent", 20, "Courier has failed pickup twice. Requesting reassignment to internal delivery fleet."]],
  },
  {
    key: "c27", customer: "grace", channel: "website", daysAgo: 26, hoursAgo: 6, status: "resolved", priority: "low", agent: "agent", firstResponse: 2, csat: 5,
    subject: "Gift wrapping for anniversary",
    messages: [
      ["customer", 0, "Do you offer gift wrapping? I want the vase delivered to my sister in Abuja with a card."],
      ["agent", 2, "We do, Grace! Gift wrapping is ₦3,500 and includes a handwritten card. I'll add it and confirm delivery to Abuja."],
      ["customer", 20, "Wonderful, thank you!"],
      ["agent", 22, "All set — she's going to love it."],
    ],
  },
  {
    key: "c28", customer: "peter", channel: "email", daysAgo: 27, hoursAgo: 3, status: "pending", priority: "medium", agent: "admin", unread: 0, firstResponse: 35,
    subject: "Invoice needed for company purchase",
    messages: [
      ["customer", 0, "Please can you send a VAT invoice for order HH-10288? Our finance team needs the TIN included."],
      ["agent", 35, "Hi Peter, I'll have the VAT invoice with your TIN sent to this email before the end of the day."],
      ["customer", 92, "Thank you, I'll look out for it."],
    ],
  },
  {
    key: "c29", customer: "zainab", channel: "whatsapp", daysAgo: 28, hoursAgo: 5, status: "resolved", priority: "medium", agent: "agent", firstResponse: 11, csat: 4,
    subject: "Damaged lamp shade",
    messages: [
      ["customer", 0, "The lamp shade inside my delivery is dented. Can it be replaced?"],
      ["agent", 11, "Hi Zainab, sorry about that. I've arranged a replacement shade and a courier pickup for the damaged one."],
      ["customer", 260, "Thank you. Replacement received."],
      ["agent", 264, "Glad it arrived safely. Thanks for your patience!"],
    ],
  },
  {
    key: "c30", customer: "olumide", channel: "website", daysAgo: 29, hoursAgo: 2, status: "resolved", priority: "medium", agent: "agent", firstResponse: 5, csat: 4,
    subject: "Payment options without a card",
    messages: [
      ["customer", 0, "I don't have a working card. Can I pay by bank transfer or USSD?"],
      ["agent", 5, "Hi Olumide! Yes — bank transfer and USSD are both available at checkout. I'll send the account details if you prefer transfer."],
      ["customer", 13, "Bank transfer works. Thank you."],
      ["agent", 15, "Great, I've sent the details. Your order confirms automatically once payment is received."],
    ],
  },
  {
    key: "c31", customer: "adaeze", channel: "email", daysAgo: 32, hoursAgo: 4, status: "resolved", priority: "high", agent: "agent", firstResponse: 30, csat: 2,
    subject: "Delivery took three weeks",
    messages: [
      ["customer", 0, "My floor lamp took almost three weeks to arrive even though your site said 3-5 days. I had to chase you three times."],
      ["agent", 30, "I'm very sorry for the poor experience, Adaeze. We've flagged the delay with our logistics partner and I've added a 10% credit to your next order."],
      ["customer", 84, "Thank you for the credit, but I hope this doesn't happen again."],
    ],
  },
  {
    key: "c32", customer: "tunde", channel: "whatsapp", daysAgo: 34, hoursAgo: 3, status: "resolved", priority: "high", agent: "admin", firstResponse: 16, csat: 3,
    subject: "Wrong item delivered",
    messages: [
      ["customer", 0, "I ordered a walnut bedside table but received a white one. How do we fix this?"],
      ["agent", 16, "Apologies Tunde — the warehouse picked the wrong finish. I'll arrange collection today and send the walnut one on priority."],
      ["customer", 60, "Okay, please make it quick."],
    ],
  },
  {
    key: "c33", customer: "chioma", channel: "website", daysAgo: 37, hoursAgo: 2, status: "open", priority: "high", agent: "agent", unread: 1, firstResponse: 13,
    subject: "Refund delay for cancelled order",
    messages: [
      ["customer", 0, "I cancelled my order 11 days ago and was told the refund would take 3-5 days. I have called twice and still nothing. Can someone please help?"],
      ["agent", 13, "Hi Chioma, I'm sorry for the delay. I've flagged this with our finance team for urgent review and will confirm the payment date tomorrow."],
      ["customer", 55, "Thank you. I really hope it's sorted this time."],
    ],
  },
  {
    key: "c34", customer: "emeka", channel: "whatsapp", daysAgo: 40, hoursAgo: 5, status: "resolved", priority: "medium", agent: "agent", firstResponse: 8, csat: 4,
    subject: "Can I pay in two instalments?",
    messages: [
      ["customer", 0, "Can I pay half now and half on delivery for the sideboard?"],
      ["agent", 8, "Yes, Emeka! We can split it 50% now and 50% on delivery. I'll send a payment link for the first half."],
      ["customer", 19, "Done, thank you."],
      ["agent", 22, "Payment received — your sideboard is now scheduled for delivery."],
    ],
  },
  {
    key: "c35", customer: "fatima", channel: "email", daysAgo: 44, hoursAgo: 4, status: "resolved", priority: "high", agent: "admin", firstResponse: 20, csat: 3,
    subject: "Checkout page froze",
    messages: [
      ["customer", 0, "The checkout page froze when I tried to pay with my new card and I ended up with two pending orders."],
      ["agent", 20, "Sorry about that Fatima. I've cancelled the duplicate and kept one active. Please clear your browser cache before retrying."],
      ["customer", 55, "Okay, thank you. I'll try again this evening."],
    ],
  },
  {
    key: "c36", customer: "ngozi", channel: "website", daysAgo: 48, hoursAgo: 3, status: "resolved", priority: "medium", agent: "agent", firstResponse: 27, csat: 2,
    subject: "Refund not received after two weeks",
    messages: [
      ["customer", 0, "It's been two weeks since you received my return and I'm still waiting for my refund. Please help."],
      ["agent", 27, "I'm sorry, Ngozi. I've escalated your refund to finance and it should reflect within 48 hours."],
      ["customer", 110, "Thank you. I'll check my account tomorrow."],
    ],
  },
];

for (const c of convs) {
  c.id = uuid(`conversation:${c.key}`);
  c.baseMinutes = c.daysAgo * 1440 + c.hoursAgo * 60;
  c.lastOffset = c.messages[c.messages.length - 1][1];
  c.finalMinutes = c.baseMinutes - c.lastOffset;
  if (c.status === "resolved") c.resolvedAtMinutes = Math.max(c.finalMinutes - 25, 0);
}

const lines = [];
lines.push("-- ReplyDesk demo workspace: Hearth & Home Living");
lines.push("-- Generated by scripts/generate-seed.mjs. Every seeded conversation is clearly marked is_demo_data = true.");
lines.push("-- Demo login: demo@replydesk.app / demo1234 (owner). All seeded team accounts share the demo password.");
lines.push("");

for (const u of users) {
  lines.push(`INSERT INTO users (id, name, email, password_hash, avatar_color, created_at) VALUES (${q(u.id)}, ${q(u.name)}, ${q(u.email)}, ${q(PW)}, ${q(u.color)}, NOW() - INTERVAL '90 days');`);
}
lines.push("");
lines.push(`INSERT INTO workspaces (id, name, slug, owner_id, plan, timezone, settings, created_at) VALUES (
  ${q(W)}, 'Hearth & Home Living', 'hearth-and-home', ${q(users[0].id)}, 'growth', 'Africa/Lagos',
  ${json({ industry: "Home & furniture retail", country: "Nigeria", currency: "NGN", onboarded: true, demo_workspace: true })},
  NOW() - INTERVAL '90 days'
);`);
lines.push("");
for (const u of users) {
  lines.push(`INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (${q(W)}, ${q(u.id)}, ${q(u.role)}, NOW() - INTERVAL '90 days');`);
}
lines.push("");
lines.push(`INSERT INTO channels (id, workspace_id, channel_type, name, connection_status, credentials_reference, config, webhook_key, created_at) VALUES
  (${q(channelIds.email)}, ${q(W)}, 'email', 'hello@hearthhome.africa', 'demo', 'RESEND_API_KEY', ${json({ inbox: "hello@hearthhome.africa", demo_seed: true })}, NULL, NOW() - INTERVAL '90 days'),
  (${q(channelIds.whatsapp)}, ${q(W)}, 'whatsapp', '+234 812 000 4455', 'demo', 'WHATSAPP_ACCESS_TOKEN', ${json({ display_number: "+234 812 000 4455", demo_seed: true })}, NULL, NOW() - INTERVAL '90 days'),
  (${q(channelIds.website)}, ${q(W)}, 'website', 'Hearth & Home website chat', 'connected', NULL, ${json({ greeting: "Hi there! Welcome to Hearth & Home Living. Ask us about any product, order or delivery — a real person will reply here shortly.", widget_color: "#1E5B4F", demo_seed: true })}, 'hh-demo-web-chat', NOW() - INTERVAL '90 days');`);
lines.push("");

customers.forEach((c, i) => {
  const lastConv = [...convs].reverse().find((x) => x.customer === c.key);
  const firstAt = 75 - i * 3;
  const lastAt = lastConv ? lastConv.finalMinutes : 60 * 24 * 10;
  lines.push(`INSERT INTO customers (id, workspace_id, name, email, phone, company, location, tags, metadata, created_at, updated_at) VALUES (${q(c.id)}, ${q(W)}, ${q(c.name)}, ${q(c.email)}, ${q(c.phone)}, ${q(c.metadata.company || null)}, ${q(c.location)}, ${arr(c.tags)}, ${json(c.metadata)}, NOW() - (${firstAt} * INTERVAL '1 day'), NOW() - (${lastAt} * INTERVAL '1 minute'));`);
});
lines.push("");

for (const c of convs) {
  const agentId = c.agent ? users.find((u) => u.key === c.agent).id : null;
  const resolvedAtExpr = c.resolvedAtMinutes != null ? `NOW() - (${c.resolvedAtMinutes} * INTERVAL '1 minute')` : "NULL";
  const updatedAtExpr = c.resolvedAtMinutes != null ? resolvedAtExpr : `NOW() - (${c.finalMinutes} * INTERVAL '1 minute')`;
  lines.push(`INSERT INTO conversations (id, workspace_id, customer_id, channel_id, assigned_agent_id, status, priority, subject, unread_count, is_demo_data, first_response_minutes, csat, resolved_at, created_at, updated_at, last_message_at) VALUES (${q(c.id)}, ${q(W)}, ${q(customers.find((x) => x.key === c.customer).id)}, ${q(channelIds[c.channel])}, ${agentId ? q(agentId) : "NULL"}, ${q(c.status)}, ${q(c.priority)}, ${q(c.subject)}, ${c.unread || 0}, TRUE, ${c.firstResponse ?? "NULL"}, ${c.csat ?? "NULL"}, ${resolvedAtExpr}, NOW() - (${c.baseMinutes} * INTERVAL '1 minute'), ${updatedAtExpr}, NOW() - (${c.finalMinutes} * INTERVAL '1 minute'));`);
  c.messages.forEach((m, idx) => {
    const [from, offset, text] = m;
    const senderId = from === "agent" ? q(agentId) : "NULL";
    const msgId = uuid(`message:${c.key}:${idx}`);
    lines.push(`INSERT INTO messages (id, conversation_id, workspace_id, sender_type, sender_user_id, content, message_type, delivery_mode, sent_at, metadata) VALUES (${q(msgId)}, ${q(c.id)}, ${q(W)}, ${from === "customer" ? "'customer'" : "'agent'"}, ${senderId}, ${q(text)}, 'text', 'simulated', NOW() - (${c.baseMinutes - offset} * INTERVAL '1 minute'), ${json({ seed: true })});`);
  });
  (c.notes || []).forEach((n, idx) => {
    const [author, offset, text] = n;
    const uid = users.find((u) => u.key === author).id;
    const at = Math.max(c.baseMinutes - offset, 0);
    lines.push(`INSERT INTO internal_notes (id, workspace_id, conversation_id, user_id, content, created_at) VALUES (${q(uuid(`note:${c.key}:${idx}`))}, ${q(W)}, ${q(c.id)}, ${q(uid)}, ${q(text)}, NOW() - (${at} * INTERVAL '1 minute'));`);
  });
}
lines.push("");

lines.push(`INSERT INTO invitations (id, workspace_id, email, role, token, invited_by, expires_at, created_at) VALUES (${q(uuid("invite:office-manager"))}, ${q(W)}, 'ops.manager@example.com', 'admin', 'demo-invite-hearth-home', ${q(users[0].id)}, NOW() + INTERVAL '7 days', NOW() - INTERVAL '1 day');`);
lines.push("");
lines.push(`INSERT INTO audit_logs (workspace_id, user_id, action, entity_type, entity_id, metadata, created_at) VALUES (${q(W)}, ${q(users[0].id)}, 'workspace.seeded', 'workspace', ${q(W)}, ${json({ demo: true, conversations: convs.length, customers: customers.length })}, NOW() - INTERVAL '1 minute');`);
lines.push("");

const outDir = resolve(root, "netlify/database/migrations");
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, "20261214000200_seed_demo_workspace.sql");
writeFileSync(outFile, lines.join("\n") + "\n", "utf8");
console.log(`Wrote ${outFile}`);
console.log(`Conversations: ${convs.length}, customers: ${customers.length}, workspace: ${W}`);
