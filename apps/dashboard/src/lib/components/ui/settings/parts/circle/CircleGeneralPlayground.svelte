<script lang="ts">
  import type { CircleAgentLevel } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import { Toaster } from "@reintersect/ui";
  import { UpdateCircleEmojiArgsSchema } from "@reintersect/zero/mutations";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Schema } from "effect";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    STORY_SOURCE_CARDS,
    storyCircleNotes,
    storyOlderCircleNotes,
  } from "$lib/components/circleAgentNotepad/notepadStoryFixtures";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";

  interface Props {
    children: Snippet;
    emoji?: string;
    external?: boolean;
    kind?: "chat" | "posts" | "off";
    connection?: "slack" | "forum" | "ended";
    bannerImage?: string | null;
    description?: string | null;
    emojiFails?: boolean;
    level?: CircleAgentLevel | null;
    pool?: "usable" | "missing";
    notes?: "none" | "few" | "many" | "loading" | "error";
    connectedPeer?: boolean;
  }

  const {
    children,
    emoji: initialEmoji = "🎛️",
    external = false,
    kind = "chat",
    connection,
    bannerImage = null,
    description = "Design reviews, component decisions and the token roadmap.",
    emojiFails = false,
    level = null,
    pool = "usable",
    notes = "none",
    connectedPeer = false,
  }: Props = $props();

  const TEAM_ID = "cstorycircledesignsystems";
  const UPDATE_EMOJI = "team.updateEmoji";
  const DELETE_NOTE = "circleAgentNotepad.deleteNote";
  const EDIT_NOTE = "circleAgentNotepad.editNote";
  const STORY_CIRCLE = {
    id: TEAM_ID,
    slug: "design-systems",
    name: "Design systems",
    emoji: "🎛️",
    visibility: "public",
  } as const;
  const NOTES = [...storyCircleNotes(STORY_CIRCLE), ...storyOlderCircleNotes(STORY_CIRCLE)];
  const NOTE_COUNTS = { none: 0, few: 3, many: NOTES.length };

  const decodeEmojiArgs = Schema.decodeUnknownSync(UpdateCircleEmojiArgsSchema);
  const decodeNoteArgs = Schema.decodeUnknownSync(
    Schema.Struct({ id: Schema.String, text: Schema.optional(Schema.String) }),
  );
  const decodePostArgs = Schema.decodeUnknownSync(Schema.Struct({ postId: Schema.String }));

  let emoji = $state(untrack(() => initialEmoji));
  let deletedNotes = $state<ReadonlyArray<string>>([]);
  let editedNotes = $state<Readonly<Record<string, string>>>({});

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const appShell = setAppShellContext();

  const circle = () => ({
    id: TEAM_ID,
    slug: "design-systems",
    name: "Design systems",
    emoji,
    external,
    image: bannerImage,
    description,
    visibility: "public",
    joinPolicy: "open",
    kind: kind === "off" ? "chat" : kind,
    agentLevel: level,
    teamMembers: [],
  });

  const HOST_PEER = {
    id: "peer-story-host",
    kind: "reintersect",
    status: "active",
    chatChannelKind: null,
  };
  const PARTNER_PEERS = {
    slack: { id: "peer-story-partner", kind: "slack", status: "active", chatChannelKind: "text" },
    ended: { id: "peer-story-partner", kind: "slack", status: "revoked", chatChannelKind: "text" },
    forum: {
      id: "peer-story-partner",
      kind: "discord",
      status: "active",
      chatChannelKind: "forum",
    },
  };

  const PEER_STATE = { statusReason: null, disconnectedAt: null, updatedAt: 1 };
  const OWN_PEER = {
    ...PEER_STATE,
    id: HOST_PEER.id,
    kind: "reintersect",
    role: "host",
    status: "active",
    displayName: "Reintersect",
    avatarUrl: null,
    organizationId: STORY_ZERO_SESSION.orgId,
  };
  const SLACK_PEER = {
    ...PEER_STATE,
    id: "peer-story-partner",
    kind: "slack",
    role: "peer",
    status: "active",
    displayName: "Rocicorp",
    avatarUrl: null,
    organizationId: null,
  };

  const connectPeer = () =>
    connection === undefined
      ? null
      : { id: HOST_PEER.id, connection: { peers: [HOST_PEER, PARTNER_PEERS[connection]] } };

  const membership = () => ({
    id: "team-member-story",
    teamId: TEAM_ID,
    memberId: STORY_ZERO_SESSION.memberId,
    role: "owner",
    chatNotificationMode: "conversations",
    team: { id: TEAM_ID, kind, connectPeer: connectPeer() },
  });

  const notesView = () => {
    if (notes === "loading") return { current: undefined, details: UNKNOWN };
    if (notes === "error") return { current: undefined, details: ERRORED };

    return {
      current: Array.map(
        Array.filter(
          Array.take(NOTES, NOTE_COUNTS[notes]),
          ({ id }) => !Array.contains(deletedNotes, id),
        ),
        (note) => ({ ...note, text: editedNotes[note.id] ?? note.text }),
      ),
      details: COMPLETE,
    };
  };

  const viewFor = (queryName: string | undefined, args: unknown) => {
    switch (queryName) {
      case "circles.findBySlug":
      case "circles.thisCircle":
        return { current: circle(), details: COMPLETE };
      case "circleChat.membership":
        return { current: kind === "off" ? undefined : membership(), details: COMPLETE };
      case "connect.forCircle":
        return {
          current: connectedPeer
            ? { ...OWN_PEER, connection: { peers: [OWN_PEER, SLACK_PEER] } }
            : undefined,
          details: COMPLETE,
        };
      case "circleAgentNotepad.circleNotes":
        return notesView();
      case "circleChat.relatedCard":
        return {
          current: STORY_SOURCE_CARDS.find(({ id }) => id === decodePostArgs(args).postId),
          details: COMPLETE,
        };
      case "modelPool.status":
        return {
          current: {
            organizationId: STORY_ZERO_SESSION.orgId,
            claudeUsable: pool === "usable",
            codexUsable: false,
          },
          details: COMPLETE,
        };
      case "people.meMember":
        return { current: { id: STORY_ZERO_SESSION.memberId, role: "owner" }, details: COMPLETE };
      case "circles.meMember":
        return {
          current: { id: "team-member-story", teamId: TEAM_ID, role: "owner" },
          details: COMPLETE,
        };
      default:
        return { current: undefined, details: COMPLETE };
    }
  };

  setContext(AUTH_CTX_KEY, STORY_ZERO_SESSION);
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero(viewFor, ({ mutatorName, args }) => {
    switch (mutatorName) {
      case DELETE_NOTE:
        deletedNotes = [...deletedNotes, decodeNoteArgs(args).id];
        return Promise.resolve();
      case EDIT_NOTE: {
        const { id, text } = decodeNoteArgs(args);

        editedNotes = { ...editedNotes, [id]: text ?? "" };
        return Promise.resolve();
      }
      case UPDATE_EMOJI:
        if (emojiFails) return Promise.reject(new Error("Changing the emoji is unavailable"));

        ({ emoji } = decodeEmojiArgs(args));
        return Promise.resolve();
      default:
        return Promise.resolve();
    }
  });
</script>

<QueryClientProvider client={queryClient}>
  <main
    bind:this={appShell.mainContent}
    class="h-dvh overflow-y-auto overscroll-contain bg-background text-foreground"
  >
    {@render children()}
  </main>
  <Toaster />
</QueryClientProvider>
