export const CIRCLE_MEMBERS_FILTERS = ["admins", "members"] as const;

export type CircleMembersFilter = (typeof CIRCLE_MEMBERS_FILTERS)[number];

export interface JoinedAtStartRow {
  readonly id: string;
  readonly joinedAt: number;
}
