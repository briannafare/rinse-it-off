/** Rinse It Off one-plan membership pricing.
 *
 *  Pure functions, no I/O. Imported by the client component (live price) and
 *  the server action (recomputed server-side so the CRM never trusts the
 *  browser's number). Same inputs always give the same output; see
 *  pricing.test.ts, which runs before every build.
 *
 *  Ground truth for the rates and scope anchors:
 *  ~/brain/notes/rinse-it-off-membership-pricing-engine.md
 */

export type Stories = 1 | 2 | 3 | 4; // 4 = "4 or more", always priced by hand
export type RoofType = "composition" | "shake-steep" | "metal-tile";
export type DrivewaySize = "small" | "typical" | "large";
// Site difficulty, three questions (Bri 2026-10-19: a 4-story house on a steep
// slope with a tiny driveway and one open side costs far more than a small
// suburban single-story).
export type Slope = "flat" | "some" | "steep";
export type Sides = "all" | "most" | "one-two"; // sides of the house we can walk and set a ladder on
export type Parking = "close" | "far"; // truck parks near the house, or a tight drive / street parking and a long hose run

/** Optional exact measurements. Any one given replaces the estimate for its
 *  line (quantity × rate, still subject to the per-job minimum). */
export interface ExactInputs {
  roofSf?: number;
  drivewaySf?: number;
  walkwaySf?: number;
  gutterLf?: number;
  largeWindows?: number; // large or picture windows, $36 a visit each
  frenchWindows?: number; // French or multi-pane, $23 a visit each
}
export const EXACT_KEYS: (keyof ExactInputs)[] = ["roofSf", "drivewaySf", "walkwaySf", "gutterLf", "largeWindows", "frenchWindows"];

export interface AddressParts { street: string; city: string; state: string; zip: string }

export interface HouseInputs {
  address: string; // "street, city, ST zip" for display and the CRM
  addressParts?: AddressParts;
  livingSqft: number;
  stories: Stories;
  windows: number;
  roof: RoofType;
  driveway: DrivewaySize;
  slope: Slope;
  sides: Sides;
  parking: Parking;
  exact?: ExactInputs;
}

// ── Per-unit rates. Two tables, blended by how hard the house is ────────────
//    RATE is the membership engine's table: right for an easy single-story.
//    FULL_RATE is Rinse's approved one-off table (src/app/quote/prompt.ts):
//    right for a hard house. Bri 2026-10-19: "one is too high for your basic
//    home, and one is way, way, way too low" for the hard ones. So an easy
//    house pays RATE, each difficulty point moves every line toward FULL_RATE
//    and adds SITE_STEP to the whole year.
export const RATE = {
  windowEach: 22, // kept for reference; the window VALUE uses WINDOW_TIERS below
  concreteSf: 0.36, // driveway + walkways, also the winter walkway pass
  sidingSf: 0.31,
  roofSf: 0.5,
  gutterLf: { 1: 1.25, 2: 1.75, 3: 2.25, 4: 2.25 } as Record<Stories, number>,
} as const;
export const FULL_RATE = {
  concreteSf: 0.48,
  sidingSf: 0.72, // already the house-wash rate, no SIDING_FACTOR
  sidingTallBump: 1.2, // 2 stories and up, +20%
  roofSf: 0.9,
  gutterLf: 2.7,
} as const;

// Difficulty points. 0 = a flat single-story we can walk around with the truck
// in the driveway. ponytail: points are a judgment call, tune them against
// real jobs Alstun has priced.
export const POINTS = {
  stories: { 1: 0, 2: 1, 3: 2.5, 4: 4 } as Record<Stories, number>,
  slope: { flat: 0, some: 1, steep: 2 } as Record<Slope, number>,
  sides: { all: 0, most: 0.5, "one-two": 2 } as Record<Sides, number>,
  parking: { close: 0, far: 1 } as Record<Parking, number>,
};
export const FULL_RATE_POINTS = 4; // at this many points every line is at FULL_RATE
// Rates alone don't move a small house, because its per-job minimums bind. So
// every point also adds time to the whole year, minimums included.
export const SITE_STEP = 0.06; // each point adds 6% to the whole year
export const HAND_PRICE_POINTS = 6; // at this many points, no instant number

export function difficultyPoints(h: Pick<HouseInputs, "stories" | "slope" | "sides" | "parking">): number {
  return POINTS.stories[h.stories] + POINTS.slope[h.slope] + POINTS.sides[h.sides] + POINTS.parking[h.parking];
}
/** 0 to 1: how far each rate sits from RATE toward FULL_RATE. */
export const blendFor = (points: number) => Math.min(1, points / FULL_RATE_POINTS);
const mix = (low: number, full: number, t: number) => low + (full - low) * t;

