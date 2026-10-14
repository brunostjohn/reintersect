import type { MessageAnchor, MessageLabel } from "@reintersect/chat-structuring/rules";
import type { StructuringMessage } from "#circleChat/types";
import { SMALLTALK } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option } from "effect";

export interface LoggedConfidence {
  readonly confidence: number;
  readonly provisional: boolean;
}

const PERSON_LABEL: LoggedConfidence = { confidence: 1, provisional: false };

export const loadLoggedConfidence = Effect.fn("circleChat.load.loggedConfidence")(function* (
  messageIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(messageIds)) return new Map<string, LoggedConfidence>();

  const rows = yield* db.messagePlacementLog.findMany({
    where: { messageId: { in: Array.dedupe(messageIds) }, role: "primary", outcome: "applied" },
    orderBy: [{ messageId: "asc" }, { createdAt: "desc" }],
    distinct: ["messageId"],
    select: { messageId: true, confidence: true, provisional: true },
  });

  return new Map(
    Array.map(
      rows,
      ({ messageId, confidence, provisional }): readonly [string, LoggedConfidence] => [
        messageId,
        { confidence: confidence ?? 1, provisional },
      ],
    ),
  );
});

export const labelOf = (
  row: StructuringMessage,
  logged: ReadonlyMap<string, LoggedConfidence>,
): Option.Option<MessageLabel> => {
  const conversation = row.postId ?? SMALLTALK;

  return Match.value(row.filing).pipe(
    Match.when("pending", () => Option.none<MessageLabel>()),
    Match.whenOr("explicit", "corrected", () => Option.some({ conversation, ...PERSON_LABEL })),
    Match.when("machine", () =>
      Option.some({ conversation, ...(logged.get(row.message.id) ?? PERSON_LABEL) }),
    ),
    Match.exhaustive,
  );
};

export const labelsOf = (
  rows: ReadonlyArray<StructuringMessage>,
  logged: ReadonlyMap<string, LoggedConfidence>,
) =>
  new Map(
    Array.filterMap(rows, (row) =>
      Option.map(labelOf(row, logged), (label) => [row.message.id, label] as const),
    ),
  );

export const anchorsOf = (rows: ReadonlyArray<StructuringMessage>) =>
  new Map(
    Array.filterMap(rows, ({ message, filing, postId }) =>
      Option.map(
        Option.filter(Option.fromNullable(postId), () => filing === "explicit"),
        (conversation): readonly [string, MessageAnchor] => [
          message.id,
          { _tag: "Pane", conversation },
        ],
      ),
    ),
  );
