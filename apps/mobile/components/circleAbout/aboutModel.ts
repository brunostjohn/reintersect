import type { MemberPresence } from "@reintersect/effect/schema";
import type { AboutMember, AboutMemberCount, AboutThisCircle } from "./types";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Array } from "effect";
import { sortByPresence } from "@/components/circleCard/circleCardModel";

export const ABOUT_MEMBER_LIMIT = 12;

export const aboutCircleMembers = ({ teamMembers }: Pick<AboutThisCircle, "teamMembers">) =>
  Array.map(
    teamMembers,
    ({ id, memberId, member }): AboutMember => ({
      id,
      memberId,
      name: userDisplayName(member?.user, ""),
      user: member?.user ?? null,
    }),
  );

interface ShownMembersOptions {
  readonly self: ReadonlyArray<AboutMember>;
  readonly members: ReadonlyArray<AboutMember>;
  readonly presenceOf: (memberId: string) => MemberPresence;
}

export const shownAboutMembers = ({ self, members, presenceOf }: ShownMembersOptions) =>
  Array.take(sortByPresence([...self, ...members], presenceOf), ABOUT_MEMBER_LIMIT);

interface SeeAllOptions {
  readonly count: AboutMemberCount | undefined;
  readonly shown: number;
}

export const seeAllMembersLabel = ({ count, shown }: SeeAllOptions) => {
  if (count === undefined) return undefined;
  if (count.capped) return m.circle_about_members_see_all_capped({ count: count.count });

  return count.count > shown ? m.circle_about_members_see_all({ count: count.count }) : undefined;
};

interface BookmarkTreeRow {
  readonly id: string;
  readonly kind: "link" | "folder";
  readonly parentId: string | null;
}

interface FlattenOptions<Row extends BookmarkTreeRow> {
  readonly rows: ReadonlyArray<Row>;
  readonly expanded: ReadonlySet<string>;
}

export const flattenBookmarkTree = <Row extends BookmarkTreeRow>({
  rows,
  expanded,
}: FlattenOptions<Row>) => {
  const roots = Array.filter(rows, (row) => row.parentId === null);

  return Array.flatMap(roots, (row) => {
    const self = { row, depth: 0 };

    if (row.kind !== "folder" || !expanded.has(row.id)) return [self];

    return [
      self,
      ...Array.map(
        Array.filter(rows, (child) => child.parentId === row.id),
        (child) => ({ row: child, depth: 1 }),
      ),
    ];
  });
};
