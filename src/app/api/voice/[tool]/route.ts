/** Webhooks for Maggie, the GHL Voice AI phone agent (custom actions). Each POST returns
 *  { result } in plain sentences for the agent to use. Auth: x-voice-secret header. */
import { caller, price, requestCleaning, sendDocument, sendEstimate } from "@/lib/voice/tools";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const TOOLS: Record<string, (p: any) => Promise<string>> = {
  caller,
  price,
  "send-estimate": sendEstimate,
  "send-document": sendDocument,
  "request-cleaning": requestCleaning,
};

export async function POST(req: Request, { params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  const secret = process.env.MAGGIE_VOICE_SECRET;
  if (!secret || req.headers.get("x-voice-secret") !== secret) return Response.json({ error: "unauthorized" }, { status: 401 });
  const fn = TOOLS[tool];
  if (!fn) return Response.json({ error: "unknown tool" }, { status: 404 });

  const raw = await req.text();
  let body: Record<string, unknown> = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch { body = Object.fromEntries(new URLSearchParams(raw)); }
  // GHL may nest the agent's arguments; flatten the common shapes.
  const args = { ...body, ...((body.args || body.parameters || body.data || {}) as object) } as Record<string, unknown>;
  // The caller's id/phone from merge fields in the action's headers win over anything said on the call.
  const hid = req.headers.get("x-contact-id"), hphone = req.headers.get("x-contact-phone");
  if (hid && !hid.includes("{{")) args.contactId = hid;
  if (hphone && !hphone.includes("{{")) args.phone = hphone;
  // Retell-style payloads carry the call itself; the number it came from beats a number said aloud.
  const call = body.call as { from_number?: string } | undefined;
  if (!args.contactId && call?.from_number) args.phone = call.from_number;
  const hdrs = [...req.headers.keys()].filter((k) => k !== "x-voice-secret").join(",");
  console.log(`[voice] ${tool} in: ${raw.slice(0, 600)} | hdr id=${hid} phone=${hphone} | headers ${hdrs}`);

  try {
    const result = await fn(args);
    console.log(`[voice] ${tool} out: ${result.slice(0, 300)}`);
    return Response.json({ result });
  } catch (e) {
    console.error(`[voice] ${tool} failed:`, e);
    return Response.json({ result: "That didn't work on our end. Take a message for Bri and Alstun with what they need." });
  }
}
