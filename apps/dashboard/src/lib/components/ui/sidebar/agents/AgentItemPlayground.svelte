<script lang="ts">
  import { Sidebar, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import AgentItem from "$lib/components/ui/sidebar/agents/AgentItem.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import { useSidebarSections } from "$lib/preferences";
  import { turnStateFixture } from "$lib/story/turnStateFixtures";

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };

  const RESPONDED_AT = new Date("2026-09-23T08:00:00.000Z").getTime();

  const AGENT_INITIATION = { id: "system-event-story", kind: "agent_initiation" };

  const APPROVAL_WINDOW_MS = 10 * 60_000;

  interface StoryRow {
    readonly id: string;
    readonly title: string;
    readonly systemEvents: typeof AGENT_INITIATION | undefined;
    readonly lastRespondedById: string;
    readonly read?: boolean;
    readonly archived?: boolean;
    readonly awaitingApproval?: boolean;
  }

  interface Props {
    awaitingApproval?: boolean;
    longTitles?: boolean;
  }

  const { awaitingApproval = false, longTitles = false }: Props = $props();

  const AWAITING_ROW: StoryRow = {
    id: "conversation-awaiting",
    title: "File the follow-ups in Linear",
    systemEvents: undefined,
    lastRespondedById: SESSION.memberId,
    read: true,
    awaitingApproval: true,
  };

  const ROWS: ReadonlyArray<StoryRow> = [
    {
      id: "conversation-initiated",
      title: "From your agent: a commitment is due today",
      systemEvents: AGENT_INITIATION,
      lastRespondedById: SESSION.memberId,
    },
    {
      id: "conversation-clarification",
      title: "From your agent: who is handing this role over?",
      systemEvents: AGENT_INITIATION,
      lastRespondedById: "member-teammate",
    },
    {
      id: "conversation-reply",
      title: "Pricing rethink",
      systemEvents: undefined,
      lastRespondedById: "member-teammate",
    },
    {
      id: "conversation-read",
      title: "Billing migration",
      systemEvents: undefined,
      lastRespondedById: SESSION.memberId,
      read: true,
    },
    {
      id: "conversation-archived",
      title: "Launch retro",
      systemEvents: undefined,
      lastRespondedById: SESSION.memberId,
      read: true,
      archived: true,
    },
  ];

  const pendingApproval = () => ({
    id: "approval-awaiting",
    status: "Pending",
    expiresAt: Date.now() + APPROVAL_WINDOW_MS,
  });

  const conversations = $derived(
    (awaitingApproval ? [AWAITING_ROW, ...ROWS] : ROWS).map((row) => ({
      id: row.id,
      title: longTitles
        ? `${row.title} — review the implementation and remaining follow-ups`
        : row.title,
      conversationType: "reintersect",
      memberId: SESSION.memberId,
      organizationId: SESSION.orgId,
      ...turnStateFixture({
        id: row.id,
        ongoingStreamId: row.awaitingApproval ? "stream-awaiting" : null,
      }),
      lastMessageAt: RESPONDED_AT,
      lastRespondedAt: RESPONDED_AT,
      lastRespondedById: row.lastRespondedById,
      systemEvents: row.systemEvents,
      readStates: row.read ? { lastReadAt: RESPONDED_AT, markedUnreadAt: null } : undefined,
      mutes: undefined,
      archivedAt: row.archived ? RESPONDED_AT : null,
      sharedWithMembers: [],
      sharedWithCircles: [],
      toolApprovals: row.awaitingApproval ? [pendingApproval()] : [],
    })),
  );

  setContext(AUTH_CTX_KEY, SESSION);
  setIsPhoneContext();
  useSidebarSections().bindUser(SESSION.userId);

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: "static", refetchOnWindowFocus: false } },
  });

  setStoryZero(() => ({ current: undefined, details: COMPLETE }), undefined, SESSION);
</script>

<QueryClientProvider client={queryClient}>
  <div class="w-72 bg-background p-2 text-foreground">
    <Sidebar.Provider class="min-h-0">
      <Sidebar.Content class="max-h-64">
        <SidebarSection sectionKey="agents" label="Agents">
          <Sidebar.Menu>
            {#each conversations as agent (agent.id)}
              <AgentItem agent={agent as never} />
            {/each}
          </Sidebar.Menu>
        </SidebarSection>
      </Sidebar.Content>
    </Sidebar.Provider>
  </div>
</QueryClientProvider>
