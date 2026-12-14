/** Maggie's phone tools (GHL Voice AI custom actions → /api/voice/[tool]).
 *  Bri 2026-12-10: the phone agent must know who is calling (record, texts, notes, calls, visits,
 *  invoices, estimates) and do the work: price jobs, send estimates and invoices, take cleaning
 *  bookings. Every tool answers in plain sentences, because the agent reads the result and talks.
 *  Documents only ever go to the phone/email already on the contact, never to a number said on
 *  the call, so a caller can't route someone else's invoice to themselves. */
import { depositOnAccept, DEPOSIT_TERM } from "@/lib/ghl/deposit";
import { lookupHouse } from "@/app/book/actions";
import { alertOwners } from "@/lib/ghl/alert";
import { pairing, quote, guessStories, measure, SERVICES, LIGHTS_LF, LIGHTS_DETAIL_LF, LIGHTS_MIN, type Choices, type Driveway, type Moss, type ServiceKey, type Stories } from "@/lib/one-time-estimate";
import { includedWindows } from "@/app/plan/pricing";

const API = "https://services.leadconnectorhq.com";
const LOC = process.env.GHL_LOCATION_ID || "UiIMlTlrvkxfxHx5ErG2";
const SENDER = process.env.GHL_INVOICE_SENDER_USER_ID || "9iXXFaE4tKyRGSvd2aBq"; // Bri
const TZ = "America/Los_Angeles";

