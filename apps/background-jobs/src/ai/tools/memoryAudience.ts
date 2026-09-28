import type { MemoryScope } from "@reintersect/agent-memory";
import { Effect, Match, Option } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";

export type MemorySourceVisibility = "include" | "omit";

export type CircleScopeRefusal =
  | "personalInCircle"
  | "repositoryInCircle"
  | "circleOutsideConversation";

const allowsScope = (audience: Audience, scope: MemoryScope) =>
  Audience.$match(audience, {
    Caller: () => true,
    Circle: ({ circleId }) =>
      scope.kind === "workspace" || (scope.kind === "circle" && scope.teamId === circleId),
  });

export const memoryAudience = Effect.map(ToolAudience, (audience) => ({
  allows: (scope: MemoryScope) => allowsScope(audience, scope),
  sources: Audience.$is("Circle")(audience) ? ("omit" as const) : ("include" as const),
}));

export interface CircleScopeRefusalOptions {
  readonly audience: Audience;
  readonly circleId: string | undefined;
  readonly scope: string;
}

export const circleScopeRefusal = ({ audience, circleId, scope }: CircleScopeRefusalOptions) =>
  Audience.$match(audience, {
    Caller: () => Option.none<CircleScopeRefusal>(),
    Circle: (circle) =>
      Match.value(scope).pipe(
        Match.when("personal", () => Option.some<CircleScopeRefusal>("personalInCircle")),
        Match.when("repository", () => Option.some<CircleScopeRefusal>("repositoryInCircle")),
        Match.orElse(() =>
          circleId === undefined || circleId === circle.circleId
            ? Option.none<CircleScopeRefusal>()
            : Option.some<CircleScopeRefusal>("circleOutsideConversation"),
        ),
      ),
  });
