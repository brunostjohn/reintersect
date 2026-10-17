<script module lang="ts">
  export type ChatShareStoryStatus = "loading" | "error" | "empty" | "shared";
</script>

<script lang="ts">
  import type { PublicLinkKind } from "@reintersect/effect/publicLinks";
  import type { PublicLinkShape } from "@reintersect/effect/types/publicLink";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { init } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu, Tooltip } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Option, Schema } from "effect";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { postCountsFixture } from "$lib/story/turnStateFixtures";
  import ConversationPublicLink from "./ConversationPublicLink.svelte";
  import ConversationPublicLinkMarker from "./ConversationPublicLinkMarker.svelte";
  import ConversationShareMenuItem from "./ConversationShareMenuItem.svelte";
  import { provideCirclePublicLinks, useCirclePublicLinks } from "./circlePublicLinks.svelte";
  import MessagePublicLinkMarker from "./MessagePublicLinkMarker.svelte";
  import MessageShareMenuItem from "./MessageShareMenuItem.svelte";
  import PublicLinkHost from "./PublicLinkHost.svelte";

  interface Props {
    status?: ChatShareStoryStatus;
    shape?: PublicLinkShape;
    linksAllowed?: boolean;
    earlierPostLink?: boolean;
  }

  const {
    status = "shared",
    shape = "outcome",
    linksAllowed = true,
    earlierPostLink = false,
  }: Props = $props();

  const TEAM_ID = "team-story";
  const POST_ID = "post-story";
  const MESSAGE = { messageId: "message-story", editedAt: null };
  const SNAPSHOT_AT = Date.now() - 3 * 60 * 60 * 1000;

  const storyToken = init({ length: 43 });
  const decodeSourceArgs = Schema.decodeUnknownOption(Schema.Struct({ kind: Schema.String }));

  interface StoryLinkColumns {
    readonly kind: PublicLinkKind;
    readonly postId?: string;
    readonly messageId?: string;
    readonly shape?: PublicLinkShape;
  }

  const linkRow = (
    id: string,
    { kind, postId, messageId, shape: linkShape }: StoryLinkColumns,
  ) => ({
    id,
    organizationId: "organization-story",
    kind,
    token: storyToken(),
    title: "Pricing page copy",
    teamId: TEAM_ID,
    postId: postId ?? null,
    messageId: messageId ?? null,
    agentConversationId: null,
    passportMemberId: null,
    decisionId: null,
    includeReplies: false,
    includePeople: false,
    shape: linkShape ?? "outcome",
    sourceCountAtSnapshot: 18,
    snapshotAt: SNAPSHOT_AT,
    createdAt: SNAPSHOT_AT,
    createdById: "member-story",
    createdBy: { id: "member-story", user: { name: "Bruno St John", image: null } },
  });

  const messageLink = linkRow("link-message", {
    kind: "chatMessage",
    messageId: MESSAGE.messageId,
  });
  const conversationLink = $derived(
    earlierPostLink
      ? linkRow("link-post", { kind: "post", postId: POST_ID })
      : linkRow("link-conversation", { kind: "chatConversation", postId: POST_ID, shape }),
  );
  const cardRow = $derived({
    id: POST_ID,
    teamId: TEAM_ID,
    revision: 18,
    phaseChangedAt: SNAPSHOT_AT - 1000,
    post: {
      id: POST_ID,
      ...postCountsFixture({ id: POST_ID, commentCount: 18 }),
      currentDecisionId: null,
      appStreamId: null,
      author: earlierPostLink
        ? { id: "member-story", kind: "member" }
        : { id: "reintersect", kind: "agent" },
    },
  });

  const complete = (current: unknown) => ({ current, details: COMPLETE });

  const linksView = (current: unknown) => {
    if (status === "loading") return { current: undefined, details: UNKNOWN };
    if (status === "error") return { current: undefined, details: ERRORED };

    return complete(status === "shared" ? current : undefined);
  };

  const sourceLink = (args: unknown) =>
    Option.match(decodeSourceArgs(args), {
      onNone: () => undefined,
      onSome: ({ kind }) => {
        if (kind === "chatMessage") return messageLink;

        return kind === conversationLink.kind ? conversationLink : undefined;
      },
    });

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "publicLinks.circleLinks") {
      return status === "empty" ? complete([]) : linksView([messageLink, conversationLink]);
    }
    if (queryName === "publicLinks.forSource") return linksView(sourceLink(args));
    if (queryName === "circleChat.conversation") return complete(cardRow);
    if (queryName === "orgs.current") {
      return complete({ id: "organization-story", publicLinksEnabled: linksAllowed });
    }
    if (queryName === "circles.byId") {
      return complete({ id: TEAM_ID, name: "Product", emoji: "🦊", external: false, kind: "chat" });
    }

    return complete(undefined);
  };

  setQueryClientContext(new QueryClient());
  setContext(AUTH_CTX_KEY, {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  });
  setStoryZero(viewFor, () => Promise.resolve());
  provideCirclePublicLinks(() => TEAM_ID);

  const links = useCirclePublicLinks();
</script>

<Tooltip.Provider delayDuration={0}>
  <div class="flex min-h-screen flex-col gap-6 bg-background p-6 text-foreground">
    <section class="flex max-w-xl flex-col gap-2" data-testid="story-message">
      <div class="flex items-center gap-2">
        <span class="text-sm font-semibold">Ana Kim</span>
        <MessagePublicLinkMarker row={MESSAGE} />
        <span class="text-xs text-muted-foreground">10:42</span>
      </div>
      <p class="text-sm">Shipping Thursday works. I'll have the pricing copy in by Wednesday.</p>
    </section>

    <section
      class="flex max-w-xl items-center gap-3 rounded-xl border border-muted-foreground/20 px-4 py-3"
      data-testid="story-conversation-row"
    >
      <span class="min-w-0 flex-1 truncate text-sm font-medium">Pricing page copy</span>
      <ConversationPublicLinkMarker postId={POST_ID} />

      <DropdownContextMenu.Root>
        <DropdownContextMenu.Button>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              size="icon"
              class="size-8 shrink-0 text-muted-foreground"
              aria-label={m.common_a11y_conversation_actions()}
            >
              <Ellipsis class="size-4" />
            </Button>
          {/snippet}
        </DropdownContextMenu.Button>

        <DropdownContextMenu.Content
          dropdownAlign="end"
          mobileAccessibleLabel={m.common_a11y_conversation_actions()}
        >
          <MessageShareMenuItem row={MESSAGE} />
          <ConversationShareMenuItem
            postId={POST_ID}
            teamId={TEAM_ID}
            onShare={(source) => links?.share({ source, entry: "conversation_row_menu" })}
          />
        </DropdownContextMenu.Content>
      </DropdownContextMenu.Root>
    </section>

    <section class="flex max-w-xl items-center gap-2" data-testid="story-pane-header">
      <span class="text-[15px] font-semibold">Pricing page copy</span>
      <ConversationPublicLink postId={POST_ID} teamId={TEAM_ID} />
    </section>
  </div>
</Tooltip.Provider>

<PublicLinkHost />
