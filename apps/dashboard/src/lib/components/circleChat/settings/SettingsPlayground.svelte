<script module lang="ts">
  import type { CircleStatusIcon } from "@reintersect/effect/schema";
  import type { CircleChatStatusRow } from "@reintersect/zero";
  import {
    CreateCircleStatusArgsSchema,
    RemoveCircleStatusArgsSchema,
    RenameCircleStatusArgsSchema,
    ReviewStatusProposalArgsSchema,
    SetChatNotificationModeArgsSchema,
    SetCircleKindArgsSchema,
  } from "@reintersect/zero/mutations";
  import { Array, Option, Schema } from "effect";

  export type SettingsScene = "statuses" | "kind" | "notifications";

  export type StatusesFixture = "populated" | "proposals" | "long" | "none" | "loading" | "error";

  const decodeConversationArgs = Schema.decodeUnknownOption(
    Schema.Struct({ postId: Schema.String }),
  );

  type StatusPatch = Partial<Pick<CircleChatStatusRow, "label" | "icon" | "state">>;

  const iconPatch = (icon: CircleStatusIcon | null | undefined) =>
    icon === undefined ? {} : { icon };

  const whenDecoded = <A, I>(
    schema: Schema.Schema<A, I>,
    args: unknown,
    run: (value: A) => void,
  ) => {
    const decoded = Schema.decodeUnknownOption(schema)(args);

    if (Option.isSome(decoded)) run(decoded.value);
  };

  // i18n-ignore: a simulated server rejection that never renders
  const SAVE_REJECTED = "The server rejected the change";

  const LOCKED_KINDS = { slack: "chat", forum: "posts" } as const;

  const DISCONNECTED_PEER = {
    id: "peer-launch",
    kind: "reintersect",
    role: "peer",
    status: "disconnected",
    // i18n-ignore: story data for the other workspace's name
    displayName: "Globex",
    avatarUrl: null,
    organizationId: null,
    statusReason: null,
    disconnectedAt: Date.UTC(2026, 9, 4, 9, 0, 0),
    updatedAt: Date.UTC(2026, 9, 4, 9, 0, 0),
    connection: { peers: [] },
  };
</script>

