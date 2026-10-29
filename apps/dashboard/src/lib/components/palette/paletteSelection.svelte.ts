import type { PalettePhase } from "$lib/search/state.svelte";
import type { FileSearchResult, ReplySearchResult, SearchResult } from "$lib/search/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import {
  chatMessagePath,
  formatMessagePermalinkHash,
  formatReplyPermalinkHash,
  videoMomentSearch,
} from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { Match } from "effect";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { analytics } from "$lib/analytics";
import { useStartAgentConversation } from "$lib/components/agents/hooks/useStartAgentConversation.svelte";
import { dialogHandoff } from "$lib/components/dialogHandoff.svelte";
import { storyPath } from "$lib/components/stories/storiesPage";
import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";
import { useZeroMutation } from "$lib/components/zero";
import {
  callRecapMessageHref,
  callRecapSegmentHref,
  callRecapTranscriptHref,
} from "$lib/memory/callSource";
import { assetDestination, conversationPath } from "$lib/search/assetDestination";
import { openUrlInNewContext } from "$lib/utils";
import { paletteState } from "./paletteState.svelte";

export interface SelectResultOptions {
  query: string;
  phase: PalettePhase;
}

const PAGED_PART_KINDS: ReadonlySet<string> = new Set(["page", "slide"]);

const videoDestination = ({
  id,
  postId,
  circleSlug,
  commentId,
  commentParentId,
  conversationId,
  part,
}: FileSearchResult) => {
  const momentMs = part?.kind === "segment" ? (part.startMs ?? 0) : undefined;
  const search = videoMomentSearch({ fileUploadId: id, timeMs: momentMs ?? 0 });

  if (postId && circleSlug) {
    const hash = commentId
      ? formatReplyPermalinkHash({ replyId: commentId, parentReplyId: commentParentId })
      : "";

    return `${conversationPath(circleSlug, postId)}${search}${hash}`;
  }
  if (commentId && circleSlug)
    return chatMessagePath({ messageId: commentId, teamSlug: circleSlug });
  if (conversationId) {
    const path = resolve(`/agents/${conversationId}`);

    return momentMs === undefined ? path : `${path}${search}`;
  }

  return undefined;
};

const fileDestination = (result: FileSearchResult) =>
  result.assetKind === "video" || result.part?.kind === "segment"
    ? videoDestination(result)
    : assetDestination({
        ...result,
        page:
          result.part && PAGED_PART_KINDS.has(result.part.kind) ? result.part.number : undefined,
      });

const replyDestination = ({ id, postId, parentReplyId, circleSlug, chat }: ReplySearchResult) => {
  if (!circleSlug) return undefined;
  if (chat || postId === undefined) return chatMessagePath({ messageId: id, teamSlug: circleSlug });

  return `${conversationPath(circleSlug, postId)}${formatReplyPermalinkHash({ replyId: id, parentReplyId })}`;
};

export const destinationOf = (result: SearchResult) =>
  Match.value(result).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ id, circleSlug }) => (circleSlug ? conversationPath(circleSlug, id) : undefined),
      reply: replyDestination,
      decision: ({ postId, circleSlug }) =>
        circleSlug ? conversationPath(circleSlug, postId) : undefined,
      member: ({ id }) => resolve(`/people/${id}`),
      circle: ({ slug }) => resolve(`/circles/${slug}`),
      file: fileDestination,
      agentConversation: ({ id }) => resolve(`/agents/${id}`),
      call: ({ id, postId, circleSlug, mirrored }) =>
        mirrored
          ? `${conversationPath(circleSlug, postId)}?call=${id}`
          : callRecapSegmentHref({
              callId: id,
              postId,
              seq: null,
              source: "search",
              teamSlug: circleSlug,
            }),
      callTurn: ({ callId, postId, moment, circleSlug }) =>
        Match.value(moment).pipe(
          Match.discriminator("part")("chat", ({ messageId }) =>
            callRecapMessageHref({
              callId,
              postId,
              messageId,
              source: "search",
              teamSlug: circleSlug,
            }),
          ),
          Match.discriminator("part")("turn", ({ seq }) =>
            callRecapTranscriptHref({
              callId,
              postId,
              seq,
              source: "search",
              teamSlug: circleSlug,
            }),
          ),
          Match.discriminator("part")("summary", ({ seq }) =>
            callRecapSegmentHref({ callId, postId, seq, source: "search", teamSlug: circleSlug }),
          ),
          Match.exhaustive,
        ),
      link: ({ url }) => url,
      importedMessage: ({ id, postId, circleSlug, provider }) =>
        postId
          ? conversationPath(circleSlug, postId)
          : `${resolve(`/circles/${circleSlug}/${provider}`)}${formatMessagePermalinkHash(id)}`,
      directMessage: ({ id, partnerId }) =>
        `${resolve(`/people/${partnerId}`)}${formatMessagePermalinkHash(id)}`,
      appObject: ({ url }) => url,
      story: ({ id }) => storyPath(id),
      action: () => undefined,
      askAgent: () => undefined,
    }),
  );

