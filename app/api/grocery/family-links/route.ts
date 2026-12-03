import { api, body, createFamilyLink, listFamilyLinks, originOf } from "@/domains/grocery";

// Family links from the app (family token): list (no secrets) and create one (URL shown once).
export const GET = api(async () => ({ links: await listFamilyLinks() }));
export const POST = api(async ({ req, member }) => createFamilyLink((await body<{ name?: string }>(req)).name, member, originOf(req)));
