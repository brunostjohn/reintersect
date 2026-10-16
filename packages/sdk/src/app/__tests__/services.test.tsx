import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Block, Text } from "@reintersect/sdk/components";
import {
  createReintersectApp,
  defineBlock,
  defineRoute,
  provide,
  ReintersectApp,
} from "@reintersect/sdk/effect/app";
import { Config, ConfigProvider, Context, Effect, Layer, Option, Ref, Schema } from "effect";
import { deliverRender } from "#cli/checks/delivery";

class Greeter extends Context.Tag("Greeter")<Greeter, { readonly greeting: string }>() {}

class WarmingUp extends Schema.TaggedError<WarmingUp>()("WarmingUp", {}) {}

const Greeting = defineBlock({
  type: "greeting",
  props: Schema.Struct({ name: Schema.String }),
  state: Schema.Struct({}),
  initialState: {},
}).render(function* (props) {
  const { greeting } = yield* Greeter;

  return (
    <Block summary={`${greeting} ${props.name}`}>
      <Text>{`${greeting} ${props.name}`}</Text>
    </Block>
  );
});

const greet = defineRoute({
  method: "GET",
  path: "/greet",
  handler: function* () {
    const { greeting } = yield* Greeter;

    return new Response(greeting);
  },
});

const app = createReintersectApp({ name: "Greeter" }).addBlock(Greeting).addRoute(greet);

const failsOnce = (attempts: Ref.Ref<number>) =>
  Layer.effect(
    Greeter,
    Effect.gen(function* () {
      const attempt = yield* Ref.updateAndGet(attempts, (count) => count + 1);
      const greeting = yield* Config.string("GREETING");

      if (attempt === 1) return yield* new WarmingUp();
      return { greeting: `${greeting} #${attempt}` };
    }),
  );

const read = (response: Response) =>
  Effect.promise(async () => ({ status: response.status, text: await response.text() }));

const greetRequest = () => new Request("https://greeter.reintersect.app/greet");

describe("app services", () => {
  it.effect("answers a failed build with a typed error and retries it on the next request", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);
      const { fetch } = provide(app, failsOnce(attempts));
      const env = { GREETING: "Hello" };

      const first = yield* read(yield* Effect.promise(() => fetch(greetRequest(), env)));
      const second = yield* read(yield* Effect.promise(() => fetch(greetRequest(), env)));
      const third = yield* read(yield* Effect.promise(() => fetch(greetRequest(), env)));

      expect(first.status).toBe(500);
      expect(JSON.parse(first.text)).toEqual({
        error: { code: "configuration", message: "The app's services failed to start." },
      });
      expect(second).toEqual({ status: 200, text: "Hello #2" });
      expect(third).toEqual({ status: 200, text: "Hello #2" });
      expect(yield* Ref.get(attempts)).toBe(2);
    }),
  );

  it.scoped("retries a failed build when the app is served as an HttpLayerRouter layer", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);
      const { dispose, handler } = HttpLayerRouter.toWebHandler(
        Layer.merge(
          ReintersectApp.layer(provide(app, failsOnce(attempts))),
          Layer.setConfigProvider(ConfigProvider.fromJson({ GREETING: "Hi" })),
        ),
        { disableLogger: true },
      );
      yield* Effect.addFinalizer(() => Effect.promise(dispose));

      const first = yield* Effect.promise(() => handler(greetRequest()));
      const second = yield* read(yield* Effect.promise(() => handler(greetRequest())));

      expect(first.status).toBe(500);
      expect(second).toEqual({ status: 200, text: "Hi #2" });
    }),
  );

  it.effect("reports a failed build as a render failure in reintersect check", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);
      const spec = provide(app, failsOnce(attempts))["~spec"];
      const [block] = spec.blocks;

      if (block === undefined) return expect.unreachable("the app has a block");

      const options = {
        spec,
        block,
        renderCase: { mode: "minimal" as const, props: { name: "Ada" }, state: {} },
        env: { GREETING: "Hey" },
        config: Option.none(),
      };
      const failed = yield* deliverRender(options);
      const rendered = yield* deliverRender(options);

      expect(failed).toMatchObject({
        _tag: "Failed",
        error: { code: "configuration", message: "The app's services failed to start." },
      });
      expect(rendered).toMatchObject({
        _tag: "Rendered",
        answer: { tree: { attrs: { summary: "Hey #2 Ada" } } },
      });
    }),
  );
});