async function ghl<T = any>(path: string, init: { method?: string; body?: unknown; version?: string } = {}): Promise<T | null> {
  const t0 = Date.now();
  const r = await fetch(`${API}${path}`, {
    method: init.method || "GET",
    headers: {
      Authorization: `Bearer ${process.env.GHL_API_KEY}`,
      Version: init.version || "2021-07-28",
      "Content-Type": "application/json",
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(init.method && init.method !== "GET" ? 20000 : 8000),
  });
  console.log(`[voice] GHL ${init.method || "GET"} ${path.split("?")[0]} ${r.status} ${Date.now() - t0}ms`);
  if (!r.ok) {
    console.error(`[voice] GHL ${init.method || "GET"} ${path} → ${r.status} ${(await r.text()).slice(0, 300)}`);
    return null;
  }
  return (await r.json()) as T;
}

const usd = (n: number) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const day = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "";
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const plain = (html = "") => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
// GHL's call-summary notes open with a "--- AI Call with ... Call Duration: N seconds Call Summary:" header.
const callNote = (s: string) => s.replace(/^-+\s*AI Call with:.*?Call Summary:\s*/i, "Phone call: ").replace(/\s*-{5,}.*$/, "");
const isId =(s?: string) => !!s && /^[A-Za-z0-9]{15,30}$/.test(s);

type Contact = { id: string; firstName?: string; lastName?: string; contactName?: string; phone?: string; email?: string; address1?: string; city?: string; postalCode?: string; dateAdded?: string; tags?: string[] };

/** The caller's contact: the id GHL merged in, else the phone number on the call. */
export async function findContact(p: { contactId?: string; phone?: string }): Promise<Contact | null> {
  if (isId(p.contactId)) {
    const r = await ghl<{ contact: Contact }>(`/contacts/${p.contactId}`);
    if (r?.contact) return r.contact;
  }
  const digits = (p.phone || "").replace(/\D/g, "").slice(-10);
  if (digits.length === 10) {
    const r = await ghl<{ contact?: Contact }>(`/contacts/search/duplicate?locationId=${LOC}&number=${encodeURIComponent(`+1${digits}`)}`);
    if (r?.contact?.id) return (await ghl<{ contact: Contact }>(`/contacts/${r.contact.id}`))?.contact ?? r.contact;
  }
  return null;
}

const name = (c: Contact) => [c.firstName, c.lastName].filter(Boolean).join(" ").replace(/\b\w/g, (m) => m.toUpperCase()) || c.contactName || "this caller";
const address = (c: Contact) => [c.address1, c.city, c.postalCode].filter(Boolean).join(", ");

type Doc = { _id: string; status?: string; estimateStatus?: string; invoiceNumber?: string; estimateNumber?: number; total?: number; amountDue?: number; dueDate?: string; issueDate?: string; sentAt?: string; contactDetails?: { id?: string }; invoiceItems?: { name: string; amount: number; qty?: number }[]; items?: { name: string; amount: number; qty?: number }[] };

async function docs(contactId: string) {
  const q = `altId=${LOC}&altType=location&limit=30&offset=0&contactId=${contactId}`;
  const [inv, est] = await Promise.all([
    ghl<{ invoices: Doc[] }>(`/invoices/?${q}`),
    ghl<{ estimates: Doc[] }>(`/invoices/estimate/list?${q}`),
  ]);
  const mine = (d: Doc) => !d.contactDetails?.id || d.contactDetails.id === contactId;
  return { invoices: (inv?.invoices || []).filter(mine), estimates: (est?.estimates || []).filter(mine) };
}

const items = (d: Doc) => (d.invoiceItems || d.items || []).map((i) => `${i.name} ${usd(i.amount * (i.qty || 1))}`).join(" + ");
const estStatus = (d: Doc) => d.estimateStatus || d.status || "sent";

/** Everything Rinse It Off knows about the caller, as a briefing the agent reads. */
export async function caller(p: { contactId?: string; phone?: string }): Promise<string> {
  const c = await findContact(p);
  if (!c) return "No record for this caller. Treat them as new: learn their name and what they need.";

  const [notes, appts, convos, d] = await Promise.all([
    ghl<{ notes: { body: string; dateAdded: string }[] }>(`/contacts/${c.id}/notes`),
    ghl<{ events: { title?: string; startTime: string; appointmentStatus?: string; appoinmentStatus?: string }[] }>(`/contacts/${c.id}/appointments`),
    ghl<{ conversations: { id: string }[] }>(`/conversations/search?locationId=${LOC}&contactId=${c.id}`),
    docs(c.id),
  ]);
  const convoId = convos?.conversations?.[0]?.id;
  const msgs = convoId
    ? (await ghl<{ messages: { messages: { body?: string; direction: string; messageType: string; dateAdded: string; meta?: { call?: { duration?: number } } }[] } }>(`/conversations/${convoId}/messages?limit=25`))?.messages?.messages || []
    : [];

  const now = Date.now();
  const out: string[] = [];
  out.push(`CALLER: ${name(c)}. Phone on file ${c.phone || "none"}${c.email ? `, email on file` : ", no email on file"}. Address: ${address(c) || "not on file"}. First contact ${day(c.dateAdded)}.`);

  const unpaid = d.invoices.filter((i) => !["paid", "void", "draft"].includes(i.status || "") && (i.amountDue ?? i.total ?? 0) > 0);
  const paid = d.invoices.filter((i) => i.status === "paid");
  if (unpaid.length) out.push(`UNPAID INVOICES: ${unpaid.map((i) => `invoice ${i.invoiceNumber} for ${items(i) || "work done"}, ${usd(i.amountDue ?? i.total ?? 0)} due${i.dueDate ? ` (due ${day(i.dueDate)})` : ""}`).join("; ")}. You can text the pay link with the send-document tool.`);
  if (paid.length) out.push(`PAID INVOICES: ${paid.map((i) => `invoice ${i.invoiceNumber}, ${usd(i.total || 0)}`).join("; ")}.`);
  const openEst = d.estimates.filter((e) => !["invoiced", "declined", "draft"].includes(estStatus(e)));
  if (openEst.length) out.push(`ESTIMATES: ${openEst.map((e) => `estimate ${e.estimateNumber} (${estStatus(e)}) for ${items(e)}, total ${usd(e.total || 0)}, sent ${day(e.sentAt || e.issueDate)}`).join("; ")}. To go ahead they accept it from the link; you can text it again.`);

  const ev = (appts?.events || []).map((a) => ({ ...a, t: new Date(a.startTime).getTime(), s: a.appointmentStatus || a.appoinmentStatus }));
  const next = ev.filter((a) => a.t > now && a.s !== "cancelled").sort((a, b) => a.t - b.t);
  const past = ev.filter((a) => a.t <= now).sort((a, b) => b.t - a.t).slice(0, 3);
  if (next.length) out.push(`UPCOMING: ${next.map((a) => `${a.title || "visit"} on ${day(a.startTime)}, ${new Date(a.startTime).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })} arrival window, ${a.s === "confirmed" ? "confirmed" : "waiting for Bri to confirm"}`).join("; ")}.`);
  if (past.length) out.push(`PAST VISITS: ${past.map((a) => `${a.title || "visit"} ${day(a.startTime)}`).join("; ")}.`);

  const n = (notes?.notes || []).sort((a, b) => +new Date(b.dateAdded) - +new Date(a.dateAdded)).slice(0, 6);
  if (n.length) out.push(`NOTES AND PAST CALL SUMMARIES (newest first):\n${n.map((x) => `- ${day(x.dateAdded)}: ${clip(callNote(plain(x.body)), 320)}`).join("\n")}`);

  const talk = msgs
    .filter((m) => m.body && /SMS|EMAIL|WEBCHAT|FACEBOOK|INSTAGRAM|GMB|LIVE_CHAT/.test(m.messageType))
    .slice(0, 14)
    .map((m) => `- ${day(m.dateAdded)} ${m.direction === "inbound" ? "THEM" : "US"}: ${clip(plain(m.body).replace(/https?:\/\/\S+/g, "[link]"), 220)}`);
  if (talk.length) out.push(`RECENT TEXTS (newest first):\n${talk.join("\n")}`);
  const calls = msgs.filter((m) => m.messageType === "TYPE_CALL").length;
  if (calls) out.push(`They have called or been called ${calls} time${calls > 1 ? "s" : ""} recently.`);

  return clip(out.join("\n"), 5000);
}

