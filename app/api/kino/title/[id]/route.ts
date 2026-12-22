import { api, titleDetail } from "@/domains/kino";

export const GET = api((req) => titleDetail(new URL(req.url).pathname.split("/").pop() ?? ""));
