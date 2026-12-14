import "server-only";
import { get, put } from "@vercel/blob";
import { alertOwners } from "@/lib/ghl/alert";
import { halfOf, writeBalance } from "@/lib/jobs/balance";

/** Accepted estimate → deposit invoice now, balance parked for /jobs (see src/lib/ghl/deposit.ts for why).
 *  Run every minute by the cron. Each estimate is handled once: a marker at estimate-deposits/<id>.json. */

const GHL = "https://services.leadconnectorhq.com";
// Estimates made before this were handled by hand (Shari Katz's est 635 got its own deposit invoice).
const CUTOFF = "2026-12-14T21:00:00.000Z";
const SENDER = process.env.GHL_INVOICE_SENDER_USER_ID || "9iXXFaE4tKyRGSvd2aBq"; // Bri
const marker = (id: string) => `estimate-deposits/${id}.json`;
const money = (n: number) => `$${n.toFixed(2)}`;

interface Estimate {
  _id: string;
  estimateNumber?: number;
  estimateStatus?: string;
  total?: number;
  createdAt?: string;
  items?: { name?: string }[];
  contactDetails?: {
    id?: string; name?: string; email?: string; phoneNo?: string;
    address?: { addressLine1?: string; city?: string; state?: string; postalCode?: string };
  };
}

const pacificToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

async function seen(id: string): Promise<boolean> {
  const r = await get(marker(id), { access: "public", useCache: false }).catch(() => null);
  return !!r?.stream;
}
const mark = (id: string, v: Record<string, unknown>) =>
  put(marker(id), JSON.stringify({ ...v, at: Date.now() }), {
    access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json",
  });

export async function sweepAcceptedEstimates(): Promise<{ handled: string[]; problems: string[] }> {
  const key = process.env.GHL_API_KEY, loc = process.env.GHL_LOCATION_ID;
  if (!key || !loc) return { handled: [], problems: ["GHL not set up"] };
  const headers = { Authorization: `Bearer ${key}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json" };
  const list = await fetch(`${GHL}/invoices/estimate/list?altId=${loc}&altType=location&limit=100&offset=0`, { headers, cache: "no-store" });
  if (!list.ok) return { handled: [], problems: [`estimate list ${list.status}`] };
  const { estimates = [] } = (await list.json()) as { estimates?: Estimate[] };
  const handled: string[] = [], problems: string[] = [];

  for (const e of estimates) {
    if (e.estimateStatus !== "accepted" || (e.createdAt ?? "") < CUTOFF || !(Number(e.total) > 0)) continue;
    if (await seen(e._id)) continue;
    await mark(e._id, { status: "working" }); // first, so an overlapping run can't bill it twice

    const c = e.contactDetails ?? {};
    const total = Number(e.total), deposit = halfOf(total), balance = Math.round((total - deposit) * 100) / 100;
    const services = (e.items ?? []).map((i) => i.name || "").filter(Boolean);
    const today = pacificToday();
    const label = `estimate ${e.estimateNumber ?? ""} (${c.name ?? "no name"}, ${money(total)})`;
    const fail = async (why: string) => {
      problems.push(`${label}: ${why}`);
      await mark(e._id, { status: "failed", why });
      await alertOwners(`Estimate accepted but the deposit didn't go out: ${why}`, [label, c.phoneNo || c.email || "no phone or email", "Send the 50% deposit invoice from GHL."]);
    };
    if (!c.id || (!c.phoneNo && !c.email)) { await fail("no contact, phone or email on the estimate"); continue; }

    const made = await fetch(`${GHL}/invoices/`, {
      method: "POST", headers, cache: "no-store",
      body: JSON.stringify({
        altId: loc, altType: "location", name: `DEP : ${c.name ?? ""}`, title: "INVOICE", currency: "USD", liveMode: true,
        issueDate: today, dueDate: today,
        businessDetails: { name: "Rinse It Off — Fresh Rinse LLC", website: "rinseitoff.com" },
        contactDetails: { id: c.id, name: c.name, ...(c.email ? { email: c.email } : {}), ...(c.phoneNo ? { phoneNo: c.phoneNo } : {}) },
        items: [{
          name: "Deposit to hold your day",
          description: `Half of the ${money(total)} estimate${services.length ? ` for ${services.join(", ")}` : ""}. The other ${money(balance)} is due when the job is done.`.slice(0, 500),
          currency: "USD", qty: 1, amount: deposit, type: "one_time",
        }],
        discount: { type: "percentage", value: 0 },
        termsNotes: "<ul><li>Half of the job total, due now to hold your day.</li><li>The other half is due when the job is done.</li><li>Services weather-dependent</li></ul>",
        sentTo: { ...(c.email ? { email: [c.email] } : {}), ...(c.phoneNo ? { phoneNo: [c.phoneNo] } : {}) },
      }),
    });
    const inv = (await made.json().catch(() => ({}))) as { _id?: string; invoiceNumber?: string };
    if (!made.ok || !inv._id) { await fail(`GHL wouldn't make the deposit invoice (${made.status})`); continue; }

    const a = c.address ?? {};
    await writeBalance({
      depositInvoiceId: inv._id, contactId: c.id,
      client: { name: c.name ?? "", email: c.email, phone: c.phoneNo, address: [a.addressLine1, a.city].filter(Boolean).join(", ") },
      services, total, deposit, balance, jobDate: today, quoteNumber: `EST-${e.estimateNumber ?? ""}`,
      status: "waiting", createdAt: Date.now(), updatedAt: Date.now(),
    });

    const action = c.phoneNo && c.email ? "sms_and_email" : c.phoneNo ? "sms" : "email"; // default invoice email = the deposit copy
    const sent = await fetch(`${GHL}/invoices/${inv._id}/send`, {
      method: "POST", headers, cache: "no-store",
      body: JSON.stringify({ altId: loc, altType: "location", userId: SENDER, action, liveMode: true }),
    });
    await mark(e._id, { status: sent.ok ? "sent" : "made-not-sent", depositInvoiceId: inv._id, deposit, balance });
    if (!sent.ok) {
      await fail(`deposit invoice INV-${inv.invoiceNumber ?? ""} is in GHL but didn't send (${sent.status})`);
      continue;
    }
    await fetch(`${GHL}/contacts/${c.id}/notes`, {
      method: "POST", headers, cache: "no-store",
      body: JSON.stringify({ body: `Estimate ${e.estimateNumber ?? ""} accepted. Deposit invoice INV-${inv.invoiceNumber ?? ""} for ${money(deposit)} sent ${today}. The other ${money(balance)} waits in /jobs until the crew marks the job done.` }),
    }).catch(() => null);
    handled.push(label);
  }
  return { handled, problems };
}
