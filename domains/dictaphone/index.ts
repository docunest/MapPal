// The ONLY public surface of the dictaphone domain (docunest hard rules §3).
export { api } from "./infrastructure/http";
export { transcribeClip } from "./application/transcribeClip";
export { health } from "./application/health";
