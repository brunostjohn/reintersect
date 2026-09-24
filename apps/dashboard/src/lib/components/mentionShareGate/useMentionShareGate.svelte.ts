import type { JSONContent } from "@tiptap/core";
import type { MentionShareSurface } from "$lib/analytics";
import type { GatedConversation, MentionShareAudience } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { getMentionedAgentConversations } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { mutators, queries } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { analytics } from "$lib/analytics";
import { useAuthContext } from "$lib/components/authGuard/context";
import { gatedConversations, shareableConversations } from "./shareGate";

interface GateInputs {
  readonly audience: () => MentionShareAudience | undefined;
  readonly surface: MentionShareSurface;
}

export const useMentionShareGate = ({ audience, surface }: GateInputs) => {
  const z = useZero();
  const auth = useAuthContext();

  let open = $state(false);
  let sharing = $state(false);
  let failed = $state(false);
  let gated = $state<ReadonlyArray<GatedConversation>>([]);
  let settling = false;
  let resolveDecision: ((proceed: boolean) => void) | undefined;

  const settle = (proceed: boolean) => {
    const resolve = resolveDecision;
    resolveDecision = undefined;
    open = false;
    sharing = false;
    resolve?.(proceed);
  };

  const loadAccess = async (mentions: ReadonlyArray<{ id: string; title: string }>) => {
    const zero = z.current;
    if (!zero) return [];

    const rows = await Promise.all(
      mentions.map(async ({ id, title }) => {
        const conversation = await zero.run(queries.ai.conversation({ id }), { type: "complete" });
        if (!conversation) return;

        return {
          id: conversation.id,
          title: conversation.title ?? title,
          ownerMemberId: conversation.memberId,
          sharedMemberIds: (conversation.sharedWithMembers ?? []).map(({ memberId }) => memberId),
          sharedCircleIds: (conversation.sharedWithCircles ?? []).map(({ teamId }) => teamId),
        };
      }),
    );

    return rows.flatMap((row) => (row === undefined ? [] : [row]));
  };

  const shareOne = async (conversation: GatedConversation) => {
    const zero = z.current;
    if (!zero) return false;

    const grants = [
      ...conversation.missingMemberIds.map((memberId) =>
        zero.mutate(
          mutators.ai.addMemberShare({ id: createId(), conversationId: conversation.id, memberId }),
        ),
      ),
      ...conversation.missingTeamIds.map((teamId) =>
        zero.mutate(
          mutators.ai.addCircleShare({ id: createId(), conversationId: conversation.id, teamId }),
        ),
      ),
    ];
    const outcomes = await Promise.all(
      grants.map(async ({ server }) => (await server).type === "success"),
    );

    return outcomes.every((shared) => shared);
  };

  const review = async (content: JSONContent | null | undefined) => {
    const target = audience();
    if (!target) return true;

    const conversations = await loadAccess(getMentionedAgentConversations(content));
    const blocked = gatedConversations({
      audience: target,
      conversations,
      viewerMemberId: auth.memberId,
    });

    if (blocked.length === 0) return true;

    gated = blocked;
    failed = false;
    open = true;

    return await new Promise<boolean>((resolve) => {
      resolveDecision = resolve;
    });
  };

  return {
    get open() {
      return open;
    },
    get sharing() {
      return sharing;
    },
    get failed() {
      return failed;
    },
    get conversations() {
      return gated;
    },
    get audienceName() {
      return audience()?.name ?? "";
    },
    get canShare() {
      return shareableConversations(gated).length > 0;
    },
    shareAndContinue: async () => {
      if (sharing) return;

      const shareable = shareableConversations(gated);
      sharing = true;
      failed = false;
      const outcomes = await Promise.all(shareable.map(shareOne));
      sharing = false;

      if (!outcomes.every((shared) => shared)) {
        failed = true;
        return;
      }

      analytics.capture("agent_conversation_mention_share_gate_resolved", {
        conversation_count: shareable.length,
        decision: "shared",
        share_surface: surface,
      });
      settle(true);
    },
    continueWithoutSharing: () => {
      analytics.capture("agent_conversation_mention_share_gate_resolved", {
        conversation_count: gated.length,
        decision: "posted_without_sharing",
        share_surface: surface,
      });
      settle(true);
    },
    cancel: () => settle(false),
    guard: (content: JSONContent | null | undefined, send: () => void) => {
      if (getMentionedAgentConversations(content).length === 0) {
        send();
        return;
      }

      if (settling) return;

      settling = true;
      void review(content)
        .then((proceed) => {
          if (proceed) send();
        })
        .finally(() => {
          settling = false;
        });
    },
  };
};

export type MentionShareGateController = ReturnType<typeof useMentionShareGate>;
