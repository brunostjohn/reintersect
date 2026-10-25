import type { VoiceMemoTopic } from "@reintersect/voice";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { VoiceMemoSummarySchema } from "@reintersect/voice";
import { Array, Option, pipe, Schema } from "effect";

interface MemoTopicUserSource {
  readonly name?: string | null;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
}

export interface PaneMemoTopicSource {
  readonly voiceMemoTopicIndex?: number | null;
  readonly voiceMemo?:
    | {
        readonly commentId: string | null;
        readonly senderMemberId: string;
        readonly summary: unknown;
        readonly sender?: { readonly user?: MemoTopicUserSource | null } | null;
      }
    | null
    | undefined;
}

export type PaneMemoTopicSender =
  | { readonly kind: "viewer" }
  | { readonly kind: "member"; readonly name: string }
  | { readonly kind: "unknown" };

export interface PaneMemoTopic {
  readonly messageId: string | null;
  readonly sender: PaneMemoTopicSender;
  readonly topic: VoiceMemoTopic | null;
}

const decodeSummary = Schema.decodeUnknownOption(VoiceMemoSummarySchema);

const senderOf = (
  memo: NonNullable<PaneMemoTopicSource["voiceMemo"]>,
  viewerId: string,
): PaneMemoTopicSender => {
  if (memo.senderMemberId === viewerId) return { kind: "viewer" };

  const name = userDisplayName(memo.sender?.user, "").trim();

  return name.length > 0 ? { kind: "member", name } : { kind: "unknown" };
};

export const paneMemoTopic = (event: PaneMemoTopicSource, viewerId: string): PaneMemoTopic =>
  Option.match(Option.fromNullable(event.voiceMemo), {
    onNone: (): PaneMemoTopic => ({ messageId: null, sender: { kind: "unknown" }, topic: null }),
    onSome: (memo): PaneMemoTopic => ({
      messageId: memo.commentId,
      sender: senderOf(memo, viewerId),
      topic: pipe(
        decodeSummary(memo.summary),
        Option.flatMap(({ topics }) => Array.get(topics, event.voiceMemoTopicIndex ?? 0)),
        Option.getOrNull,
      ),
    }),
  });
