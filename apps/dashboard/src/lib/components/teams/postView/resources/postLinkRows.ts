import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
import { m } from "@reintersect/copy/messages";
import { conversationPath } from "@reintersect/effect/schema";
import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
import { Array } from "effect";

const FALLBACK_TITLE = m.common_labels_untitled_conversation();

const KIND_RANK: Record<PostLinkRowData["kind"], number> = { mention: 0, memory: 1, similar: 2 };

export interface LinkedPostShape {
  readonly id: string;
  readonly title: unknown;
  readonly aiGeneratedTitle?: string | null;
  readonly teamId: string;
  readonly team?: { readonly emoji: string; readonly name: string; readonly slug: string };
}

export interface PostLinkRowOptions {
  readonly direction: PostLinkRowData["direction"];
  readonly fromPostId: string;
  readonly id: string;
  readonly kind: PostLinkRowData["kind"];
  readonly post: LinkedPostShape | null | undefined;
  readonly reason?: string | null;
  readonly score?: number | null;
  readonly toPostId: string;
}

export const postLinkRow = ({
  direction,
  fromPostId,
  id,
  kind,
  post,
  reason = null,
  score = null,
  toPostId,
}: PostLinkRowOptions): ReadonlyArray<PostLinkRowData> => {
  const team = post?.team;
  if (!post || team === undefined) return [];

  return [
    {
      circleEmoji: team.emoji,
      circleName: team.name,
      direction,
      fromPostId,
      href: conversationPath({ postId: post.id, teamSlug: team.slug }),
      id,
      kind,
      postId: post.id,
      reason,
      score: score ?? 0,
      teamId: post.teamId,
      title: conversationTitleLabel(post, FALLBACK_TITLE),
      toPostId,
    },
  ];
};

export type LedgerLinkFlow = "incoming" | "outgoing";

export interface LedgerLinkShape {
  readonly fromPostId: string;
  readonly id: string;
  readonly kind: PostLinkRowData["kind"];
  readonly reason?: string | null;
  readonly score?: number | null;
  readonly toPostId: string;
}

export interface LedgerLinkOptions {
  readonly flow: LedgerLinkFlow;
  readonly link: LedgerLinkShape;
  readonly post: LinkedPostShape | null | undefined;
}

const MENTION_DIRECTIONS: Record<LedgerLinkFlow, PostLinkRowData["direction"]> = {
  incoming: "mentionedIn",
  outgoing: "mentions",
};

export const ledgerLinkRow = ({ flow, link, post }: LedgerLinkOptions) =>
  postLinkRow({
    direction: link.kind === "mention" ? MENTION_DIRECTIONS[flow] : "related",
    fromPostId: link.fromPostId,
    id: link.id,
    kind: link.kind,
    post,
    reason: link.reason ?? null,
    score: link.score ?? null,
    toPostId: link.toPostId,
  });

export const otherPostId = (row: PostLinkRowData, sourcePostId: string) =>
  row.fromPostId === sourcePostId ? row.toPostId : row.fromPostId;

export const strongestPerPost = (rows: ReadonlyArray<PostLinkRowData>, sourcePostId: string) => {
  const ranked = [...rows].sort(
    (left, right) => KIND_RANK[left.kind] - KIND_RANK[right.kind] || right.score - left.score,
  );

  return Array.dedupeWith(
    ranked,
    (left, right) => otherPostId(left, sourcePostId) === otherPostId(right, sourcePostId),
  );
};
