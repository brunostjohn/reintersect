<script module lang="ts">
  import { Schema } from "effect";
  import { FILE_TYPES } from "./filesModel";

  const ListArgs = Schema.Struct({
    id: Schema.optional(Schema.String),
    type: Schema.optional(Schema.Literal(...FILE_TYPES)),
    search: Schema.optional(Schema.String),
  });

  const decodeListArgs = Schema.decodeUnknownOption(ListArgs);
</script>

<script lang="ts">
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { FileSource } from "./filesModel";
  import type { StoryLinkRow } from "./linksStoryFixtures";
  import { Array, Option, Order } from "effect";
  import { untrack } from "svelte";
  import { STORY_VIEWER_MEMBER_ID } from "$lib/components/circleChat/board/boardStoryFixtures";
  import {
    STORY_MISSING,
    storyListView,
    type ViewStoryState,
  } from "$lib/components/circleChat/board/viewStoryState";
  import ChatStoryProvider, {
    CHAT_STORY_TEAM,
  } from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { page, view } from "$lib/components/circleChat/pane/paneStoryViews";
  import CircleFiles from "./CircleFiles.svelte";
  import { fileItem, fileType } from "./filesModel";
  import {
    STORY_ALL_ROWS,
    storyManyFiles,
    storyManyPhotos,
    storyPhotoDay,
    storySplitDay,
  } from "./filesStoryFixtures";
  import { STORY_LINK_ROWS, storyManyLinks } from "./linksStoryFixtures";

  interface Props {
    theme?: StoryTheme;
    fixture?: ViewStoryState;
    count?: number;
    photos?: number;
    day?: "split" | "photos";
  }

  const { theme, fixture = "populated", count = 0, photos = 0, day }: Props = $props();

  const CONTEXT = { viewerId: STORY_VIEWER_MEMBER_ID, teamSlug: CHAT_STORY_TEAM.slug };

  const oldestFirst = <Row extends { readonly id: string; readonly createdAt: number }>(
    rows: ReadonlyArray<Row>,
  ) =>
    Array.sort(
      rows,
      Order.combine(
        Order.mapInput(Order.number, ({ createdAt }: Row) => createdAt),
        Order.mapInput(Order.string, ({ id }: Row) => id),
      ),
    );

  const storyFiles = () => {
    if (day === "split") return storySplitDay();
    if (day === "photos") return storyPhotoDay();
    if (photos > 0) return storyManyPhotos(photos);

    return count > 0 ? storyManyFiles(count) : STORY_ALL_ROWS;
  };

  const FILES = untrack(() => oldestFirst(storyFiles()));

  const LINKS = untrack(() => oldestFirst(count > 0 ? storyManyLinks(count) : STORY_LINK_ROWS));

  const includes = (text: string | null | undefined, needle: string) =>
    text?.toLocaleLowerCase().includes(needle.toLocaleLowerCase()) === true;

  const fileMatches = (row: FileSource, args: typeof ListArgs.Type) =>
    (args.type === undefined || fileType(row) === args.type) &&
    (args.search === undefined ||
      includes(row.fileName, args.search) ||
      includes(fileItem(row, CONTEXT).sharedBy.name, args.search) ||
      includes(row.comment?.post?.card?.titleText, args.search));

  const linkMatches = (row: StoryLinkRow, args: typeof ListArgs.Type) =>
    row.latestInCircle &&
    (args.search === undefined ||
      includes(row.resource?.title, args.search) ||
      includes(row.resource?.url, args.search));

  const views = new Map<string, StoryZeroView>();

  const cached = (key: string, build: () => StoryZeroView) => {
    const known = views.get(key);

    if (known !== undefined) return known;

    const built = build();

    views.set(key, built);

    return built;
  };

  const viewFor = (queryName: string | undefined, args: unknown) =>
    Option.match(decodeListArgs(args), {
      onNone: () => STORY_MISSING,
      onSome: (decoded) =>
        cached(`${queryName}:${JSON.stringify(args)}`, () => {
          if (queryName === "circleChat.files") {
            return storyListView(
              fixture,
              page(
                Array.filter(FILES, (row) => fileMatches(row, decoded)),
                args,
              ),
            );
          }
          if (queryName === "circleChat.file") {
            return view(FILES.find(({ id }) => id === decoded.id));
          }
          if (queryName === "circleChatLinks.links") {
            return storyListView(
              fixture,
              page(
                Array.filter(LINKS, (row) => linkMatches(row, decoded)),
                args,
              ),
            );
          }
          if (queryName === "circleChatLinks.link") {
            return view(LINKS.find(({ id }) => id === decoded.id));
          }

          return STORY_MISSING;
        }),
    });
</script>

<ChatStoryProvider {viewFor} memberId={STORY_VIEWER_MEMBER_ID} {theme} width="main">
  <div
    class="h-[680px] overflow-hidden rounded-xl border border-border/70 max-md:h-[calc(100dvh-3rem)] max-md:rounded-none max-md:border-x-0"
    data-files-story=""
  >
    <CircleFiles teamId={CHAT_STORY_TEAM.id} teamSlug={CHAT_STORY_TEAM.slug} />
  </div>
</ChatStoryProvider>
