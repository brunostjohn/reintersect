import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { REINTERSECT_REFERENCE_LABELS } from "@reintersect/effect/schema";
import { parseReintersectReferenceLocation } from "@reintersect/effect/schema/externalReferences";
import { proseText } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";

export const useReintersectReference = (
  reintersect: () => Pick<ReintersectReferenceDetails, "kind" | "identifier" | "url"> | undefined,
) => {
  const details = $derived(reintersect());
  const kind = $derived(details?.kind ?? "post");
  const id = $derived(details?.identifier ?? "");
  const location = $derived(details ? parseReintersectReferenceLocation(details.url) : undefined);
  const decisionPostId = $derived(location?.kind === "decision" ? location.postId : undefined);

  const postQuery = useZeroQuery(() =>
    details && kind === "post" ? queries.posts.reference({ postId: id }) : undefined,
  );
  const decisionQuery = useZeroQuery(() =>
    kind === "decision" && decisionPostId
      ? queries.decisions.byId({ decisionId: id, postId: decisionPostId })
      : undefined,
  );
  const agentQuery = useZeroQuery(() =>
    details && kind === "agent" ? queries.ai.conversation({ id }) : undefined,
  );
  const callQuery = useZeroQuery(() =>
    details && kind === "call" ? queries.calls.reference({ callId: id }) : undefined,
  );
  const kindQueries = {
    post: postQuery,
    decision: decisionQuery,
    agent: agentQuery,
    call: callQuery,
  };

  const status = $derived.by(() => {
    const query = kindQueries[kind];
    if (query.error) return "error";
    if (!details || query.notFound || (kind === "decision" && !decisionPostId)) return "private";
    if (query.current) return "ready";

    return "loading";
  });
  const noun = $derived(REINTERSECT_REFERENCE_LABELS[kind].toLowerCase());
  const title = $derived.by(() => {
    if (status !== "ready") return undefined;

    const post = postQuery.current;
    if (post)
      return proseText(post.title as JSONContent).trim() || REINTERSECT_REFERENCE_LABELS.post;

    const decision = decisionQuery.current;
    if (decision) return decision.titleText.trim() || undefined;

    const conversation = agentQuery.current;
    if (conversation) return conversation.title ?? REINTERSECT_REFERENCE_LABELS.agent;

    const call = callQuery.current;
    if (call)
      return (
        call.title?.trim() ||
        proseText(call.post?.title as JSONContent | undefined).trim() ||
        REINTERSECT_REFERENCE_LABELS.call
      );

    return undefined;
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
    get title() {
      return title;
    },
    get post() {
      return postQuery.current;
    },
    get decision() {
      return decisionQuery.current;
    },
    get conversation() {
      return agentQuery.current;
    },
    get call() {
      return callQuery.current;
    },
  };
};
