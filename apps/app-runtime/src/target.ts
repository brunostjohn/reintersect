import {
  ReintersectAppRuntimeEgressHostsSchema,
  ReintersectAppRuntimeIdSchema,
} from "@reintersect/api/apps/runtime";
import { Schema } from "effect";

export const EgressParams = Schema.Struct({
  installId: Schema.NullOr(ReintersectAppRuntimeIdSchema),
  appId: ReintersectAppRuntimeIdSchema,
  versionId: ReintersectAppRuntimeIdSchema,
  egressHosts: ReintersectAppRuntimeEgressHostsSchema,
});
export type EgressParams = typeof EgressParams.Type;
