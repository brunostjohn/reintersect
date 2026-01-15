import { AddCommentToMeilisearch, CreateAISummaryAndNotify, RemoveNotifications } from "./jobs";

export const jobs = [
  AddCommentToMeilisearch,
  CreateAISummaryAndNotify,
  RemoveNotifications,
] as const;

export type Jobs = (typeof jobs)[number];
export type JobLayers = Jobs["layer"];
export type JobIds = Jobs["id"];
