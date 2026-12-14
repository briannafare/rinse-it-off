/** Every Rinse It Off estimate asks for a 50% deposit, and the other half is billed only when the crew marks
 *  the job done (Bri, 2026-12-14). Estimates themselves carry no GHL payment schedule:
 *  - GHL's schedule needs 2+ payments and every payment gets a due date (undated = the accept day, probed
 *    2026-12-14), so the balance would come due on a date instead of on completion.
 *  - Instead, when a customer accepts, the cron at /api/cron/estimate-deposits makes and sends a deposit-only
 *    invoice and parks the other half in src/lib/jobs/balance.ts, which /jobs bills on "Job's done". */
export const DEPOSIT_TERM = "<li>Half is due when you accept, to hold your day. The other half is due when the job is done.</li>";
