<script lang="ts">
  import type { Snippet } from "svelte";
  import { Toaster } from "@reintersect/ui";
  import { UpdateCircleEmojiArgsSchema } from "@reintersect/zero/mutations";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Schema } from "effect";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

  interface Props {
    children: Snippet;
    emoji?: string;
    external?: boolean;
    kind?: "chat" | "posts" | "off";
    connection?: "slack" | "forum" | "ended";
    bannerImage?: string | null;
    description?: string | null;
    emojiFails?: boolean;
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
  }: Props = $props();

  const TEAM_ID = "cstorycircledesignsystems";
  const UPDATE_EMOJI = "team.updateEmoji";

  const decodeEmojiArgs = Schema.decodeUnknownSync(UpdateCircleEmojiArgsSchema);

  let emoji = $state(untrack(() => initialEmoji));

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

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

  const viewFor = (queryName: string | undefined) => {
    switch (queryName) {
      case "circles.findBySlug":
      case "circles.thisCircle":
        return { current: circle(), details: COMPLETE };
      case "circleChat.membership":
        return { current: kind === "off" ? undefined : membership(), details: COMPLETE };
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
    if (mutatorName !== UPDATE_EMOJI) return Promise.resolve();
    if (emojiFails) return Promise.reject(new Error("Changing the emoji is unavailable"));

    ({ emoji } = decodeEmojiArgs(args));

    return Promise.resolve();
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">{@render children()}</main>
  <Toaster />
</QueryClientProvider>
