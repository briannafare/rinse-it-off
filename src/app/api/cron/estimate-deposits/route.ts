import { sweepAcceptedEstimates } from "@/lib/jobs/estimateDeposits";

export const dynamic = "force-dynamic";

/** Vercel cron, every minute: accepted estimates → 50% deposit invoice, balance parked for /jobs. */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const r = await sweepAcceptedEstimates();
  if (r.handled.length || r.problems.length) console.log("[estimate-deposits]", JSON.stringify(r));
  return Response.json(r);
}
