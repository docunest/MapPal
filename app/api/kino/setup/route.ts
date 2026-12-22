import { api, body, connect } from "@/domains/kino";

// The filmai.in add-on address: stored encrypted.
export const POST = api(async (req) => connect(await body(req)));
