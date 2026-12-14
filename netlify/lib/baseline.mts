/**
 * Deterministic, explainable baseline analysis.
 * It is used for (a) instant Pain Radar insights before any AI call, and
 * (b) graceful fallback metadata when a conversation has not been analysed by AI yet.
 * Nothing here is a hardcoded analytics result: every number is computed from stored conversations.
 */

export type RangeKey = "7d" | "30d" | "90d" | "all";
export type Sentiment = "positive" | "neutral" | "negative" | "mixed";
export type Urgency = "low" | "medium" | "high" | "urgent";
export type Severity = "low" | "medium" | "high" | "critical";
export type Trend = "rising" | "falling" | "stable" | "new";

export const RANGE_DAYS: Record<RangeKey, number | null> = { "7d": 7, "30d": 30, "90d": 90, all: null };
export const RANGE_LABEL: Record<RangeKey, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

export function parseRange(value: unknown): RangeKey {
  return value === "7d" || value === "30d" || value === "90d" || value === "all" ? value : "30d";
}

export const CATEGORIES = [
  "Delivery",
  "Payments",
  "Checkout",
  "Product Quality",
  "Returns & Refunds",
  "Product Information",
  "Order Changes",
  "Assembly & Support",
  "Billing",
  "Other",
] as const;

export const PAIN_KEYS = [
  "delivery_delay",
  "payment_options",
  "checkout_issue",
  "product_quality",
  "refund_delay",
  "assembly_support",
  "order_change",
  "stock_availability",
  "warranty_claim",
  "discount_pricing",
  "product_information",
  "billing_invoice",
  "general_enquiry",
] as const;

export type PainKey = (typeof PAIN_KEYS)[number];

export interface PainClusterDef {
  key: PainKey;
  title: string;
  description: string;
  category: (typeof CATEGORIES)[number];
  severity: Severity;
  baseUrgency: Urgency;
  question: string;
  action: string;
  owner: string;
  impact: "high" | "medium" | "low";
  effort: "low" | "medium" | "high";
  keywords: string[];
}