// ── Windows are FREE with the membership. Their value is what a standalone
//    visit costs: the real per-trip minimum, or the tiered per-window price if
//    that comes to more. Four visits a year. ──────────────────────────────────
export const WINDOW_VISITS_PER_YEAR = 4;
export const WINDOW_VISIT_MIN = 500; // value floor for a window visit; kept by Bri 2026-12-08 when the trip minimum became $295
// Screens are cleaned free too, while they are off. The customer removes and
// reinstalls them; Rinse never touches a screen on the frame. Engine rate:
export const SCREEN_RATE = 9; // per screen, per visit
export const LARGE_WINDOW_RATE = 36; // large or picture window, per visit
export const FRENCH_WINDOW_RATE = 23; // French or multi-pane window, per visit
// Tiered window pricing, per visit: the first 30 at $22, 31 to 50 at $14,
// 51 and up at $8. `upTo: null` means everything past the previous band.
export const WINDOW_TIERS: { upTo: number | null; rate: number }[] = [
  { upTo: 30, rate: 22 },
  { upTo: 50, rate: 14 },
  { upTo: null, rate: 8 },
];

/** What one standalone window visit costs for a given count. Large and
 *  French windows, when the customer counts them, come out of the tiered
 *  count and are priced at their own rates. */
export function windowVisitValue(windows: number, large = 0, french = 0): number {
  const special = Math.min(windows, Math.max(0, large) + Math.max(0, french));
  const largeN = Math.min(Math.max(0, large), special);
  const frenchN = special - largeN;
  const regular = windows - special;
  let placed = 0;
  let total = 0;
  for (const band of WINDOW_TIERS) {
    const capacity = band.upTo === null ? Infinity : band.upTo - placed;
    const count = Math.max(0, Math.min(regular - placed, capacity));
    total += count * band.rate;
    placed += count;
    if (placed >= regular) break;
  }
  total += largeN * LARGE_WINDOW_RATE + frenchN * FRENCH_WINDOW_RATE;
  return Math.max(WINDOW_VISIT_MIN, total);
}

// ── Scope from the house's shape, not a size bucket ─────────────────────────
//    footprint = living sq ft ÷ stories (floored at MIN_FOOTPRINT_SF: even a
//    narrow 3-story house has a garage, a porch, a roof over something).
//    Roof and gutters follow the footprint. Siding is the wall area: the
//    footprint's perimeter × wall height (stories × WALL_FT_PER_STORY) × a
//    net factor for windows, doors and trim. Driveway and winter walkway
//    follow living area between the engine anchors and never drop below the
//    engine's tier A scope. Fits against the engine (2-story house):
//      roof    320 + 0.88 × footprint      -> 1,200 / 1,728 / 2,300 sq ft at 2,000 / 3,200 / 4,500 sf
//      siding  4√footprint × 20 ft × 0.659 -> 1,667 / 2,109 / 2,500 sq ft (engine 1,500 / 2,000 / 2,700)
//      gutters 4√footprint × 1.06          ->   134 /   170 /   201 ft   (engine 120 / 160 / 220)
export const ROOF_BASE_SF = 320; // eaves and overhang that every roof has
export const ROOF_PITCH = 0.88; // roof sq ft per sq ft of footprint beyond that
export const WALL_FT_PER_STORY = 10; // a 30-ft-wall house is priced like 3 stories
export const SIDING_NET = 0.659; // wall area that is actually siding (least-squares fit to the engine)
export const GUTTER_K = 1.06; // gutter ft per ft of a square footprint's perimeter
export const MIN_FOOTPRINT_SF = 600;
export const SCOPE_FLOOR_SQFT = 1200; // nothing prices below a 1,200 sq ft house
export const SCOPE_CEIL_SQFT = 12000;

// Driveway and winter walkway anchors (engine tiers), interpolated on living area.
export interface FlatAnchor { livingSqft: number; drivewaySf: number; winterWalkwaySf: number }
export const FLAT_ANCHORS: FlatAnchor[] = [
  { livingSqft: 2000, drivewaySf: 1000, winterWalkwaySf: 300 },
  { livingSqft: 3200, drivewaySf: 1400, winterWalkwaySf: 400 },
  { livingSqft: 4500, drivewaySf: 1900, winterWalkwaySf: 500 },
];

export interface Scope {
  livingSqft: number;
  footprintSf: number;
  drivewaySf: number;
  sidingSf: number;
  roofSf: number;
  gutterLf: number;
  winterWalkwaySf: number;
}

