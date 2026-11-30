# Dictaphone (Z1 room recorder: transcripts)

The camper's Z1 wall screen (`docunest/ANDROID-APPS` → `camper/`, package `dictaphone`) records the
room all the time, keeps only the time around speech, and stores the audio on the Z1. This domain
turns its speech clips into text. **Nothing is stored here**: the Z1 keeps the audio and the
transcript (`files/dictaphone/` on the phone). No tables.

## Endpoints

- `POST /api/dictaphone/transcribe` — body: the raw clip (`audio/mp4` AAC from the Z1; also wav/ogg/webm),
  max 4 MB / 15 min. Headers: `Authorization: Bearer <DICTAPHONE_TOKEN>`, `X-Recorded-At` (ISO),
  `X-Duration-Sec`, `X-Clip-Id`, `X-Language` (`lt` default).
  Answer: `{ id, recordedAt, durationSec, language, model, source: "ai", text, segments: [{start,end,text}] }`.
  503 + `Retry-After` when no key is set or the free tier is busy: the Z1 keeps the clip and retries.
- `GET /api/dictaphone/health` — `{ ok, version, transcriber, model, missing }`, public, no data.

## Transcriber

Whisper large-v3 on Groq's free tier (owner 2026-11-30: Azure's free 5 h a month is too little; a
full month of room speech is wanted). Free-tier limits (2026): 8 h of audio a day, 2 h an hour.
The Z1 sends only the speech parts, so silence never counts. Whisper's known silence fill-ins
("Subtitrai…"), loops and "no speech" segments are dropped (`domain/clip.ts`). The transcript is AI
output and is marked `source: "ai"`; the audio stays the ground truth.

## Keys (Vercel)

- `DICTAPHONE_GROQ_API_KEY` — free key from console.groq.com (no card needed).
- `DICTAPHONE_TOKEN` — optional: replaces the Z1 token whose SHA-256 is in `infrastructure/auth.ts`.

## Check it is alive

`GET /api/dictaphone/health` → `"transcriber": true`. Tests:
`node --import tsx --test domains/dictaphone/test/domain.test.ts`.
