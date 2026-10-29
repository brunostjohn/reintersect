import type { StoredStoryBlock } from "@reintersect/background-jobs";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewResources } from "@reintersect/effect/schema";
import { Array, Match, Record, Schema } from "effect";
import { VISIBLE_MESSAGE_WHERE } from "#publicLinks/snapshot/chatRows";
import { documentFileIds, messageFileIds, turnFileIds } from "./readStory";

export const StoryFileOwnerSchema = Schema.Union(
  Schema.TaggedStruct("body", {}),
  Schema.TaggedStruct("message", { id: Schema.String }),
  Schema.TaggedStruct("agentChat", { id: Schema.String }),
);

export type StoryFileOwner = typeof StoryFileOwnerSchema.Type;

export const StoryFileOwnersSchema = Schema.Record({
  key: Schema.String,
  value: Schema.Array(StoryFileOwnerSchema),
});

export type StoryFileOwners = typeof StoryFileOwnersSchema.Type;

const BODY: StoryFileOwner = { _tag: "body" };

const ownedBy = (owner: StoryFileOwner, fileIds: ReadonlyArray<string>) =>
  Array.map(fileIds, (fileId) => [fileId, owner] as const);

const blockFileOwners = (block: StoredStoryBlock) =>
  Match.value(block).pipe(
    Match.withReturnType<ReadonlyArray<readonly [string, StoryFileOwner]>>(),
    Match.tagsExhaustive({
      prose: ({ content }) => ownedBy(BODY, documentFileIds(content)),
      messageRun: ({ messages }) =>
        Array.flatMap(messages, (message) =>
          ownedBy({ _tag: "message", id: message.id }, messageFileIds(message)),
        ),
      agentRun: ({ agent, turns }) =>
        ownedBy({ _tag: "agentChat", id: agent.seed }, Array.flatMap(turns, turnFileIds)),
      conversations: () => [],
      decisions: () => [],
    }),
  );

export interface ShownStory {
  readonly blocks: ReadonlyArray<StoredStoryBlock>;
  readonly resources: ConnectViewResources;
}

export const storyFileOwners = ({ blocks, resources }: ShownStory): StoryFileOwners =>
  Record.map(
    Array.groupBy(
      Array.filter(Array.flatMap(blocks, blockFileOwners), ([fileId]) =>
        Record.has(resources.files, fileId),
      ),
      ([fileId]) => fileId,
    ),
    (entries) => Array.map(entries, ([, owner]) => owner),
  );

export const fileOwnerWhere = (owner: StoryFileOwner) =>
  Match.valueTags(owner, {
    body: (): Prisma.FileUploadWhereInput => ({
      uploadLocation: null,
      commentId: null,
      agentConversationId: null,
    }),
    message: ({ id }): Prisma.FileUploadWhereInput => ({
      commentId: id,
      comment: { ...VISIBLE_MESSAGE_WHERE },
    }),
    agentChat: ({ id }): Prisma.FileUploadWhereInput => ({
      agentConversationAttachment: {
        OR: [{ userMessage: { conversationId: id } }, { assistantMessage: { conversationId: id } }],
      },
    }),
  });
