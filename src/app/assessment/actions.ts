"use server";

import { headers } from "next/headers";
import { createWindow } from "@/lib/abuse-window.mjs";
import { JUNK_AT, junkReasons, trap } from "@/lib/lead-guard.mjs";
import { alertOwners } from "@/lib/ghl/alert";
import { appointmentWindow } from "@/lib/appointment-time.mjs";
import { cleanRange } from "../plan/pricing";
import { HARD, SAME_VISIT_OFF, VISIT_MIN, quote, type Choices, type House, type ServiceKey } from "@/lib/one-time-estimate";

const GHL_API_KEY = process.env.GHL_API_KEY;
const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
const GHL_API_BASE = "https://services.leadconnectorhq.com";
const GHL_VERSION = "2021-07-28";

// Live GHL IDs (read from the Rinse It Off sub-account via MCP 2026-07-09).
// Env-overridable so nothing is hardcoded to one account long-term.
const COMMERCIAL_PIPELINE_ID = process.env.GHL_COMMERCIAL_PIPELINE_ID || "ohb2ZfnHPdrhfCqwqVSE";
const COMMERCIAL_STAGE_ID = process.env.GHL_COMMERCIAL_STAGE_ID || "bad7e4f8-2c55-465d-8f19-8d2eaf953bf6"; // "New Lead"
// "Residential Pressure Washing Pipeline" — created 2026-08-14. Env-set in
// Vercel; if either is missing the opportunity step is skipped, not fatal.
const RESIDENTIAL_PIPELINE_ID = process.env.GHL_RESIDENTIAL_PIPELINE_ID || "";
const RESIDENTIAL_STAGE_ID = process.env.GHL_RESIDENTIAL_STAGE_ID || "";
// "Access Notes / Gate Code" custom field (LARGE_TEXT) — safe free-text.
const CF_ACCESS_NOTES = "sL97gzPiCMVzGZ58Cgns";
// "Plan range shown" low / high / for (created 2026-10-26), same fields the /plan quote writes.
const CF_RANGE_LOW = "dmyq3p2Y2XG931HFWraG";
const CF_RANGE_HIGH = "rBbHvU6vbWBwRMEWOryU";
const CF_RANGE_FOR = "VeGtDOjdtNV6LhuGz1IH";
// 12 Days of Rinse It Off giveaway (Dec 13-24, 2026). Created 2026-12-10.
const CF_GIVEAWAY_REFERRAL = "ivg59bRd6iDDdm7tLCwL"; // "Who sent you? (giveaway referral)"
const CF_GIVEAWAY_HANDLE = "R7u1J1sjWmDOZhHiqX9f"; // "Giveaway Instagram or Facebook name"
const CF_GIVEAWAY_SOURCE = "3LsFMF8dONg8vsqSshGS"; // "Giveaway source" (12days-fb / 12days-ig / 12days-site)
// Property Assessment calendar (slug rio-property-audit), 45-min slots, Kenn primary.
const AUDIT_CALENDAR_ID = process.env.GHL_AUDIT_CALENDAR_ID || "tA6NtDSKU60mNlSNXLS9";
const SLOT_MINUTES = 60; // the one-hour arrival window (Bri 2026-11-10); the calendar holds 45 min after it for the visit
const TZ = "America/Los_Angeles";

// Abuse watch on the one public write path into the CRM. Over FLAG_AFTER
// submits from an IP in 10 minutes the lead still saves but arrives tagged
// `needs-review`; over BLOCK_AFTER nothing is written at all.
// ponytail: per-instance memory, so a flood spread across serverless instances
// still leaks through. Enough to catch a script hammering the form — move the
// counter to Vercel KV if it ever needs to be airtight.
const recordSubmit = createWindow();

const ghlHeaders = {
  Authorization: `Bearer ${GHL_API_KEY}`,
  Version: GHL_VERSION,
  "Content-Type": "application/json",
};

