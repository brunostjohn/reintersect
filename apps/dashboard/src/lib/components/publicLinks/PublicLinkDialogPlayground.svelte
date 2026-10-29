<script module lang="ts">
  export type PublicLinkStoryStatus = "loading" | "error" | "off" | "disabled" | "shared";
</script>

<script lang="ts">
  import type {
    PublicLinkEntry,
    PublicLinkKind,
    PublicLinkSource,
  } from "@reintersect/effect/publicLinks";
  import type { StoryAudienceKind } from "@reintersect/effect/schema";
  import { init } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import {
    type PublicLinkShape,
    PublicLinkShapeSchema,
  } from "@reintersect/effect/types/publicLink";
  import { Button } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Match, Option, Schema } from "effect";
  import { setContext } from "svelte";
  import {
    COMPLETE,
    ERRORED,
    type StoryZeroMutation,
    setStoryZero,
    UNKNOWN,
  } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PublicLinkDialog from "./PublicLinkDialog.svelte";

  interface Props {
    kind?: PublicLinkKind;
    status?: PublicLinkStoryStatus;
    includeReplies?: boolean;
    includePeople?: boolean;
    shape?: PublicLinkShape;
    newSince?: number;
    decisionChanged?: boolean;
    changedSince?: boolean;
    sharer?: string | null;
    title?: string;
    settleMs?: number | null;
    circleAdmin?: boolean;
    storyAudience?: StoryAudienceKind;
    storyOwnedByOther?: boolean;
    storyClosed?: boolean;
    externalCircle?: boolean;
  }

  interface StorySnapshot {
    readonly includeReplies: boolean;
    readonly includePeople: boolean;
    readonly shape: PublicLinkShape;
    readonly snapshotAt: number;
    readonly sharedBy: string;
    readonly count: number;
    readonly decisionId: string | null;
  }

  const {
    kind = "post",
    status = "shared",
    includeReplies = true,
    includePeople = false,
    shape = "outcome",
    newSince = 0,
    decisionChanged = false,
    changedSince = false,
    sharer = null,
    title = "Plan the Q4 launch review",
    settleMs = 1200,
    circleAdmin = false,
    storyAudience = "workspace",
    storyOwnedByOther = false,
    storyClosed = false,
    externalCircle = false,
  }: Props = $props();

  const VIEWER = "member-story";
  const SHARER = "member-sharer";
  const SNAPSHOT_AT = Date.now() - 26 * 60 * 60 * 1000;
  const MESSAGE_EVENTS = 2;
  const COUNT_AT_SNAPSHOT = {
    post: 4,
    decision: 0,
    agentChat: 12,
    passport: 34,
    chatMessage: 0,
    chatConversation: 18,
    story: 14,
  } satisfies Record<PublicLinkKind, number>;
  const ENTRY = {
    post: "post_menu",
    decision: "decision_menu",
    agentChat: "chat_share",
    passport: "passport_chrome",
    chatMessage: "message_menu",
    chatConversation: "conversation_menu",
    story: "story_header",
  } satisfies Record<PublicLinkKind, PublicLinkEntry>;
  const SOURCE_COLUMNS = {
    post: { teamId: "team-story", postId: "post-story" },
    decision: { teamId: "team-story", postId: "post-story" },
    agentChat: { agentConversationId: "conversation-story" },
    passport: { passportMemberId: VIEWER },
    chatMessage: { teamId: "team-story", messageId: "message-story" },
    chatConversation: { teamId: "team-story", postId: "post-story" },
    story: { storyId: "story-story" },
  } satisfies Record<PublicLinkKind, Record<string, string>>;

  const storyToken = init({ length: 43 });
  const decodeLinkArgs = Schema.decodeUnknownOption(
    Schema.Struct({
      includeReplies: Schema.Boolean,
      includePeople: Schema.optional(Schema.Boolean),
      shape: Schema.optional(PublicLinkShapeSchema),
    }),
  );

  const currentCount = $derived(
    COUNT_AT_SNAPSHOT[kind] + newSince * (kind === "agentChat" ? MESSAGE_EVENTS : 1),
  );
  const currentDecisionId = $derived(decisionChanged ? "decision-v2" : "decision-v1");
  const storyOwner = $derived.by(() => {
    if (storyAudience !== "agentChat" && storyAudience !== "member") return null;

    return storyOwnedByOther ? SHARER : VIEWER;
  });
  const source = $derived(
    Match.value(kind).pipe(
      Match.withReturnType<PublicLinkSource>(),
      Match.when("post", () => ({
        kind: "post",
        postId: "post-story",
        teamId: "team-story",
        replyCount: currentCount,
        unsupported: false,
      })),
      Match.when("decision", () => ({
        kind: "decision",
        postId: "post-story",
        teamId: "team-story",
        currentDecisionId,
        unsupported: false,
      })),
      Match.when("agentChat", () => ({
        kind: "agentChat",
        conversationId: "conversation-story",
        ownerMemberId: VIEWER,
        eventCount: currentCount,
      })),
      Match.when("passport", () => ({
        kind: "passport",
        memberId: VIEWER,
        nodeCount: currentCount,
      })),
      Match.when("chatMessage", () => ({
        kind: "chatMessage",
        messageId: "message-story",
        teamId: "team-story",
        editedAt: changedSince ? Date.now() : null,
        unsupported: false,
      })),
      Match.when("chatConversation", () => ({
        kind: "chatConversation",
        postId: "post-story",
        teamId: "team-story",
        messageCount: currentCount,
        cardRevision: COUNT_AT_SNAPSHOT.chatConversation + (changedSince ? 1 : 0),
        phaseChangedAt: 0,
        currentDecisionId: null,
        unsupported: false,
      })),
      Match.when("story", () => ({
        kind: "story",
        storyId: "story-story",
        teamId: storyAudience === "circle" ? "team-story" : null,
        audience: storyAudience,
        ownerMemberId: storyOwner,
        closed: storyClosed,
        docRevision: currentCount,
      })),
      Match.exhaustive,
    ),
  );

  const linkRow = (snapshot: StorySnapshot) => ({
    id: "link-story",
    organizationId: "organization-story",
    kind,
    token: storyToken(),
    title,
    teamId: null,
    postId: null,
    agentConversationId: null,
    passportMemberId: null,
    messageId: null,
    storyId: null,
    ...SOURCE_COLUMNS[kind],
    decisionId: snapshot.decisionId,
    includeReplies: snapshot.includeReplies,
    includePeople: snapshot.includePeople,
    shape: snapshot.shape,
    sourceCountAtSnapshot: snapshot.count,
    snapshotAt: snapshot.snapshotAt,
    createdAt: snapshot.snapshotAt,
    createdById: snapshot.sharedBy,
    createdBy: {
      id: snapshot.sharedBy,
      user: { name: snapshot.sharedBy === VIEWER ? "Bruno St John" : sharer, image: null },
    },
  });

  const initialRow = () =>
    status === "shared"
      ? linkRow({
          includeReplies: kind === "post" && includeReplies,
          includePeople: kind === "passport" && includePeople,
          shape,
          snapshotAt: SNAPSHOT_AT,
          sharedBy: sharer === null ? VIEWER : SHARER,
          count: COUNT_AT_SNAPSHOT[kind],
          decisionId: kind === "decision" ? "decision-v1" : null,
        })
      : undefined;

  let open = $state(true);
  let row = $state(initialRow());

  const settle = () =>
    settleMs === null
      ? new Promise<void>(() => undefined)
      : new Promise<void>((resolve) => setTimeout(resolve, settleMs));

  const snapshotNow = async ({ args }: StoryZeroMutation) => {
    await settle();
    row = Option.match(decodeLinkArgs(args), {
      onNone: () => row,
      onSome: (link) =>
        linkRow({
          includeReplies: link.includeReplies,
          includePeople: link.includePeople ?? row?.includePeople ?? false,
          shape: link.shape ?? row?.shape ?? "outcome",
          snapshotAt: Date.now(),
          sharedBy: VIEWER,
          count: currentCount,
          decisionId: kind === "decision" ? currentDecisionId : null,
        }),
    });
  };

  const mutate = (mutation: StoryZeroMutation) => {
    if (mutation.mutatorName !== "publicLinks.stop") return snapshotNow(mutation);

    row = undefined;
    return Promise.resolve();
  };

  const complete = (current: unknown) => ({ current, details: COMPLETE });

  const linkView = (current: unknown) => {
    if (status === "loading") return { current: undefined, details: UNKNOWN };
    if (status === "error") return { current: undefined, details: ERRORED };

    return complete(current);
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "publicLinks.forSource") return linkView(row);
    if (queryName === "publicLinks.forChat") {
      return linkView({ id: "conversation-story", publicLink: row });
    }
    if (queryName === "orgs.current") {
      return complete({ id: "organization-story", publicLinksEnabled: status !== "disabled" });
    }
    if (queryName === "publicLinks.circleRole") {
      return complete({ id: "team-member-story", role: circleAdmin ? "admin" : "member" });
    }
    if (queryName === "circles.byId") {
      return complete({
        id: "team-story",
        name: "Product",
        emoji: "🦊",
        external: externalCircle,
        kind: "chat",
      });
    }

    return complete(undefined);
  };

  setQueryClientContext(new QueryClient());
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(AUTH_CTX_KEY, { memberId: VIEWER, orgId: "organization-story", userId: "user-story" });
  setStoryZero(viewFor, mutate);
</script>

<div class="min-h-screen bg-background p-6 text-foreground">
  <Button variant="outline" onclick={() => (open = true)}>{m.public_links_menu_share()}</Button>
</div>

<PublicLinkDialog bind:open {source} entry={ENTRY[kind]} />
