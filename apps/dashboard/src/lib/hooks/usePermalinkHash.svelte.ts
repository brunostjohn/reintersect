import {
  type PermalinkTarget,
  parseAssetPermalinkHash,
  parsePermalinkHash,
} from "@reintersect/effect/schema";
import { page } from "$app/state";

const targetId = (target: PermalinkTarget | undefined, kind: PermalinkTarget["kind"]) => {
  if (target === undefined) return null;
  if (kind === "reply" && (target.kind === "reply" || target.kind === "subreply")) {
    return target.replyId;
  }
  if (kind === "reply" && target.kind === "asset") return target.replyId ?? null;
  if (kind === "conversation" && target.kind === "conversation") return target.postId;
  if (kind === "message" && target.kind === "message") return target.messageId;
  if (kind === "notification" && target.kind === "notification") return target.notificationId;
  if (kind === "agentMessage" && target.kind === "agentMessage") return target.messageId;
  return null;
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
