<script lang="ts">
  import { Sidebar, setIsPhoneContext } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import AgentItem from "$lib/components/ui/sidebar/agents/AgentItem.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { useSidebarSections } from "$lib/preferences";

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };

  const RESPONDED_AT = new Date("2026-09-23T08:00:00.000Z").getTime();

  const AGENT_INITIATION = { id: "system-event-story", kind: "agent_initiation" };

  const ROWS = [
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

  const conversations = ROWS.map((row) => ({
    id: row.id,
    title: row.title,
    conversationType: "reintersect",
    memberId: SESSION.memberId,
    organizationId: SESSION.orgId,
    hasError: false,
    ongoingStreamId: null,
    generationRequestedAt: null,
    lastMessageAt: RESPONDED_AT,
    lastRespondedAt: RESPONDED_AT,
    lastRespondedById: row.lastRespondedById,
    systemEvents: row.systemEvents,
    readStates: row.read ? { lastReadAt: RESPONDED_AT, markedUnreadAt: null } : undefined,
    mutes: undefined,
    archivedAt: row.archived ? RESPONDED_AT : null,
    sharedWithMembers: [],
    sharedWithCircles: [],
  }));

  setContext(AUTH_CTX_KEY, SESSION);
  setIsPhoneContext();
  useSidebarSections().bindUser(SESSION.userId);

  const mutationResult = () => ({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  });

  const materialize = () => ({
    current: undefined,
    details: { type: "complete" },
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: SESSION,
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }),
    },
    mutate: mutationResult,
    destroyView: () => undefined,
    materialize,
  });
</script>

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
