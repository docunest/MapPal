import { api, transcribeClip } from "@/domains/dictaphone";

// POST raw audio from the Z1 dictaphone (token, see domains/dictaphone/README.md) → transcript JSON.
export const maxDuration = 60;
export const POST = api(transcribeClip);
