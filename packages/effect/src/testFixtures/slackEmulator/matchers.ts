import type { SlackEvent } from "#schema/slackEvents";
import { Array, Schema } from "effect";
import { SlackMessageEventSchema, SlackReactionEventSchema } from "#schema/slackEvents";

const isMessage = Schema.is(SlackMessageEventSchema);

const isReaction = Schema.is(SlackReactionEventSchema);

export const postedSlackText = (text: string) => (event: SlackEvent) =>
  isMessage(event) && event.subtype === undefined && event.text === text;

export const editedSlackTs = (ts: string) => (event: SlackEvent) =>
  isMessage(event) && event.subtype === "message_changed" && event.message?.ts === ts;

export const deletedSlackTs = (ts: string) => (event: SlackEvent) =>
  isMessage(event) && event.subtype === "message_deleted" && event.deleted_ts === ts;

export const sharedSlackFile = (fileId: string) => (event: SlackEvent) =>
  isMessage(event) &&
  event.subtype === "file_share" &&
  Array.some(event.files ?? [], ({ id }) => id === fileId);

export const slackReaction =
  (type: "reaction_added" | "reaction_removed", name: string) => (event: SlackEvent) =>
    isReaction(event) && event.type === type && event.reaction === name;
