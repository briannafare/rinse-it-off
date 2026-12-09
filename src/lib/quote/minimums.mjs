/**
 * Minimums for /quote. Plain ESM (no TS) so the Next.js server route and
 * scripts/check-pricing.mjs import the SAME function. Do not fork this logic.
 *
 * Bri 2026-12-08: the visit minimum is $295 on the WHOLE order (it was $500 for a
 * driveway alone, $350 for any other single service, nothing for 2+ services).
 *  - 0 billable services            -> a $295 "Visit minimum" line.
 *  - one commercial service < $750  -> raised to $750 (unchanged; Bri kept commercial as is).
 *  - order total under $295         -> one service is raised to $295; two or more get a
 *                                      "Visit minimum" line making up the difference.
 *  - driveway-only under $295       -> also a $0 note: pair it with another service, or a
 *                                      neighbor on the same street books too.
 * Line prices are never scaled.
 */

export const VISIT_MINIMUM = 295;
export const MINIMUM_FLOORS = { driveway: VISIT_MINIMUM, commercial: 750, general: VISIT_MINIMUM };

export const DRIVEWAY_MINIMUM_NOTE =
  "Driveway on its own is under our $295 visit minimum. Offer to pair it with another service (house wash, gutters, windows), or price it at the driveway rate if a neighbor on the same street books the same day. We never turn anyone away.";

const line = (description, estimatedPrice, category = "Specialty") => ({
  category, description, estimatedPrice, isAddon: false, addonFor: null, minimumTier: "general",
});

/**
 * @param {Array<{category: string, description: string, estimatedPrice: number,
 *   isAddon: boolean, addonFor?: string|null, minimumTier?: "driveway"|"commercial"|"general"}>} rawServices
 * @returns {{ services: typeof rawServices, pricingNote: string|null,
 *   applied: { tier: string, floor: number, originalPrice: number } | null }}
 */
export function applyTieredMinimums(rawServices) {
  const billable = (rawServices || []).filter((s) => (s.estimatedPrice || 0) > 0);
  let pricingNote = null;
  let applied = null;
  const sum = billable.reduce((t, s) => t + s.estimatedPrice, 0);

  if (billable.length === 0) {
    billable.push(line("Visit minimum: setup, travel and site visit", VISIT_MINIMUM));
    applied = { tier: "visit", floor: VISIT_MINIMUM, originalPrice: 0 };
  } else if (billable.length === 1 && billable[0].minimumTier === "commercial") {
    const floor = MINIMUM_FLOORS.commercial;
    if (billable[0].estimatedPrice < floor) {
      applied = { tier: "commercial", floor, originalPrice: billable[0].estimatedPrice };
      billable[0] = { ...billable[0], estimatedPrice: floor };
    }
  } else if (sum < VISIT_MINIMUM) {
    applied = { tier: "visit", floor: VISIT_MINIMUM, originalPrice: sum };
    if (billable.length === 1) billable[0] = { ...billable[0], estimatedPrice: VISIT_MINIMUM };
    else billable.push(line("Visit minimum (orders under $295)", Math.round((VISIT_MINIMUM - sum) * 100) / 100));
    if (billable.every((s) => s.minimumTier === "driveway" || s.description.startsWith("Visit minimum"))) pricingNote = DRIVEWAY_MINIMUM_NOTE;
  }

  if (pricingNote) billable.push(line(pricingNote, 0, "Pricing Note"));
  return { services: billable, pricingNote, applied };
}