export const selectionRecordOf = (result: SearchResult) =>
  Match.value(result).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ id }) => ({ type: "post" as const, postId: id }),
      reply: ({ postId }) => (postId ? { type: "post" as const, postId } : null),
      decision: ({ decisionId, postId }) => ({
        type: "decision" as const,
        postId,
        ...(decisionId ? { decisionId } : {}),
      }),
      member: ({ id }) => ({ type: "member" as const, memberId: id }),
      circle: ({ id }) => ({ type: "circle" as const, circleId: id }),
      file: ({ id, postId }) => ({
        type: "file" as const,
        fileUploadId: id,
        ...(postId ? { postId } : {}),
      }),
      agentConversation: ({ id }) => ({
        type: "agent_conversation" as const,
        agentConversationId: id,
      }),
      call: ({ postId }) => ({ type: "post" as const, postId }),
      callTurn: ({ postId }) => ({ type: "post" as const, postId }),
      link: () => ({ type: "link" as const }),
      importedMessage: ({ postId }) => (postId ? { type: "post" as const, postId } : null),
      directMessage: () => null,
      appObject: ({ appId }) => ({ type: "app_object" as const, appId }),
      story: () => null,
      action: ({ id }) => ({ type: "action" as const, actionId: id }),
      askAgent: () => null,
    }),
  );

export const useSelectResult = () => {
  const agent = useStartAgentConversation({
    enabled: () => paletteState.everOpened,
    autoShare: "share",
  });
  const recordSearch = useZeroMutation(() => ({ mutator: mutators.searches.create }));

  const record = async (result: SearchResult, query: string) => {
    const selection = selectionRecordOf(result);

    if (selection === null) return;

    await recordSearch.mutate({
      ...selection,
      id: createId(),
      query: query.trim(),
      surface: "palette",
      createdAt: Date.now(),
    });
  };

  const askAgent = async ({ query, phase }: SelectResultOptions) => {
    if (query.trim().length === 0) {
      await goto(resolve("/agents"));
      return;
    }

    const outcome = await agent.start(query, phase === "idle" ? "instant" : phase);

    if (outcome === "no_model") {
      await goto(`${resolve("/agents")}?${new URLSearchParams({ prompt: query })}`);
      providerConnection.open = true;
    }
    if (outcome === "failed") toast.error(m.palette_start_agent_chat_failed());
  };

  const run = async (result: SearchResult, options: SelectResultOptions) => {
    dialogHandoff.settle();

    if (result.kind === "action") {
      paletteState.close();
      result.run();
      await record(result, options.query);
      return;
    }

    if (result.kind === "askAgent") {
      paletteState.close();
      await askAgent(options);
      return;
    }

    if (result.kind === "link" || result.kind === "appObject") {
      openUrlInNewContext(result.url);
      paletteState.close();
      await record(result, options.query);
      return;
    }

    const destination = destinationOf(result);

    if (result.kind === "importedMessage" && result.postId === undefined) {
      analytics.capture("import_archive_opened", { provider: result.provider, source: "search" });
    }
    if (result.kind === "story") {
      analytics.capture("story_opened", { story_id: result.id, from: "search" });
    }

    await record(result, options.query);
    paletteState.close();

    if (destination !== undefined) await goto(destination);
  };

  let pending = $state(false);

  const select = async (result: SearchResult, options: SelectResultOptions) => {
    if (pending) return;

    pending = true;

    try {
      await run(result, options);
    } finally {
      pending = false;
    }
  };

  return {
    get agent() {
      return agent;
    },
    select,
  };
};