function interpFlat(sqft: number, key: "drivewaySf" | "winterWalkwaySf"): number {
  const first = FLAT_ANCHORS[0];
  const last = FLAT_ANCHORS[FLAT_ANCHORS.length - 1];
  if (sqft <= first.livingSqft) return first[key]; // tier A is the smallest job we price
  if (sqft >= last.livingSqft) return (last[key] * sqft) / last.livingSqft;
  for (let i = 0; i < FLAT_ANCHORS.length - 1; i++) {
    const lo = FLAT_ANCHORS[i];
    const hi = FLAT_ANCHORS[i + 1];
    if (sqft >= lo.livingSqft && sqft <= hi.livingSqft) {
      const t = (sqft - lo.livingSqft) / (hi.livingSqft - lo.livingSqft);
      return lo[key] + (hi[key] - lo[key]) * t;
    }
  }
  return last[key];
}

/** Scope quantities for a living area and story count. Deterministic. */
export function scopeFor(livingSqftRaw: number, stories: Stories): Scope {
  const livingSqft = Math.min(SCOPE_CEIL_SQFT, Math.max(SCOPE_FLOOR_SQFT, livingSqftRaw || 0));
  const footprintSf = Math.max(MIN_FOOTPRINT_SF, livingSqft / stories);
  const perimeterFt = 4 * Math.sqrt(footprintSf);
  return {
    livingSqft,
    footprintSf,
    drivewaySf: interpFlat(livingSqft, "drivewaySf"),
    sidingSf: perimeterFt * stories * WALL_FT_PER_STORY * SIDING_NET,
    roofSf: ROOF_BASE_SF + ROOF_PITCH * footprintSf,
    gutterLf: perimeterFt * GUTTER_K,
    winterWalkwaySf: interpFlat(livingSqft, "winterWalkwaySf"),
  };
}

// ── Complexity modifiers. These are the ONLY adjustments to the engine. ─────
export const MODIFIER = {
  roofShakeOrSteep: 1.25, // roof line only
  drivewaySmall: 0.8, // driveway line only
  drivewayLarge: 1.25, // driveway line only
} as const;

// ── Per-job minimums: what the crew would actually come out for. Each
//    seasonal line = max(quantity × rate × modifiers, minimum). ─────────────
//    These are job prices Bri calibrated, not the trip minimum (that is $295 on the
//    whole order since 2026-12-08; she kept these floors as they are). Taller houses go up.
export const SIDING_FACTOR = 0.8; // house wash priced 20% under the engine's siding rate
export const SIDING_MIN: Record<Stories, number> = { 1: 480, 2: 680, 3: 960, 4: 1300 };
export const ROOF_MIN: Record<Stories, number> = { 1: 500, 2: 700, 3: 950, 4: 1250 };
export const GUTTER_VISIT_MIN: Record<Stories, number> = { 1: 500, 2: 650, 3: 850, 4: 1100 };
export const DRIVEWAY_MIN: Record<DrivewaySize, number> = { small: 500, typical: 600, large: 750 };
export const WINTER_MIN: Record<Stories, number> = { 1: 300, 2: 350, 3: 400, 4: 450 };

// Height, charged where it happens: a per-visit access charge on every
// visit of the year (4 seasonal + 4 window).
export const VISITS_PER_YEAR = 8;
export const ACCESS_PER_VISIT: Record<Stories, number> = { 1: 0, 2: 25, 3: 75, 4: 125 };

// Windows are free only up to the count the engine scoped for the house's
// size (tier A 12, B 20, C 30). Each window past that is $22 a visit, every
// window visit, the engine's own guardrail. Bri 2026-10-19: window count has
// to move the price.
export const INCLUDED_WINDOWS: { upToSqft: number; windows: number }[] = [
  { upToSqft: 2000, windows: 12 },
  { upToSqft: 3200, windows: 20 },
  { upToSqft: Infinity, windows: 30 },
];
export const EXTRA_WINDOW_RATE = 22;
export const includedWindows = (livingSqft: number) => INCLUDED_WINDOWS.find((t) => livingSqft <= t.upToSqft)!.windows;

// ── Hand pricing. Bri 2026-10-19: the calculator quoted a 4-story, 25-window,
//    hard-access house at about $300 a month, which Rinse It Off can't deliver.
//    Houses past any of these limits get no instant number: the page takes
//    their details and the team prices them by hand. ────────────────────────
export const HAND_PRICE_LIMITS = { stories: 4, windows: 30, livingSqft: 4500 } as const;
export function handPriceReasons(h: HouseInputs): string[] {
  const r: string[] = [];
  if (h.stories >= HAND_PRICE_LIMITS.stories) r.push("4 or more stories");
  else if (difficultyPoints(h) >= HAND_PRICE_POINTS) r.push("a steep, hard-to-reach site");
  if ((h.windows || 0) > HAND_PRICE_LIMITS.windows) r.push(`more than ${HAND_PRICE_LIMITS.windows} windows`);
  if (h.livingSqft > HAND_PRICE_LIMITS.livingSqft) r.push(`more than ${HAND_PRICE_LIMITS.livingSqft.toLocaleString()} sq ft`);
  return r;
}

