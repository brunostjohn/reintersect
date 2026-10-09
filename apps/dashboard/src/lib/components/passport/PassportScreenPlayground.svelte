<script lang="ts">
  import type { PassportTheme, StoryMode } from "@reintersect/passport-svelte";
  import type { PassportState } from "$lib/components/passport/data/types";
  import { init } from "@paralleldrive/cuid2";
  import { PassportStoryFrame } from "@reintersect/passport-svelte/stories";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Option, Schema } from "effect";
  import { setContext } from "svelte";
  import { COMPLETE, type StoryZeroMutation, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PassportScreen from "./PassportScreen.svelte";

  interface Props {
    state: PassportState;
    theme?: PassportTheme;
    initialMode?: StoryMode;
    reducedMotion?: boolean;
    phone?: boolean;
    publicLinks?: "on" | "off";
    shared?: { includePeople: boolean };
  }

  const {
    state: passport,
    theme = "dark",
    initialMode,
    reducedMotion,
    phone,
    publicLinks = "on",
    shared,
  }: Props = $props();

  const SNAPSHOT_AT = Date.now() - 3 * 24 * 60 * 60 * 1000;
  const NEW_SINCE = 6;

  const storyToken = init({ length: 43 });
  const decodeLinkArgs = Schema.decodeUnknownOption(
    Schema.Struct({ includePeople: Schema.optional(Schema.Boolean) }),
  );

  const bearer = () =>
    passport.status === "ready"
      ? { memberId: passport.scene.bearer.memberId, name: passport.scene.bearer.name }
      : { memberId: "member-story", name: "" };
  const nodeCount = () => (passport.status === "ready" ? passport.scene.count : 0);

  const linkRow = (includePeople: boolean, snapshotAt: number) => ({
    id: "link-passport-story",
    organizationId: "organization-story",
    kind: "passport",
    token: storyToken(),
    title: bearer().name,
    teamId: null,
    postId: null,
    agentConversationId: null,
    passportMemberId: bearer().memberId,
    decisionId: null,
    includeReplies: false,
    includePeople,
    sourceCountAtSnapshot: Math.max(0, nodeCount() - NEW_SINCE),
    snapshotAt,
    createdAt: snapshotAt,
    createdById: bearer().memberId,
    createdBy: { id: bearer().memberId, user: { name: bearer().name, image: null } },
  });

  const initialRow = () => shared && linkRow(shared.includePeople, SNAPSHOT_AT);

  let row = $state(initialRow());

  const snapshotNow = (args: unknown) =>
    Option.match(decodeLinkArgs(args), {
      onNone: () => row,
      onSome: ({ includePeople }) =>
        linkRow(includePeople ?? row?.includePeople ?? false, Date.now()),
    });

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    row = mutatorName === "publicLinks.stop" ? undefined : snapshotNow(args);

    return Promise.resolve();
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "orgs.current") {
      return {
        current: { id: "organization-story", publicLinksEnabled: publicLinks === "on" },
        details: COMPLETE,
      };
    }
    if (queryName === "publicLinks.forSource") return { current: row, details: COMPLETE };

    return { current: undefined, details: COMPLETE };
  };

  setQueryClientContext(new QueryClient());
  setContext(AUTH_CTX_KEY, {
    memberId: bearer().memberId,
    orgId: "organization-story",
    userId: "user-story",
  });
  setStoryZero(viewFor, mutate);
</script>

<PassportStoryFrame {phone}>
  <PassportScreen
    state={passport}
    source="direct"
    {theme}
    {initialMode}
    {reducedMotion}
    onRetry={() => undefined}
    onClose={() => undefined}
  />
</PassportStoryFrame>
