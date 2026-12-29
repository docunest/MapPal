import { addPhoto, api } from "@/domains/hike";

// POST ?id&t&who&kind&lon&lat, body = JPEG (the Z1's small copy).
export const POST = api(async (req) => addPhoto(req));
