import { m } from "@reintersect/copy/messages";

export interface MemberNameParts {
  firstName?: string | null;
  lastName?: string | null;
}

export const memberDisplayName = (user: MemberNameParts | null | undefined) =>
  [user?.firstName, user?.lastName].filter(Boolean).join(" ") || m.common_labels_member();

export const memberFullName = (user: MemberNameParts | null | undefined) =>
  [user?.firstName, user?.lastName].filter(Boolean).join(" ");

interface CompareMembersOptions<Row> {
  myMemberId: string | undefined;
  memberId: (row: Row) => string;
  user: (row: Row) => MemberNameParts | null | undefined;
}

export const compareMembers =
  <Row>({ myMemberId, memberId, user }: CompareMembersOptions<Row>) =>
  (a: Row, b: Row) => {
    if (memberId(a) === myMemberId) return -1;
    if (memberId(b) === myMemberId) return 1;
    return memberDisplayName(user(a)).localeCompare(memberDisplayName(user(b)), undefined, {
      numeric: true,
      sensitivity: "base",
    });
  };
