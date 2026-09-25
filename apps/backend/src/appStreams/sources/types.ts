import type { SlackAttachmentSchema, SlackBlockSchema, SlackPayloadSchema } from "./slackPayload";

export type SlackPayload = typeof SlackPayloadSchema.Type;

export type SlackBlock = typeof SlackBlockSchema.Type;

export type SlackAttachment = typeof SlackAttachmentSchema.Type;

export type SlackText = NonNullable<Extract<SlackBlock, { type: "section" }>["text"]>;

export type SlackContextElement = Extract<SlackBlock, { type: "context" }>["elements"][number];

export type SlackActionElement = Extract<SlackBlock, { type: "actions" }>["elements"][number];
