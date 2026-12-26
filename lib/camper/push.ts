// Camper alarms as phone notifications (Web Push; on iPhone for the Camper Home Screen app).
// The VAPID key pair is made by the server on first use and kept in mappal_camper_setting,
// so nothing has to be set up by hand and no key is in git or in Vercel's env.
import webpush from "web-push";
import { z } from "zod";
import { prisma } from "@/lib/db";

const SUBJECT = "https://github.com/docunest/MapPal";

export const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(300), auth: z.string().min(4).max(100) }),
});

export type PushMessage = { title: string; body: string; url?: string; tag?: string };

type Vapid = { publicKey: string; privateKey: string };

async function vapid(): Promise<Vapid> {
  const row = await prisma.camperSetting.findUnique({ where: { key: "vapid" } });
  if (row) return row.value as Vapid;
  const keys = webpush.generateVAPIDKeys();
  try {
    await prisma.camperSetting.create({ data: { key: "vapid", value: { publicKey: keys.publicKey, privateKey: keys.privateKey } } });
    return keys;
  } catch {
    // two first requests at once: keep the one that won
    return (await prisma.camperSetting.findUniqueOrThrow({ where: { key: "vapid" } })).value as Vapid;
  }
}

export async function pushPublicKey() {
  return (await vapid()).publicKey;
}

export async function subscribe(sub: z.infer<typeof subscriptionSchema>, by: string) {
  const data = { p256dh: sub.keys.p256dh, auth: sub.keys.auth, by };
  await prisma.camperPushSub.upsert({ where: { endpoint: sub.endpoint }, create: { endpoint: sub.endpoint, ...data }, update: data });
}

export async function unsubscribe(endpoint: string) {
  await prisma.camperPushSub.deleteMany({ where: { endpoint } });
}

/** Push gone for good (404/410): the phone dropped the subscription. */
export const isGone = (err: unknown) => [404, 410].includes((err as { statusCode?: number })?.statusCode ?? 0);

export async function notifyAll(msg: PushMessage) {
  const { publicKey, privateKey } = await vapid();
  const subs = await prisma.camperPushSub.findMany();
  let sent = 0;
  const failed: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), {
          vapidDetails: { subject: SUBJECT, publicKey, privateKey },
          TTL: 3600,
          urgency: "high",
          topic: msg.tag?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
        });
        sent++;
      } catch (err) {
        if (isGone(err)) await unsubscribe(s.endpoint);
        else failed.push(String((err as Error)?.message ?? err).slice(0, 120));
      }
    }),
  );
  return { phones: subs.length, sent, failed };
}
