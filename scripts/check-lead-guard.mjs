// node scripts/check-lead-guard.mjs — the spam check catches the Dec 2026 bots and lets real people through.
import assert from "node:assert/strict";
import { JUNK_AT, junkReasons, trap } from "../src/lib/lead-guard.mjs";

const now = 1_800_000_000_000;
const fresh = now - 60_000;

// The real bot leads from GHL (2026-11 / 12), replayed with a stale or missing page-load time.
const bots = [
  { name: "lnrzmccptxnzimxkyldlqlb", email: "i.l.u.me.fel.0.2.6@gmail.com", address: "cSxYHRzHzTAMGjRHDwqLO" },
  { name: "eshmbnzehmrgdzbspcp", email: "l.ak.i.zu.vo.w.o.95@gmail.com", address: "orvJNRDXXUuASlGXoSMuHhS" },
  { name: "kfzryiggcrjjcoxfk", email: "dap.om.u.s.a.m45.2@gmail.com", address: "wQSfncjQWuMAJgTXmljGtYgK" },
];
for (const b of bots) assert.ok(junkReasons(b, now).length >= JUNK_AT, b.name);
// Even with a fresh page load, the pattern alone flags them.
for (const b of bots) assert.ok(junkReasons({ ...b, t: fresh }, now).length >= JUNK_AT, `${b.name} fresh`);

// Real leads that came in the same weeks must pass.
const people = [
  { name: "Terri Hale", email: "terri.h@comcast.net", address: "12245 Sw 127th ave, Tigard 97223" },
  { name: "dax strubb", email: "daxstrubb@gmail.com", address: "2469 NE 10th Avenue Hillsboro" },
  { name: "Mike", email: "mefrankel@gmail.com", address: "226 SW Florida St" },
  { name: "Jo", email: "j.o.smith@gmail.com", address: "" }, // two dots is normal
];
for (const p of people) assert.ok(junkReasons({ ...p, t: fresh }, now).length < JUNK_AT, p.name);
// A real person on a page left open overnight trips only one signal.
for (const p of people) assert.ok(junkReasons(p, now).length < JUNK_AT, `${p.name} stale`);

assert.equal(trap({ hp: "http://x" }, now), "hidden field filled");
assert.equal(trap({ t: now - 800 }, now), "sent too fast");
assert.equal(trap({ t: fresh }, now), null);
assert.equal(trap({}, now), null);
console.log("lead guard: ok");