export const PAIN_CLUSTERS: PainClusterDef[] = [
  {
    key: "checkout_issue",
    title: "Checkout & payment failures",
    description: "Customers cannot complete an order because the checkout errors, freezes, or rejects a valid card.",
    category: "Checkout",
    severity: "critical",
    baseUrgency: "high",
    question: "Why does checkout keep failing when my card works?",
    action: "Audit the checkout payment flow, add automatic retry and a fallback payment link, and alert engineering when failure rates cross 2%.",
    owner: "Engineering",
    impact: "high",
    effort: "medium",
    keywords: ["checkout", "payment failed", "payment keeps failing", "keeps saying 'payment failed'", "keeps saying payment failed", "card declined", "card was debited", "website down", "website is down", "something went wrong", "page froze", "checkout page froze", "checkout error", "checkout keeps", "tried to place an order", "trying to place an order", "tried to order", "click 'pay now'", "click pay now", "payment error", "card works fine"],
  },
  {
    key: "delivery_delay",
    title: "Delivery delays & missed windows",
    description: "Orders arrive late, delivery dates are rescheduled without notice, or customers have to chase updates.",
    category: "Delivery",
    severity: "high",
    baseUrgency: "high",
    question: "Where is my order and when will it actually arrive?",
    action: "Introduce proactive delay notifications and a live delivery ETA on every order; escalate any order that misses two promised windows.",
    owner: "Operations",
    impact: "high",
    effort: "medium",
    keywords: ["delivery", "deliver", "delivered", "arrived", "arrive", "arrives", "shipping", "shipped", "dispatch", "courier", "delay", "delays", "late", "where is my order", "where is it", "where is my sofa", "where is my bed", "haven't heard anything", "nobody has contacted me", "nobody has called", "rescheduled", "reschedule", "shifting my delivery", "took almost three weeks", "took two weeks", "taking too long", "meant to arrive", "supposed to come", "scheduled for delivery", "delivery to owerri", "do you deliver", "deliver to", "courier has failed"],
  },
  {
    key: "refund_delay",
    title: "Slow refunds & unclear return status",
    description: "Customers are waiting too long for refunds, cannot tell where a return stands, or are unsure how returns work.",
    category: "Returns & Refunds",
    severity: "high",
    baseUrgency: "high",
    question: "Where is my refund and how long should it take?",
    action: "Publish clear refund timelines, send status updates at return receipt and approval, and auto-escalate refunds older than 5 working days.",
    owner: "Finance",
    impact: "high",
    effort: "low",
    keywords: ["refund", "refunds", "refunded", "money back", "return policy", "return it", "returned", "return form", "still haven't received my money", "still waiting for my refund", "still haven't seen the refund", "refund not received", "refund delay", "cancelled my order", "cancelled the duplicate", "reversal"],
  },
  {
    key: "product_quality",
    title: "Damaged, defective or wrong items",
    description: "Furniture arrives cracked, scratched, torn, dented, or in the wrong finish — eroding trust in fulfilment quality.",
    category: "Product Quality",
    severity: "high",
    baseUrgency: "high",
    question: "My item arrived damaged or wrong — how do I get it replaced?",
    action: "Add a pre-dispatch quality checklist and photo proof for fragile pieces, and give support a one-click replacement workflow.",
    owner: "Quality",
    impact: "high",
    effort: "medium",
    keywords: ["damaged", "damage", "cracked", "scratched", "scratches", "deep scratches", "torn seam", "torn", "dented", "wrong item", "wrong finish", "received a white one", "defective", "defect", "faulty", "poor quality", "quality", "broken", "chipped", "wobbly", "replacement sofa", "replacement door", "not as described"],
  },
  {
    key: "payment_options",
    title: "Payment options & instalments",
    description: "Customers want flexible ways to pay — instalments, pay on delivery, bank transfer or USSD — and cannot always find them.",
    category: "Payments",
    severity: "medium",
    baseUrgency: "medium",
    question: "Can I pay in instalments, on delivery, or by bank transfer?",
    action: "Surface instalment and pay-on-delivery eligibility beside the price, and add a payment-options FAQ to product pages.",
    owner: "Sales",
    impact: "medium",
    effort: "low",
    keywords: ["instalment", "instalments", "installment", "pay on delivery", "payment on delivery", "payment plan", "payment options", "bank transfer", "ussd", "pay half", "50% now", "without a card", "pay small small", "split payment", "financing", "pay everything at once", "pay by bank"],
  },
  {
    key: "assembly_support",
    title: "Assembly & missing parts",
    description: "Customers struggle with flat-pack assembly, need help putting furniture together, or receive missing fittings.",
    category: "Assembly & Support",
    severity: "medium",
    baseUrgency: "medium",
    question: "Does it come assembled, and what if parts are missing?",
    action: "Offer an assembly add-on at checkout, include a QR setup guide, and ship a spare fitting kit with every flat-pack item.",
    owner: "Operations",
    impact: "medium",
    effort: "low",
    keywords: ["assemble", "assembled", "assembly", "missing screws", "missing screw", "missing part", "missing fitting", "fitting kit", "screws", "screw", "fitting", "flat-pack", "flat pack", "technician", "install", "putting together"],
  },
  {
    key: "billing_invoice",
    title: "Duplicate charges & invoice requests",
    description: "Customers are double-charged, need VAT invoices, or cannot reconcile payments with orders.",
    category: "Billing",
    severity: "high",
    baseUrgency: "high",
    question: "Why was I charged twice, and can I get a VAT invoice?",
    action: "Automate duplicate-charge detection and self-service VAT invoices with the customer's TIN saved to their profile.",
    owner: "Finance",
    impact: "high",
    effort: "low",
    keywords: ["charged twice", "two debits", "double charge", "duplicate charge", "invoice", "vat invoice", "receipt", "billing", "tin included", "debited twice"],
  },
  {
    key: "stock_availability",
    title: "Stock availability & restock dates",
    description: "Shoppers cannot tell whether popular pieces are in stock or when sold-out items will return.",
    category: "Product Information",
    severity: "low",
    baseUrgency: "low",
    question: "Is this item in stock, and when will sold-out pieces return?",
    action: "Show live stock counts and restock dates on product pages, with a notify-me or deposit-reserve option.",
    owner: "Merchandising",
    impact: "medium",
    effort: "low",
    keywords: ["in stock", "sold out", "back in stock", "restock", "when will it be back", "when will you have", "out of stock", "available", "reserve one", "next batch"],
  },
  {
    key: "warranty_claim",
    title: "Warranty claims & repairs",
    description: "Customers need clarity and faster action when covered items develop faults after purchase.",
    category: "Assembly & Support",
    severity: "medium",
    baseUrgency: "medium",
    question: "Is this covered by warranty and how do I book a repair?",
    action: "Register warranties automatically at purchase and let customers book a technician from their order page.",
    owner: "Support",
    impact: "medium",
    effort: "low",
    keywords: ["warranty", "guarantee", "under warranty", "repair", "replace the joints"],
  },
  {
    key: "product_information",
    title: "Product specs, finishes & swatches",
    description: "Customers ask for dimensions, materials, fabric swatches and doorway fit before buying.",
    category: "Product Information",
    severity: "low",
    baseUrgency: "low",
    question: "What are the exact dimensions, materials and available finishes?",
    action: "Add dimension diagrams, doorway-fit checks, downloadable spec sheets and free swatch ordering to every product page.",
    owner: "Merchandising",
    impact: "medium",
    effort: "low",
    keywords: ["dimensions", "measurements", "material", "swatch", "swatches", "fabric", "real oak", "laminate", "fit through", "doorway", "finish", "exact dimensions"],
  },
  {
    key: "order_change",
    title: "Order changes & delivery address updates",
    description: "Customers need to amend an address or order quickly after checking out.",
    category: "Order Changes",
    severity: "medium",
    baseUrgency: "medium",
    question: "Can I change my delivery address or amend my order?",
    action: "Add a self-service 'edit order' window before dispatch, with automatic courier notification.",
    owner: "Operations",
    impact: "medium",
    effort: "medium",
    keywords: ["change my delivery address", "change the delivery address", "change my address", "change my order", "change address", "update the address", "modify my order", "reschedule delivery", "moving house"],
  },
  {
    key: "discount_pricing",
    title: "Bulk orders & discount requests",
    description: "Corporate and bulk buyers are asking for quotes and volume discounts.",
    category: "Payments",
    severity: "low",
    baseUrgency: "low",
    question: "Do you offer discounts for bulk or corporate orders?",
    action: "Publish a corporate gifting and bulk-order page with an instant quote calculator to capture high-intent leads.",
    owner: "Sales",
    impact: "medium",
    effort: "low",
    keywords: ["discount", "bulk order", "bulk", "coupon", "promo", "cheaper", "formal quote", "corporate discount", "quote"],
  },
  {
    key: "general_enquiry",
    title: "General enquiries & gifting",
    description: "Helpful, non-problem conversations such as gift wrapping and general questions.",
    category: "Other",
    severity: "low",
    baseUrgency: "low",
    question: "Do you offer gift wrapping or other services?",
    action: "Keep capturing these requests and review monthly for new service ideas.",
    owner: "Support",
    impact: "low",
    effort: "low",
    keywords: ["gift wrapping", "gift wrap", "anniversary", "birthday gift", "congratulations"],
  },
];