// ── Pricing ──────────────────────────────────────────────────────────────────
const ALIASES: [RegExp, ServiceKey][] = [
  [/roof|moss/i, "roof-moss"], [/gutter/i, "gutters"], [/siding|house ?wash|soft ?wash|exterior wash/i, "house-wash"],
  [/window/i, "windows"], [/drive|walk|sidewalk|path|patio|concrete|pressure/i, "driveway"], [/deck|fence/i, "deck-fence"],
];
const LIGHTS = /light|christmas|holiday/i;
const yes = (v: unknown) => /\b(yes|true|y)\b/i.test(String(v ?? ""));
export function parseServices(raw: unknown): ServiceKey[] {
  const parts = (Array.isArray(raw) ? raw.join(",") : String(raw || "")).split(/,|\band\b|\+/);
  const keys = new Set<ServiceKey>();
  for (const p of parts) if (!LIGHTS.test(p)) for (const [re, k] of ALIASES) if (re.test(p)) { keys.add(k); break; }
  return [...keys];
}

export type PriceInput = { contactId?: string; phone?: string; address?: string; services?: unknown; stories?: unknown; squareFeet?: unknown; moss?: unknown; windows?: unknown; driveway?: unknown; hardToReach?: unknown; buildup?: unknown; tallSide?: unknown; steepRoof?: unknown; mossOff?: unknown; lights?: unknown };

