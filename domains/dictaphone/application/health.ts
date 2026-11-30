// Is the dictaphone backend alive? Public: no data, only whether a transcriber key is set.
import { hasTranscriber, MODEL } from "../infrastructure/groq";

export const DICTAPHONE_VERSION = "1";

export function health() {
  const transcriber = hasTranscriber();
  return { ok: true, version: DICTAPHONE_VERSION, transcriber, model: MODEL, missing: transcriber ? [] : ["DICTAPHONE_GROQ_API_KEY"] };
}
