/** Moves a contact's sales card forward as the work moves (Bri 2026-12-08: all 25 cards sat
 *  at New Lead). Residential: Quote Sent -> Accepted / Deposit -> Scheduled -> Complete (won).
 *  Commercial: Proposal Sent -> Won. Only ever moves a card forward, never back.
 *  Approving a visit happens in GHL, so "scheduled" is also moved by the GHL workflow
 *  "Website: booking approved -> Scheduled". Fail-soft, never throws. */

const GHL = "https://services.leadconnectorhq.com";

export type Step = "quoted" | "deposit" | "scheduled" | "complete";

// Stage ids read from GHL 2026-12-08. Order = position in the pipeline.
const PIPES = [
  {
    id: "oxpVlOfBbiamLtWqCHSi", // Residential Pressure Washing Pipeline
    order: ["9c6b8c6d-67a6-4ab2-a493-63e13ba210a2", "0b0234f3-65f5-4052-8203-6782236d394d", "5150f404-76bc-4ca8-80d5-129d0530b10d", "b2f96dc3-59a2-4815-9b9f-46d36b107732", "f7f60d44-9b17-4d6e-aadf-cc8bd1b55c35", "a2e0b6e6-db47-4d11-90b0-26c516f4540b", "e9e5b826-da7e-4c30-950c-73cc664694e2"],
    step: {
      quoted: "5150f404-76bc-4ca8-80d5-129d0530b10d",
      deposit: "b2f96dc3-59a2-4815-9b9f-46d36b107732",
      scheduled: "f7f60d44-9b17-4d6e-aadf-cc8bd1b55c35",
      complete: "a2e0b6e6-db47-4d11-90b0-26c516f4540b",
    } as Partial<Record<Step, string>>,
  },
  {
    id: "ohb2ZfnHPdrhfCqwqVSE", // Commercial Pressure Washing Sales Pipeline
    order: ["bad7e4f8-2c55-465d-8f19-8d2eaf953bf6", "52d140f0-db8c-4863-91db-f533a90ead9e", "f81f8c18-02b7-4e81-8163-b301da74d51c", "2394d860-3dbb-4f35-ab1b-cf4a02eafbc1", "0bc5b06a-ca0c-43eb-9c0b-699f33ee8b2a", "3c0d01ca-f391-4321-ae65-8f88d356333b", "ed4f4dd9-c2a5-45a4-aac6-e9bdaa2ab985", "d52590a7-d6fa-4cc8-9daf-4d028fc9a4ed", "602867be-3657-42cf-8bd3-9f19a13183f1"],
    step: {
      quoted: "ed4f4dd9-c2a5-45a4-aac6-e9bdaa2ab985",
      complete: "602867be-3657-42cf-8bd3-9f19a13183f1",
    } as Partial<Record<Step, string>>,
  },
];

export async function moveStage(contactId: string, step: Step): Promise<void> {
  const key = process.env.GHL_API_KEY;
  const loc = process.env.GHL_LOCATION_ID;
  if (!key || !loc || !contactId) return;
  const headers = { Authorization: `Bearer ${key}`, Version: "2021-07-28", "Content-Type": "application/json" };
  try {
    const q = new URLSearchParams({ location_id: loc, contact_id: contactId, limit: "20" });
    const res = await fetch(`${GHL}/opportunities/search?${q}`, { headers, cache: "no-store" });
    if (!res.ok) return console.error("[stage] search failed:", res.status, await res.text());
    const { opportunities = [] } = (await res.json()) as { opportunities?: { id: string; pipelineId: string; pipelineStageId: string; status: string }[] };
    for (const o of opportunities) {
      const pipe = PIPES.find((p) => p.id === o.pipelineId);
      const target = pipe?.step[step];
      if (!pipe || !target || o.status === "lost" || o.status === "abandoned") continue;
      if (pipe.order.indexOf(o.pipelineStageId) >= pipe.order.indexOf(target)) continue; // forward only
      const body = { pipelineStageId: target, ...(step === "complete" ? { status: "won" } : {}) };
      const upd = await fetch(`${GHL}/opportunities/${o.id}`, { method: "PUT", headers, body: JSON.stringify(body) });
      if (!upd.ok) console.error("[stage] move failed:", o.id, upd.status, await upd.text());
    }
  } catch (e) {
    console.error("[stage] error:", e);
  }
}
