<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ConversationCore } from "./conversationCore.svelte";
  import PanelLeft from "@lucide/svelte/icons/panel-left";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { turnStateFixture } from "$lib/story/turnStateFixtures";
  import ConversationMobileTopbar from "./ConversationMobileTopbar.svelte";
  import ConversationTopbar from "./ConversationTopbar.svelte";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    surface?: "desktop" | "mobile";
    renaming?: boolean;
    origin?: "post" | "directMessage";
  }

  const {
    state = "populated",
    surface = "desktop",
    renaming = false,
    origin = "post",
  }: Props = $props();

  const person = (firstName: string, lastName: string) => ({
    firstName,
    lastName,
    image: null,
  });

  const populated = {
    id: "conversation-story",
    conversationType: "reintersect",
    title: "Plan the Q4 launch review with the product and growth circles before Friday's sync",
    memberId: "member-story",
    member: { id: "member-story", user: person("Bruno", "St John") },
    copiedFromId: "conversation-source",
    initiatedFromPostId: "post-story",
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
    readStates: null,
    mutes: null,
    lastRespondedAt: 1_758_600_000_000,
    lastRespondedById: null,
    ...turnStateFixture({ id: "conversation-story" }),
  };

  const fromDirectMessage = {
    ...populated,
    title: "Write up the launch notes",
    copiedFromId: null,
    initiatedFromPostId: null,
    initiatedFromDirectMessageId: "message-story",
    sharedWithCircles: [],
  };

  const directMessage = {
    id: "message-story",
    fromMemberId: "member-story",
    toMemberId: "member-ada",
    fromMember: { id: "member-story", user: person("Bruno", "St John") },
    toMember: { id: "member-ada", user: person("Ada", "Lovelace") },
  };

  const conversation = $derived.by(() => {
    if (state === "populated") return origin === "directMessage" ? fromDirectMessage : populated;
    if (state === "empty") {
      return {
        ...populated,
        title: null,
        copiedFromId: null,
        initiatedFromPostId: null,
        sharedWithMembers: [],
        sharedWithCircles: [],
      };
    }

    return undefined;
  });

  const details = $derived.by(() => {
    if (state === "loading") return UNKNOWN;
    if (state === "error") return ERRORED;

    return COMPLETE;
  });

  const post = {
    id: "post-story",
    title: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Launch review agenda" }] }],
    },
    team: { slug: "product" },
  };
  const posts = $derived(state === "populated" ? [post] : []);

  const core = $derived({
    conversationId: populated.id,
    convo: { current: conversation },
  } as unknown as ConversationCore);

  const startRenaming: Attachment<HTMLElement> = (node) => {
    if (!renaming) return;

    node.querySelector("h1 button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    node.querySelector("h1")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  };

  if (untrack(() => surface) === "mobile") setIsPhoneContext();
  setContext(AUTH_CTX_KEY, { memberId: "member-story" });
  setStoryZero((queryName) => {
    if (queryName === "people.messageWithPeople") return { current: directMessage, details };

    return { current: queryName === "posts.recent" ? posts : conversation, details };
  });
</script>

<Tooltip.Provider>
  {#if surface === "desktop"}
    <div class="relative h-40 w-full bg-background text-foreground" {@attach startRenaming}>
      <ConversationTopbar {core} />
      <p class="px-4 pt-4 text-sm text-muted-foreground">Transcript starts below the topbar.</p>
    </div>
  {:else}
    <div class="w-full max-w-[390px] bg-background text-foreground" {@attach startRenaming}>
      <div class="flex h-14 items-center border-b px-3">
        <span class="grid size-10 shrink-0 place-items-center rounded-full" aria-hidden="true">
          <PanelLeft class="size-4" />
        </span>
        <div class="flex min-w-0 flex-1 items-center gap-1 pl-1">
          <ConversationMobileTopbar {core} />
        </div>
      </div>
    </div>
  {/if}
</Tooltip.Provider>
