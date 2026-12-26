// Live view from anywhere (camper camera + talk to the dog). WebRTC needs the two ends
// to swap one offer and one answer; this app passes them along, the video itself goes
// straight between the phone and the Z1. Flow:
//   phone  POST /api/camper/live {sdp, camera}      → row + "live" command for the Z1
//   Z1     (command long-poll) → answers             → POST /api/camper/live/answer
//   phone  GET  /api/camper/live?session=…          → the answer (polls ~1 s)
//   phone  DELETE /api/camper/live?session=…        → "live_end" command
import { z } from "zod";
import { prisma } from "@/lib/db";
import { camperAppStatus } from "@/lib/camper/app";

const KEEP_MS = 60 * 60_000;

const sdp = z.string().min(20).max(30_000).refine((s) => s.startsWith("v=0"), "not an SDP");
export const offerSchema = z.object({ sdp, camera: z.enum(["front", "back"]).optional() });
export const answerSchema = z.object({ session: z.string().min(1).max(64), sdp: sdp.optional(), error: z.string().max(300).optional() })
  .refine((a) => !!a.sdp !== !!a.error, "sdp or error, not both");

export async function startLive(offer: z.infer<typeof offerSchema>, by: string) {
  const status = await camperAppStatus();
  if (!status.online) return { error: "The Z1 is offline (last seen " + (status.lastSeen ?? "never") + ")." };
  await prisma.camperLive.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_MS) } } });
  const row = await prisma.camperLive.create({ data: {} });
  await prisma.camperCommand.create({
    data: { body: { action: "live", session: row.id, sdp: offer.sdp, ...(offer.camera ? { camera: offer.camera } : {}) }, sentBy: by },
  });
  return { session: row.id };
}

export async function liveAnswer(session: string) {
  const row = await prisma.camperLive.findUnique({ where: { id: session } });
  return row ? { answer: row.answer, error: row.error } : null;
}

export async function storeAnswer(a: z.infer<typeof answerSchema>) {
  const r = await prisma.camperLive.updateMany({ where: { id: a.session }, data: { answer: a.sdp ?? null, error: a.error ?? null } });
  return r.count > 0;
}

export async function endLive(session: string, by: string) {
  await prisma.camperCommand.create({ data: { body: { action: "live_end", session }, sentBy: by } });
}