export interface AssessmentFormData {
  propertyType: string; // "commercial" | "residential"
  services: string[];
  name: string;
  phone: string;
  email: string;
  address: string;
  message: string;
  appointmentDate?: string;
  appointmentTime?: string;
  appointmentISO?: string; // exact slot from GHL free-slots (has -07:00/-08:00 offset)
  source?: string; // which form sent it, so flyer QR leads are attributable in GHL
  referredBy?: string; // /book "Who sent you?" (12 Days giveaway referral)
  giveawayHandle?: string; // /book: the requester's own Instagram or Facebook name, to match their DM entries
  rangeShown?: { low: number; high: number; label: string }; // the /plan range they saw before booking
  hp?: string; // hidden field people never see; bots fill it
  t?: number; // when the form was opened (ms), to spot bots replaying an old request
  // /book (one-time cleaning): a free quote visit, or the cleaning itself with the price confirmed on arrival
  oneTime?: {
    // driveway-only: just the driveway, below the visit minimum; a "talk to us about options" lead
    wants: "visit" | "book-cleaning" | "driveway-only";
    sqft?: number; sqftSource?: "county" | "owner"; stories?: string;
    home?: "home" | "walk-around"; preferredDay?: string; planToo?: boolean;
    // what the page priced; recomputed here so the CRM never trusts the browser's number
    price?: { house: House; picked: ServiceKey[]; choices: Choices };
  };
}

/** Real availability for the audit calendar. Returns { "YYYY-MM-DD": ISO[] } in
 *  Pacific time — GHL stamps the offset, so the client can render + submit slots
 *  directly. Read-only; safe to call from the client via this server action. */
export async function getFreeSlots(
  startMs: number,
  endMs: number
): Promise<{ ok: boolean; days: Record<string, string[]> }> {
  if (!GHL_API_KEY) return { ok: false, days: {} };
  try {
    const url = `${GHL_API_BASE}/calendars/${AUDIT_CALENDAR_ID}/free-slots?startDate=${startMs}&endDate=${endMs}&timezone=${encodeURIComponent(TZ)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${GHL_API_KEY}`, Version: "2021-04-15" },
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("GHL free-slots failed:", res.status, await res.text());
      return { ok: false, days: {} };
    }
    const data = (await res.json()) as Record<string, unknown>;
    const days: Record<string, string[]> = {};
    for (const [key, val] of Object.entries(data)) {
      // date keys look like "2026-07-13"; each has { slots: string[] }
      if (/^\d{4}-\d{2}-\d{2}$/.test(key) && val && Array.isArray((val as { slots?: string[] }).slots)) {
        days[key] = (val as { slots: string[] }).slots;
      }
    }
    return { ok: true, days };
  } catch (e) {
    console.error("getFreeSlots error:", e);
    return { ok: false, days: {} };
  }
}

