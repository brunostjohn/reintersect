import type { QueryResultType } from "@reintersect/database/zero";
import type { ConversationNudgeKind } from "$lib/analytics/types";
import type { NudgeSignals } from "./nudgeTriggers";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { mutators, queries } from "@reintersect/zero";
import { postCounts } from "@reintersect/zero/helpers";
import { Array, Option, String } from "effect";
import { analytics } from "$lib/analytics";
import { useAuthContext } from "$lib/components/authGuard/context";
import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
import { useExecuteIntent } from "$lib/components/teams/postView/executeIntent.svelte";
import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
import { usePostExecuteState } from "$lib/components/teams/postView/postExecuteState.svelte";
import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { useOrgPermissions } from "$lib/hooks";
import { decideNudgeBody, resolveNudge } from "./nudgeTriggers";

type ThisPost = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

const shownNudges = new Set<string>();

export class ConversationNudgesState {
  readonly #post: () => ThisPost;
  readonly #auth = useAuthContext();
  readonly #decisions = usePostDecisionState();
  readonly #execute = usePostExecuteState();
  readonly #intent: ReturnType<typeof useExecuteIntent>;
  readonly #resolvedQuery = useZeroQuery(() => queries.decisions.resolvedByMe({ limit: 1 }));
  readonly #executedQuery = useZeroQuery(() => queries.ai.executedByMe({ limit: 1 }));
  readonly #workspaceDecisionsQuery = useZeroQuery(() =>
    queries.decisions.anyVisible({ limit: 1 }),
  );
  readonly #workspaceExecutionsQuery = useZeroQuery(() =>
    queries.ai.anyExecuteVisible({ limit: 1 }),
  );
  readonly #dismissalsQuery;
  readonly #dismissal = useZeroMutation(() => ({
    mutator: mutators.conversationNudges.dismiss,
    errorMessage: m.circles_nudge_hide_failed(),
  }));
  readonly #permissions = useOrgPermissions();
  readonly #others: readonly string[];
  readonly #includesMe: boolean;
  readonly #signals: NudgeSignals;
  readonly #nudge: ConversationNudgeKind | null;
  readonly #body: string;

  constructor(post: () => ThisPost) {
    this.#post = post;
    this.#intent = useExecuteIntent(() => ({
      postId: this.#execute.postId,
      teamId: this.#execute.teamId,
      source: "nudge",
      onOpenDialog: () => this.#execute.open({ source: "nudge" }),
    }));
    this.#dismissalsQuery = useZeroQuery(() =>
      queries.conversationNudges.dismissalsForPost({ postId: this.#post().id }),
    );
    this.#others = $derived(
      Array.filterMap(this.#post().topCommenters, (commenter) =>
        commenter.memberId === this.#auth.memberId
          ? Option.none<string>()
          : Option.liftPredicate(String.isNonEmpty)(userDisplayName(commenter.member?.user, "")),
      ),
    );
    this.#includesMe = $derived(
      Array.some(
        this.#post().topCommenters,
        (commenter) => commenter.memberId === this.#auth.memberId,
      ),
    );
    this.#signals = $derived({
      decisionsEnabled: this.#decisions.enabled,
      decided: this.#decisions.decided,
      pending: this.#decisions.pending,
      failed: this.#decisions.failed,
      hasLatestRun: Option.isSome(Option.fromNullable(this.#decisions.latestRun)),
      commentCount: postCounts(this.#post()).commentCount,
      topCommenterCount: this.#post().topCommenters.length,
      executeEnabled: this.#intent.enabled,
      hasExecutionOnPost: this.#post().memberAgentConversations.length > 0,
      activationReady:
        this.#resolvedQuery.complete &&
        this.#executedQuery.complete &&
        this.#workspaceDecisionsQuery.complete &&
        this.#workspaceExecutionsQuery.complete &&
        this.#dismissalsQuery.complete &&
        this.#permissions.query.complete,
      hasResolvedEver: (this.#resolvedQuery.current?.length ?? 0) > 0,
      hasExecutedEver: (this.#executedQuery.current?.length ?? 0) > 0,
      memberAgeMs: Date.now() - (this.#permissions.member?.createdAt ?? Date.now()),
      workspaceHasDecision: (this.#workspaceDecisionsQuery.current?.length ?? 0) > 0,
      workspaceHasExecution: (this.#workspaceExecutionsQuery.current?.length ?? 0) > 0,
      dismissedDecide: this.#isDismissed("decide"),
      dismissedExecute: this.#isDismissed("execute"),
      unpromotedApp: isUnpromotedAppConversation(this.#post()),
    });
    this.#nudge = $derived(resolveNudge(this.#signals));
    this.#body = $derived(decideNudgeBody({ names: this.#others, includesMe: this.#includesMe }));
  }

  #isDismissed(nudge: ConversationNudgeKind) {
    return Array.some(this.#dismissalsQuery.current ?? [], (row) => row.nudge === nudge);
  }

  get nudge() {
    return this.#nudge;
  }

  get body() {
    return this.#body;
  }

  get pending() {
    return this.#decisions.pending;
  }

  get blockedBy() {
    return this.#intent.blockedBy;
  }

  #properties(nudge: ConversationNudgeKind) {
    const { blockedBy } = this.#intent;

    return {
      nudge,
      post_id: this.#post().id,
      target_circle_id: this.#post().teamId,
      reply_count: postCounts(this.#post()).commentCount,
      top_commenter_count: this.#post().topCommenters.length,
      ...(blockedBy === undefined ? {} : { blocked_reason: blockedBy }),
    };
  }

  shown = (nudge: ConversationNudgeKind) => {
    const key = `${nudge}:${this.#post().id}`;
    if (shownNudges.has(key)) return;

    shownNudges.add(key);
    analytics.capture("conversation_nudge_shown", this.#properties(nudge));
  };

  decide = () => {
    analytics.capture("conversation_nudge_clicked", this.#properties("decide"));
    void this.#decisions.resolve({ mode: "resolve" }, "nudge");
  };

  execute = () => {
    analytics.capture("conversation_nudge_clicked", this.#properties("execute"));
    void this.#intent.request({ skipDialog: false });
  };

  connectPlan = () => {
    analytics.capture("conversation_nudge_clicked", this.#properties("execute"));
    providerConnection.open = true;
  };

  dismiss = (nudge: ConversationNudgeKind) => {
    analytics.capture("conversation_nudge_dismissed", this.#properties(nudge));
    void this.#dismissal.mutate({ postId: this.#post().id, nudge, dismissedAt: Date.now() });
  };
}

export const useConversationNudges = (post: () => ThisPost) => new ConversationNudgesState(post);