export const CLUSTER_BY_KEY: Record<string, PainClusterDef> = Object.fromEntries(PAIN_CLUSTERS.map((c) => [c.key, c]));

export function clusterDef(key: string, fallbackLabel?: string): PainClusterDef {
  return (
    CLUSTER_BY_KEY[key] ?? {
      ...CLUSTER_BY_KEY.general_enquiry,
      key: "general_enquiry",
      title: fallbackLabel && fallbackLabel.trim() ? fallbackLabel.trim() : "Other customer issue",
      description: fallbackLabel && fallbackLabel.trim() ? `Recurring theme identified by AI: ${fallbackLabel.trim()}.` : CLUSTER_BY_KEY.general_enquiry.description,
    }
  );
}

const NEGATIVE_WORDS = [
  "damaged", "cracked", "scratched", "scratches", "torn", "dented", "broken", "faulty", "worst", "terrible", "awful", "disappointed", "disappointing", "frustrated", "frustrating", "angry", "unacceptable", "poor service", "poor experience", "poorly", "still haven't", "still waiting", "still nothing", "nobody", "no one", "nobody has contacted", "no one has called", "haven't heard", "had to message", "had to call", "any update", "no update", "where is my", "failed", "failing", "error", "wrong", "missing", "late", "delay", "delayed", "rescheduled", "shifting", "complaint", "charged twice", "duplicate", "too long", "too small", "took almost three weeks", "took two weeks", "had to chase", "really need", "not received", "not arrived", "already had to", "second time", "stuck", "wobbling", "hassle", "poor", "worse", "never",
];
const POSITIVE_WORDS = ["thank", "thanks", "great", "wonderful", "perfect", "love", "excellent", "helpful", "appreciate", "relief", "glad", "resolved", "sorted", "professional", "kind words", "happy", "nice", "good"];
const URGENT_WORDS = ["immediately", "urgent", "asap", "right now", "today", "second time", "still waiting", "two weeks", "three weeks", "frustrated", "really poor", "unacceptable", "escalate", "terrible", "charged twice", "duplicate", "had to chase", "nobody has", "no one has", "again"];

