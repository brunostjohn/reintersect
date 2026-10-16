import type { PushOf, TestBlock } from "@reintersect/sdk/testing";
import type { Effect, Scope } from "effect";
import type { Equal, Expect } from "#app/__tests__/expect";
import { makeTestHost } from "@reintersect/sdk/effect/testing";
import { createTestHost } from "@reintersect/sdk/testing";
import { type Deployments, Release, releases } from "./effectFixtures";
import { app, Launch, Picker } from "./fixtures";

const host = createTestHost(app);

export async function typedActions(block: TestBlock<typeof Launch>) {
  const approved = await host.act(block, "approve", { by: "Ada" });
  await host.act(block, "close");
  await host.act(block, "note", undefined, { text: "Looks good" });

  // @ts-expect-error approve needs its args
  await host.act(block, "approve");

  // @ts-expect-error args are checked against the action's args schema
  await host.act(block, "approve", { name: "Ada" });

  // @ts-expect-error close takes no args
  await host.act(block, "close", { by: "Ada" });

  // @ts-expect-error form input is checked against the action's input schema
  await host.act(block, "note", undefined, { body: "Looks good" });

  // @ts-expect-error unknown actions are rejected
  await host.act(block, "launch");

  type State = typeof approved.state;
  type Checks = [
    Expect<
      Equal<
        State,
        { status: "open" | "approved" | "closed"; note?: string; go?: number } | undefined
      >
    >,
  ];
  return [] as unknown as Checks;
}

export async function typedInputs(block: TestBlock<typeof Launch>) {
  await host.vote(block, "verdict", "go");
  await host.vote(block, "verdict", []);

  // @ts-expect-error votes must be one of the input's choices
  await host.vote(block, "verdict", "maybe");

  // @ts-expect-error unknown inputs are rejected
  await host.vote(block, "mood", "go");

  const tallies = await host.tallies(block);
  type Checks = [
    Expect<
      Equal<typeof tallies, { readonly verdict: { readonly go: number; readonly nogo: number } }>
    >,
  ];
  return [] as unknown as Checks;
}

export async function typedApp() {
  const block = await host.render(Launch, { title: "Spring" });
  await host.render(Picker, {});
  await host.searchReferences("ticket", "printer");
  await host.runMessageAction("launch", { text: "Autumn" });
  await host.runCommand("launch", { title: "Autumn" });

  // @ts-expect-error unknown commands are rejected
  await host.runCommand("deploy");

  // @ts-expect-error props are checked against the block's props schema
  await host.render(Launch, { name: "Spring" });

  // @ts-expect-error blocks outside the app cannot be rendered by its host
  await host.render(Release, { title: "v2" });

  // @ts-expect-error unknown reference kinds are rejected
  await host.searchReferences("issue", "printer");

  // @ts-expect-error unknown message actions are rejected
  await host.runMessageAction("deploy", { text: "Autumn" });

  // @ts-expect-error event payloads are typed by event name
  await host.emit("decision.published", { call: {} });

  const push = await host.expectPushed("blocks.update");
  type Checks = [
    Expect<Equal<typeof block, TestBlock<typeof Launch>>>,
    Expect<Equal<typeof push, PushOf<"blocks.update">>>,
    Expect<Equal<typeof push.operation, "blocks.update" | "blocks.replace">>,
  ];
  return [] as unknown as Checks;
}

export const effectHost = makeTestHost(releases);

type EffectHost = Effect.Effect.Success<typeof effectHost>;

export const effectChecks = (effectTestHost: EffectHost, block: TestBlock<typeof Release>) => {
  const acted = effectTestHost.act(block, "promote", { environment: "production" });

  const rejected = effectTestHost.act(
    block,
    "promote",
    // @ts-expect-error environment must be one of the schema literals
    { environment: "dev" },
  );

  type Checks = [
    Expect<Equal<Effect.Effect.Context<typeof effectHost>, Scope.Scope | Deployments>>,
    Expect<
      Equal<
        Effect.Effect.Success<typeof acted>["state"],
        | {
            readonly status: "open" | "shipped";
            readonly url?: string | undefined;
            readonly shippedAt?: Date | undefined;
          }
        | undefined
      >
    >,
  ];
  return [acted, rejected, [] as unknown as Checks] as const;
};
