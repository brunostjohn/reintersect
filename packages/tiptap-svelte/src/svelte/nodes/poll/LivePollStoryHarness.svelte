<script lang="ts">
  import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
  import { mutators } from "@reintersect/zero";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, setContext } from "svelte";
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

  interface StoryVote {
    memberId: string;
    optionId: string;
    member: { user: { name: string } };
  }

  interface StoryUpdates {
    closesAt?: number | null;
    closedAt?: number | null;
    firstVotedAt?: number | null;
    votes?: StoryVote[];
  }

  interface StoryMutation {
    mutator: { mutatorName: string };
    args: { pollId: string; optionIds?: readonly string[]; closesAt?: number | null };
  }

  const { scenario = "management" }: Props = $props();

  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const now = Date.now();
  let updates = $state<StoryUpdates>({});
  let edited = $state<Partial<PollAttrs>>({});
  const editing = $derived(["editable", "locked", "conflict"].includes(scenario));
  const attrs = $derived<PollAttrs>({
    ...POLL_STORY_ATTRS,
    closesAt: scenario === "expired" ? now - 60_000 : now + 86_400_000,
    ...edited,
  });
  const poll = $derived({
    ...POLL_STORY_ATTRS,
    options: POLL_STORY_ATTRS.options.map((option, position) => ({ ...option, position })),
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
            member: { user: { name: vote.name } },
          })),
    ...updates,
  });
  const editorAttrs = $derived(
    scenario === "conflict" && !edited.question
      ? { ...attrs, question: "Which afternoon should we use for the demo?" }
      : attrs,
  );

  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "poll-storybook",
    context: { memberId: "viewer", orgId: "story-org", userId: "story-user" },
    current: {},
    destroyView: () => undefined,
    materialize: () => ({
      get current() {
        return poll;
      },
      details: { type: "complete" },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
    mutateRaw: (request: StoryMutation) => {
      if (scenario === "rejected")
        return {
          client: Promise.resolve({ type: "success" }),
          server: Promise.resolve({
            type: "error",
            error: { type: "app", message: "The poll was closed before your response arrived." },
          }),
        };
      const name = request.mutator.mutatorName;
      if (name === mutators.poll.close.mutatorName) updates = { ...updates, closedAt: Date.now() };
      if (name === mutators.poll.reopen.mutatorName)
        updates = { ...updates, closedAt: null, closesAt: request.args.closesAt ?? null };
      if (name === mutators.poll.setDeadline.mutatorName)
        updates = { ...updates, closesAt: request.args.closesAt ?? null };
      if (name === mutators.poll.setResponse.mutatorName)
        updates = {
          ...updates,
          firstVotedAt: poll.firstVotedAt ?? Date.now(),
          votes: [
            ...poll.votes.filter((vote) => vote.memberId !== "viewer"),
            ...(request.args.optionIds ?? []).map((optionId) => ({
              memberId: "viewer",
              optionId,
              member: { user: { name: "You" } },
            })),
          ],
        };
      return {
        client: Promise.resolve({ type: "success" }),
        server: Promise.resolve({ type: "success" }),
      };
    },
  });
  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  <div class="min-h-96 w-full max-w-xl bg-background p-4 text-foreground">
    <LivePoll
      attrs={editorAttrs}
      editor={editing ? { onChange: (change) => edited = { ...edited, ...change } } : undefined}
    />
  </div>
</QueryClientProvider>
