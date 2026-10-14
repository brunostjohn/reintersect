import type { StructuringSchedulingService } from "./types.ts";
import { Context } from "effect";

export class StructuringScheduling extends Context.Tag(
  "@reintersect/background-jobs/StructuringScheduling",
)<StructuringScheduling, StructuringSchedulingService>() {}