async function work(p: PriceInput) {
  const c = await findContact(p);
  const addr = (p.address && String(p.address).trim()) || (c ? address(c) : "");
  const picked = parseServices(p.services);
  const lightsAsk = `${p.lights ?? ""} ${p.services ?? ""}`;
  const wantsLights = LIGHTS.test(lightsAsk) || !!String(p.lights ?? "").trim();
  if (!picked.length && !wantsLights) return { error: "I couldn't tell which services they want. Ask which of these: roof moss, gutters, house wash, outside windows, driveway or walkways." };
  const county = addr ? await lookupHouse(addr) : null;
  const sqft = county?.sqft || Number(String(p.squareFeet || "").replace(/\D/g, "")) || 0;
  if (!sqft) return { error: `I couldn't find the house size${addr ? ` for ${addr}` : ""} in county records. Ask roughly how many square feet the house is, then try again with squareFeet.` };
  const said = Number(String(p.stories || "").replace(/\D/g, ""));
  // A daylight basement or lower level on one side makes the house a story taller to work on.
  const stories = Math.min(3, (said >= 1 && said <= 3 ? said : guessStories(sqft, county?.footprintSf) || 2) + (yes(p.tallSide) ? 1 : 0)) as Stories;
  if (said >= 4) return { error: "Four or more stories gets a fixed price from photos, not an instant one. Ask them to text a photo of each side of the house to this number, or offer Bri's free visit." };
  const heavy = /heavy|years|never|thick|bad/i.test(String(p.buildup || ""));
  const moss = (["light", "patchy", "thick"].find((m) => String(p.moss || "").toLowerCase().includes(m)) || (heavy ? "thick" : "patchy")) as Moss;
  const driveway = (["small", "typical", "large"].find((m) => String(p.driveway || "").toLowerCase().includes(m)) || "typical") as Driveway;
  const windows = Number(String(p.windows || "").replace(/\D/g, "")) || includedWindows(sqft);
  const hard = /yes|true|slope|hill|lift|tree|wire|cedar|shake|tile|stucco|paint/i.test(String(p.hardToReach || "")) ? (["lift", "surface"] as Choices["hard"]) : [];
  const choices: Choices = { moss, windows, driveway, hard, mossOff: yes(p.mossOff) };
  const house = { sqft, stories, footprintSf: county?.footprintSf, perimeterFt: county?.perimeterFt, steep: yes(p.steepRoof) };
  const q = quote(house, picked, choices);
  // Seasonal lights: front roofline about a third of the outline unless they want it all the way around.
  let lights: { feet: number; windows: number; price: number; all: boolean } | "permanent" | null = null;
  if (wantsLights && /permanent/i.test(lightsAsk)) lights = "permanent";
  else if (wantsLights) {
    const all = /all|whole|around|entire|every/i.test(lightsAsk);
    const feet = Math.round(measure(house).gutterLf * (all ? 1 : 0.35));
    const win = Number(/(\d+)\s*windows?/i.exec(lightsAsk)?.[1]) || 0; // ponytail: a window outline is about 16 feet
    const price = Math.max(LIGHTS_MIN, Math.round((feet * LIGHTS_LF[stories] + win * 16 * LIGHTS_DETAIL_LF) / 5) * 5);
    lights = { feet, windows: win, price, all };
    q.lines.push({ key: "other", label: `Seasonal holiday lights, ${all ? "roofline all the way around" : "front roofline"}${win ? ` and ${win} windows` : ""}`, price });
    q.subtotal += price;
    q.total += price;
  }
  return { c, addr: county?.matched || addr, picked, house, choices, q, fromCounty: !!county, heavy, lights };
}

/** Price only: nothing is created. */
export async function price(p: PriceInput): Promise<string> {
  const w = await work(p);
  if ("error" in w) return w.error!;
  const { q, house, addr, picked, fromCounty, heavy, lights, choices } = w;
  const lines = q.lines.map((l) => `${l.label} ${usd(l.price)}`);
  const s: string[] = [];
  s.push(`House: ${addr || "address not given"}, ${house.sqft.toLocaleString("en-US")} sq ft${fromCounty ? " from county records" : " as they said"}, ${house.stories} ${house.stories === 1 ? "story" : "stories"}.`);
  if (lines.length) s.push(`Prices: ${lines.join(", ")}.${q.sameVisitOff ? ` ${usd(q.sameVisitOff)} off for doing them on one visit.` : ""}${q.minimumGap ? ` Every visit is at least $295, so the cleaning comes to $295.` : ""} Total ${usd(q.total)}.`);
  if (q.review.length) s.push(`${q.review.join(" and ")}: priced from photos because of how the house is built or reached. They text a photo of each side to this number and get a fixed price within one business day.`);
  if (q.unpriced.length) s.push(`${q.unpriced.join(" and ")}: no instant price. Offer Bri's free visit to look.`);
  if (q.lines.some((l) => l.key === "roof-moss") && (choices.moss === "thick" || choices.mossOff)) {
    const other = quote(house, ["roof-moss"], { ...choices, mossOff: !choices.mossOff }).lines[0].price;
    const roof = q.lines.find((l) => l.key === "roof-moss")!.price;
    s.push(`Thick moss has two ways to go, give them both: treated only is ${usd(choices.mossOff ? other : roof)} for the roof (the treatment kills it and the dead moss washes off over the next few rains), or treated and knocked off on the visit is ${usd(choices.mossOff ? roof : other)}. On the very tallest peaks the crew may only be able to treat it. If they pick the other one, run this again with mossOff ${choices.mossOff ? "no" : "yes"}.`);
  }
  if (lights === "permanent") s.push("Permanent lights: no price on the phone. Book the free visit so one of us can come out and give the estimate.");
  else if (lights) s.push(`Seasonal lights: about ${lights.feet} feet of ${lights.all ? "roofline all the way around" : "front roofline"} at ${usd(LIGHTS_LF[house.stories])} a foot${lights.windows ? `, plus ${lights.windows} windows outlined at ${usd(LIGHTS_DETAIL_LF)} a foot` : ""}: about ${usd(lights.price)}${lights.price === LIGHTS_MIN ? ` (the lights minimum is ${usd(LIGHTS_MIN)})` : ""}. That includes the lights, putting them up for the season and taking them down after. Roofline is ${usd(8)} a foot on a first floor, ${usd(10)} on a second and ${usd(12)} on a third; windows, eaves and lower rooflines are ${usd(LIGHTS_DETAIL_LF)} a foot. The feet are measured from the house outline, so the final price follows the crew's measurement.`);
  const add = pairing(picked);
  if (add) s.push(`Good add-on to mention once: ${SERVICES.find((x) => x.key === add.key)!.label}. ${add.why}`);
  if (fromCounty && q.lines.length) s.push(`Before you give the price, check the house with them: "County records show about ${house.sqft.toLocaleString("en-US")} square feet, ${house.stories} ${house.stories === 1 ? "story" : "stories"}. Sound right?" If not, run this again with what they say.`);
  if (heavy) s.push("Heavy buildup: this is priced for thick moss. Tell them years of moss or algae can take a second trip (we treat it one day and come back to finish) and the price can change once the crew sees it. Use the photo-request text so the team can confirm the price from photos before the visit.");
  if (q.lines.length) s.push("When you say the price, say it holds unless the crew finds something different on site from what you talked about, and they'd check with them before changing anything. Offer to text the estimate so they can accept it.");
  return s.join(" ");
}