/** Hand-priced houses still see a range (Bri 2026-10-19: no information after a
 *  whole form "is really unsatisfying"). Low end is the calculator's number,
 *  high end HAND_RANGE_SPREAD above it, both on $25 steps. A person confirms. */
export const HAND_RANGE_SPREAD = 1.3;
export function handRange(p: PriceResult): { low: number; high: number } {
  return { low: Math.floor(p.memberMonthly / 25) * 25, high: Math.ceil((p.memberMonthly * HAND_RANGE_SPREAD) / 25) * 25 };
}

/** A range from size and stories alone, shown before we ask for the address or
 *  window count (2026-10-22: 26 ad clicks in 97035 gave 15 page views and 0
 *  price requests, and the first number came after 11 questions). Low end is
 *  an easy site (the exact instant price, so never under the $189 floor), high
 *  end a harder one that still gets an instant price, up to $5. Both assume
 *  the included window count. */
export function sizeRange(livingSqft: number, stories: Stories): { low: number; high: number } {
  const base = { address: "", livingSqft, stories, windows: includedWindows(Math.max(SCOPE_FLOOR_SQFT, livingSqft)) };
  const easy = priceHouse({ ...base, roof: "composition", driveway: "typical", slope: "flat", sides: "all", parking: "close" });
  const hard = priceHouse({ ...base, roof: "shake-steep", driveway: "large", slope: "some", sides: "most", parking: "far" });
  return { low: easy.memberMonthly, high: Math.ceil(hard.memberMonthly / 5) * 5 };
}

// ── Membership discounts and floor ──────────────────────────────────────────
export const MEMBER_MONTHLY_DISCOUNT = 0.2; // 12 months, billed monthly
export const MEMBER_PREPAID_DISCOUNT = 0.28; // 12 months, paid up front: a full 10% under the monthly year (0.72 / 0.80)
export const PREPAID_UNDER_MONTHLY = 0.1; // what the customer sees: prepay and save 10%
// Multi-year is a PRICE LOCK, not a discount: 2 or 3 years at the same monthly
// rate. The one exception is prepaying the whole term up front.
export type TermYears = 1 | 2 | 3;
export const TERM_OPTIONS: TermYears[] = [1, 2, 3];
export const MULTI_YEAR_PREPAID_DISCOUNT = 0.3; // whole term paid up front, 2 or 3 years (beats the 1-year prepay)
/** Total for prepaying the full term. One year uses the normal prepaid rate. */
export function prepaidTermTotal(coreAnnual: number, years: TermYears): number {
  const discount = years > 1 ? MULTI_YEAR_PREPAID_DISCOUNT : MEMBER_PREPAID_DISCOUNT;
  return Math.ceil(coreAnnual * years * (1 - discount));
}
export const MONTHLY_FLOOR = 189; // postcard's "from $189": a flat, easy single-story up to FLOOR_SQFT
// Bri 2026-10-19: $189 is for 1,500 sq ft or less, and the middle sizes were
// priced too low. Each size and story has its own floor; difficulty multiplies
// on top of it, so a sloped mid-size house moves up with it.
export const FLOOR_SQFT = 1500;
export const FLOOR_PER_100_SQFT = 8; // monthly floor rises $8 for every 100 sq ft past FLOOR_SQFT
export const FLOOR_PER_STORY = 30; // and $30 for each story past the first
export const monthlyFloor = (livingSqft: number, stories: Stories) =>
  MONTHLY_FLOOR + (FLOOR_PER_100_SQFT * Math.max(0, livingSqft - FLOOR_SQFT)) / 100 + FLOOR_PER_STORY * (stories - 1);
export const ADDON_MEMBER_DISCOUNT = 0.1; // add-on menu = list × 0.90 for members
export const DEPOSIT_USD = 99; // route-slot deposit, applied to the first month. Bri can change this.
export const MEMBERSHIPS_PER_YEAR = 150; // new memberships taken per year in the Portland metro (same SLOTS as the postcard). Bri sets the real number.

export interface PriceLine {
  key: string;
  label: string;
  detail: string; // how the number was reached, plain words, no unit rates
  amount: number; // dollars per year, unrounded
}

