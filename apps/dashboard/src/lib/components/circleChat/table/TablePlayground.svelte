<script module lang="ts">
  import type { BoardSource } from "$lib/components/circleChat/board/boardColumns";
  import type { TableSource } from "./tableRows";
  import { ConversationPhaseSchema } from "@reintersect/effect/schema";
  import { Array, Option, Order, Schema } from "effect";
  import { page } from "$lib/components/circleChat/pane/paneStoryViews";

  type StoryRow = BoardSource & TableSource;

  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

  const ConversationArgs = Schema.Struct({
    phases: Schema.optional(Schema.Array(ConversationPhaseSchema)),
    circleStatusIds: Schema.optional(Schema.Array(Schema.String)),
    participant: Schema.optional(Schema.String),
    search: Schema.optional(Schema.String),
    sort: Schema.optional(Schema.Literal("titleText")),
    postId: Schema.optional(Schema.String),
  });

  const decodeArgs = Schema.decodeUnknownOption(ConversationArgs);

  const MemberArgs = Schema.Struct({
    search: Schema.optional(Schema.String),
    memberId: Schema.optional(Schema.String),
    limit: Schema.optional(Schema.Number),
  });

  const decodeMemberArgs = Schema.decodeUnknownOption(MemberArgs);

  const byId = Order.mapInput(Order.string, (row: StoryRow) => row.id);

  const SERVER_ORDERS = {
    lastMessageAt: Order.combine(
      Order.mapInput(Order.number, (row: StoryRow) => row.lastMessageAt),
      byId,
    ),
    titleText: Order.combine(
      Order.mapInput(Order.string, (row: StoryRow) => row.titleText),
      byId,
    ),
  };

  const weeksEarlier =
    (weeks: number) =>
    (row: StoryRow): StoryRow => ({
      ...row,
      id: `${row.id}-${weeks}`,
      titleText: `${row.titleText} ${weeks + 1}`,
      lastMessageAt: row.lastMessageAt - weeks * WEEK_MS,
      phaseChangedAt: row.phaseChangedAt - weeks * WEEK_MS,
      post: row.post && { ...row.post, id: `${row.post.id}-${weeks}` },
    });

  const repeated = (rows: ReadonlyArray<StoryRow>, count: number) =>
    Array.take(
      Array.appendAll(
        rows,
        Array.flatMap(Array.range(1, Math.ceil(count / rows.length)), (weeks) =>
          Array.map(rows, weeksEarlier(weeks)),
        ),
      ),
      count,
    );

  const matches = (row: BoardSource, args: unknown) =>
    Option.match(decodeArgs(args), {
      onNone: () => true,
      onSome: ({ phases, circleStatusIds, participant, search }) =>
        (phases === undefined || phases.includes(row.phase)) &&
        (circleStatusIds === undefined || circleStatusIds.includes(row.circleStatusId ?? "")) &&
        (participant === undefined ||
          row.members.some(
            ({ memberId, participant: inIt }) => inIt && memberId === participant,
          )) &&
        (search === undefined || row.titleText.toLowerCase().includes(search.toLowerCase())),
    });

  const serverPage = (rows: ReadonlyArray<StoryRow>, args: unknown) =>
    page(
      Array.sort(
        Array.filter(rows, (row) => matches(row, args)),
        SERVER_ORDERS[Option.getOrUndefined(decodeArgs(args))?.sort ?? "lastMessageAt"],
      ),
      args,
    );
</script>