/** Price it, make the GHL estimate, and send it to the contact's own phone/email. */
export async function sendEstimate(p: PriceInput): Promise<string> {
  const w = await work(p);
  if ("error" in w) return w.error!;
  const { c, q, addr, heavy } = w;
  if (!c) return "I need their record first. Get their full name and confirm the phone number they're calling from, and take a message for Bri instead.";
  if (!q.lines.length) return "Nothing here has an instant price, so there's no estimate to send. Offer Bri's free visit.";
  const now = new Date();
  const expiry = new Date(now.getTime() + 30 * 864e5);
  const iso = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); // GHL rejects a UTC "tomorrow" after 4pm Pacific
  const lines = q.lines.map((l) => ({ name: l.label, description: addr ? `At ${addr}` : "", currency: "USD", qty: 1, amount: l.price, type: "one_time" }));
  const off = q.subtotal - q.total; // same-visit discount, net of the minimum
  const est = await ghl<{ _id?: string; estimateNumber?: number; total?: number }>("/invoices/estimate", {
    method: "POST",
    body: {
      altId: LOC, altType: "location", name: `EST : ${name(c)}`, title: "ESTIMATE", currency: "USD", liveMode: true,
      frequencySettings: { enabled: false },
      issueDate: iso(now), expiryDate: iso(expiry),
      ...depositOnAccept(iso(expiry)), // 50% deposit on accept; if GHL rejects it nothing is sent and Bri + Alstun get the quote
      businessDetails: { name: "Rinse It Off — Fresh Rinse LLC", website: "rinseitoff.com" },
      contactDetails: { id: c.id, name: name(c), ...(c.email ? { email: c.email } : {}), ...(c.phone ? { phoneNo: c.phone } : {}) },
      items: q.minimumGap ? [...lines, { name: "Visit minimum", description: "Every visit is at least $295", currency: "USD", qty: 1, amount: q.minimumGap, type: "one_time" }] : lines,
      discount: off > 0 ? { type: "fixed", value: off, description: "Two or more services on one visit" } : { type: "percentage", value: 0 },
      termsNotes: `<ul><li>Priced from county records and the condition described on the phone. If the crew finds something different on site, like heavier moss or algae, they'll check with you before changing anything</li>${heavy ? "<li>Years of moss or algae can take a second trip: we treat it one day and come back to finish. The crew confirms the price once they see it</li>" : ""}${DEPOSIT_TERM}<li>Services weather-dependent</li><li>48-hour re-rinse guarantee</li></ul>`,
      sentTo: { ...(c.email ? { email: [c.email] } : {}), ...(c.phone ? { phoneNo: [c.phone] } : {}) },
    },
  });
  const id = est?._id;
  const quoteLines = [`${name(c)} · ${c.phone || c.email || "no phone"}`, addr || "no address", ...q.lines.map((l) => `${l.label}: ${usd(l.price)}`), `Total ${usd(q.total)}`];
  if (!id) {
    await alertOwners("Maggie quoted a job: send the estimate", quoteLines);
    return "The estimate didn't save in the system, so Bri and Alstun were just texted the quote. Tell them Bri will text the written estimate shortly.";
  }
  const sent = await send("estimate", id, c);
  if (!sent) await alertOwners(`Maggie's estimate ${est?.estimateNumber ?? ""} saved but didn't send`, quoteLines);
  await ghl(`/contacts/${c.id}/tags`, { method: "POST", body: { tags: ["quote-sent", "maggie-quote"] } });
  return sent
    ? `Done: estimate ${est?.estimateNumber ?? ""} for ${usd(q.total)} was just texted${c.email ? " and emailed" : ""} to them. They tap the link, accept it and pay half as a deposit to hold their day, then pick the day with you or Bri.`
    : `Estimate ${est?.estimateNumber ?? ""} is saved but didn't send. Tell them Bri will text it to them shortly.`;
}

