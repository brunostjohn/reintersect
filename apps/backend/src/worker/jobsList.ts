import { AddCommentToMeilisearch, CreateAISummaryAndNotify } from "./jobs";

export const jobs = [AddCommentToMeilisearch, CreateAISummaryAndNotify] as const;

export type Jobs = (typeof jobs)[number];
export type JobLayers = Jobs["layer"];
export type JobIds = Jobs["id"];
