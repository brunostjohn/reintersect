import type {
  ViewCircle,
  ViewConversation,
  ViewGate,
  ViewReply,
  ViewReplyPage,
} from "@reintersect/connect-svelte/types";
import type {
  ConnectConversationPathOptions,
  ConnectViewPathOptions,
} from "@reintersect/effect/schema/permalinkUrls";
import type { ConnectOgState } from "$lib/og/connectTypes";
import { viewerIndexTitle } from "@reintersect/connect-svelte/identity";
import { m } from "@reintersect/copy/messages";
import { connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
import { Array, Match, Option, pipe, String } from "effect";
import { connectMetaTags } from "$lib/connectMeta";
import {
  connectCircleOgPath,
  connectConversationOgPath,
  connectGateLine,
  connectGateTitle,
  connectStateOgAlt,
} from "$lib/connectOg";
import { connectExcerpt } from "$lib/og/connectExcerpt";
import { connectConversationPagePath } from "./links";

const sharedBy = (circle: ViewCircle) =>
  Option.match(
    Array.findFirst(circle.peers, ({ status }) => status !== "disconnected"),
    {
      onNone: () => m.connect_og_circle_shared({ host: circle.hostWorkspaceName }),
      onSome: (peer) =>
        m.connect_og_circle_shared_with({ host: circle.hostWorkspaceName, peer: peer.name }),
    },
  );

const circleDescription = (circle: ViewCircle) =>
  pipe(
    Option.fromNullable(circle.circleDescription),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => sharedBy(circle)),
  );

export interface ViewerIndexMetaOptions {
  readonly circle: ViewCircle;
  readonly view: ConnectViewPathOptions;
  readonly shareOrigin: string;
}

export const viewerIndexMeta = ({ circle, view, shareOrigin }: ViewerIndexMetaOptions) =>
  connectMetaTags({
    title: viewerIndexTitle(circle),
    description: circleDescription(circle),
    type: "website",
    shareOrigin,
    pagePath: connectViewPath(view),
    imagePath: connectCircleOgPath(view),
    imageAlt: connectGateTitle(circle.hostWorkspaceName),
  });

const permalinkReply = (pages: ReadonlyArray<ViewReplyPage>, replyId: string | null) =>
  pipe(
    Option.fromNullable(replyId),
    Option.flatMap((id) =>
      Array.findFirst(
        Array.flatMap(pages, ({ items }) => items),
        (row): row is ViewReply => row.kind === "reply" && row.id === id,
      ),
    ),
  );

export interface ViewerConversationMetaOptions {
  readonly circle: ViewCircle | undefined;
  readonly conversation: ViewConversation;
  readonly replies: ReadonlyArray<ViewReplyPage>;
  readonly path: ConnectConversationPathOptions;
  readonly replyId: string | null;
  readonly shareOrigin: string;
}

export const viewerConversationMeta = ({
  circle,
  conversation,
  replies,
  path,
  replyId,
  shareOrigin,
}: ViewerConversationMetaOptions) => {
  const { title } = conversation;
  const reply = permalinkReply(replies, replyId);
  const excerpt = Option.orElse(
    Option.flatMap(reply, ({ content }) => connectExcerpt(content)),
    () => connectExcerpt(conversation.content),
  );
  const fallback = circle === undefined ? title : sharedBy(circle);
  const permalinkId = Option.map(reply, ({ id }) => id);

  return connectMetaTags({
    title,
    description: Option.getOrElse(excerpt, () => fallback),
    type: "article",
    shareOrigin,
    pagePath: connectConversationPagePath({ ...path, replyId: Option.getOrNull(permalinkId) }),
    imagePath: connectConversationOgPath({ ...path, replyId: permalinkId }),
    imageAlt: circle === undefined ? title : connectGateTitle(circle.hostWorkspaceName),
  });
};

export type ViewerMetaState = Extract<
  ConnectOgState,
  "linkInvalid" | "conversationMissing" | "callMissing"
>;

const stateCopy = Match.type<ViewerMetaState>().pipe(
  Match.when("linkInvalid", () => ({
    title: m.connect_og_link_invalid_title(),
    description: m.connect_viewer_invalid_hint(),
  })),
  Match.when("conversationMissing", () => ({
    title: m.connect_og_conversation_missing_title(),
    description: m.connect_og_conversation_missing_detail(),
  })),
  Match.when("callMissing", () => ({
    title: m.connect_og_call_missing_title(),
    description: m.connect_og_call_missing_detail(),
  })),
  Match.exhaustive,
);

export interface ViewerStateMetaOptions {
  readonly state: ViewerMetaState;
  readonly pagePath: string;
  readonly imagePath: string;
  readonly shareOrigin: string;
}

export const viewerStateMeta = ({ state, ...page }: ViewerStateMetaOptions) =>
  connectMetaTags({
    ...stateCopy(state),
    ...page,
    type: "website",
    imageAlt: connectStateOgAlt(state),
  });

export interface ViewerGateMetaOptions {
  readonly gate: ViewGate;
  readonly pagePath: string;
  readonly imagePath: string;
  readonly shareOrigin: string;
}

export const viewerGateMeta = ({ gate, ...page }: ViewerGateMetaOptions) => {
  const title = connectGateTitle(gate.hostWorkspaceName);

  return connectMetaTags({
    ...page,
    title,
    description: connectGateLine(gate.provider),
    type: "website",
    imageAlt: title,
  });
};
