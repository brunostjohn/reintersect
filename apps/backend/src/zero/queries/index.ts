export * from "./myCircles";
export * from "./thisCircle";
export * from "./thisPost";
export * from "./postsInCircle";
export * from "./myPeople";
export * from "./person";
export * from "./messagesWithPerson";
export * from "./circleMembers";
export * from "./thisOrg";
export * from "./orgMembers";
export * from "./meTeamMember";
export * from "./typersMembers";
export * from "./meMember";
export * from "./myOrgs";
export * from "./currentOrg";
export * from "./searchMembersNotInCircle";
export * from "./findTeamBySlug";
export * from "./notifications";
export * from "./mySearches";
export * from "./circleById";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SyncedQueryOutput<Q extends (...args: any) => any> = NonNullable<
  Awaited<ReturnType<ReturnType<Q>["run"]>>
>;
