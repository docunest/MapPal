import { api, searchBox } from "@/domains/kino";

export const GET = api((req) => searchBox(new URL(req.url).searchParams));
