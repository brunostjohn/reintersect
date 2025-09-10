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
} from "./queries";

export const schema = {
  ...genSchema,
  enableLegacyQueries: false,
  enableLegacyMutators: false,
} as const satisfies ZeroSchema;

export const queries = [
  // requiring auth + org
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