function normalize(text: string): string {
  return (text || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let idx = 0;
  while ((idx = haystack.indexOf(needle, idx)) !== -1) {
    count++;
    idx += needle.length;
  }
  return count;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Count keyword hits. Single words use word boundaries so "deliver" never matches inside
 * "delivery"/"delivered" and generic words cannot inflate an unrelated cluster.
 */
function keywordHits(haystack: string, keyword: string): number {
  if (!haystack || !keyword) return 0;
  if (/\s/.test(keyword)) return countOccurrences(haystack, keyword);
  const re = new RegExp(`\\b${escapeRegExp(keyword)}\\b`, "g");
  return (haystack.match(re) || []).length;
}

export interface RuleClassification {
  pain_key: PainKey;
  pain_label: string;
  category: (typeof CATEGORIES)[number];
  intent: string;
  sentiment: Sentiment;
  urgency: Urgency;
  extracted_info: {
    order_id: string;
    product: string;
    issue_detail: string;
    preferred_resolution: string;
    contact_preference: string;
  };
  tags: string[];
  summary: string;
  suggested_reply: string;
}

const INTENTS: Record<PainKey, string> = {
  delivery_delay: "Order status & delivery timeline enquiry",
  payment_options: "Payment options enquiry",
  checkout_issue: "Checkout or payment failure report",
  product_quality: "Damaged, defective or wrong item report",
  refund_delay: "Refund or return status enquiry",
  assembly_support: "Assembly help or missing parts request",
  order_change: "Request to change an order or delivery address",
  stock_availability: "Stock availability enquiry",
  warranty_claim: "Warranty claim or repair request",
  discount_pricing: "Bulk order or discount enquiry",
  product_information: "Product specification enquiry",
  billing_invoice: "Billing, duplicate charge or invoice request",
  general_enquiry: "General customer enquiry",
};

const PRODUCT_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: "Sofas & sectionals", re: /\b(sofa|sofas|sectional|3-seater|three-seater|lounge sofa|sahara)\b/i },
  { label: "Dining tables & chairs", re: /\b(dining table|dining set|dining chairs?|oak dining)\b/i },
  { label: "Wardrobes", re: /\b(wardrobe|wardrobes|oslo)\b/i },
  { label: "Beds & mattresses", re: /\b(bed frame|bed|beds|mattress|mattresses)\b/i },
  { label: "Rugs", re: /\b(rug|rugs|carpet)\b/i },
  { label: "Armchairs", re: /\b(armchair|armchairs|rattan armchair)\b/i },
  { label: "Lamps & lighting", re: /\b(lamp|lamp shade|floor lamp|reading lamp|lighting)\b/i },
  { label: "Tables, consoles & cabinets", re: /\b(side table|bedside table|tv console|console|sideboard|shoe cabinet|cabinet)\b/i },
  { label: "Desks & office furniture", re: /\b(desk|desks|office chairs?|ergonomic chairs?|office furniture)\b/i },
  { label: "Decor & gifting", re: /\b(vase|gift wrapping|cushion|mirror|wall art)\b/i },
];

