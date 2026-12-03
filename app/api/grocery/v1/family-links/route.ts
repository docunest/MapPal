import { agentApi, body, createFamilyLink, listFamilyLinks, originOf } from "@/domains/grocery";

// Assistants (agent key) create a family link /grocery?t=… on the owner's request,
// e.g. when the phone lost it. The full URL is returned once.
export const GET = agentApi(async () => ({ links: await listFamilyLinks() }));
export const POST = agentApi(async ({ req, agent }) => createFamilyLink((await body<{ name?: string }>(req)).name, agent, originOf(req)));
