<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { DecisionRevisionState } from "$lib/components/teams/postView/types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleDashed from "@lucide/svelte/icons/circle-dashed";
  import CircleSlash from "@lucide/svelte/icons/circle-slash";
  import History from "@lucide/svelte/icons/history";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { DecisionMentionCard } from "@reintersect/tiptap-svelte";
  import { Shimmer, Skeleton } from "@reintersect/ui";
  import { Option } from "effect";
  import { prefersReducedMotion } from "svelte/motion";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { IdentityName } from "$lib/components/identity";
  import DecisionViewer from "$lib/components/teams/postView/DecisionViewer.svelte";
  import {
    decisionDraftStageLabel,
    isDecisionDrafting,
  } from "$lib/components/teams/postView/decisionRunStages";
  import { useDecisionRevision } from "$lib/components/teams/postView/useDecisionRevision.svelte";
  import { useZero } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    run: NonNullable<QueryResultType<typeof queries.decisions.runById>>;
    live: boolean;
  }

  interface OutcomeLine {
    Icon: typeof CircleAlert;
    title?: string;
    detail: string;
  }

  const { run, live }: Props = $props();

  const z = useZero();
  const revision = useDecisionRevision(() => ({
    decisionId: run.resultDecisionId,
    postId: run.postId,
    active: run.status === "published",
    decision: run.decision,
  }));

  const view = $derived.by(() => {
    const { state } = revision;
    const latestRunId = run.post?.latestDecisionRunId ?? run.id;

    if (isDecisionDrafting(run.status)) return { kind: "drafting" } as const;
    if (run.status === "insufficient") return { kind: "insufficient" } as const;
    if (run.status === "failed") return { kind: "failed" } as const;
    if (run.status === "superseded" && latestRunId !== run.id) return { kind: "replaced" } as const;
    if (run.status === "superseded") return { kind: "cancelled" } as const;
    if (state.kind === "ready") return { kind: "decision", state } as const;
    if (state.kind !== "loading") return { kind: state.kind } as const;
    return { kind: "loading" } as const;
  });
  const askedBy = $derived.by(() => {
    if (run.requestedByMemberId === null) return m.circles_former_member();
    if (run.requestedByMemberId === z.context?.memberId) {
      return m.common_labels_you().toLocaleLowerCase();
    }

    return userDisplayName(run.requestedByMember?.user, "") || undefined;
  });
  const stage = $derived(
    Option.getOrElse(decisionDraftStageLabel(run.status), () =>
      m.circles_agent_decision_block_stage_publishing(),
    ),
  );

  const draft = $derived(view.kind === "drafting" ? { stage, askedBy } : undefined);
  let heldDraft = $state.raw<typeof draft>();
  let sawDraft = $state(false);
  const leaving = $derived(
    draft === undefined && heldDraft !== undefined && !prefersReducedMotion.current,
  );
  const shownDraft = $derived(draft ?? (leaving ? heldDraft : undefined));

  let viewerOpen = $state(false);
  let selectedDecisionId = $state<string | null>(null);

  $effect.pre(() => {
    if (draft === undefined) return;

    heldDraft = draft;
    sawDraft = true;
  });

  const dropHeldDraft = (event: AnimationEvent) => {
    if (event.target !== event.currentTarget) return;

    heldDraft = undefined;
  };

  const dropHeldDraftOnCancel = (node: HTMLElement) => {
    node.addEventListener("animationcancel", dropHeldDraft);

    return () => node.removeEventListener("animationcancel", dropHeldDraft);
  };

  const openDecision = (decisionId: string) => {
    selectedDecisionId = decisionId;
    viewerOpen = true;
  };
</script>

<!-- biome-ignore lint/a11y/useSemanticElements: a fieldset implies a form control group; this names a decision summary inside a reply -->
<div
  class="grid min-w-0"
  role="group"
  aria-label={m.common_labels_decision()}
  data-decision-run-status={run.status}
