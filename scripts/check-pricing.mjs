#!/usr/bin/env node
/** Runnable check for the /quote minimums (Bri 2026-12-08: $295 on the whole order,
 *  commercial single-service $750 unchanged). Run: node scripts/check-pricing.mjs */

import assert from "node:assert/strict";
import { applyTieredMinimums, DRIVEWAY_MINIMUM_NOTE, VISIT_MINIMUM } from "../src/lib/quote/minimums.mjs";

const svc = (tier, price) => ({
  category: "Surface Cleaning", description: `${tier} test item`, estimatedPrice: price, isAddon: false, addonFor: null, minimumTier: tier,
});
const total = (s) => s.reduce((t, x) => t + x.estimatedPrice, 0);

assert.equal(VISIT_MINIMUM, 295);

// Driveway alone $200 -> $295 + the pair-it-or-neighbor note.
{
  const { services, pricingNote, applied } = applyTieredMinimums([svc("driveway", 200)]);
  assert.equal(services[0].estimatedPrice, 295);
  assert.equal(pricingNote, DRIVEWAY_MINIMUM_NOTE);
  assert.equal(services.find((s) => s.category === "Pricing Note").estimatedPrice, 0);
  assert.deepEqual(applied, { tier: "visit", floor: 295, originalPrice: 200 });
}
// Commercial alone $400 -> $750, as before.
{
  const { services, pricingNote } = applyTieredMinimums([svc("commercial", 400)]);
  assert.equal(services[0].estimatedPrice, 750);
  assert.equal(pricingNote, null);
}
// General alone $200 -> $295 (was $350).
{
  const { services, pricingNote } = applyTieredMinimums([svc("general", 200)]);
  assert.equal(services[0].estimatedPrice, 295);
  assert.equal(pricingNote, null);
  assert.equal(services.length, 1);
}
// Two small services $100 + $120 -> a $75 visit-minimum line, prices untouched.
{
  const { services, applied } = applyTieredMinimums([svc("general", 100), svc("general", 120)]);
  assert.equal(services[0].estimatedPrice, 100);
  assert.equal(services[1].estimatedPrice, 120);
  assert.equal(total(services), 295);
  assert.equal(applied.originalPrice, 220);
}
// Two services $600 -> untouched.
{
  const { services, applied } = applyTieredMinimums([svc("driveway", 200), svc("general", 400)]);
  assert.equal(total(services), 600);
  assert.equal(applied, null);
}
// A $160 driveway + $100 walkway (both driveway tier) -> topped up, with the note.
{
  const { services, pricingNote } = applyTieredMinimums([svc("driveway", 160), svc("driveway", 100)]);
  assert.equal(total(services), 295);
  assert.equal(pricingNote, DRIVEWAY_MINIMUM_NOTE);
}
// Nothing billable -> a $295 visit minimum line.
{
  const { services } = applyTieredMinimums([]);
  assert.equal(total(services), 295);
}
// At or over $295 -> untouched.
{
  const { services, applied } = applyTieredMinimums([svc("driveway", 295)]);
  assert.equal(services[0].estimatedPrice, 295);
  assert.equal(applied, null);
}
console.log("All /quote minimum checks passed.");
