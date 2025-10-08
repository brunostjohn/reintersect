import { schema as genSchema } from "@reintersect/database/zero";
import { Schema as ZeroSchema, createBuilder, definePermissions } from "@rocicorp/zero";
import {
  myCircles,
  thisCircle,
  thisPost,
  postsInCircle,
  myPeople,
  person,
  messagesWithPerson,
  circleMembers,
  thisOrg,
  orgMembers,
  meTeamMember,
  typersMembers,
  meMember,
  myOrgs,
  currentOrg,
  searchMembersNotInCircle,
  findTeamBySlug,
  notifications,
  mySearches,
  circleById,
} from "./queries";
import { createClientMutators } from "./mutations";

export const schema = {
  ...genSchema,
  enableLegacyQueries: false,
  enableLegacyMutators: false,
} as const satisfies ZeroSchema;

export const queries = [
  // requiring auth
  myOrgs,
  // requiring auth + org
  currentOrg,
  mySearches,
  myCircles,
  thisCircle,
  thisPost,
  postsInCircle,
  myPeople,
  person,
  messagesWithPerson,
  orgMembers,
  meTeamMember,
  typersMembers,
  meMember,
  searchMembersNotInCircle,
  findTeamBySlug,
  notifications,
  circleById,
  // requiring circle admin access
  circleMembers,
  // requiring org admin access
  thisOrg,
];

export const permissions = definePermissions(schema, () => ({}));

export const builder = createBuilder(schema);

export type Schema = typeof schema;

export type Mutators = ReturnType<typeof createClientMutators>;

export type { SessionContext } from "../routes/zero";

export * from "./queries";
export * from "./mutations";
