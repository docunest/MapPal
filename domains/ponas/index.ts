// The ONLY public surface of the ponas domain (docunest hard rules §3): the kid tablet's learning
// log (suns earned and spent, every answer) and the parent's learning plan.
export { api, jsonBody, preflight, BadRequest } from "./infrastructure/http";
export { recordEvents, learningStats, learningReport } from "./application/events";
export { planForDevice, currentPlan, setPlan } from "./application/plan";
export { health } from "./application/health";
export { parsePlan, summarize, reportText } from "./domain/event";
export { addVideos, addedText, organizeVideos, reportNoEmbed, videoLibraryText, videosForDevice } from "./application/video";
