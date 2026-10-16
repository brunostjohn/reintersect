import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp } from "@reintersect/sdk/effect/app";
import { checklist } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { Effect } from "effect";

const LaunchChecklist = checklist({ type: "launch-checklist" });
const app = createReintersectApp({ name: "Launches" }).addBlock(LaunchChecklist);

describe("launch checklist", () => {
  it.effect("checks items off", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.insert(LaunchChecklist, {
        title: "Launch day",
        items: [{ id: "docs", label: "Docs" }],
      });
      const result = yield* host.press(block, "Mark Docs done");

      expect(result.state).toEqual({ done: ["docs"] });
      expect(result.notice?.tone).toBe("success");
    }).pipe(Effect.provide(ReintersectTestHost.layer(app))),
  );
});
