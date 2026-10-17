<script lang="ts">
  import type { PersonRow } from "$lib/search/zeroInstant.svelte";
  import { createTiptap, setMentionAdapter, Tiptap } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Option, Schema } from "effect";
  import { setContext } from "svelte";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { provideRosterMentions } from "./rosterMentionScope.svelte";
  import { createMentionSearch } from "./searchMentions";

  type StoryCircleId =
    | "team-acme-discord"
    | "team-rocicorp-slack"
    | "team-product"
    | "team-partner-rei";

  interface Props {
    circle?: StoryCircleId | null;
  }

  const { circle = "team-acme-discord" }: Props = $props();

  const CIRCLES: ReadonlyArray<{ readonly id: StoryCircleId; readonly name: string }> = [
    { id: "team-acme-discord", name: "Acme partners" },
    { id: "team-rocicorp-slack", name: "Rocicorp launch" },
    { id: "team-product", name: "Product" },
    { id: "team-partner-rei", name: "REI partner" },
  ];
  const CHAT_PEERS: Readonly<Record<string, Record<string, unknown>>> = {
    "team-partner-rei": {
      id: "peer-partner-rei",
      teamId: "team-partner",
      kind: "reintersect",
      status: "active",
      displayName: "Partner workspace",
    },
    "team-acme-discord": {
      id: "peer-acme-discord",
      kind: "discord",
      status: "active",
      displayName: "Acme",
      chatChannelName: "general",
      rosterCount: 3,
      rosterSyncedAt: Date.UTC(2026, 9, 1),
      rosterFrozenAt: null,
    },
    "team-rocicorp-slack": {
      id: "peer-rocicorp-slack",
      kind: "slack",
      status: "active",
      displayName: "Rocicorp",
      chatChannelName: "launch",
      rosterCount: 2,
      rosterSyncedAt: Date.UTC(2026, 9, 1),
      rosterFrozenAt: null,
    },
  };
  const ROSTERS: Record<string, ReadonlyArray<string>> = {
    "peer-acme-discord": ["Ada Lovelace", "Adam Okoye", "Grace Hopper"],
    "peer-rocicorp-slack": ["Adaeze Nwosu", "Linus Berg"],
  };
  const PEOPLE = [
    { id: "member-maya", subtitle: "Design systems", user: { name: "Maya Adams", image: null } },
    { id: "member-theo", subtitle: "Platform", user: { name: "Theo Alvarez", image: null } },
  ] as unknown as PersonRow[];

  const RunRequestSchema = Schema.Struct({
    query: Schema.Struct({ queryName: Schema.String }),
    args: Schema.Struct({
      teamId: Schema.String,
      peerId: Schema.optional(Schema.String),
      search: Schema.optional(Schema.String),
    }),
  });

  // svelte-ignore state_referenced_locally
  let selected = $state<StoryCircleId | null>(circle);

  const rosterRows = (peerId: string, search: string) =>
    (ROSTERS[peerId] ?? [])
      .filter((name) => name.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
      .map((name, index) => ({
        id: `${peerId}-row-${index}`,
        externalUserId: `${peerId}-${index}`,
        displayName: name,
        avatarUrl: null,
        actorId: null,
      }));

  const run = (request: unknown) =>
    Promise.resolve(
      Option.match(Schema.decodeUnknownOption(RunRequestSchema)(request), {
        onNone: () => undefined,
        onSome: ({ query, args }) => {
          if (query.queryName === "connect.reintersectRoster") {
            return [{ id: "member-partner-ada", displayName: "Ada Partner", avatarUrl: null }];
          }
          if (query.queryName === "connect.roster") {
            return rosterRows(args.peerId ?? "", args.search ?? "");
          }

          const peer = CHAT_PEERS[args.teamId];

          return peer && { status: "active", connection: { peers: [peer] } };
        },
      }),
    );

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: { memberId: "member-story", orgId: "organization-story", userId: "user-story" },
    current: { run, preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }) },
    destroyView: () => undefined,
    materialize: () => ({
      current: undefined,
      details: COMPLETE,
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
    mutate: () => undefined,
  });
  setMentionAdapter({
    getDefaultItems: () => ({ items: [], loading: false }),
    search: createMentionSearch({
      auth: { memberId: "member-story", meilisearchToken: undefined, userId: undefined },
      people: () => PEOPLE,
      circles: () => [],
      frecency: { scoreFor: () => 0 },
      imageResolver: () => undefined,
      agentConversationsEnabled: () => false,
    }),
  });
  provideRosterMentions(() => selected ?? undefined);

  const contentEditor = createTiptap({ type: "posts", placeholder: "/ for commands" });
</script>

<main class="min-h-screen bg-background p-4 text-foreground sm:p-8">
  <section class="mx-auto max-w-xl space-y-3 rounded-xl border border-border/70 p-3 sm:p-4">
    <div class="flex flex-wrap gap-1.5">
      {#each CIRCLES as option (option.id)}
        <button
          type="button"
          aria-pressed={selected === option.id}
          class={cn(
            "rounded-md border px-2.5 py-1 text-[13px] transition-colors",
            selected === option.id ? "bg-muted font-medium" : "text-muted-foreground",
          )}
          onclick={() => (selected = option.id)}
        >
          {option.name}
        </button>
      {/each}
    </div>
    <div class="min-h-24 rounded-md border border-border/70 p-2" data-testid="story-post-editor">
      <Tiptap controller={contentEditor} />
    </div>
  </section>
</main>