export function extractProducts(text: string): string[] {
  const found: string[] = [];
  for (const p of PRODUCT_PATTERNS) if (p.re.test(text)) found.push(p.label);
  return found;
}

export function extractInfo(text: string): RuleClassification["extracted_info"] {
  const order = text.match(/(?:order|ref|reference)\s*(?:number|no\.?|#)?\s*#?\s*([a-z0-9][a-z0-9-]{3,})/i);
  const amount = text.match(/(?:₦|ngn\s?|n\s?)([\d][\d,]*(?:\.\d+)?)/i);
  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.]{2,}/);
  const product = extractProducts(text)[0] ?? "";
  const preferred = /refund/i.test(text)
    ? "Refund"
    : /replacement|replace/i.test(text)
      ? "Replacement"
      : /exchange/i.test(text)
        ? "Exchange"
        : /repair|technician/i.test(text)
          ? "Repair"
          : "";
  const bits = [product && `Product: ${product}`, order?.[1] && `Order: ${order[1].toUpperCase()}`, amount && `Amount: ₦${amount[1]}`, email?.[0] && `Email: ${email[0]}`].filter(Boolean);
  return {
    order_id: order?.[1] ? order[1].toUpperCase() : "",
    product,
    issue_detail: bits.join(" · ").slice(0, 240),
    preferred_resolution: preferred,
    contact_preference: /whatsapp/i.test(text) ? "WhatsApp" : /email/i.test(text) ? "Email" : "",
  };
}

