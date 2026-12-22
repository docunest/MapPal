import { api, getTitle } from "@/domains/kino";

export const GET = api((req) => getTitle(new URL(req.url).pathname.split("/").pop() ?? ""));
