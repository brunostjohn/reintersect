<script lang="ts">
  import { init } from "@paralleldrive/cuid2";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, type StoryZeroMutation, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { turnStateFixture } from "$lib/story/turnStateFixtures";
  import ShareConversationPopover from "./ShareConversationPopover.svelte";

  interface Props {
    shares?: "circle" | "circleAndMember" | "member" | "none";
    publicLink?: "on" | "off" | "workspaceOff";
    viewer?: "owner" | "participant";
  }

  const { shares = "circle", publicLink = "off", viewer = "owner" }: Props = $props();

  const OWNER = "member-story";
  const EVENT_COUNT = 12;
  const SNAPSHOT_AT = Date.now() - 26 * 60 * 60 * 1000;
  const storyToken = init({ length: 43 });

  const person = (firstName: string, lastName: string) => ({ firstName, lastName, image: null });

  const circleGrant = {
    teamId: "circle-product",
    permission: "read",
    team: { emoji: "🦊", name: "Product" },
  };
  const memberGrant = {
    memberId: "member-ada",
    permission: "readWrite",
    member: { id: "member-ada", user: person("Ada", "Lovelace") },
  };

  const conversation = $derived({
    id: "conversation-story",
    title: "Plan the Q4 launch review",
    memberId: OWNER,
    ...turnStateFixture({ id: "conversation-story", eventCount: EVENT_COUNT }),
    member: { id: OWNER, user: person("Bruno", "St John") },
    sharedWithCircles: shares === "circle" || shares === "circleAndMember" ? [circleGrant] : [],
    sharedWithMembers:
      shares === "member" || shares === "circleAndMember" || viewer === "participant"
        ? [memberGrant]
        : [],
  });

  const linkRow = (snapshotAt: number) => ({
    id: "link-story",
    kind: "agentChat",
    token: storyToken(),
    title: conversation.title,
    agentConversationId: conversation.id,
    includeReplies: false,
    decisionId: null,
    sourceCountAtSnapshot: EVENT_COUNT,
    snapshotAt,
    createdAt: snapshotAt,
    createdById: OWNER,
    createdBy: { id: OWNER, user: { name: "Bruno St John", image: null } },
  });

  let link = $state(untrack(() => publicLink) === "on" ? linkRow(SNAPSHOT_AT) : undefined);

  const mutate = ({ mutatorName }: StoryZeroMutation) => {
    link = mutatorName === "publicLinks.stop" ? undefined : linkRow(Date.now());
    return Promise.resolve();
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "publicLinks.forChat") {
      return { current: { ...conversation, publicLink: link }, details: COMPLETE };
    }
    if (queryName === "orgs.current") {
      return {
        current: { id: "organization-story", publicLinksEnabled: publicLink !== "workspaceOff" },
        details: COMPLETE,
      };
    }

    return { current: conversation, details: COMPLETE };
  };

  setQueryClientContext(new QueryClient());
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(AUTH_CTX_KEY, {
    memberId: untrack(() => viewer) === "owner" ? OWNER : memberGrant.memberId,
  });
  setStoryZero(viewFor, mutate);
</script>

<div class="w-full bg-background text-foreground">
  <div class="flex h-12 items-center justify-end gap-1 border-b border-border/70 px-3">
    <ShareConversationPopover conversationId="conversation-story" />
  </div>
</div>
