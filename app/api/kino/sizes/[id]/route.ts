import { api, titleSizes, wantSizes } from "@/domains/kino";

const id = (req: Request) => new URL(req.url).pathname.split("/").pop() ?? "";
export const GET = api((req) => titleSizes(id(req)));
export const POST = api((req) => wantSizes(id(req)));
