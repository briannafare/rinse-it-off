/** Text and email Bri and Alstun when a website lead didn't fully land in GHL
 *  (Bri 2026-12-08: "It should go to both of us"). Sent through GHL's Conversations API
 *  to their own contacts in the Rinse It Off location. If GHL itself is down this fails
 *  too; the customer then saw an error with the phone number, and the full lead is in
 *  the Vercel log line this writes first. Never throws. */

const GHL = "https://services.leadconnectorhq.com";
// Contact ids (2026-12-08). Bri's phone contact and her hello@ contact are two records,
// because the location refuses one contact holding both.
const RECIPIENTS = [
  { who: "Bri", sms: "TM6BI2mH11oGWu3rvUKL", email: "ZKU4QWKh3qT8Ga8cI2x3" },
  { who: "Alstun", sms: "uxjtrbMYU0A3LQxJ0soI", email: "uxjtrbMYU0A3LQxJ0soI" },
];

export async function alertOwners(subject: string, lines: string[]): Promise<void> {
  const text = [subject, ...lines].join("\n");
  console.error(`[lead-alert] ${text}`);
  const key = process.env.GHL_API_KEY;
  if (!key) return;
  const headers = { Authorization: `Bearer ${key}`, Version: "2021-04-15", "Content-Type": "application/json" };
  const html = `<p><strong>${esc(subject)}</strong></p><p>${lines.map(esc).join("<br>")}</p>`;
  const sends = RECIPIENTS.flatMap((r) => [
    { type: "SMS", contactId: r.sms, message: text.slice(0, 1500) },
    { type: "Email", contactId: r.email, subject: `Rinse It Off: ${subject}`, html },
  ]);
  await Promise.all(
    sends.map((body) =>
      fetch(`${GHL}/conversations/messages`, { method: "POST", headers, body: JSON.stringify(body) })
        .then(async (r) => { if (!r.ok) console.error("[lead-alert] send failed:", body.type, r.status, await r.text()); })
        .catch((e) => console.error("[lead-alert] send error:", e)),
    ),
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
