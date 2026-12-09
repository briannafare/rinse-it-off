/**
 * Spam check for the public lead forms (/assessment, /book, /flyer).
 *
 * Found 2026-12-08: 18 bot leads, all the same shape: a one-word made-up name
 * ("lnrzmccptxnzimxkyldlqlb"), a Gmail address full of dots ("i.l.u.me.fel.0.2.6@gmail.com"),
 * and an "address" of random letters with no house number. They post straight to the
 * form's server action without loading the page, so a hidden field alone can't stop them.
 *
 * - trap(): a sure bot (hidden field filled, or sent faster than a person can type).
 *   The caller answers "success" and writes nothing.
 * - junkReasons(): pattern signals. Two or more = save the lead tagged `spam-suspected`
 *   with no pipeline card, so a real person who trips one is never thrown away.
 * Plain ESM so scripts/check-lead-guard.mjs tests the same code.
 */

export const MIN_FILL_MS = 3000;
export const STALE_MS = 24 * 60 * 60 * 1000;
export const JUNK_AT = 2;

/** @param {{ hp?: string, t?: number }} f @param {number} [now] */
export function trap(f, now = Date.now()) {
  if (f.hp && f.hp.trim()) return "hidden field filled";
  if (typeof f.t === "number" && now - f.t >= 0 && now - f.t < MIN_FILL_MS) return "sent too fast";
  return null;
}

/** @param {{ name?: string, email?: string, address?: string, t?: number }} f @param {number} [now] */
export function junkReasons(f, now = Date.now()) {
  const out = [];
  const name = (f.name || "").trim();
  if (/^[a-z]{12,}$/i.test(name)) out.push("one-word made-up name");
  const [local, domain] = (f.email || "").toLowerCase().split("@");
  if (domain === "gmail.com" && (local.match(/\./g) || []).length >= 4) out.push("Gmail address full of dots");
  const addr = (f.address || "").trim();
  if (addr && !/\d/.test(addr) && /^[a-z]{8,}$/i.test(addr)) out.push("address with no house number");
  if (typeof f.t !== "number" || now - f.t > STALE_MS || now - f.t < 0) out.push("no fresh page load");
  return out;
}
