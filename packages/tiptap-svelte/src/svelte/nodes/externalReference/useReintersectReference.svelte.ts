import type { ReintersectReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type { JSONContent } from "@tiptap/core";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import { m } from "@reintersect/copy/messages";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { REINTERSECT_REFERENCE_LABELS } from "@reintersect/effect/schema/connectorResources";
import { parseReintersectReferenceLocation } from "@reintersect/effect/schema/externalReferences";
import { proseText } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Option } from "effect";
import { callAnchorOfLink, callReferenceHeadline, callReferenceWhen } from "./callReference.ts";
import { useReferenceDataAdapter } from "./dataAdapter";
import { useReintersectTargets } from "./useReintersectTargets.svelte.ts";

const referenceStatusOf = (query: ReactiveQuery<unknown> | undefined) => {
  if (query === undefined || query.status === "notFound") return "private";
  if (query.status === "error") return "error";
  if (query.current !== undefined) return "ready";

  return "loading";
};

interface PrivateLabelOptions {
  readonly kind: ReintersectReferenceDetails["kind"];
  readonly noun: string;
}

const privateLabelOf = ({ kind, noun }: PrivateLabelOptions) =>
  kind === "person"
    ? m.editor_references_reintersect_person_unavailable()
    : m.editor_references_reintersect_private({ noun });

export const useReintersectReference = (
  reintersect: () => Pick<ReintersectReferenceDetails, "kind" | "identifier" | "url"> | undefined,
) => {
  const data = useReferenceDataAdapter();
  const details = $derived(reintersect());
  const kind = $derived(details?.kind ?? "post");
  const id = $derived(details?.identifier ?? "");
  const location = $derived(details ? parseReintersectReferenceLocation(details.url) : undefined);
  const decisionPostId = $derived(location?.kind === "decision" ? location.postId : undefined);

  const postQuery = data?.useReintersectPost?.(() =>
    details && kind === "post" ? { postId: id } : undefined,
  );
  const decisionQuery = data?.useReintersectDecision?.(() =>
    kind === "decision" && decisionPostId ? { decisionId: id, postId: decisionPostId } : undefined,
  );
  const agentQuery = data?.useReintersectConversation?.(() =>
    details && kind === "agent" ? { conversationId: id } : undefined,
  );
  const callQuery = data?.useReintersectCall?.(() =>
    details && kind === "call" ? { callId: id, anchor: callAnchorOfLink(details.url) } : undefined,
  );
  const messageQuery = data?.useReintersectMessage?.(() =>
    details && kind === "message" ? { messageId: id } : undefined,
  );
  const targets = useReintersectTargets(() => details);
  const kindQueries = {
    post: postQuery,
    decision: decisionQuery,
    agent: agentQuery,
    call: callQuery,
    message: messageQuery,
    get story() {
      return targets.storyQuery;
    },
    person: targets.personQuery,
    circle: targets.circleQuery,
  };

  const status = $derived.by(() => {
    if (!details || (kind === "decision" && !decisionPostId)) return "private";

    return referenceStatusOf(kindQueries[kind]);
  });
  const noun = $derived(REINTERSECT_REFERENCE_LABELS[kind].toLowerCase());
  const privateLabel = $derived(privateLabelOf({ kind, noun }));
  const callHeadline = $derived(
    status === "ready" && callQuery?.current ? callReferenceHeadline(callQuery.current) : undefined,
  );
  const callWhen = $derived(
    status === "ready" && callQuery?.current ? callReferenceWhen(callQuery.current) : undefined,
  );
  const messageTitle = $derived(
    messageQuery?.current?.id === id
      ? proseText(messageQuery.current.content as JSONContent).trim() ||
          REINTERSECT_REFERENCE_LABELS.message
      : undefined,
  );
  const title = $derived.by(() => {
    if (status !== "ready") return undefined;
    if (kind === "message") return messageTitle;

    const post = postQuery?.current;
    if (post)
      return Option.getOrElse(
        conversationTitleText({
          written: proseText(post.title as JSONContent),
          machine: post.aiGeneratedTitle,
        }),
        () => REINTERSECT_REFERENCE_LABELS.post,
      );

    const decision = decisionQuery?.current;
    if (decision) return decision.titleText.trim() || undefined;

    const conversation = agentQuery?.current;
    if (conversation) return conversation.title ?? REINTERSECT_REFERENCE_LABELS.agent;

    const call = callQuery?.current;
    if (call)
      return (
        call.title?.trim() ||
        Option.getOrElse(
          conversationTitleText({
            written: proseText(call.postTitle as JSONContent | undefined),
            machine: call.postAiGeneratedTitle,
          }),
          () => REINTERSECT_REFERENCE_LABELS.call,
        )
      );

    return targets.title;
  });

  return {
    get kind() {
      return kind;
    },
    get id() {
      return id;
    },
    get status() {
      return status;
    },
    get noun() {
      return noun;
    },
    get privateLabel() {
      return privateLabel;
    },
    get title() {
      return title;
    },
    get post() {
      return postQuery?.current;
    },
    get decision() {
      return decisionQuery?.current;
    },
    get conversation() {
      return agentQuery?.current;
    },
    get call() {
      return callQuery?.current;
    },
    get message() {
      return kind === "message" && status === "ready" && messageQuery?.current?.id === id
        ? messageQuery.current
        : undefined;
    },
    get story() {
      return status === "ready" ? targets.story : undefined;
    },
    get movedHref() {
      return targets.movedHref;
    },
    get person() {
      return status === "ready" ? targets.person : undefined;
    },
    get circle() {
      return status === "ready" ? targets.circle : undefined;
    },
    get callHeadline() {
      return callHeadline;
    },
    get callWhen() {
      return callWhen;
    },
  };
};
