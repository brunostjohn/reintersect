import type { LoadAppBuilderToolsOptions } from "./types";
import { Context } from "effect";

export class AppBuilderTurn extends Context.Tag("@reintersect/background-jobs/AppBuilderTurn")<
  AppBuilderTurn,
  LoadAppBuilderToolsOptions
>() {}