export async function submitAssessmentForm(
  data: AssessmentFormData
): Promise<{ success: boolean; error?: string }> {
  try {
    const ip =
      (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const { count, flagged, blocked } = recordSubmit(ip);
    if (blocked) {
      console.error(`[abuse] assessment submit BLOCKED — ${count} from ${ip} in 10 min`);
      return {
        success: false,
        error: "Too many requests from this connection. Please call us at (971) 626-4146.",
      };
    }
    if (flagged) {
      console.warn(`[abuse] assessment submit #${count} from ${ip} in 10 min — tagging needs-review`);
    }

    // A sure bot: answer as if it worked, write nothing.
    const caught = trap(data);
    if (caught) {
      console.warn(`[spam] dropped (${caught}) from ${ip}`);
      return { success: true };
    }
    const junk = junkReasons(data);
    const spam = junk.length >= JUNK_AT;
    if (spam) console.warn(`[spam] suspected (${junk.join(", ")}) from ${ip}`);
    const problems: string[] = [];

    if (!GHL_API_KEY) {
      console.error("Missing GHL_API_KEY");
      throw new Error("Missing GHL_API_KEY");
    }
    if (!GHL_LOCATION_ID) {
      console.error("Missing GHL_LOCATION_ID");
      throw new Error("Missing GHL_LOCATION_ID");
    }

    const source = data.source || "Website — Property Audit";
    const holiday = /holiday/i.test(source);
    const referredBy = (data.referredBy || "").trim().slice(0, 80);
    const giveawayHandle = (data.giveawayHandle || "").trim().slice(0, 80);
    const giveawaySrc = source.match(/12days[\w-]*/i)?.[0].toLowerCase() || "";
    // 12 Days of Rinse It Off: a quote request earns 5 entries once Bri or Alstun confirm it is real
    // (tag giveaway-quote-pending -> giveaway-quote-confirmed). ~/brain/systems/content-engine/giveaway_draw.py counts them.
    const giveaway = !!giveawaySrc || !!referredBy || !!giveawayHandle;
    const isCommercial = data.propertyType === "commercial";
    const nameParts = data.name.trim().split(" ");
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ") || "";

    const once = data.oneTime;
    const notesLines: string[] = [
      ...(spam ? [`LIKELY SPAM (${junk.join(", ")}). No pipeline card or appointment was made.`] : []),
      ...(once ? [once.wants === "visit"
        ? `ONE-TIME CLEANING: free quote visit booked (${once.home === "walk-around" ? "they won't be home, OK to walk around" : "they'll be home"}).`
        : once.wants === "driveway-only"
        ? `DRIVEWAY ONLY: they want just the driveway, under the $${VISIT_MIN} visit minimum. Call or text them about options: pair it with another service, or a neighbor booking too${once.preferredDay ? `. Day they'd like: ${once.preferredDay}` : ""}.`
        : `ONE-TIME CLEANING: wants the cleaning booked${once.preferredDay ? ` on ${once.preferredDay}` : ""}. Text them to confirm the arrival window. ${once.price ? "Price they saw is below; check the condition on arrival." : "No price shown; price it on arrival."}`] : []),
      `Property Type: ${data.propertyType}`,
      `Services Requested: ${data.services.join(", ") || "Not specified"}`,
    ];
    if (data.address) notesLines.push(`Property Address: ${data.address}`);
    if (data.appointmentDate && data.appointmentTime) {
      notesLines.push(`Requested Assessment: ${data.appointmentDate} at ${data.appointmentTime}`);
    }
    if (once?.sqft) notesLines.push(`House size: ${once.sqft.toLocaleString("en-US")} sq ft (${once.sqftSource === "county" ? "county records" : "they typed it"})`);
    if (once?.stories) notesLines.push(`Stories: ${once.stories}`);
    const priced = once?.price ? quote(once.price.house, once.price.picked, once.price.choices) : null;
    const total = priced?.total ?? 0;
    const $ = (n: number) => `$${n.toLocaleString("en-US")}`;
    if (priced?.lines.length) {
      notesLines.push(
        `PRICE SHOWN: ${priced.lines.map((l) => `${l.label} ${$(l.price)}`).join(", ")}` +
          (priced.sameVisitOff ? `, less ${$(priced.sameVisitOff)} for one visit` : "") +
          `. Total ${$(total)}` +
          (priced.minimumGap ? ` (${$(VISIT_MIN - priced.minimumGap)} raised to the ${$(VISIT_MIN)} visit minimum; drop it if the crew is nearby that day)` : "") +
          `. If the crew finds more than this, show photos and the new price and get their OK first.`,
      );
      const c = once!.price!.choices;
      const extras = [
        once!.price!.picked.includes("roof-moss") && `moss: ${c.moss}`,
        once!.price!.picked.includes("windows") && `${c.windows} windows`,
        once!.price!.picked.includes("driveway") && `driveway: ${c.driveway}`,
        once!.price!.house.footprintSf && `measured outline ${once!.price!.house.footprintSf} sq ft, ${once!.price!.house.perimeterFt} ft around`,
      ].filter(Boolean);
      if (extras.length) notesLines.push(`They picked: ${extras.join("; ")}`);
    }
    if (priced?.review.length) {
      const why = (once!.price!.choices.hard ?? []).filter((h) => h in HARD).map((h) => HARD[h].label.toLowerCase()).join("; ");
      notesLines.push(`PRICE FROM PHOTOS: ${priced.review.join(", ")} (${why}). Get a photo of each side, text them a fixed price within one business day, and add it only with their OK. The ${$(SAME_VISIT_OFF)} one-visit discount applies if they add it.`);
    }
    if (once?.planToo) notesLines.push("Also wants the yearly plan priced.");
    if (data.message) notesLines.push(`Notes: ${data.message}`);
    if (giveaway) {
      notesLines.push(
        `12 DAYS GIVEAWAY QUOTE (${giveawaySrc || "website"})` +
          (giveawayHandle ? `. Their Instagram/Facebook: ${giveawayHandle}` : ". No Instagram/Facebook name given") +
          (referredBy ? `. Sent by: ${referredBy} (5 entries to them too)` : "") +
          `. Counts for 5 entries only after you confirm it is a real request for an in-area property: change tag giveaway-quote-pending to giveaway-quote-confirmed (or giveaway-quote-rejected).`,
      );
    }
    // Saved so the walk-through's final price can be checked against what the page promised.
    const seen = cleanRange(data.rangeShown);
    if (seen) notesLines.unshift(`RANGE SHOWN ON /plan: $${seen.low} to $${seen.high} a month (${seen.label || "size and stories"}). Note where the final price lands.`);

    const customFields = [
      ...(data.message ? [{ id: CF_ACCESS_NOTES, value: data.message }] : []),
      ...(seen ? [{ id: CF_RANGE_LOW, value: seen.low }, { id: CF_RANGE_HIGH, value: seen.high }, { id: CF_RANGE_FOR, value: seen.label }] : []),
    ];
    const giveawayFields = [
      ...(referredBy ? [{ id: CF_GIVEAWAY_REFERRAL, value: referredBy }] : []),
      ...(giveawayHandle ? [{ id: CF_GIVEAWAY_HANDLE, value: giveawayHandle }] : []),
      ...(giveaway ? [{ id: CF_GIVEAWAY_SOURCE, value: giveawaySrc || "website" }] : []),
    ];
    customFields.push(...giveawayFields);

    const payload: Record<string, unknown> = {
      locationId: GHL_LOCATION_ID,
      firstName,
      lastName,
      name: data.name,
      email: data.email || undefined,
      phone: data.phone,
      address1: data.address || undefined,
      source,
      tags: [
        "property-audit",
        "website-assessment",
        isCommercial ? "lead-com" : "lead-res",
        ...(seen ? ["plan-range-shown"] : []),
        ...(once ? ["one-time-clean", once.wants === "visit" ? "quote-visit" : once.wants, ...(once.planToo ? ["plan-interest"] : [])] : []),
        ...(holiday ? ["holiday-lights"] : []),
        ...(giveaway && !spam ? ["giveaway-quote-pending"] : []),
        ...(referredBy && !spam ? ["giveaway-referral"] : []),
        ...(flagged ? ["needs-review"] : []),
        ...(spam ? ["spam-suspected"] : []),
      ],
      customFields,
    };

    // 1) Create the contact (hard requirement — a failure here fails the submit)
    const contactRes = await fetch(`${GHL_API_BASE}/contacts/`, {
      method: "POST",
      headers: ghlHeaders,
      body: JSON.stringify(payload),
    });

    let contactId: string | undefined;
    if (contactRes.ok) {
      contactId = (await contactRes.json())?.contact?.id;
    } else {
      // A returning customer (or anyone who texted us first) is already a contact, and the
      // location refuses duplicates (found 2026-11-10: their booking failed). Use the existing
      // contact and add this request's tags on top of theirs. Upsert would replace their tags.
      const errBody = await contactRes.text();
      const existing = (() => { try { return JSON.parse(errBody)?.meta?.contactId as string | undefined; } catch { return undefined; } })();
      if (contactRes.status === 400 && existing) {
        contactId = existing;
        await fetch(`${GHL_API_BASE}/contacts/${existing}/tags`, {
          method: "POST",
          headers: ghlHeaders,
          body: JSON.stringify({ tags: payload.tags }),
        }).catch((e) => console.error("GHL tag add for existing contact failed:", e));
        // the create call's custom fields never landed on the existing contact; write the giveaway ones
        if (giveawayFields.length) {
          await fetch(`${GHL_API_BASE}/contacts/${existing}`, {
            method: "PUT",
            headers: ghlHeaders,
            body: JSON.stringify({ customFields: giveawayFields }),
          }).catch((e) => console.error("GHL giveaway fields for existing contact failed:", e));
        }
      } else {
        console.error("GHL contact creation failed:", contactRes.status, errBody);
        if (!spam) await alertOwners("A website lead did NOT save to GHL", [...leadSummary(data, source), `GHL said: ${contactRes.status} ${errBody.slice(0, 300)}`, "They were shown an error asking them to call."]);
        return {
          success: false,
          error: "Failed to save your request. Please call us directly at (971) 626-4146.",
        };
      }
    }

    // 2) Create an opportunity so the lead enters the sales pipeline.
    //    Commercial -> Commercial pipeline "New Lead". Residential -> its own
    //    pipeline once it exists (env). Fail-soft: never blocks the lead.
    const pipelineId = isCommercial ? COMMERCIAL_PIPELINE_ID : RESIDENTIAL_PIPELINE_ID;
    const stageId = isCommercial ? COMMERCIAL_STAGE_ID : RESIDENTIAL_STAGE_ID;
    if (spam) {
      // no card for likely spam, so the pipeline only shows real people
    } else if (contactId && pipelineId && stageId) {
      try {
        const oppRes = await fetch(`${GHL_API_BASE}/opportunities/`, {
          method: "POST",
          headers: ghlHeaders,
          body: JSON.stringify({
            pipelineId,
            locationId: GHL_LOCATION_ID,
            pipelineStageId: stageId,
            contactId,
            name: `${data.name} — ${once ? (once.wants === "visit" ? "One-time cleaning, quote visit" : once.wants === "driveway-only" ? "Driveway only, talk about options" : "One-time cleaning, booked") : holiday ? "Holiday lights" : `${isCommercial ? "Commercial" : "Residential"} property audit`}`,
            status: "open",
            // a driveway-only "talk to us" lead is worth the driveway, not the visit minimum
            ...(total ? { monetaryValue: once?.wants === "driveway-only" && priced ? total - priced.minimumGap : total } : {}),
            source,
          }),
        });
        if (!oppRes.ok) {
          const body = await oppRes.text();
          console.error("GHL opportunity creation failed:", oppRes.status, body);
          // a returning contact already has a card: that one stays, not a problem
          if (!/duplicate|exist/i.test(body)) problems.push(`pipeline card failed (${oppRes.status})`);
        }
      } catch (e) {
        console.error("GHL opportunity error:", e);
        problems.push("pipeline card failed (network)");
      }
    } else if (contactId && !isCommercial) {
      console.warn("Residential opportunity skipped: GHL_RESIDENTIAL_PIPELINE_ID/STAGE_ID not set.");
      problems.push("no pipeline card (residential pipeline not set in Vercel)");
    }

    // 3) Attach a note with the full structured request (fail-soft).
    if (contactId && notesLines.length > 0) {
      try {
        const noteRes = await fetch(`${GHL_API_BASE}/contacts/${contactId}/notes`, {
          method: "POST",
          headers: ghlHeaders,
          // userId omitted on purpose: it must be a STAFF id, not the contact id.
          body: JSON.stringify({ body: notesLines.join("\n") }),
        });
        if (!noteRes.ok) {
          console.error("GHL note failed:", noteRes.status, await noteRes.text());
          problems.push(`note with the details failed (${noteRes.status})`);
        }
      } catch (e) {
        console.error("GHL note error:", e);
        problems.push("note with the details failed (network)");
      }
    }

    // 4) Book the real audit appointment on the property-assessment calendar.
    //    appointmentISO comes straight from GHL free-slots (already offset-stamped),
    //    so no timezone math. Fail-soft: a booking error never loses the lead —
    //    the requested time is in the note and the crew follows up.
    if (contactId && data.appointmentISO && !spam) {
      try {
        // Start AND end as Pacific wall time + offset. A UTC "Z" endTime made
        // GHL book 11:00 AM-7:45 PM (2026-11-06) — see lib/appointment-time.mjs.
        const win = appointmentWindow(data.appointmentISO, SLOT_MINUTES);
        if (!win) throw new Error(`Unreadable appointment time: ${data.appointmentISO}`);
        const apptRes = await fetch(`${GHL_API_BASE}/calendars/events/appointments`, {
          method: "POST",
          headers: { ...ghlHeaders, Version: "2021-04-15" },
          body: JSON.stringify({
            calendarId: AUDIT_CALENDAR_ID,
            locationId: GHL_LOCATION_ID,
            contactId,
            startTime: win.startTime,
            endTime: win.endTime,
            title: `${once ? "Quote visit" : "Property audit"} — ${data.name}`,
            appointmentStatus: "new", // a request: Bri or Alstun approves it (Bri, 2026-11-24)
          }),
        });
        if (!apptRes.ok) {
          console.error("GHL appointment creation failed:", apptRes.status, await apptRes.text());
          problems.push(`calendar appointment failed (${apptRes.status}); they asked for ${data.appointmentDate} ${data.appointmentTime ?? ""}`);
        }
      } catch (e) {
        console.error("GHL appointment error:", e);
        problems.push("calendar appointment failed (network)");
      }
    }

    if (problems.length && !spam) {
      await alertOwners("A website lead only partly saved in GHL", [...leadSummary(data, source), `Contact: ${contactId ?? "none"}`, ...problems.map((p) => `Missing: ${p}`)]);
    }
    return { success: true };
  } catch (err) {
    console.error("Assessment form submission error:", err);
    await alertOwners("A website lead hit an error and may not be in GHL", [...leadSummary(data, data.source || "Website — Property Audit"), `Error: ${String(err).slice(0, 300)}`]);
    return { success: false, error: "Something went wrong. Please call us at (971) 626-4146." };
  }
}

function leadSummary(d: AssessmentFormData, source: string): string[] {
  return [
    `${d.name} ${d.phone}${d.email ? ` ${d.email}` : ""}`,
    d.address && `Address: ${d.address}`,
    `Wants: ${d.services.join(", ") || "not given"}`,
    d.appointmentDate && `Asked for: ${d.appointmentDate} ${d.appointmentTime ?? ""}`,
    `From: ${source}`,
  ].filter(Boolean) as string[];
}
