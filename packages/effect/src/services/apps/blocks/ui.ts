import type { IntegrationBlockUiService } from "./types";
import { Context } from "effect";

export class IntegrationBlockUi extends Context.Tag("@reintersect/effect/IntegrationBlockUi")<
  IntegrationBlockUi,
  IntegrationBlockUiService
>() {}