>
  {#if shownDraft}
    <div
      class={[
        "col-start-1 row-start-1 flex min-w-0 flex-col gap-0.5 self-start px-4 py-3",
        leaving && "pointer-events-none animate-out fade-out fill-mode-forwards duration-150",
      ]}
      aria-hidden={leaving ? "true" : undefined}
      data-decision-draft={leaving ? "leaving" : "active"}
      onanimationend={leaving ? dropHeldDraft : undefined}
      {@attach leaving ? dropHeldDraftOnCancel : undefined}
    >
      <p
        role={leaving ? undefined : "status"}
        aria-atomic="true"
        class="flex min-w-0 items-center gap-2 text-[13px] leading-5"
      >
        <Shimmer
          as="span"
          active={live && !leaving}
          class="shrink-0 font-medium text-muted-foreground"
        >
          {m.circles_agent_decision_block_drafting()}
        </Shimmer>
        <span class="min-w-0 truncate text-muted-foreground">{shownDraft.stage}</span>
      </p>
      <p class="truncate text-xs leading-5 text-muted-foreground">
        {m.circles_agent_decision_block_asked_by({ name: "" })}
        <IdentityName name={shownDraft.askedBy} />
      </p>
    </div>
  {/if}

  {#if view.kind !== "drafting"}
    <div
      class={[
        "col-start-1 row-start-1 min-w-0",
        sawDraft && "animate-message-reveal motion-reduce:animate-none",
      ]}
    >
      {#if view.kind === "loading"}
        <div
          role="status"
          aria-label={m.circles_agent_decision_block_loading()}
          class="flex flex-col gap-2 px-4 py-3"
        >
          <Skeleton class="h-4 w-4/5" />
          <Skeleton class="h-3 w-1/2" />
        </div>
      {:else if view.kind === "decision"}
        {@render decisionCard(view.state)}
      {:else if view.kind === "insufficient"}
        {@render outcome({
          Icon: CircleDashed,
          title: m.circles_decision_insufficient(),
          detail: run.failureReason || m.circles_decision_insufficient_reason(),
        })}
      {:else if view.kind === "failed"}
        {@render outcome({
          Icon: CircleAlert,
          title: m.circles_decision_failed(),
          detail: m.circles_agent_decision_block_failed_reason(),
        })}
      {:else if view.kind === "replaced"}
        {@render outcome({ Icon: History, detail: m.circles_agent_decision_block_replaced() })}
      {:else if view.kind === "cancelled"}
        {@render outcome({ Icon: CircleSlash, detail: m.circles_agent_decision_block_cancelled() })}
      {:else if view.kind === "error"}
        <p
          class="flex min-w-0 items-center gap-1.5 px-4 py-3 text-[13px] leading-5 text-muted-foreground"
        >
          <CircleAlert class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="min-w-0 truncate">{m.circles_agent_decision_block_error()}</span>
        </p>
      {:else}
        <p class="truncate px-4 py-3 text-[13px] leading-5 text-muted-foreground">
          {m.circles_agent_decision_block_unavailable()}
        </p>
      {/if}
    </div>
  {/if}
</div>

{#snippet outcome({ Icon, title, detail }: OutcomeLine)}
  <div
    role="status"
    aria-atomic="true"
    class="flex min-w-0 items-start gap-2 px-4 py-3 text-[13px] leading-5"
  >
    <span class="flex h-5 w-3.5 shrink-0 items-center justify-center text-muted-foreground">
      <Icon class="size-3.5" aria-hidden="true" />
    </span>
    <div class="min-w-0 flex-1">
      {#if title}
        <p class="font-medium text-foreground">{title}</p>
      {/if}
      <p class="line-clamp-3 break-words text-muted-foreground">{detail}</p>
    </div>
  </div>
{/snippet}

{#snippet decisionCard(state: Extract<DecisionRevisionState, { kind: "ready" }>)}
  {@const decision = state.decision}
  {@const currentDecisionId = state.currentDecisionId}
  <DecisionMentionCard
    variant="inline"
    title={decision.titleText}
    content={decision.document}
    createdAt={decision.createdAt}
    supersededAt={state.supersededAt}
    status={state.status}
    replyCount={decision.sourceRun?.commentCountAtResolve}
    contributors={decision.participants.map((participant) => ({
      id: participant.memberId,
      name: userDisplayName(participant.member?.user, "") || undefined,
      loading: !participant.member?.user,
      imageUrl: wrapApollo(participant.member?.user?.image),
      imageSrcset: buildAvatarSrcset({
        image: participant.member?.user?.image,
        imageTransformedAt: participant.member?.user?.imageTransformedAt,
      }),
    }))}
    currentResolverName={decision.post?.currentDecision?.resolvedBy?.user?.firstName ??
      undefined}
    onopen={() => openDecision(decision.id)}
    oncurrent={currentDecisionId ? () => openDecision(currentDecisionId) : undefined}
  />

  {#if run.post}
    <DecisionViewer
      decisionId={selectedDecisionId ?? decision.id}
      postId={run.postId}
      teamId={run.post.teamId}
      bind:open={viewerOpen}
      onselect={openDecision}
    />
  {/if}
{/snippet}