<script lang="ts">
  import type { ChatNotificationMode, TeamKind } from "@reintersect/effect/schema";
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { SettingsStoryRole } from "./SettingsStoryProvider.svelte";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import { storyListView } from "$lib/components/circleChat/board/viewStoryState";
  import CircleSettingsPage from "$lib/components/ui/settings/parts/circle/CircleSettingsPage.svelte";
  import ChatNotificationModeSection from "./ChatNotificationModeSection.svelte";
  import CircleKindSection from "./CircleKindSection.svelte";
  import CircleStatusesSettings from "./CircleStatusesSettings.svelte";
  import SettingsStoryProvider from "./SettingsStoryProvider.svelte";
  import {
    SETTINGS_STORY_TEAM,
    STORY_ACTIVE_STATUSES,
    STORY_EXAMPLE_CONVERSATIONS,
    STORY_LONG_STATUSES,
    STORY_PROPOSALS,
  } from "./settingsStoryFixtures";

  interface Props {
    scene?: SettingsScene;
    role?: SettingsStoryRole;
    fixture?: StatusesFixture;
    kind?: TeamKind;
    mode?: ChatNotificationMode;
    failing?: boolean;
    readOnly?: boolean;
    connection?: keyof typeof LOCKED_KINDS;
    theme?: StoryTheme;
  }

  const {
    scene = "statuses",
    role = "owner",
    fixture = "proposals",
    kind: initialKind = "chat",
    mode: initialMode = "conversations",
    failing = false,
    readOnly = false,
    connection,
    theme,
  }: Props = $props();

  const initialRows = untrack(() => {
    if (fixture === "populated") return STORY_ACTIVE_STATUSES;
    if (fixture === "proposals") return [...STORY_ACTIVE_STATUSES, ...STORY_PROPOSALS];
    if (fixture === "long") return [...STORY_ACTIVE_STATUSES, ...STORY_LONG_STATUSES];

    return [];
  });

  let rows = $state<ReadonlyArray<CircleChatStatusRow>>(initialRows);
  let kind = $state<TeamKind>(untrack(() => initialKind));
  let mode = $state<ChatNotificationMode>(untrack(() => initialMode));

  const listState = $derived.by(() => {
    if (fixture === "loading" || fixture === "error") return fixture;
    if (fixture === "none") return "empty";

    return "populated";
  });

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "circleChat.statuses") return storyListView(listState, rows);
    if (queryName === "connect.forCircle") {
      return { current: readOnly ? DISCONNECTED_PEER : undefined, details: COMPLETE };
    }
    if (queryName !== "circleChat.conversation") return undefined;

    const postId = Option.getOrUndefined(decodeConversationArgs(args))?.postId;

    return {
      current: STORY_EXAMPLE_CONVERSATIONS.find((row) => row.id === postId),
      details: COMPLETE,
    };
  };

  const patchStatus = (statusId: string, patch: StatusPatch) => {
    rows = rows.map((row) => (row.id === statusId ? { ...row, ...patch } : row));
  };

  const appendStatus = ({ id, phase, label, icon }: typeof CreateCircleStatusArgsSchema.Type) => {
    const now = Date.now();

    rows = [
      ...rows,
      {
        id,
        teamId: SETTINGS_STORY_TEAM.id,
        phase,
        label,
        icon: icon ?? null,
        state: "active",
        examplePostIds: [],
        position: Array.reduce(rows, 0, (next, { position }) => Math.max(next, position + 1)),
        reviewedByMemberId: "member-ada",
        reviewedAt: now,
        proposedLabel: null,
        requestKey: null,
        createdAt: now,
        updatedAt: now,
      },
    ];
  };

  const apply = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName === "circleChat.createStatus") {
      whenDecoded(CreateCircleStatusArgsSchema, args, appendStatus);
    }
    if (mutatorName === "circleChat.renameStatus") {
      whenDecoded(RenameCircleStatusArgsSchema, args, ({ statusId, label, icon }) =>
        patchStatus(statusId, { label, ...iconPatch(icon) }),
      );
    }
    if (mutatorName === "circleChat.removeStatus") {
      whenDecoded(RemoveCircleStatusArgsSchema, args, ({ statusId }) =>
        patchStatus(statusId, { state: "removed" }),
      );
    }
    if (mutatorName === "circleChat.reviewStatusProposal") {
      whenDecoded(ReviewStatusProposalArgsSchema, args, ({ statusId, accept, icon }) =>
        patchStatus(
          statusId,
          accept ? { state: "active", ...iconPatch(icon) } : { state: "dismissed" },
        ),
      );
    }
    if (mutatorName === "team.setKind") {
      whenDecoded(SetCircleKindArgsSchema, args, (value) => {
        ({ kind } = value);
      });
    }
    if (mutatorName === "circleChat.setNotificationMode") {
      whenDecoded(SetChatNotificationModeArgsSchema, args, (value) => {
        ({ mode } = value);
      });
    }
  };

  const mutate = (mutation: StoryZeroMutation) => {
    if (failing) return Promise.reject(new Error(SAVE_REJECTED));

    apply(mutation);

    return Promise.resolve();
  };
</script>

<SettingsStoryProvider {viewFor} {mutate} {role} {theme}>
  {#if scene === "statuses"}
    <CircleStatusesSettings slug={SETTINGS_STORY_TEAM.slug} />
  {:else if scene === "kind"}
    <CircleSettingsPage
      slug={SETTINGS_STORY_TEAM.slug}
      title={m.common_labels_general()}
      description={m.settings_circle_general_description()}
    >
      <CircleKindSection
        teamId={SETTINGS_STORY_TEAM.id}
        circleName={SETTINGS_STORY_TEAM.name}
        {kind}
        lockedKind={connection === undefined ? undefined : LOCKED_KINDS[connection]}
      />
    </CircleSettingsPage>
  {:else}
    <CircleSettingsPage
      slug={SETTINGS_STORY_TEAM.slug}
      title={m.common_labels_notifications()}
      description={m.settings_circle_notifications_description()}
    >
      <ChatNotificationModeSection teamId={SETTINGS_STORY_TEAM.id} {mode} />
    </CircleSettingsPage>
  {/if}
</SettingsStoryProvider>
