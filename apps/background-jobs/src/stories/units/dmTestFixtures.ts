import type { JSONContent } from "@tiptap/core";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { dmPairOf } from "@reintersect/zero/mutations";
import { Array, Effect } from "effect";
import { dmWindowUnitKey } from "./types.ts";

export const DM_PAIR = dmPairOf(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID);

export const DM_BASE = Date.parse("2030-01-07T09:00:00.000Z");

export const DM_SAID =
  "Can we move the pricing review to Thursday so finance can bring the usage numbers along";

export interface DmMessageRow {
  readonly id: string;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly content: JSONContent;
  readonly createdAt: Date;
}

export interface LinkDmImportOptions {
  readonly messages: ReadonlyArray<DmMessageRow>;
  readonly materializedAt: number;
}

export const dmMessageId = (index: number) => `units-dm-${String(index).padStart(2, "0")}`;

export const dmMessage = (index: number, atMs: number): DmMessageRow => ({
  id: dmMessageId(index),
  fromMemberId: index % 2 === 0 ? DM_PAIR.memberAId : DM_PAIR.memberBId,
  toMemberId: index % 2 === 0 ? DM_PAIR.memberBId : DM_PAIR.memberAId,
  content: textDocument(DM_SAID),
  createdAt: new Date(atMs),
});

export const dmPositionOf = (index: number, atMs: number) => ({ at: atMs, id: dmMessageId(index) });

export const dmWindowKeyOf = (index: number) =>
  dmWindowUnitKey({
    memberId: DM_PAIR.memberAId,
    otherMemberId: DM_PAIR.memberBId,
    firstMessageId: dmMessageId(index),
  });

export const linkDmImport = Effect.fn("test.stories.linkDmImport")(function* ({
  messages,
  materializedAt,
}: LinkDmImportOptions) {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.create({
    data: { organizationId: REINTERSECT_ORG_ID, provider: "slack", source: "oauth" },
    select: { id: true },
  });

  yield* db.chatImportDirectMessage.createMany({
    data: Array.map(messages, ({ id, fromMemberId, toMemberId, createdAt }) => ({
      id: `slack-${id}`,
      importId: chatImport.id,
      sourceDmId: "D-units",
      fromSourceUserId: fromMemberId,
      toSourceUserId: toMemberId,
      sourceMessageId: id,
      plainText: DM_SAID,
      reactions: [],
      createdAt,
      materializedMessageId: id,
      materializedAt: new Date(materializedAt),
    })),
  });
});
