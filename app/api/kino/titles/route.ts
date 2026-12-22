import { api, searchTitles } from "@/domains/kino";

export const GET = api((req) => searchTitles(new URL(req.url).searchParams));
