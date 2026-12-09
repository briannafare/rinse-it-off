"use client";
import { useState, useEffect } from "react";
import { submitAssessmentForm, getFreeSlots, type AssessmentFormData } from "./actions";
import { arrivalWindow } from "@/lib/appointment-time.mjs";
import { useFormGuard } from "@/components/Honeypot";

// ─── Constants ────────────────────────────────────────────────────────────────
const COMMERCIAL_SERVICES = [
  "Building Exterior Wash",
  "Parking Lot & Concrete",
  "Storefront & Entry Cleaning",
  "Roof & Gutter Cleaning",
  "HOA / Multi-Unit Properties",
  "Recurring Maintenance Plan",
];
const RESIDENTIAL_SERVICES = [
  "House Washing",
  "Roof & Gutter Cleaning",
  "Driveway & Sidewalks",
  "Deck & Fence Restoration",
  "Window Washing",
  "Patio & Outdoor Living",
];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

function calDays(year: number, month: number): (number | null)[] {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  return cells;
}
function fmtDate(year: number, month: number, day: number): string {
  return new Date(year, month, day).toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  });
}
// "YYYY-MM-DD" key matching the GHL free-slots response keys.
function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
// A GHL slot ISO ("2026-07-13T08:00:00-07:00") → "8:00 AM" in Pacific time.
function slotLabel(iso: string): string {
  return arrivalWindow(iso);
}

// ─── Design tokens (inlined — independent of site globals) ───────────────────
const DS = `
  @import url("https://use.typekit.net/asf7gwn.css");

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --ink:          #0C1215;
    --ink-soft:     #0C1215;
    --blue:         #2E9BC6;
    --blue-wash:    #E6F5FC;
    --surface:      #FFFFFF;
    --surface-alt:  #FFFFFF;
    --text-primary: #0C1215;
    --text-secondary:#3B4247;
    --text-muted:   #7A8186;
    --border:       #E4DCCD;
    --border-light: #E4DCCD;
    --font-display: "neue-haas-grotesk-display", system-ui, -apple-system, sans-serif;
    --font-body:    "neue-haas-grotesk-text", system-ui, -apple-system, sans-serif;
    --r-sm: 8px; --r-md: 12px; --r-lg: 16px; --r-xl: 24px; --r-2xl: 32px;
    --shadow-soft: 0 2px 16px rgba(12,18,21,0.05);
    --shadow-card-hover: 0 4px 12px rgba(12,18,21,0.06), 0 22px 50px rgba(12,18,21,0.09);
    --ease-out-expo: cubic-bezier(0.22, 1, 0.36, 1);
    --aura-water:
      radial-gradient(120% 120% at 12% 10%, #E6F5FC 0%, transparent 55%),
      radial-gradient(120% 120% at 88% 22%, #E9F6FC 0%, transparent 55%),
      radial-gradient(140% 130% at 55% 100%, #E6F5FC 0%, transparent 60%);
  }

  html { -webkit-font-smoothing: antialiased; scroll-behavior: smooth; }
  body { font-family: var(--font-body); color: var(--text-primary); background: var(--surface); }
  ::selection { background: rgba(46,155,198,0.25); }

  a:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible {
    outline: 2px solid var(--blue) !important;
    outline-offset: 2px;
  }

  /* ── Liquid-glass CTA ─────────────────────────────────────────────────── */
  @keyframes bp-rim {
    0%   { background-position: 0% 50%, 0% 50%; }
    100% { background-position: 0% 50%, 200% 50%; }
  }
  @keyframes bp-sweep {
    0%      { transform: translateX(-240%) skewX(-15deg); }
    55%,100%{ transform: translateX(360%)  skewX(-15deg); }
  }
  /* print button (rebrand 2026-10-19): spruce teal, ink outline, hard offset shadow */
  .btn-glass {
    display: inline-flex; align-items: center; justify-content: center; gap: 10px;
    padding: 1rem 2rem; width: 100%; cursor: pointer; appearance: none; text-decoration: none;
    font-family: var(--font-label); font-size: 13px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; line-height: 1;
    color: #FBF8F2; background: #2E9BC6; border: 2px solid #0C1215; border-radius: 14px;
    box-shadow: 4px 4px 0 #0C1215; transition: transform .15s ease, box-shadow .15s ease;
  }
  .btn-glass:hover { transform: translate(-2px,-2px); box-shadow: 6px 6px 0 #0C1215; }
  .btn-glass:active { transform: translate(4px,4px); box-shadow: 0 0 0 #0C1215; }
  .btn-glass:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
  @media (prefers-reduced-motion: reduce) { .btn-glass, .btn-glass:hover { transform: none; transition: none; } }
`;

