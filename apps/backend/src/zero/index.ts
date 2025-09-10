import { schema as genSchema } from "@reintersect/database/zero";
import {
  CustomMutatorDefs,
  Schema as ZeroSchema,
  createBuilder,
  definePermissions,
} from "@rocicorp/zero";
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
} from "./queries";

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
  // requiring circle admin access
  circleMembers,
  // requiring org admin access
  thisOrg,
];

export const permissions = definePermissions(schema, () => ({}));

export const builder = createBuilder(schema);

export const createMutators = () => ({}) as const satisfies CustomMutatorDefs;

export const createServerMutators = () => ({}) as const satisfies CustomMutatorDefs;

export type Schema = typeof schema;

export type Mutators = ReturnType<typeof createMutators>;

export type { SessionContext } from "../routes/zero";

export * from "./queries";
export * from "./mutations";
