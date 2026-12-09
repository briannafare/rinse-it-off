"use client";
import { useEffect, useState } from "react";

/** Spam guard for lead forms (see src/lib/lead-guard.mjs). Spread `guard` into the
 *  submitAssessmentForm payload and render `trapField` anywhere inside the <form>.
 *  The field is off-screen and skipped by keyboard and screen readers; bots fill it. */
export function useFormGuard() {
  const [hp, setHp] = useState("");
  const [t, setT] = useState<number | undefined>();
  useEffect(() => setT(Date.now()), []); // in the browser, so a prebuilt page never carries a build-time stamp
  const trapField = (
    <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, overflow: "hidden" }}>
      <label>
        Company website
        <input type="text" name="company_website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
      </label>
    </div>
  );
  return { guard: { hp, t }, trapField };
}
