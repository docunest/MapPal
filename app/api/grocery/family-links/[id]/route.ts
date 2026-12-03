import { api, revokeFamilyLink } from "@/domains/grocery";

export async function DELETE(req: Request, ctx: RouteContext<"/api/grocery/family-links/[id]">) {
  const { id } = await ctx.params;
  return api(async () => ({ link: await revokeFamilyLink(id) }))(req);
}
