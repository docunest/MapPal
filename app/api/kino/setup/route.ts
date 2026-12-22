import { api, body, connect } from "@/domains/kino";

// The filmai.in login: checked, then stored encrypted. Never sent back.
export const POST = api(async (req) => connect(await body(req)));