// ─── Main Component ───────────────────────────────────────────────────────────
export default function AssessmentPage() {
  const today = new Date();
  const [propertyType, setPropertyType] = useState<"commercial" | "residential" | "">("");
  const [services, setServices] = useState<string[]>([]);
  const [form, setForm] = useState({ name: "", phone: "", email: "", address: "", message: "" });
  const [cy, setCy] = useState(today.getFullYear());
  const [cm, setCm] = useState(today.getMonth());
  const [day, setDay] = useState<number | null>(null);
  const [time, setTime] = useState("");
  const [selectedISO, setSelectedISO] = useState("");
  const [slotMap, setSlotMap] = useState<Record<string, string[]>>({});
  const [slotsLoaded, setSlotsLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  // ?type=residential|commercial from the site's links; ?src= from the /plan price page (always a home).
  const [fromPlan, setFromPlan] = useState("");
  const { guard, trapField } = useFormGuard();
  const [rangeShown, setRangeShown] = useState<{ low: number; high: number; label: string } | undefined>();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get("type");
    const src = q.get("src");
    const [lo, hi] = (q.get("range") || "").split("-").map(Number);
    if (lo > 0 && hi >= lo) setRangeShown({ low: lo, high: hi, label: q.get("for") || "" });
    if (src !== null) { setPropertyType("residential"); setFromPlan(src.replace(/[^\w-]/g, "").slice(0, 40) || "direct"); }
    else if (t === "residential" || t === "commercial") setPropertyType(t);
  }, []);

  // Pull real availability for the audit calendar once. GHL's free-slots endpoint
  // rejects any range over 31 days (a 45-day ask returned 400 and greyed out every
  // date), so fetch two 31-day windows (~62 days) and merge them.
  useEffect(() => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    Promise.all([getFreeSlots(now, now + 31 * day), getFreeSlots(now + 31 * day, now + 62 * day)])
      .then(([a, b]) => setSlotMap({ ...a.days, ...b.days }))
      .catch(() => setSlotMap({}))
      .finally(() => setSlotsLoaded(true));
  }, []);

  const serviceList = propertyType === "commercial" ? COMMERCIAL_SERVICES : propertyType === "residential" ? RESIDENTIAL_SERVICES : [];
  const toggleService = (s: string) => setServices(p => p.includes(s) ? p.filter(x => x !== s) : [...p, s]);
  const days = calDays(cy, cm);
  const dayHasSlots = (d: number) => (slotMap[dateKey(cy, cm, d)]?.length ?? 0) > 0;
  const selectedSlots = day !== null ? slotMap[dateKey(cy, cm, day)] ?? [] : [];
  const clearPick = () => { setDay(null); setTime(""); setSelectedISO(""); };
  const prevDisabled = cy === today.getFullYear() && cm === today.getMonth();
  const prevMonth = () => { if (cm === 0) { setCy(cy - 1); setCm(11); } else setCm(cm - 1); clearPick(); };
  const nextMonth = () => { if (cm === 11) { setCy(cy + 1); setCm(0); } else setCm(cm + 1); clearPick(); };
  const apptLabel = day ? `${fmtDate(cy, cm, day)}${time ? `, arriving ${time}` : ""}` : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSending(true);
    const payload: AssessmentFormData = {
      propertyType,
      services: fromPlan === "holiday-lights" ? ["Holiday lights"] : fromPlan ? ["Yearly plan walk-through"] : services,
      name: form.name,
      phone: form.phone,
      email: form.email,
      address: form.address,
      message: form.message,
      appointmentDate: day ? fmtDate(cy, cm, day) : undefined,
      appointmentTime: time || undefined,
      appointmentISO: selectedISO || undefined,
      rangeShown,
      // holiday lights reach this form as ?src=holiday-lights; they get their own source (Bri 2026-12-08)
      source: fromPlan === "holiday-lights" ? "Website — Holiday lights" : fromPlan ? `Website — Plan walk-through (${fromPlan})` : undefined,
      ...guard,
    };
    const result = await submitAssessmentForm(payload);
    setSending(false);
    if (result.success) {
      setSent(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      setError(result.error || "Something went wrong. Please try again.");
    }
  };

  // ── Success state ──────────────────────────────────────────────────────────
  if (sent) {
    return (
      <>
        <style dangerouslySetInnerHTML={{ __html: DS }} />
        <div style={{ minHeight: "100vh", background: "var(--surface)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 20px", textAlign: "center" }}>
          <div style={{ width: 64, height: 64, background: "var(--blue)", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 28px", color: "var(--ink)" }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
          <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "clamp(1.75rem, 5vw, 2.5rem)", color: "var(--ink)", letterSpacing: "-0.02em", marginBottom: 16, lineHeight: 1.05 }}>
            We&apos;ll be in touch, {form.name.split(" ")[0] || "there"}.
          </h2>
          {apptLabel ? (
            <>
              <p style={{ fontFamily: "var(--font-body)", color: "var(--text-secondary)", fontSize: "1.0625rem", lineHeight: 1.6, maxWidth: 440, margin: "0 auto 24px" }}>
                Your free on-site walkthrough is scheduled for:
              </p>
              <div style={{ display: "inline-block", border: "2px solid var(--blue)", borderRadius: "var(--r-lg)", padding: "14px 28px", background: "var(--blue-wash)", marginBottom: 24 }}>
                <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1.0625rem", color: "var(--ink)" }}>{apptLabel}</div>
              </div>
              <p style={{ fontFamily: "var(--font-body)", color: "var(--text-muted)", fontSize: "0.9375rem", lineHeight: 1.6, maxWidth: 400, margin: "0 auto 36px" }}>
                We&apos;ll reach out by phone or text within a few hours.
              </p>
            </>
          ) : (
            <p style={{ fontFamily: "var(--font-body)", color: "var(--text-secondary)", fontSize: "1.0625rem", lineHeight: 1.6, maxWidth: 420, margin: "0 auto 36px" }}>
              We received your request and will reach out by phone or text within a few hours to schedule your free on-site walkthrough.
            </p>
          )}
          <div style={{ background: "var(--ink)", borderRadius: "var(--r-lg)", padding: "20px 32px", display: "inline-block" }}>
            <div style={{ fontFamily: "var(--font-body)", color: "rgba(255,255,255,0.55)", fontSize: "0.8125rem", letterSpacing: "0.04em", marginBottom: 6 }}>Questions? Call or text</div>
            <a href="tel:+19716264146" style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1.5rem", color: "var(--blue)", textDecoration: "none", letterSpacing: "-0.02em" }}>(971) 626-4146</a>
          </div>
        </div>
      </>
    );
  }

  // ── Form ───────────────────────────────────────────────────────────────────
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: DS }} />

      {/* Header */}
      <header style={{ background: "var(--ink)", padding: "18px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
        <a href="/" style={{ display: "inline-block" }}><img src="/logo-white.png" alt="Rinse It Off" style={{ height: 36, width: "auto" }} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} /></a>
        <a href="tel:+19716264146" style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: "0.9375rem", color: "var(--blue)", textDecoration: "none", letterSpacing: "-0.01em", whiteSpace: "nowrap" }}>
          (971) 626-4146
        </a>
      </header>

      {/* Hero strip */}
      <div style={{ background: "var(--aura-water)", backgroundColor: "var(--surface-alt, #FFFFFF)", padding: "40px 24px 36px" }}>
        <div style={{ maxWidth: 560, margin: "0 auto", textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-body)", fontSize: "0.8125rem", fontWeight: 500, color: "var(--text-muted)", marginBottom: 12 }}>Portland metro · Fully insured</div>
          <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "clamp(2rem, 6vw, 3rem)", color: "var(--ink)", letterSpacing: "-0.03em", lineHeight: 1.0, marginBottom: 16 }}>
            {fromPlan
              ? <>Have someone<br /><span style={{ color: "var(--blue)", fontWeight: 500 }}>come out, free.</span></>
              : propertyType === "commercial"
                ? <>Book a free<br /><span style={{ color: "var(--blue)", fontWeight: 500 }}>commercial walkthrough.</span></>
                : propertyType === "residential"
                  ? <>Get a price for your<br /><span style={{ color: "var(--blue)", fontWeight: 500 }}>first home cleaning.</span></>
                  : <>Book a free walkthrough.<br /><span style={{ color: "var(--blue)", fontWeight: 500 }}>Is it a business or a home?</span></>}
          </h1>
          <p style={{ fontFamily: "var(--font-body)", color: "var(--text-secondary)", fontSize: "1.0625rem", lineHeight: 1.6, maxWidth: 420, margin: "0 auto" }}>
            {fromPlan === "holiday-lights"
              ? "Pick an arrival window below. We measure your roofline and the trees or wreaths you want lit, then quote your lights by the foot. No charge, no commitment."
              : fromPlan
              ? "Pick an arrival window below. We walk around the house, confirm the work, and give you your exact monthly price for the yearly plan. No charge, no commitment."
              : propertyType === "commercial"
                ? "Pick an arrival window and we'll walk the property. Itemized price the same day. Not ready? Ask for a written quote."
                : propertyType === "residential"
                  ? "Pick an arrival window and we'll look at the outside of the house. It's free, you get a price that day, and you don't need to be home."
                  : "We come to you, walk the property, and give you an itemized price the same day. The visit is free."}
          </p>
        </div>
      </div>

      {/* Form card */}
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "32px 20px 64px" }}>
        <div style={{ background: "var(--surface)", border: "1px solid var(--border-light)", borderRadius: "var(--r-2xl)", padding: "clamp(24px, 5vw, 40px)", boxShadow: "var(--shadow-soft)" }}>
          <form onSubmit={handleSubmit}>
            {trapField}

            {/* Step 1 — Property type */}
            <div style={{ marginBottom: 32 }}>
              <div style={{ fontFamily: "var(--font-body)", fontSize: "0.8125rem", fontWeight: 500, color: "var(--text-muted)", marginBottom: 10 }}>What type of property?</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {(["commercial", "residential"] as const).map((t) => (
                  <button key={t} type="button" onClick={() => { setPropertyType(t); setServices([]); }}
                    style={{
                      padding: "14px 16px", border: propertyType === t ? "2px solid var(--blue)" : "2px solid var(--border)",
                      borderRadius: "var(--r-md)", background: propertyType === t ? "var(--ink)" : "var(--surface)",
                      color: propertyType === t ? "#fff" : "var(--ink)",
                      fontFamily: "var(--font-display)", fontWeight: 600, fontSize: "0.9375rem",
                      textTransform: "capitalize", cursor: "pointer", transition: "all 0.15s",
                    }}>
                    {t === "commercial" ? "Commercial" : "Residential"}
                  </button>
                ))}
              </div>
            </div>

            {/* Step 2 — Calendar: open times before any contact details (Dan Hockenmaier, SuperMe 2026-10-25) */}
            {propertyType && (
              <div style={{ marginBottom: 32 }}>
                <div style={{ fontFamily: "var(--font-body)", fontSize: "0.8125rem", fontWeight: 500, color: "var(--text-muted)", marginBottom: 4 }}>Pick an arrival window for your walkthrough</div>
                <p style={{ fontFamily: "var(--font-body)", fontSize: "0.8125rem", color: "var(--text-muted)", marginBottom: 12, lineHeight: 1.5 }}>
                  {slotsLoaded ? "These are real openings. Bri confirms your time by text after you send the form." : "Loading openings…"}
                </p>
                <div style={{ border: "2px solid var(--border)", borderRadius: "var(--r-lg)", overflow: "hidden", background: "var(--surface)" }}>
                  {/* Calendar header */}
                  <div style={{ background: "var(--ink)", padding: "13px 18px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <button type="button" onClick={prevMonth} disabled={prevDisabled}
                      style={{ background: "none", border: "none", color: prevDisabled ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.7)", cursor: prevDisabled ? "not-allowed" : "pointer", fontSize: 20, lineHeight: 1, padding: "0 8px" }}>‹</button>
                    <span style={{ fontFamily: "var(--font-display)", fontWeight: 600, color: "#fff", fontSize: "0.9375rem" }}>{MONTHS[cm]} {cy}</span>
                    <button type="button" onClick={nextMonth}
                      style={{ background: "none", border: "none", color: "rgba(255,255,255,0.7)", cursor: "pointer", fontSize: 20, lineHeight: 1, padding: "0 8px" }}>›</button>
                  </div>
                  {/* Day-of-week row */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", borderBottom: "1px solid var(--border-light)", background: "var(--surface-alt)" }}>
                    {DOW.map((d) => (
                      <div key={d} style={{ textAlign: "center", padding: "8px 0", fontSize: "0.75rem", fontWeight: 600, fontFamily: "var(--font-body)", color: d === "Sun" ? "var(--border)" : "var(--text-muted)", letterSpacing: "0.04em" }}>{d}</div>
                    ))}
                  </div>
                  {/* Day grid */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2, padding: 8, background: "var(--surface-alt)" }}>
                    {days.map((d, i) => {
                      if (d === null) return <div key={"e" + i} />;
                      const dis = !dayHasSlots(d);
                      const sel = day === d;
                      const isToday = cy === today.getFullYear() && cm === today.getMonth() && d === today.getDate();
                      return (
                        <button key={d} type="button" disabled={dis} onClick={() => { setDay(d); setTime(""); setSelectedISO(""); }}
                          style={{
                            aspectRatio: "1", border: sel ? "2px solid var(--blue)" : "2px solid transparent",
                            borderRadius: "var(--r-sm)",
                            background: sel ? "var(--ink)" : isToday ? "var(--blue-wash)" : "var(--surface)",
                            color: sel ? "var(--blue)" : dis ? "var(--border)" : "var(--ink)",
                            fontFamily: "var(--font-body)", fontWeight: sel ? 700 : isToday ? 600 : 400,
                            fontSize: "0.875rem", cursor: dis ? "not-allowed" : "pointer", transition: "all 0.12s",
                          }}
                          onMouseEnter={(e) => { if (!dis && !sel) { (e.currentTarget as HTMLButtonElement).style.background = "var(--blue-wash)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--blue)"; } }}
                          onMouseLeave={(e) => { if (!dis && !sel) { (e.currentTarget as HTMLButtonElement).style.background = isToday ? "var(--blue-wash)" : "var(--surface)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "transparent"; } }}>
                          {d}
                        </button>
                      );
                    })}
                  </div>
                  {/* Time slots */}
                  {day !== null && (
                    <div style={{ borderTop: "1px solid var(--border)", padding: "13px 16px", background: "var(--surface)" }}>
                      <div style={{ fontFamily: "var(--font-body)", fontSize: "0.75rem", fontWeight: 600, color: "var(--text-muted)", letterSpacing: "0.04em", marginBottom: 10 }}>
                        Arrival windows, {MONTHS[cm]} {day}
                      </div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {selectedSlots.map((iso) => {
                          const v = slotLabel(iso);
                          const on = selectedISO === iso;
                          return (
                            <button key={iso} type="button" onClick={() => { setTime(v); setSelectedISO(iso); }}
                              style={{
                                padding: "7px 14px", border: on ? "2px solid var(--blue)" : "2px solid var(--border)",
                                borderRadius: "var(--r-sm)", background: on ? "var(--ink)" : "var(--surface)",
                                color: on ? "var(--blue)" : "var(--text-secondary)",
                                fontFamily: "var(--font-body)", fontWeight: on ? 700 : 400,
                                fontSize: "0.875rem", cursor: "pointer", transition: "all 0.12s",
                              }}>{v}</button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {/* Confirmed slot */}
                  {day !== null && time && (
                    <div style={{ borderTop: "2px solid var(--blue)", background: "var(--blue-wash)", padding: "13px 16px", display: "flex", alignItems: "center", gap: 10 }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      <div>
                        <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "0.8125rem", color: "var(--ink)" }}>Time selected</div>
                        <div style={{ fontFamily: "var(--font-body)", fontSize: "0.8125rem", color: "var(--text-secondary)" }}>{fmtDate(cy, cm, day)}, arriving {time}. We&apos;ll text to confirm it</div>
                      </div>
                    </div>
                  )}
                </div>
                <p style={{ fontFamily: "var(--font-body)", fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 8, textAlign: "center" }}>
                  Prefer to skip? We&apos;ll still send your written quote — scheduling is optional.
                </p>
              </div>
            )}

            {/* Step 3 — Services (the yearly plan already covers everything) */}
            {propertyType && !fromPlan && (
              <div style={{ marginBottom: 32 }}>
                <div style={{ fontFamily: "var(--font-body)", fontSize: "0.8125rem", fontWeight: 500, color: "var(--text-muted)", marginBottom: 10 }}>
                  What needs cleaning? <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>(select all that apply)</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {serviceList.map((s) => {
                    const on = services.includes(s);
                    return (
                      <button key={s} type="button" onClick={() => toggleService(s)}
                        style={{
                          padding: "10px 13px", border: on ? "2px solid var(--blue)" : "2px solid var(--border)",
                          borderRadius: "var(--r-sm)", background: on ? "var(--blue-wash)" : "var(--surface)",
                          color: "var(--ink)", fontFamily: "var(--font-body)", fontWeight: on ? 600 : 400,
                          fontSize: "0.875rem", textAlign: "left", cursor: "pointer", transition: "all 0.15s",
                          display: "flex", alignItems: "center", gap: 8,
                        }}>
                        <span style={{ width: 14, height: 14, borderRadius: 3, border: on ? "none" : "2px solid var(--border)", background: on ? "var(--blue)" : "transparent", flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                          {on && <svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="2 6 5 9 10 3"/></svg>}
                        </span>
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 4 — Contact info */}
            {propertyType && (
              <div style={{ marginBottom: 32 }}>
                <div style={{ fontFamily: "var(--font-body)", fontSize: "0.8125rem", fontWeight: 500, color: "var(--text-muted)", marginBottom: 10 }}>{time ? "Where should we confirm it?" : "Your contact info"}</div>
                <div style={{ display: "grid", gap: 12 }}>
                  {[
                    { key: "name", label: "Full Name", type: "text", placeholder: "Jane Smith", required: true },
                    { key: "phone", label: "Phone Number", type: "tel", placeholder: "(503) 555-0100", required: true },
                    { key: "email", label: "Email Address", type: "email", placeholder: "jane@company.com", required: false },
                    { key: "address", label: "Property Address", type: "text", placeholder: "1234 NE Broadway, Portland, OR", required: false },
                  ].map(({ key, label, type, placeholder, required }) => (
                    <div key={key}>
                      <label style={{ fontFamily: "var(--font-body)", fontSize: "0.875rem", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                        {label}{required && <span style={{ color: "var(--blue)" }}> *</span>}
                      </label>
                      <input
                        type={type} placeholder={placeholder} required={required}
                        value={form[key as keyof typeof form]}
                        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                        style={{
                          width: "100%", padding: "11px 14px", border: "2px solid var(--border)",
                          borderRadius: "var(--r-sm)", fontSize: "0.9375rem",
                          fontFamily: "var(--font-body)", color: "var(--ink)", outline: "none",
                          transition: "border-color 0.15s", background: "var(--surface)",
                        }}
                        onFocus={(e) => (e.target.style.borderColor = "var(--blue)")}
                        onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
                      />
                    </div>
                  ))}
                  <div>
                    <label style={{ fontFamily: "var(--font-body)", fontSize: "0.875rem", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>Anything else we should know?</label>
                    <textarea
                      placeholder="Describe the surfaces, any problem areas, or questions you have..."
                      rows={3} value={form.message}
                      onChange={(e) => setForm({ ...form, message: e.target.value })}
                      style={{
                        width: "100%", padding: "11px 14px", border: "2px solid var(--border)",
                        borderRadius: "var(--r-sm)", fontSize: "0.9375rem",
                        fontFamily: "var(--font-body)", color: "var(--ink)", outline: "none",
                        transition: "border-color 0.15s", resize: "vertical", background: "var(--surface)",
                      }}
                      onFocus={(e) => (e.target.style.borderColor = "var(--blue)")}
                      onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Error message */}
            {error && (
              <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "var(--r-sm)", padding: "12px 16px", marginBottom: 16, fontFamily: "var(--font-body)", fontSize: "0.875rem", color: "#dc2626" }}>
                {error}
              </div>
            )}

            {/* Submit — liquid glass CTA over the aura */}
            {propertyType && (
              <div style={{ background: "var(--aura-water)", backgroundColor: "var(--blue-wash, #E6F5FC)", borderRadius: "var(--r-xl)", padding: "24px", marginTop: 8 }}>
                <button type="submit" disabled={sending || !form.name || !form.phone} className="btn-glass">
                  <span>{sending ? "Sending your request..." : apptLabel ? "Request My Free Walkthrough" : "Request My Free Walkthrough"}</span>
                  {!sending && (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
                  )}
                </button>
                <p style={{ fontFamily: "var(--font-body)", textAlign: "center", fontSize: "0.8125rem", color: "var(--text-muted)", marginTop: 12 }}>
                  No spam. No sales pressure. We respond within a few hours to schedule your walkthrough.
                </p>
                <p style={{ fontFamily: "var(--font-body)", textAlign: "center", fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 8, lineHeight: 1.5 }}>
                  By submitting, you agree to receive calls and texts about your quote and appointment from Rinse It Off. Msg &amp; data rates may apply, frequency varies. Reply STOP to opt out, HELP for help. See our{" "}
                  <a href="/privacy" style={{ color: "var(--blue)", textDecoration: "underline" }}>Privacy Policy</a>{" "}
                  and{" "}
                  <a href="/terms" style={{ color: "var(--blue)", textDecoration: "underline" }}>Terms</a>.
                </p>
              </div>
            )}

          </form>
        </div>

        {/* Trust row */}
        <div style={{ display: "flex", justifyContent: "center", gap: "clamp(16px, 4vw, 36px)", flexWrap: "wrap", marginTop: 28 }}>
          {["Fully insured", "Itemized price the same day", "48-hour re-rinse"].map((t) => (
            <div key={t} style={{ display: "flex", alignItems: "center", gap: 7, fontFamily: "var(--font-body)", fontSize: "0.8125rem", color: "var(--text-muted)", fontWeight: 500 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              {t}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
