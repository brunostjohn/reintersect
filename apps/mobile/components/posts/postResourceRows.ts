import type { JSONContent } from "@tiptap/core";
import type { Post } from "@/components/posts/postContext";
import type { ResourceChipKind } from "@/components/posts/resourceLedger";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";

export type Resource = Post["resources"][number];
type Link = Post["mentions"][number] | Post["mentionedIn"][number];
type LinkedTarget = Post["mentions"][number]["toPost"] | Post["mentionedIn"][number]["fromPost"];
type Direction = "mentions" | "mentionedIn" | "related";

export interface LinkedPost {
  link: Link;
  postId: string;
  title: string;
  circle: string;
  circleSlug: string;
  emoji: string;
  direction: Direction;
}

export type LedgerEntry =
  | { kind: "resource"; key: string; row: Resource }
  | { kind: "post"; key: string; row: LinkedPost };

interface ChipSpec {
  kind: ResourceChipKind;
  label: () => string;
}

const KIND_RANK = { mention: 0, memory: 1, similar: 2 };

export const LINK_CHIPS: Record<Direction, ChipSpec> = {
  mentions: { kind: "mention", label: m.circles_resource_chip_mentions },
  mentionedIn: { kind: "mention", label: m.circles_resource_chip_mentioned_in },
  related: { kind: "related", label: m.circles_resource_chip_related },
};

const RESOURCE_CHIPS: Partial<Record<Resource["boundBy"], ChipSpec>> = {
  related: { kind: "related", label: m.circles_resource_chip_related },
  tool: { kind: "link", label: m.circles_resource_chip_links_here },
  write_back: { kind: "commented", label: m.circles_resource_chip_commented },
};

const LINKED_CHIP: ChipSpec = { kind: "link", label: m.circles_resource_chip_linked };

export const resourceChip = (row: Resource) => RESOURCE_CHIPS[row.boundBy] ?? LINKED_CHIP;

export const resourceTitle = (row: Resource) =>
  row.resource?.title ?? row.nodeTitle ?? row.externalRef;

const linkedPost = (link: Link, post: LinkedTarget, direction: Direction): LinkedPost | null =>
  post?.team
    ? {
        link,
        postId: post.id,
        title:
          plainTextFromContent(post.title as JSONContent).trim() ||
          m.common_labels_untitled_conversation(),
        circle: post.team.name,
        circleSlug: post.team.slug,
        emoji: post.team.emoji ?? "",
        direction,
      }
    : null;

export const postLinks = (post: Post) => {
  const rows = [
    ...post.mentions.map((link) =>
      linkedPost(link, link.toPost, link.kind === "mention" ? "mentions" : "related"),
    ),
    ...post.mentionedIn.map((link) =>
      linkedPost(link, link.fromPost, link.kind === "mention" ? "mentionedIn" : "related"),
    ),
  ]
    .filter((row): row is LinkedPost => row !== null)
    .sort(
      (left, right) =>
        KIND_RANK[left.link.kind] - KIND_RANK[right.link.kind] ||
        (right.link.score ?? 0) - (left.link.score ?? 0),
    );
  return rows.filter(
    (row, index) => rows.findIndex((other) => other.postId === row.postId) === index,
  );
};

const resourceEntry = (row: Resource): LedgerEntry => ({
  kind: "resource",
  key: `${row.boundBy}:${row.externalRef}`,
  row,
});

const postEntry = (row: LinkedPost): LedgerEntry => ({ kind: "post", key: row.link.id, row });

export const ledgerEntries = (resources: readonly Resource[], links: readonly LinkedPost[]) => {
  const related = [
    ...resources
      .filter((row) => row.boundBy === "related")
      .map((row) => ({ entry: resourceEntry(row), score: row.score ?? 0 })),
    ...links
      .filter((row) => row.direction === "related")
      .map((row) => ({ entry: postEntry(row), score: row.link.score ?? 0 })),
  ].sort((left, right) => right.score - left.score);

  return [
    ...resources.filter((row) => row.boundBy !== "related").map(resourceEntry),
    ...links.filter((row) => row.direction !== "related").map(postEntry),
    ...related.map(({ entry }) => entry),
  ];
};

export const ledgerCounts = (resources: readonly Resource[], links: readonly LinkedPost[]) => ({
  linked: resources.filter((row) => row.boundBy !== "related").length,
  related: resources.filter((row) => row.boundBy === "related").length,
  mentions: links.filter((row) => row.direction !== "related").length,
  relatedPosts: links.filter((row) => row.direction === "related").length,
});