export interface PriceResult {
  scope: Scope;
  lines: PriceLine[]; // the priced seasonal lines, plus the per-visit access line
  subtotal: number; // seasonal total after the size floor, before the site-difficulty multiplier
  points: number; // difficulty points
  blend: number; // 0 = engine rates, 1 = full one-off rates
  accessMultiplier: number; // on the line sum: (1 + SITE_STEP × points) × the size-floor lift
  coreAnnual: number; // seasonal work booked one at a time, per year, after access
  windowsPerVisitValue: number; // what one standalone window visit would cost
  windowsAnnualValue: number; // × WINDOW_VISITS_PER_YEAR, free with the membership
  screensAnnualValue: number; // SCREEN_RATE × windows × visits, free while they are off
  valueReceived: number; // coreAnnual + windowsAnnualValue + screensAnnualValue
  memberMonthly: number; // whole dollars, rounded up, floored at MONTHLY_FLOOR
  memberAnnual: number; // memberMonthly × 12 (what the CRM opportunity is worth)
  prepaidAnnual: number; // whole dollars, rounded up
  prepaidMonthlyEquivalent: number; // whole dollars, rounded up
  savedVsAlaCarte: number; // valueReceived minus the membership year
  prepaySavesMore: number; // membership year minus the prepaid year
}

const about = (n: number, step: number) => Math.round(n / step) * step;
const storyWord = (s: Stories) => (s === 4 ? "4+ stories" : s === 3 ? "3 stories" : s === 2 ? "2 stories" : "1 story");