async function send(kind: "invoice" | "estimate", id: string, c: Contact): Promise<boolean> {
  const action = c.email && c.phone ? "sms_and_email" : c.email ? "email" : "sms";
  const r = await ghl(`/invoices/${kind === "estimate" ? "estimate/" : ""}${id}/send`, {
    method: "POST",
    body: { altId: LOC, altType: "location", userId: SENDER, action, liveMode: true, ...(kind === "estimate" ? { estimateName: "ESTIMATE" } : {}) },
  });
  return !!r;
}

/** Re-send their open invoice (pay link) or open estimate (accept link). */
export async function sendDocument(p: { contactId?: string; phone?: string; kind?: string; number?: string }): Promise<string> {
  const c = await findContact(p);
  if (!c) return "I can't find their record, so I can't send it. Take a message for Bri.";
  const d = await docs(c.id);
  const want = /est|quote/i.test(p.kind || "") ? "estimate" : "invoice";
  const num = String(p.number || "").replace(/\D/g, "");
  const list = want === "invoice"
    ? d.invoices.filter((i) => !["paid", "void", "draft"].includes(i.status || ""))
    : d.estimates.filter((e) => !["invoiced", "declined", "draft"].includes(estStatus(e)));
  const pick = (num && list.find((x) => String(x.invoiceNumber ?? x.estimateNumber ?? "").replace(/\D/g, "").endsWith(num))) || list.sort((a, b) => +new Date(b.issueDate || 0) - +new Date(a.issueDate || 0))[0];
  if (!pick) return `They have no open ${want}. ${want === "invoice" ? "Nothing is owed right now." : "Offer to price the job and send a new estimate."}`;
  const ok = await send(want, pick._id, c);
  const label = want === "invoice" ? `invoice ${pick.invoiceNumber}, ${usd(pick.amountDue ?? pick.total ?? 0)}` : `estimate ${pick.estimateNumber}, ${usd(pick.total ?? 0)}`;
  return ok
    ? `Sent: ${label} just went to their phone${c.email ? " and email" : ""} on file. ${want === "invoice" ? "They pay from the link." : "They accept it from the link."}`
    : `Sending ${label} failed. Tell them Bri will text it shortly.`;
}

/** A cleaning booking is a request: it lands on their record and texts Bri and Alstun to confirm a day. */
export async function requestCleaning(p: { contactId?: string; phone?: string; services?: string; preferredDays?: string; address?: string; notes?: string }): Promise<string> {
  const c = await findContact(p);
  const who = c ? name(c) : "Unknown caller";
  const addr = (p.address && String(p.address)) || (c ? address(c) : "");
  const lines = [
    `${who} ${c?.phone || p.phone || ""}`.trim(),
    addr && `Address: ${addr}`,
    `Wants: ${p.services || "not said"}`,
    `Days that work: ${p.preferredDays || "not said"}`,
    p.notes && `Notes: ${p.notes}`,
    "Text them to confirm the day and arrival window.",
  ].filter(Boolean) as string[];
  if (c) {
    await ghl(`/contacts/${c.id}/notes`, { method: "POST", body: { body: `CLEANING REQUEST (phone, Maggie)\n${lines.join("\n")}` } });
    await ghl(`/contacts/${c.id}/tags`, { method: "POST", body: { tags: ["one-time-clean", "book-cleaning", "maggie-booking"] } });
  }
  await alertOwners("Maggie took a cleaning booking", lines);
  return "Sent to Bri and Alstun. Tell the caller: Bri will text to confirm the day and the one-hour arrival window. Don't call it confirmed.";
}
