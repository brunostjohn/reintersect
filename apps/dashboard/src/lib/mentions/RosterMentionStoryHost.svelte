<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema";
  import type { MentionSuggestionItem } from "@reintersect/tiptap-svelte";
  import type { PersonRow } from "$lib/search/zeroInstant.svelte";
  import { m } from "@reintersect/copy/messages";
  import { createTiptap, setMentionAdapter, Tiptap } from "@reintersect/tiptap-svelte";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { Toaster, toast } from "svelte-sonner";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { STORY_LONG_NAME_MEMBERS } from "$lib/components/connect/roster/rosterStoryFixtures";
  import {
    isRosterMention,
    mergeRosterMentions,
    rosterMentionCandidates,
    userGroupMentionCandidates,
  } from "./rosterMentions";
  import { createMentionSearch } from "./searchMentions";

  type RosterMentionStoryMode = "populated" | "long-names" | "slow" | "held" | "resolves" | "fails";

  interface Props {
    mode?: RosterMentionStoryMode;
    provider?: ConnectChatProvider;
    query?: string;
  }

  const { mode = "populated", provider = "discord", query = "a" }: Props = $props();

  const RESOLVE_DELAY_MS = 1200;
  const SLOW_ROSTER_MS = 1500;

  const PEOPLE = [
    { id: "member-maya", subtitle: "Design systems", user: { name: "Maya Okafor", image: null } },
    { id: "member-theo", subtitle: "Platform", user: { name: "Theo Alvarez", image: null } },
  ] as unknown as PersonRow[];
  const ROSTER_ROWS = [
    {
      id: "row-ada",
      externalUserId: "1103",
      displayName: "Ada Lovelace",
      avatarUrl: "https://picsum.photos/seed/roster-ada/96/96",
      actorId: null,
      isBot: false,
    },
    {
      id: "row-alan",
      externalUserId: "1104",
      displayName: "Alan Turing",
      avatarUrl: null,
      actorId: null,
      isBot: false,
    },
    {
      id: "row-annie",
      externalUserId: "1105",
      displayName: "Annie Easley",
      avatarUrl: null,
      actorId: null,
      isBot: false,
    },
    {
      id: "row-alertbot",
      externalUserId: "1106",
      displayName: "Alertbot",
      avatarUrl: null,
      actorId: null,
      isBot: true,
    },
  ];
  const USER_GROUPS = [
    {
      externalGroupId: "S0ONCALL",
      handle: "alerts-oncall",
      displayName: "Alerts on-call",
      actorId: null,
    },
  ];

  const peer = $derived({
    id: "peer-story-chat",
    provider,
    displayName: "Acme",
    channelName: "general",
    rosterCount: ROSTER_ROWS.length,
    syncedAt: Date.UTC(2026, 9, 1),
    frozenAt: null,
    live: true,
  });
  const rows = $derived(
    mode === "long-names"
      ? STORY_LONG_NAME_MEMBERS.map((member) => ({ ...member, isBot: false }))
      : ROSTER_ROWS,
  );

  const roster = (search: string) => {
    const lower = search.toLocaleLowerCase();
    const matching = rows.filter(({ displayName }) =>
      displayName.toLocaleLowerCase().includes(lower),
    );
    const groups = USER_GROUPS.filter(
      ({ handle }) => provider === "slack" && handle.includes(lower),
    );
    const candidates = [
      ...rosterMentionCandidates({ peer, rows: matching }),
      ...userGroupMentionCandidates({ peer, groups }),
    ];

    if (mode !== "slow") return Promise.resolve(candidates);

    return new Promise<typeof candidates>((resolve) => {
      setTimeout(() => resolve(candidates), SLOW_ROSTER_MS);
    });
  };

  const resolveItem = (item: MentionSuggestionItem) => {
    if (!isRosterMention(item)) return undefined;
    if (mode === "held") return new Promise<MentionSuggestionItem | undefined>(() => undefined);
    if (mode === "fails") {
      toast.error(m.connect_roster_mention_failed({ name: item.text }));

      return Promise.resolve(undefined);
    }

    return new Promise<MentionSuggestionItem | undefined>((resolve) => {
      setTimeout(() => resolve({ ...item, id: `actor-${item.id}` }), RESOLVE_DELAY_MS);
    });
  };

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero(() => ({ current: [], details: COMPLETE }));
  const searchMembers = createMentionSearch({
    auth: { memberId: "member-story", meilisearchToken: undefined, userId: undefined },
    people: () => PEOPLE,
    circles: () => [],
    frecency: { scoreFor: () => 0 },
    imageResolver: () => undefined,
    agentConversationsEnabled: () => false,
  });

  setMentionAdapter({
    getDefaultItems: () => ({ items: [], loading: false }),
    search: async (search, options) => {
      const [items, candidates] = await Promise.all([
        searchMembers(search, options),
        roster(search.trim()),
      ]);

      return mergeRosterMentions({ items, candidates, query: search.trim() });
    },
    resolveItem,
  });

  const tiptap = createTiptap({ type: "comments" });

  const openSuggestions = () => {
    const timer = setTimeout(() =>
      tiptap.editor.chain().focus("end").insertContent(`@${query}`).run(),
    );

    return () => clearTimeout(timer);
  };
</script>

<main class="min-h-screen bg-background p-4 text-foreground sm:p-8">
  <section
    class="mx-auto max-w-xl rounded-xl border border-border/70 bg-muted/50 p-2 sm:p-4"
    {@attach openSuggestions}
  >
    <Tiptap controller={tiptap} />
  </section>
  <Toaster />
</main>
