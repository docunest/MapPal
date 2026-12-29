import { api, photo } from "@/domains/hike";

export const GET = api(async (_req, ctx: { params: Promise<{ id: string }> }) => photo((await ctx.params).id));