export function priceHouse(h: HouseInputs): PriceResult {
  const scope = scopeFor(h.livingSqft, h.stories);
  const lines: PriceLine[] = [];
  const points = difficultyPoints(h);
  const t = blendFor(points);
  const concreteRate = mix(RATE.concreteSf, FULL_RATE.concreteSf, t);

  // Driveway and walkways (summer), scaled by the size the customer picked.
  const ex = h.exact || {};
  const drivewayMult = h.driveway === "small" ? MODIFIER.drivewaySmall : h.driveway === "large" ? MODIFIER.drivewayLarge : 1;
  const exactConcrete = (ex.drivewaySf || 0) + (ex.walkwaySf || 0);
  lines.push({
    key: "driveway",
    label: "Driveway and walkways, summer",
    detail: exactConcrete > 0
      ? `Your measurement: ${exactConcrete.toLocaleString()} sq ft`
      : `${h.driveway === "small" ? "Small" : h.driveway === "large" ? "Large or long" : "Typical"}, about ${about(scope.drivewaySf * drivewayMult, 50).toLocaleString()} sq ft`,
    amount: Math.max(exactConcrete > 0 ? exactConcrete * concreteRate : scope.drivewaySf * concreteRate * drivewayMult, DRIVEWAY_MIN[h.driveway]),
  });

  // Siding soft wash (spring): wall area from the perimeter and the wall height.
  lines.push({
    key: "siding",
    label: "Siding soft wash, spring",
    detail: `${storyWord(h.stories)}, about ${about(scope.sidingSf, 50).toLocaleString()} sq ft of siding`,
    amount: Math.max(scope.sidingSf * mix(RATE.sidingSf * SIDING_FACTOR, FULL_RATE.sidingSf * (h.stories >= 2 ? FULL_RATE.sidingTallBump : 1), t), SIDING_MIN[h.stories]),
  });

  // Roof soft wash (spring), more for wood shake or a steep pitch.
  const roofMult = h.roof === "shake-steep" ? MODIFIER.roofShakeOrSteep : 1;
  const roofSf = ex.roofSf || scope.roofSf;
  lines.push({
    key: "roof",
    label: "Roof soft wash, spring",
    detail: ex.roofSf
      ? `Your measurement: ${ex.roofSf.toLocaleString()} sq ft`
      : `${h.roof === "shake-steep" ? "Wood shake or steep pitch" : h.roof === "metal-tile" ? "Metal or tile" : "Composition shingle"}, about ${about(scope.roofSf, 50).toLocaleString()} sq ft of roof`,
    amount: Math.max(roofSf * mix(RATE.roofSf, FULL_RATE.roofSf, t) * roofMult, ROOF_MIN[h.stories]),
  });

  // Gutters (fall). Rate steps up with stories; a steep roof uses the top rate.
  const gutterStories: Stories = h.roof === "shake-steep" ? 3 : h.stories;
  const gutterLf = ex.gutterLf || scope.gutterLf;
  const gutterByFeet = gutterLf * mix(RATE.gutterLf[gutterStories], FULL_RATE.gutterLf, t);
  const gutterFloor = GUTTER_VISIT_MIN[h.stories];
  lines.push({
    key: "gutters",
    label: "Gutters and downspouts, fall",
    detail: `${ex.gutterLf ? `Your measurement: ${ex.gutterLf.toLocaleString()} ft` : `${storyWord(h.stories)}, about ${about(scope.gutterLf, 5)} ft`}${gutterByFeet < gutterFloor ? `, ${h.stories}-story minimum` : ""}`,
    amount: Math.max(gutterByFeet, gutterFloor),
  });

  // Winter walkway and entry pass.
  lines.push({
    key: "winter",
    label: "Walkways, steps and entry, winter",
    detail: `Front walk, steps and entry, about ${about(scope.winterWalkwaySf, 10)} sq ft`,
    amount: Math.max(scope.winterWalkwaySf * concreteRate, WINTER_MIN[h.stories]),
  });

  // Tall-house access, charged on every visit of the year.
  const visitFee = ACCESS_PER_VISIT[h.stories];
  if (visitFee > 0) {
    lines.push({
      key: "story-access",
      label: `${h.stories}-story access, ${VISITS_PER_YEAR} visits`,
      detail: `Ladder and lift time on every visit, $${visitFee} a visit`,
      amount: visitFee * VISITS_PER_YEAR,
    });
  }

  // Windows past the included count, charged on every window visit.
  const windows = Math.max(0, Math.floor(h.windows || 0));
  const included = includedWindows(scope.livingSqft);
  const extraWindows = Math.max(0, windows - included);
  if (extraWindows > 0) {
    lines.push({
      key: "extra-windows",
      label: `${extraWindows} windows past the ${included} included, ${WINDOW_VISITS_PER_YEAR} visits`,
      detail: `$${EXTRA_WINDOW_RATE} a window, every window visit`,
      amount: extraWindows * EXTRA_WINDOW_RATE * WINDOW_VISITS_PER_YEAR,
    });
  }

  const lineSum = lines.reduce((s, l) => s + l.amount, 0);
  // The size floor, as a seasonal year: what the floor's monthly price comes to before the member discount.
  const floorYear = (monthlyFloor(h.livingSqft || 0, h.stories) * 12) / (1 - MEMBER_MONTHLY_DISCOUNT);
  const sizeLift = Math.max(1, floorYear / lineSum);
  const subtotal = lineSum * sizeLift;
  // ponytail: the lift rides on accessMultiplier so every consumer that scales lines by it (the value stack) stays in sync.
  const accessMultiplier = (1 + SITE_STEP * points) * sizeLift;
  const coreAnnual = lineSum * accessMultiplier;

  // Windows: the included ones are free, valued at what a standalone visit costs.
  const freeWindows = windows - extraWindows;
  const windowsPerVisitValue = windowVisitValue(freeWindows, Math.min(ex.largeWindows || 0, freeWindows), Math.min(ex.frenchWindows || 0, freeWindows));
  const windowsAnnualValue = windowsPerVisitValue * WINDOW_VISITS_PER_YEAR;
  const screensAnnualValue = SCREEN_RATE * freeWindows * WINDOW_VISITS_PER_YEAR;
  const valueReceived = coreAnnual + windowsAnnualValue + screensAnnualValue;

  const memberMonthly = Math.max(MONTHLY_FLOOR, Math.ceil((coreAnnual * (1 - MEMBER_MONTHLY_DISCOUNT)) / 12));
  const memberAnnual = memberMonthly * 12;
  const prepaidAnnual = Math.ceil(coreAnnual * (1 - MEMBER_PREPAID_DISCOUNT));
  const prepaidMonthlyEquivalent = Math.ceil(prepaidAnnual / 12);

  return {
    scope,
    lines,
    subtotal,
    points,
    blend: t,
    accessMultiplier,
    coreAnnual,
    windowsPerVisitValue,
    windowsAnnualValue,
    screensAnnualValue,
    valueReceived,
    memberMonthly,
    memberAnnual,
    prepaidAnnual,
    prepaidMonthlyEquivalent,
    savedVsAlaCarte: Math.max(0, Math.round(valueReceived - memberAnnual)),
    prepaySavesMore: Math.max(0, memberAnnual - prepaidAnnual),
  };
}

