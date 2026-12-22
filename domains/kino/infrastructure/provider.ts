// The filmai.in add-on address (works like a password), stored encrypted. filmai.in refuses calls from cloud
// servers (403 on Vercel, 2026-12-22), so this server never calls it: the phone does (ui/addon.ts).
import { prisma } from "@/lib/db";
import { seal, unseal } from "./secret";

export async function saveAddon(addon: string) {
  const value = seal(addon);
  await prisma.kinoSetting.upsert({ where: { key: "addon" }, create: { key: "addon", value }, update: { value } });
}

export async function loadAddon(): Promise<string | null> {
  const row = await prisma.kinoSetting.findUnique({ where: { key: "addon" } });
  try {
    return row ? unseal(row.value) : null;
  } catch {
    return null; // AUTH_SECRET changed: ask for the address again
  }
}