export function classifyByRules(text: string, subject = ""): RuleClassification {
  const source = `${text} ${subject}`.trim();
  const lower = normalize(source);
  const customerOnly = normalize(text || subject);

  let bestKey: PainKey = "general_enquiry";
  let bestScore = 0;
  let bestHits: string[] = [];
  for (const cluster of PAIN_CLUSTERS) {
    let score = 0;
    const hits: string[] = [];
    for (const kw of cluster.keywords) {
      // The customer's own words carry full weight; subject/context only nudges ties.
      const n = keywordHits(customerOnly, kw) + keywordHits(lower, kw) * 0.35;
      if (n > 0) {
        score += n * (kw.includes(" ") ? 2.5 : 1.5);
        hits.push(kw);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestKey = cluster.key;
      bestHits = hits;
    }
  }
  const def = clusterDef(bestKey);

  let neg = 0;
  let pos = 0;
  for (const w of NEGATIVE_WORDS) neg += countOccurrences(lower, w);
  for (const w of POSITIVE_WORDS) pos += countOccurrences(lower, w);
  let sentiment: Sentiment;
  // A greeting or sign-off ("thank you") should not mask a clear complaint.
  if (bestKey !== "general_enquiry" && neg > 0 && pos <= neg + 1) sentiment = "negative";
  else if (neg >= 2 && pos >= 2) sentiment = "mixed";
  else if (pos > 0 && neg === 0) sentiment = "positive";
  else if (neg > 0) sentiment = neg > pos ? "negative" : "mixed";
  else sentiment = "neutral";

  let urgentHits = 0;
  for (const w of URGENT_WORDS) urgentHits += countOccurrences(lower, w);
  // Ignore polite urgency in neutral/positive product enquiries.
  if (sentiment === "positive" && bestKey !== "general_enquiry") urgentHits = Math.min(urgentHits, 1);

  const urgencyLevels: Urgency[] = ["low", "medium", "high", "urgent"];
  let idx = urgencyLevels.indexOf(def.baseUrgency);
  if (sentiment === "negative") idx = Math.min(idx + 1, urgencyLevels.length - 1);
  if (urgentHits >= 2 && sentiment !== "positive") idx = Math.min(idx + 1, urgencyLevels.length - 1);
  if (urgentHits >= 1 && def.baseUrgency === "low" && sentiment !== "positive") idx = Math.max(idx, 1);
  if (sentiment === "positive") idx = Math.max(0, idx - 1);
  const urgency = urgencyLevels[idx];

  const extracted = extractInfo(source);
  const products = extractProducts(customerOnly);
  const firstSentence = (text || subject).replace(/\s+/g, " ").trim();
  const summary = firstSentence.length > 180 ? `${firstSentence.slice(0, 177)}…` : firstSentence;
  const tags = Array.from(new Set([def.category, ...products.slice(0, 2), sentiment === "negative" ? "negative-sentiment" : ""].filter(Boolean)));

  const reply = buildRuleReply(bestKey, extracted);

  return {
    pain_key: bestKey,
    pain_label: def.title,
    category: def.category,
    intent: INTENTS[bestKey],
    sentiment,
    urgency,
    extracted_info: extracted,
    tags,
    summary: `Customer raised a ${def.title.toLowerCase()} issue: “${summary}”`,
    suggested_reply: reply,
  };
}

function buildRuleReply(key: PainKey, info: RuleClassification["extracted_info"]): string {
  const orderBit = info.order_id ? ` for order ${info.order_id}` : "";
  const productBit = info.product ? ` with the ${info.product.toLowerCase()}` : "";
  switch (key) {
    case "delivery_delay":
      return `Hi there, I'm sorry about the wait${orderBit}. I'm checking the latest delivery status with our dispatch team now and will confirm a firm delivery window for you shortly. Thank you for your patience.`;
    case "checkout_issue":
      return `Hi there, I'm sorry the checkout is giving you trouble${productBit}. I've flagged this to our technical team so they can look into it right away. To get your order moving today, I can send you a secure payment link or place the order for you — which would you prefer?`;
    case "payment_options":
      return `Hi there, thanks for reaching out! We offer flexible payment options including instalments, bank transfer, USSD and pay on delivery where eligible. Could you tell me which item you're interested in and your delivery city so I can confirm the best option for you?`;
    case "product_quality":
      return `Hi there, I'm really sorry your item arrived in this condition${orderBit}. That isn't the standard we hold ourselves to. Please share a quick photo of the issue if you haven't already, and let me know whether you'd prefer a replacement or a collection and refund.`;
    case "refund_delay":
      return `Hi there, I'm sorry for the delay with your refund${orderBit}. I'm checking the status with our finance team now and will come back to you today with a clear date for when the money will reflect.`;
    case "assembly_support":
      return `Hi there, I'm sorry you're having trouble with assembly${productBit}. I can arrange for our assembly team to help or send out the missing parts today. Could you confirm your order number and the part you need?`;
    case "order_change":
      return `Hi there, thanks for reaching out. I can help update your order or delivery details if it hasn't been dispatched yet. Please send me the new details and your order number so I can make the change right away.`;
    case "stock_availability":
      return `Hi there, thanks for your interest! Let me confirm the current stock and the earliest delivery date${productBit ? ` for the ${info.product.toLowerCase()}` : ""}. If it's temporarily unavailable, I can let you know when the next batch arrives or reserve one for you.`;
    case "warranty_claim":
      return `Hi there, I'm sorry to hear about the fault${productBit}. Your item may still be covered by our warranty — please share your order number and a photo of the issue so I can arrange a technician or replacement for you.`;
    case "discount_pricing":
      return `Hi there, thank you for considering us for your bulk order! Yes, we offer corporate and volume pricing. Could you share the exact quantities and delivery location so I can prepare a formal quote for you?`;
    case "product_information":
      return `Hi there, thanks for your question about the ${info.product || "product"}. I'm checking the exact specifications, finishes and availability for you and will send the details over shortly.`;
    case "billing_invoice":
      return `Hi there, I'm sorry about the billing issue${orderBit}. I'm reviewing the charges with our finance team now and will send you an update — including a VAT invoice if needed — as soon as possible.`;
    default:
      return `Hi there, thanks for reaching out to us. I'd be happy to help — could you share a little more detail, including your order number if this relates to an existing order?`;
  }
}

export interface ConversationLite {
  id: string;
  subject: string;
  status: "open" | "pending" | "resolved" | "snoozed";
  priority: "low" | "medium" | "high" | "urgent";
  created_at: string | Date;
  last_message_at?: string | Date;
  channel_type: "whatsapp" | "email" | "website";
  channel_name?: string;
  customer_id?: string;
  customer_name: string;
  customer_text: string;
  insight?: {
    pain_key?: string | null;
    pain_label?: string | null;
    category?: string | null;
    sentiment?: Sentiment | null;
    urgency?: Urgency | null;
    analyzed_by?: string | null;
    intent?: string | null;
    summary?: string | null;
    extracted_info?: Record<string, any> | null;
    tags?: string[] | null;
  } | null;
}

export function maskName(name: string): string {
  const parts = (name || "Customer").trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export function resonanceFor(conv: ConversationLite): { def: PainClusterDef; key: string; label: string } {
  const insightKey = conv.insight?.pain_key && conv.insight.pain_key !== "other" ? conv.insight.pain_key : null;
  if (insightKey) {
    const def = clusterDef(insightKey, conv.insight?.pain_label ?? undefined);
    return { def, key: def.key === "general_enquiry" && insightKey !== "general_enquiry" ? insightKey : def.key, label: conv.insight?.pain_label?.trim() || def.title };
  }
  const rules = classifyByRules(conv.customer_text, conv.subject);
  const def = clusterDef(rules.pain_key);
  return { def, key: def.key, label: def.title };
}

export function computeTrend(current: number, previous: number, rangeKey: RangeKey): { trend: Trend; growthPct: number | null } {
  if (rangeKey === "all") return { trend: "stable", growthPct: null };
  if (previous === 0) return current > 0 ? { trend: "new", growthPct: null } : { trend: "stable", growthPct: null };
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct >= 15) return { trend: "rising", growthPct: pct };
  if (pct <= -15) return { trend: "falling", growthPct: pct };
  return { trend: "stable", growthPct: pct };
}

export function countProducts(convos: ConversationLite[]): Array<{ name: string; count: number; share: number }> {
  const counts = new Map<string, number>();
  for (const c of convos) {
    for (const p of extractProducts(c.customer_text)) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  const total = Math.max(1, convos.length);
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count, share: Math.round((count / total) * 100) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export interface BaselineRadar {
  source: "baseline" | "ai";
  model: string | null;
  generatedAt: string | null;
  headline: string;
  summary: string;
  painPoints: Array<{
    key: string;
    title: string;
    description: string;
    category: string;
    occurrenceCount: number;
    previousCount: number;
    trend: Trend;
    growthPct: number | null;
    severity: Severity;
    evidence: Array<{ conversationId: string; customer: string; quote: string; date: string; channel: string }>;
    recommendedAction: string;
    owner: string;
    impact: string;
    effort: string;
  }>;
  requestedItems: Array<{ name: string; count: number; share?: number; note?: string }>;
  emergingNeeds: Array<{ title: string; description: string; key?: string; trend?: Trend; growthPct?: number | null }>;
  commonQuestions: Array<{ question: string; count: number }>;
  recommendedActions: Array<{ title: string; rationale: string; impact: string; effort: string; owner: string }>;
  clusters: Array<{ key: string; title: string; count: number; share: number; trend: Trend; growthPct: number | null }>;
}

function evidenceFor(convos: ConversationLite[], limit = 3) {
  return convos.slice(0, limit).map((c) => {
    const firstCustomerLine = c.customer_text.split("\n").map((l) => l.trim()).filter(Boolean).pop() || c.subject;
    const quote = firstCustomerLine.length > 170 ? `${firstCustomerLine.slice(0, 167)}…` : firstCustomerLine;
    return {
      conversationId: c.id,
      customer: maskName(c.customer_name),
      quote,
      date: new Date(c.created_at).toISOString(),
      channel: c.channel_type,
    };
  });
}

export function buildBaselineRadar(current: ConversationLite[], previous: ConversationLite[], rangeKey: RangeKey): BaselineRadar {
  const groupCurrent = new Map<string, { def: PainClusterDef; label: string; convos: ConversationLite[] }>();
  const groupPrevious = new Map<string, number>();

  for (const c of current) {
    const r = resonanceFor(c);
    const existing = groupCurrent.get(r.key);
    if (existing) {
      existing.convos.push(c);
      if (r.label.length > existing.label.length && c.insight?.analyzed_by === "ai") existing.label = r.label;
    } else groupCurrent.set(r.key, { def: r.def, label: r.label, convos: [c] });
  }
  for (const c of previous) {
    const r = resonanceFor(c);
    groupPrevious.set(r.key, (groupPrevious.get(r.key) ?? 0) + 1);
  }

  const total = current.length;
  const painPoints = Array.from(groupCurrent.entries())
    .filter(([key]) => key !== "general_enquiry")
    .map(([key, g]) => {
      const count = g.convos.length;
      const prev = groupPrevious.get(key) ?? 0;
      const { trend, growthPct } = computeTrend(count, prev, rangeKey);
      return {
        key,
        title: g.label,
        description: g.def.description,
        category: g.def.category,
        occurrenceCount: count,
        previousCount: prev,
        trend,
        growthPct,
        severity: g.def.severity,
        evidence: evidenceFor(g.convos),
        recommendedAction: g.def.action,
        owner: g.def.owner,
        impact: g.def.impact,
        effort: g.def.effort,
      };
    })
    .sort((a, b) => b.occurrenceCount - a.occurrenceCount || a.title.localeCompare(b.title));

  const clusters = Array.from(groupCurrent.entries())
    .map(([key, g]) => {
      const prev = groupPrevious.get(key) ?? 0;
      const { trend, growthPct } = computeTrend(g.convos.length, prev, rangeKey);
      return { key, title: g.label, count: g.convos.length, share: total ? Math.round((g.convos.length / total) * 100) : 0, trend, growthPct };
    })
    .sort((a, b) => b.count - a.count);

  const requestedItems = countProducts(current);
  const top = painPoints[0];
  const prevTotalCount = previous.length;
  const headline = top
    ? `${top.title} ${top.trend === "rising" ? "is climbing" : top.trend === "new" ? "is a new signal" : "is your top friction point"}`
    : "Not enough conversations yet";
  const summary = top
    ? `${top.occurrenceCount} of ${total} customer conversation${total === 1 ? "" : "s"} in ${RANGE_LABEL[rangeKey].toLowerCase()} point to ${top.title.toLowerCase()}. ${top.description}`
    : "As customer conversations arrive, ReplyDesk will cluster them here automatically.";

  const emergingNeeds = painPoints
    .filter((p) => p.trend === "rising" || p.trend === "new")
    .sort((a, b) => (b.growthPct ?? 999) - (a.growthPct ?? 999) || b.occurrenceCount - a.occurrenceCount)
    .slice(0, 4)
    .map((p) => ({
      title: p.title,
      description: p.trend === "new" ? `${p.occurrenceCount} conversation${p.occurrenceCount === 1 ? "" : "s"} this period with no matching complaints in the previous period.` : `Up ${p.growthPct}% versus the previous period (${p.previousCount} → ${p.occurrenceCount} conversations).`,
      key: p.key,
      trend: p.trend,
      growthPct: p.growthPct,
    }));

  const commonQuestions = painPoints.slice(0, 6).map((p) => ({ question: clusterDef(p.key, p.title).question, count: p.occurrenceCount }));

  const recommendedActions = painPoints.slice(0, 4).map((p) => {
    const def = clusterDef(p.key, p.title);
    return {
      title: def.action.split(",")[0].replace(/\.$/, ""),
      rationale: `${p.occurrenceCount} conversation${p.occurrenceCount === 1 ? "" : "s"} (${total ? Math.round((p.occurrenceCount / total) * 100) : 0}% of analysed volume) relate to ${p.title.toLowerCase()}.`,
      impact: def.impact,
      effort: def.effort,
      owner: def.owner,
    };
  });

  return {
    source: "baseline",
    model: null,
    generatedAt: null,
    headline,
    summary,
    painPoints,
    requestedItems,
    emergingNeeds,
    commonQuestions,
    recommendedActions,
    clusters,
  };
}

export function countUnresolvedHighPriority(convos: ConversationLite[]): number {
  return convos.filter((c) => (c.status === "open" || c.status === "pending") && (c.priority === "urgent" || c.priority === "high")).length;
}

export function sentimentOf(conv: ConversationLite): Sentiment {
  if (conv.insight?.sentiment) return conv.insight.sentiment;
  return classifyByRules(conv.customer_text, conv.subject).sentiment;
}
