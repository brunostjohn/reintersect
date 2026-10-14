import type { ActorIdentity, ViewItemMediaKeyOptions } from "@reintersect/effect/utils";
import type { ViewCallRef } from "./viewCallRefs";
import type { ViewContext } from "./viewContext";
import {
  connectCallAnchorId,
  connectCallRecapPath,
  connectCallRecapUrl,
  connectConversationPath,
  connectConversationUrl,
  connectMessagePath,
  connectReplyPath,
  connectViewPath,
} from "@reintersect/effect/schema";
import {
  ActorAvatar,
  connectAvatarPath,
  deriveAvatarKey,
  shareUrl,
  viewAssetPath,
  viewItemMediaPath,
} from "@reintersect/effect/utils";
import { Option, pipe } from "effect";

export interface ViewPathTarget {
  readonly postId: string | null;
  readonly replyId: string | null;
  readonly streamed?: boolean;
}

export interface ViewCallPathTarget {
  readonly postId: string;
  readonly callId: string;
}

export type ViewItemMedia = Omit<ViewItemMediaKeyOptions, "nonce">;

export interface ViewLinks {
  readonly conversationPath: (target: ViewPathTarget, search?: string) => string;
  readonly conversationUrl: (postId: string) => string;
  readonly messagePath: (messageId: string, search?: string) => Option.Option<string>;
  readonly assetPath: (fileId: string) => string;
  readonly itemMediaPath: (media: ViewItemMedia) => Option.Option<string>;
  readonly avatarUrl: (identity: ActorIdentity) => string | null;
  readonly callUrl: (ref: ViewCallRef) => Option.Option<string>;
  readonly callRecapPath: (target: ViewCallPathTarget) => Option.Option<string>;
}

export interface ConnectViewLinksOptions {
  readonly connectionId: string;
  readonly key: string;
  readonly linkNonce: string;
}

export const connectViewLinks = ({ connectionId, key, linkNonce }: ConnectViewLinksOptions) => {
  const view = { connectionId, key };
  const conversationUrl = (postId: string) => connectConversationUrl({ shareUrl, ...view, postId });

  return {
    conversationPath: ({ postId, replyId }, search = "") =>
      Option.match(Option.fromNullable(postId), {
        onNone: () => `${connectViewPath(view)}${search}`,
        onSome: (conversationId) =>
          Option.match(Option.fromNullable(replyId), {
            onNone: () =>
              `${connectConversationPath({ ...view, postId: conversationId })}${search}`,
            onSome: (id) =>
              connectReplyPath({ ...view, postId: conversationId, replyId: id, search }),
          }),
      }),
    conversationUrl,
    messagePath: (messageId, search = "") =>
      Option.some(connectMessagePath({ ...view, messageId, search })),
    assetPath: (fileId) => viewAssetPath({ connectionId, linkNonce, fileId }),
    itemMediaPath: (media) => Option.some(viewItemMediaPath({ connectionId, linkNonce, ...media })),
    avatarUrl: (identity) =>
      pipe(
        identity.avatar,
        Option.map(
          ActorAvatar.$match({
            StorageKey: () =>
              connectAvatarPath({
                actorId: identity.id,
                key: deriveAvatarKey({ nonce: linkNonce, actorId: identity.id }),
              }),
            Url: ({ url }) => url,
            Toolkit: ({ slug }) => `/toolkit-logo/${encodeURIComponent(slug)}?v=2`,
          }),
        ),
        Option.getOrNull,
      ),
    callUrl: ({ postId, originCallId, summaryReady }) =>
      Option.some(
        summaryReady
          ? connectCallRecapUrl({ shareUrl, ...view, postId, callId: originCallId })
          : `${conversationUrl(postId)}#${connectCallAnchorId(originCallId)}`,
      ),
    callRecapPath: ({ postId, callId }) =>
      Option.some(connectCallRecapPath({ ...view, postId, callId })),
  } satisfies ViewLinks;
};

export interface ViewPathOptions {
  readonly context: ViewContext;
  readonly target: ViewPathTarget;
  readonly search?: string;
}

export const viewPath = ({ context, target, search }: ViewPathOptions) =>
  pipe(
    Option.fromNullable(target.replyId),
    Option.filter(() => target.streamed === true),
    Option.flatMap((messageId) => context.links.messagePath(messageId, search)),
    Option.getOrElse(() => context.links.conversationPath(target, search)),
  );