// ── Add-on menu. Member price = list × 0.90. Rates are Rinse's approved
//    residential table (src/app/quote/prompt.ts). The customer never sees a
//    price on the add-on step; what they tick and the quantity they give go
//    to the crew in the opportunity note with the member total. ────────────
export type AddOnGroup = "Around the house" | "Concrete and stone" | "Glass and roofline";
export type AskKind = "sqft" | "lf" | "count" | "spots" | "surfaces-sqft";
export interface AddOn {
  key: string;
  group: AddOnGroup;
  label: string;
  /** List price and its unit, when a rate exists. */
  list?: { amount: number; unit: string };
  /** The one small question shown under the row once it is ticked. */
  ask?: { kind: AskKind; label: string };
  /** Shown under the row once it is ticked, when there is nothing to ask. */
  note?: string;
  /** Priced as a share of a seasonal line instead of a rate. */
  pctOf?: { line: "gutters" | "driveway"; pct: number; asMinimum?: boolean };
}
export const GUTTER_WHITENING_PCT = 0.5; // of the fall gutters line
export const GREASE_PCT = 0.25; // of the driveway line, as the per-job minimum for spot removal
export const ADD_ONS: AddOn[] = [
  { key: "deck", group: "Around the house", label: "Deck or patio soft wash", list: { amount: 0.6, unit: "sq ft" }, ask: { kind: "sqft", label: "About how many sq ft?" } },
  { key: "fence", group: "Around the house", label: "Fence cleaning", list: { amount: 3.6, unit: "linear ft" }, ask: { kind: "lf", label: "About how many feet of fence?" } },
  { key: "gutter-whitening", group: "Around the house", label: "Gutter whitening", pctOf: { line: "gutters", pct: GUTTER_WHITENING_PCT }, note: "The black streaks on the outside of the gutters" },
  { key: "moss", group: "Around the house", label: "Moss treatment, walkways and walls", ask: { kind: "surfaces-sqft", label: "About how many sq ft?" } },
  { key: "lights", group: "Around the house", label: "Custom holiday lights", note: "Pricing provided after a site visit" },
  { key: "grease", group: "Concrete and stone", label: "Grease and oil stain removal", list: { amount: 150, unit: "spot" }, pctOf: { line: "driveway", pct: GREASE_PCT, asMinimum: true }, ask: { kind: "spots", label: "How many spots?" } },
  { key: "garage", group: "Concrete and stone", label: "Garage floor degrease", list: { amount: 0.45, unit: "sq ft" }, ask: { kind: "sqft", label: "About how many sq ft?" } },
  { key: "retaining", group: "Concrete and stone", label: "Retaining walls", list: { amount: 0.48, unit: "sq ft" }, ask: { kind: "sqft", label: "About how many sq ft?" } },
  { key: "masonry", group: "Concrete and stone", label: "Brick, block or stone walls", list: { amount: 0.54, unit: "sq ft" }, ask: { kind: "sqft", label: "About how many sq ft?" } },
  { key: "graffiti", group: "Concrete and stone", label: "Graffiti removal", list: { amount: 3.6, unit: "sq ft" }, ask: { kind: "sqft", label: "About how many sq ft?" } },
  { key: "skylights", group: "Glass and roofline", label: "Skylights, exterior", list: { amount: 15, unit: "each" }, ask: { kind: "count", label: "How many?" } },
  { key: "storm", group: "Glass and roofline", label: "Storm door and window glass", list: { amount: 8, unit: "door" }, ask: { kind: "count", label: "How many?" } },
  { key: "wells", group: "Glass and roofline", label: "Basement window wells", list: { amount: 8, unit: "well" }, ask: { kind: "count", label: "How many?" } },
  { key: "solar", group: "Glass and roofline", label: "Solar panel wash", list: { amount: 12, unit: "panel" }, ask: { kind: "count", label: "How many panels?" } },
];
export const ADD_ON_GROUPS: AddOnGroup[] = ["Around the house", "Concrete and stone", "Glass and roofline"];

/** What the customer told us about a ticked add-on. */
export interface AddOnAnswer {
  qty?: number;
  notSure?: boolean;
  surfaces?: string[]; // moss: "walkways", "walls"
}

export function memberAddOnPrice(list: number): number {
  return Math.round(list * (1 - ADDON_MEMBER_DISCOUNT) * 100) / 100;
}

/** Two suggestions from the house and the calendar: deck or patio in spring
 *  and summer, skylights for 2+ stories, a grease spot for a large
 *  driveway, solar the rest of the year. */
export function suggestedAddOns(h: HouseInputs, month = new Date().getMonth()): string[] {
  const picks: string[] = [];
  if (month >= 2 && month <= 7) picks.push("deck");
  if (h.stories >= 2) picks.push("skylights");
  if (h.driveway === "large") picks.push("grease");
  if (!picks.includes("deck") && picks.length < 2) picks.push("solar");
  if (picks.length < 2) picks.push("garage");
  return picks.slice(0, 2);
}