<script lang="ts">
  import type { ViewStoryState } from "$lib/components/circleChat/board/viewStoryState";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import {
    LINE_HIDDEN_CARD,
    launchWeekCards,
    NOT_ENGAGED_CARD,
    STORY_PEOPLE,
    STORY_STATUSES,
    STORY_VIEWER_MEMBER_ID,
    withoutDecisionTitles,
    withStoryDecisions,
  } from "$lib/components/circleChat/board/boardStoryFixtures";
  import { STORY_MISSING, storyListView } from "$lib/components/circleChat/board/viewStoryState";
  import ChatStoryProvider, {
    CHAT_STORY_TEAM,
  } from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { memberIdOf, memberRow } from "$lib/story/chatPlayground/chatRowFixtures";
  import CircleTable from "./CircleTable.svelte";

  interface Props {
    theme?: StoryTheme;
    fixture?: ViewStoryState;
    statuses?: boolean;
    decisionTitles?: boolean;
    count?: number;
    notEngaged?: boolean;
    lineHidden?: boolean;
  }

  const {
    theme,
    fixture = "populated",
    statuses = false,
    decisionTitles = true,
    count,
    notEngaged = false,
    lineHidden = false,
  }: Props = $props();

  const launch = $derived([
    ...(notEngaged ? [NOT_ENGAGED_CARD] : []),
    ...(lineHidden ? [LINE_HIDDEN_CARD] : []),
    ...launchWeekCards({ statuses }),
  ]);
  const decided = $derived(withStoryDecisions(launch));
  const titled = $derived(decisionTitles ? decided : withoutDecisionTitles(decided));
  const rows = $derived(count === undefined ? titled : repeated(titled, count));
  const statusRows = $derived(statuses ? Object.values(STORY_STATUSES) : []);
  const circle = $derived({
    ...CHAT_STORY_TEAM,
    name: "Launch week",
    emoji: "🚀",
    kind: "chat",
    teamMembers: Array.filterMap(STORY_PEOPLE, (person) =>
      memberIdOf(person.id) === STORY_VIEWER_MEMBER_ID
        ? Option.none()
        : Option.some({
            id: `team-member-${person.id}`,
            memberId: memberIdOf(person.id),
            member: memberRow(person),
          }),
    ),
    bookmarks: [],
  });

  const members = $derived(circle.teamMembers);
  const lists = new Map<string, ReturnType<typeof storyListView>>();

  const listFor = (args: unknown) => {
    const key = JSON.stringify(args);
    const cached = lists.get(key);

    if (cached !== undefined) return cached;

    const built = storyListView(fixture, serverPage(rows, args));

    lists.set(key, built);

    return built;
  };

  const conversationFor = (args: unknown) => {
    const postId = Option.getOrUndefined(decodeArgs(args))?.postId;

    return { ...STORY_MISSING, current: rows.find((row) => row.id === postId) };
  };

  const memberPage = (args: unknown) => {
    const decoded = Option.getOrUndefined(decodeMemberArgs(args));
    const needle = decoded?.search?.trim().toLocaleLowerCase() ?? "";
    const matched = Array.filter(members, ({ member }) =>
      (member.user?.name ?? "").toLocaleLowerCase().includes(needle),
    );

    return storyListView("populated", Array.take(matched, decoded?.limit ?? matched.length));
  };

  const memberFor = (args: unknown) => {
    const memberId = Option.getOrUndefined(decodeMemberArgs(args))?.memberId;

    return { ...STORY_MISSING, current: members.find((member) => member.memberId === memberId) };
  };

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "circleChat.conversations") return listFor(args);
    if (queryName === "circleChat.conversation") return conversationFor(args);
    if (queryName === "circleChat.statuses") return storyListView("populated", statusRows);
    if (queryName === "circles.thisCircle") return { ...STORY_MISSING, current: circle };
    if (queryName === "circles.memberPage") return memberPage(args);
    if (queryName === "circles.memberRow") return memberFor(args);

    return STORY_MISSING;
  };
</script>

<ChatStoryProvider {viewFor} memberId={STORY_VIEWER_MEMBER_ID} {theme} width="main">
  <div
    class="h-[640px] overflow-hidden rounded-xl border border-border/70 max-md:h-[calc(100dvh-3rem)] max-md:rounded-none max-md:border-x-0"
    data-table-story=""
  >
    <CircleTable teamId={CHAT_STORY_TEAM.id} teamSlug={CHAT_STORY_TEAM.slug} />
  </div>
</ChatStoryProvider>
