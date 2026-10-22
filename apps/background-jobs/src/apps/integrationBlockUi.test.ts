import { expect, it } from "@effect/vitest";
import { IntegrationBlockUiLive } from "@reintersect/background-jobs/services/integrationBlockUi";
import { IntegrationBlockUi } from "@reintersect/effect/services/appBlockUi";
import { Effect } from "effect";
import { vi } from "vitest";

vi.mock("#apps/live", () => {
  throw new Error("The UI validator must not load app runtime composition");
});

vi.mock("@reintersect/effect/services", () => {
  throw new Error("The UI validator must not load the services barrel");
});

it.effect("loads and validates without app runtime dependencies", () =>
  Effect.gen(function* () {
    const ui = yield* IntegrationBlockUi;

    const error = yield* ui.validate(null, { stored: false }).pipe(Effect.flip);

    expect(error._tag).toBe("IntegrationBlockRenderInvalidError");
    expect(ui.actionArgsMaxBytes).toBeGreaterThan(0);
  }).pipe(Effect.provide(IntegrationBlockUiLive)),
);