/** The crew's line for the note: quantity given, member total where it can
 *  be computed, "Priced at site visit" where it cannot. Never shown to the
 *  customer. */
export function addOnEstimate(a: AddOn, answer: AddOnAnswer | undefined, price: PriceResult): string {
  const lineAmt = (k: string) => price.lines.find((l) => l.key === k)?.amount ?? 0;
  const given = answer?.qty && answer.qty > 0 && !answer.notSure ? answer.qty : undefined;
  const surfaces = answer?.surfaces?.length ? `, ${answer.surfaces.join(" and ")}` : "";
  const money = (n: number) => `$${(Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (a.pctOf && !a.list) {
    const total = lineAmt(a.pctOf.line) * a.pctOf.pct * (1 - ADDON_MEMBER_DISCOUNT);
    return `${a.label}: ${money(total)} member (${Math.round(a.pctOf.pct * 100)}% of the ${a.pctOf.line} line)`;
  }
  if (a.list) {
    const unit = a.list.unit;
    if (given !== undefined) {
      let total = memberAddOnPrice(a.list.amount) * given;
      let floorNote = "";
      if (a.pctOf?.asMinimum) {
        const floor = lineAmt(a.pctOf.line) * a.pctOf.pct * (1 - ADDON_MEMBER_DISCOUNT);
        if (floor > total) { total = floor; floorNote = ` (job minimum, ${Math.round(a.pctOf.pct * 100)}% of the driveway line)`; }
      }
      return `${a.label}: ${given} ${unit}${given === 1 ? "" : unit === "each" ? "" : "s"} × ${money(memberAddOnPrice(a.list.amount))} member = ${money(total)}${floorNote}`;
    }
    return `${a.label}: quantity not given, priced at site visit (${money(memberAddOnPrice(a.list.amount))} member per ${unit})`;
  }
  if (a.key === "moss") return `${a.label}${surfaces}: ${given !== undefined ? `about ${given} sq ft, ` : ""}priced at site visit on top of the surface rate`;
  return `${a.label}: priced at site visit`;
}

// ── Membership upgrade: a second gutter cleaning (Oregon recommends two a
//    year) on the date the customer picks; we suggest January or February.
//    Same 20% member discount. ─────────────────────────────────────────
export interface Effective {
  monthly: number; // per month, billed monthly
  annual: number; // monthly × 12
  prepaid: number; // paid up front
  prepaidMonthly: number; // prepaid ÷ 12, rounded up
  prepaySaves: number; // annual − prepaid
  upgradeMonthly: number; // what the spring gutters add per month
  upgradeValue: number; // the gutters line, à la carte
}
export function effectivePrice(p: PriceResult, springGutters: boolean): Effective {
  const gutters = p.lines.find((l) => l.key === "gutters")?.amount ?? 0;
  const upgradeMonthly = Math.ceil((gutters * (1 - MEMBER_MONTHLY_DISCOUNT)) / 12);
  const addMonthly = springGutters ? upgradeMonthly : 0;
  const monthly = p.memberMonthly + addMonthly;
  const annual = monthly * 12;
  const prepaid = p.prepaidAnnual + (springGutters ? Math.ceil(upgradeMonthly * 12 * (1 - PREPAID_UNDER_MONTHLY)) : 0);
  return { monthly, annual, prepaid, prepaidMonthly: Math.ceil(prepaid / 12), prepaySaves: annual - prepaid, upgradeMonthly, upgradeValue: gutters };
}

/** The $99 comes off the membership total. */
export function depositSchedule(e: Effective, billing: "monthly" | "annual"): string {
  if (billing === "annual") return `$${DEPOSIT_USD} today, then $${(e.prepaid - DEPOSIT_USD).toLocaleString()} at signing`;
  return `$${DEPOSIT_USD} today, then $${Math.ceil((e.annual - DEPOSIT_USD) / 12).toLocaleString()} a month for 12 months`;
}

/** The range the visitor saw, clamped (it comes from the browser and only describes their own record). */
export function cleanRange(r: { low?: unknown; high?: unknown; label?: unknown } | undefined | null): { low: number; high: number; label: string } | null {
  if (!r) return null;
  const n = (v: unknown) => Math.min(5000, Math.max(0, Math.round(Number(v) || 0)));
  const low = n(r.low), high = n(r.high);
  if (!low || high < low) return null;
  return { low, high, label: String(r.label || "").replace(/[^\w ,.+-]/g, "").slice(0, 80) };
}

/** Where a final monthly price landed against the range shown. */
export const rangePosition = (r: { low: number; high: number }, monthly: number) => (monthly < r.low ? "below" : monthly > r.high ? "above" : "inside");
