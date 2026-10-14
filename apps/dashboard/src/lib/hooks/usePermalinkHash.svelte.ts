import {
  type PermalinkTarget,
  parseAssetPermalinkHash,
  parsePermalinkHash,
} from "@reintersect/effect/schema";
import { Match } from "effect";
import { page } from "$app/state";

type PermalinkKind = PermalinkTarget["kind"];

const REPLY_TARGET_KINDS: ReadonlySet<PermalinkKind> = new Set(["reply", "subreply", "asset"]);

const EXACT_TARGET_KINDS: ReadonlySet<PermalinkKind> = new Set([
  "conversation",
  "message",
  "notification",
  "agentMessage",
  "chatMessage",
]);

const idOf = (target: PermalinkTarget) =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      reply: ({ replyId }) => replyId,
      subreply: ({ replyId }) => replyId,
      asset: ({ replyId }) => replyId ?? null,
      conversation: ({ postId }) => postId,
      message: ({ messageId }) => messageId,
      notification: ({ notificationId }) => notificationId,
      agentMessage: ({ messageId }) => messageId,
      chatMessage: ({ messageId }) => messageId,
    }),
  );

const targetId = (target: PermalinkTarget | undefined, kind: PermalinkKind) => {
  if (target === undefined) return null;
  if (kind === "reply") return REPLY_TARGET_KINDS.has(target.kind) ? idOf(target) : null;

  return EXACT_TARGET_KINDS.has(kind) && target.kind === kind ? idOf(target) : null;
};

export const usePermalinkHash = (kind: () => PermalinkTarget["kind"]) => {
  const id = $derived(targetId(parsePermalinkHash(page.url.hash), kind()));

  return {
    get id() {
      return id;
    },
  };
};

export const useAssetPermalink = () => {
  const target = $derived(parseAssetPermalinkHash(page.url.hash));

  return {
    get current() {
      return target;
    },
  };
};
