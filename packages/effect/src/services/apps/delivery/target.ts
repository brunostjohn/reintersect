import type { AppDispatchTarget } from "./types";
import { ReintersectAppDispatchTargetHeaderSchema } from "@reintersect/api/apps/runtime";
import { Schema } from "effect";

export const encodeAppDispatchTarget = (target: AppDispatchTarget) =>
  Schema.encodeSync(ReintersectAppDispatchTargetHeaderSchema)(target);
