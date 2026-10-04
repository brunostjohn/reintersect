<script lang="ts">
  import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
  import type { PollActionsOptions, PollData, PollDataAdapter, PollVoteData } from "./types";
  import { setPollActionsAdapter } from "./dataAdapter";
  import LivePoll from "./LivePoll.svelte";
  import { POLL_STORY_ATTRS, POLL_STORY_RESPONSES } from "./storyData";

  interface Props {
    scenario?:
      | "management"
      | "editable"
      | "locked"
      | "conflict"
      | "expired"
      | "closed"
      | "rejected";
  }

  interface StoryUpdates {
    closesAt?: number | null;
    closedAt?: number | null;
    firstVotedAt?: number | null;
    votes?: readonly PollVoteData[];
  }

  const { scenario = "management" }: Props = $props();

  const now = Date.now();
  let updates = $state<StoryUpdates>({});
  let edited = $state<Partial<PollAttrs>>({});
  let pending = $state(false);
  const editing = $derived(["editable", "locked", "conflict"].includes(scenario));
  const attrs = $derived<PollAttrs>({
    ...POLL_STORY_ATTRS,
    closesAt: scenario === "expired" ? now - 60_000 : now + 86_400_000,
    ...edited,
  });
  const poll = $derived<PollData>({
    question: POLL_STORY_ATTRS.question,
    options: POLL_STORY_ATTRS.options,
    allowMultiple: POLL_STORY_ATTRS.allowMultiple,
    createdByMemberId: "viewer",
    closedAt: scenario === "closed" ? now : null,
    closesAt: scenario === "expired" ? now - 60_000 : now + 86_400_000,
    firstVotedAt: scenario === "editable" ? null : now - 60_000,
    votes:
      scenario === "editable"
        ? []
        : POLL_STORY_RESPONSES.map((vote) => ({
            memberId: vote.memberId,
            optionId: vote.optionId,
            name: vote.name,
            imageUrl: undefined,
          })),
    ...updates,
  });
  const editorAttrs = $derived(
    scenario === "conflict" && !edited.question
      ? { ...attrs, question: "Which afternoon should we use for the demo?" }
      : attrs,
  );

  const data: PollDataAdapter = {
    selfMemberId: "viewer",
    usePoll: () => ({
      get current() {
        return poll;
      },
      status: "complete",
      stale: false,
      error: undefined,
      details: { source: "static" },
    }),
  };

  const settle = (apply: () => void) => {
    pending = true;
    queueMicrotask(() => {
      pending = false;
      apply();
    });
  };

  const respond = (optionIds: readonly string[], options: PollActionsOptions) => {
    options.onResponseStart();
    settle(() => {
      if (scenario === "rejected") {
        options.onResponseFailure();
        return;
      }

      updates = {
        ...updates,
        firstVotedAt: poll.firstVotedAt ?? Date.now(),
        votes: [
          ...poll.votes.filter((vote) => vote.memberId !== "viewer"),
          ...optionIds.map((optionId) => ({
            memberId: "viewer",
            optionId,
            name: "You",
            imageUrl: undefined,
          })),
        ],
      };
    });
  };

  setPollActionsAdapter({
    usePollActions: (_pollId, options) => ({
      get pending() {
        return pending;
      },
      respond: (optionIds) => respond(optionIds, options),
      setDeadline: (closesAt) =>
        settle(() => {
          updates = { ...updates, closesAt };
          options.onDeadlineSaved();
        }),
      close: () => settle(() => (updates = { ...updates, closedAt: Date.now() })),
      reopen: (closesAt) => settle(() => (updates = { ...updates, closedAt: null, closesAt })),
    }),
  });
</script>

<div class="min-h-96 w-full max-w-xl bg-background p-4 text-foreground">
  <LivePoll
    {data}
    attrs={editorAttrs}
    editor={editing ? { onChange: (change) => edited = { ...edited, ...change } } : undefined}
  />
</div>
