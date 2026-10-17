import type { RecentTarget } from "@/components/search/recentTargets";
import type {
  FileEntry,
  SearchAction,
  SearchHitItem,
  SearchListItem,
  SearchResultItem,
  ShowAllPeople,
} from "@/components/search/types";
import type { HitOf, SearchSections } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { Array, Order } from "effect";
import { CHAT_ARCHIVE_PROVIDERS } from "@/components/chatArchive/archiveProvider";

export const PEOPLE_PREVIEW = 4;

const BASE_ACTIONS: ReadonlyArray<SearchAction> = ["home", "drafts", "newConversation"];

type MemberHit = HitOf<"members">;

const matchesWholeName = ({ name, _matchesPosition }: MemberHit) =>
  (_matchesPosition?.name ?? []).some(({ start, length }) => start === 0 && length >= name.length);

export const peopleOrder = Order.combine(
  Order.mapInput(Order.reverse(Order.boolean), matchesWholeName),
  Order.make<MemberHit>((left, right) => {
    const compared = left.name.localeCompare(right.name, undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (compared < 0) return -1;
    return compared > 0 ? 1 : 0;
  }),
);

export const fileEntries = ({ assets, assetParts }: SearchSections): FileEntry[] => {
  const assetIds = new Set(assets.map((asset) => asset.id));
  const firstPartByFile = new Map(
    [...assetParts].reverse().map((part) => [part.fileUploadId, part] as const),
  );
  const partOnly = assetParts.filter(
    (part) => !assetIds.has(part.fileUploadId) && firstPartByFile.get(part.fileUploadId) === part,
  );
  return [
    ...assets.map((asset) => ({ id: asset.id, asset, part: firstPartByFile.get(asset.id) })),
    ...partOnly.map((part) => ({ id: part.fileUploadId, asset: undefined, part })),
  ];
};

const joinedReply = (hit: HitOf<"comments">) =>
  hit.circle?.name !== undefined && hit.post?.id !== undefined;

interface SectionInput {
  readonly key: string;
  readonly title: string;
  readonly rows: ReadonlyArray<SearchHitItem>;
  readonly showAllPeople?: ShowAllPeople;
}

const section = ({
  key,
  title,
  rows,
  showAllPeople,
}: SectionInput): ReadonlyArray<SearchResultItem> =>
  rows.length === 0
    ? []
    : [
        {
          kind: "sectionHeader",
          key: `${key}:header`,
          title,
          ...(showAllPeople === undefined ? {} : { showAllPeople }),
        },
        ...rows,
      ];

const keyedHits = <H extends { readonly id: string }>(key: string, hits: ReadonlyArray<H>) =>
  hits.map((hit) => ({ key: `${key}:${hit.id}`, hit }));

const peopleSection = (members: ReadonlyArray<MemberHit>, expandedPeople: string | null) => {
  const sorted = Array.sort(members, peopleOrder);
  const signature = sorted.map(({ id }) => id).join();
  const capped = expandedPeople !== signature && sorted.length > PEOPLE_PREVIEW + 1;

  return section({
    key: "people",
    title: m.common_labels_people(),
    rows: keyedHits("people", capped ? sorted.slice(0, PEOPLE_PREVIEW) : sorted).map(
      ({ key, hit }) => ({ kind: "person" as const, key, hit }),
    ),
    ...(capped ? { showAllPeople: { count: sorted.length, signature } } : {}),
  });
};

const importedSections = (messages: ReadonlyArray<HitOf<"importedMessages">>) =>
  CHAT_ARCHIVE_PROVIDERS.flatMap((provider) =>
    section({
      key: `imported-${provider}`,
      title: m.chat_archive_entry_title({ provider }),
      rows: keyedHits(
        `imported-${provider}`,
        messages.filter((hit) => hit.provider === provider),
      ).map(({ key, hit }) => ({ kind: "importedMessage" as const, key, hit, provider })),
    }),
  );

export interface SearchResultItemsOptions {
  readonly sections: SearchSections;
  readonly expandedPeople: string | null;
  readonly agentChatsTitle: string;
}

export const searchResultItems = ({
  sections,
  expandedPeople,
  agentChatsTitle,
}: SearchResultItemsOptions): ReadonlyArray<SearchResultItem> => [
  ...section({
    key: "circles",
    title: m.common_labels_circles(),
    rows: keyedHits("circles", sections.circles).map(({ key, hit }) => ({
      kind: "circle" as const,
      key,
      hit,
    })),
  }),
  ...peopleSection(sections.members, expandedPeople),
  ...section({
    key: "posts",
    title: m.palette_category_conversations(),
    rows: keyedHits("posts", sections.posts).map(({ key, hit }) => ({
      kind: "post" as const,
      key,
      hit,
    })),
  }),
  ...section({
    key: "replies",
    title: m.mobile_search_searchresults_replies(),
    rows: keyedHits("replies", sections.comments.filter(joinedReply)).map(({ key, hit }) => ({
      kind: "reply" as const,
      key,
      hit,
    })),
  }),
  ...importedSections(sections.importedMessages),
  ...section({
    key: "decisions",
    title: m.palette_category_decisions(),
    rows: keyedHits("decisions", sections.decisions).map(({ key, hit }) => ({
      kind: "decision" as const,
      key,
      hit,
    })),
  }),
  ...section({
    key: "files",
    title: m.palette_category_files(),
    rows: keyedHits("files", fileEntries(sections)).map(({ key, hit }) => ({
      kind: "file" as const,
      key,
      entry: hit,
    })),
  }),
  ...section({
    key: "calls",
    title: m.palette_category_calls(),
    rows: keyedHits("calls", sections.calls).map(({ key, hit }) => ({
      kind: "call" as const,
      key,
      hit,
    })),
  }),
  ...section({
    key: "links",
    title: m.palette_category_links(),
    rows: keyedHits("links", sections.links).map(({ key, hit }) => ({
      kind: "link" as const,
      key,
      hit,
    })),
  }),
  ...section({
    key: "agentChats",
    title: agentChatsTitle,
    rows: keyedHits("agentChats", sections.agentConversations).map(({ key, hit }) => ({
      kind: "agentChat" as const,
      key,
      hit,
    })),
  }),
];

export interface RecentItemsOptions {
  readonly targets: ReadonlyArray<{ readonly key: string; readonly target: RecentTarget }>;
  readonly agents: boolean;
}

export const recentItems = ({ targets, agents }: RecentItemsOptions): SearchListItem[] => {
  const actions: ReadonlyArray<SearchAction> = agents
    ? [...BASE_ACTIONS, "newAgentChat"]
    : BASE_ACTIONS;

  return [
    { kind: "recentsTop", key: "recents:top" },
    ...targets.map(({ key, target }) => ({
      kind: "recent" as const,
      key: `recent:${key}`,
      target,
    })),
    ...actions.map((action) => ({ kind: "action" as const, key: `action:${action}`, action })),
  ];
};

export interface SearchBodyItemsOptions {
  readonly searching: boolean;
  readonly failed: boolean;
  readonly hitCount: number | undefined;
  readonly recents: ReadonlyArray<SearchListItem>;
  readonly results: ReadonlyArray<SearchListItem>;
}

export const searchBodyItems = ({
  searching,
  failed,
  hitCount,
  recents,
  results,
}: SearchBodyItemsOptions): ReadonlyArray<SearchListItem> => {
  if (!searching) return recents;
  if (failed) return [{ kind: "error", key: "error" }];
  if (hitCount === undefined) return [];
  if (hitCount === 0) return [{ kind: "noMatches", key: "noMatches" }];

  return results;
};
