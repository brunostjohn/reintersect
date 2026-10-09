<script lang="ts">
  import { init } from "@paralleldrive/cuid2";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import {
    COMPLETE,
    ERRORED,
    type StoryZeroMutation,
    setStoryZero,
    UNKNOWN,
  } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import SharedAccessDialog from "./SharedAccessDialog.svelte";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    viewer?: "owner" | "guest";
    publicLink?: "on" | "off" | "workspaceOff";
  }

  const { state: shown = "populated", viewer = "owner", publicLink = "off" }: Props = $props();

  const OWNER = "member-owner";
  const EVENT_COUNT = 12;
  const SNAPSHOT_AT = Date.now() - 26 * 60 * 60 * 1000;
  const storyToken = init({ length: 43 });

  const person = (firstName: string, lastName: string) => ({ firstName, lastName, image: null });

  const populated = {
    id: "conversation-story",
    title: "Plan the Q4 launch review",
    memberId: OWNER,
    eventCount: EVENT_COUNT,
    member: { id: OWNER, user: person("Bruno", "St John") },
    sharedWithMembers: [
      {
        memberId: "member-ada",
        permission: "readWrite",
        member: { id: "member-ada", user: person("Ada", "Lovelace") },
      },
    ],
    sharedWithCircles: [
      {
        teamId: "circle-product",
        permission: "read",
        team: { emoji: "🚀", name: "Product" },
      },
    ],
  };

  const conversation = $derived.by(() => {
    if (shown === "populated") return populated;
    if (shown === "empty") return { ...populated, sharedWithMembers: [], sharedWithCircles: [] };

    return undefined;
  });
  const details = $derived.by(() => {
    if (shown === "loading") return UNKNOWN;
    if (shown === "error") return ERRORED;

    return COMPLETE;
  });

  const linkRow = (snapshotAt: number) => ({
    id: "link-story",
    kind: "agentChat",
    token: storyToken(),
    title: populated.title,
    agentConversationId: populated.id,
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
      return { current: conversation && { ...conversation, publicLink: link }, details };
    }
    if (queryName === "orgs.current") {
      return {
        current: { id: "organization-story", publicLinksEnabled: publicLink !== "workspaceOff" },
        details,
      };
    }

    return { current: conversation, details };
  };

  const memberId = untrack(() => viewer) === "owner" ? OWNER : "member-ada";

  setQueryClientContext(new QueryClient());
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(AUTH_CTX_KEY, { memberId });
  setStoryZero(viewFor, mutate);
</script>

<div class="h-80 w-full bg-background text-foreground">
  <SharedAccessDialog conversationId={populated.id} open />
</div>
