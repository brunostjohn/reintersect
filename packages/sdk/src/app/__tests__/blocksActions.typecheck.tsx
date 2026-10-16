import type { Equal, Expect } from "./expect";
import { choice, defineAction, defineBlock } from "@reintersect/sdk/app";
import { Actions, Block, Button } from "@reintersect/sdk/components";
import { z } from "zod";
import { abort, launchStatus, promote, ship } from "./fixtures";

defineBlock({
  type: "bad-initial",
  props: z.object({}),
  state: z.object({ status: launchStatus }),
  // @ts-expect-error initialState must satisfy the state schema
  initialState: { status: "pending" },
});

defineBlock({
  type: "transforming-state",
  props: z.object({}),
  // @ts-expect-error state schemas must round-trip as JSON (no transforms)
  state: z.object({ at: z.string().transform((value) => new Date(value)) }),
  initialState: { at: new Date() },
});

defineAction(
  "tally-typo",
  { state: z.object({ status: launchStatus }), inputs: { verdict: choice(["go", "nogo"]) } },
  ({ tallies }) => {
    const _go: Expect<Equal<typeof tallies.verdict.go, number>> = true;
    // @ts-expect-error "maybe" is not a verdict option
    tallies.verdict.maybe;
    return undefined;
  },
);

defineAction(
  "bad-state-value",
  { state: z.object({ status: launchStatus }) },
  // @ts-expect-error returned state must satisfy the declared slice
  async () => ({ state: { status: "shiped" } }),
);

defineAction(
  "bad-state-key",
  { state: z.object({ status: launchStatus }) },
  // @ts-expect-error unknown state keys are rejected
  async () => ({ state: { statsu: "open" } }),
);

defineAction("stateless-cannot-set-state", {}, async () =>
  // @ts-expect-error actions without a state slice cannot return state
  ({ state: { status: "open" } }),
);

const narrowState = z.object({ status: z.enum(["open", "shipped"]) });

defineBlock({
  type: "narrow",
  props: z.object({}),
  state: narrowState,
  initialState: { status: "open" },
  // @ts-expect-error abort writes "aborted", which this block's status does not allow
  actions: { abort },
});

defineBlock({
  type: "no-status",
  props: z.object({}),
  state: z.object({ phase: z.string() }),
  initialState: { phase: "a" },
  // @ts-expect-error promote needs state.status
  actions: { promote },
});

defineBlock({
  type: "wrong-inputs",
  props: z.object({}),
  state: z.object({ status: launchStatus }),
  initialState: { status: "open" },
  inputs: { verdict: choice(["go"]) },
  // @ts-expect-error ship tallies verdict "nogo", which this block's choice lacks
  actions: { ship },
});

const Launch = defineBlock({
  type: "launch",
  props: z.object({ title: z.string() }),
  state: z.object({ status: launchStatus, notes: z.array(z.string()) }),
  initialState: { status: "open", notes: [] },
  inputs: { verdict: choice(["go", "nogo", "abstain"]) },
  actions: { promote, abort, ship },
});

export type LaunchScopes = Expect<Equal<(typeof Launch)["~scopes"], "notifications:write">>;
export type LaunchProvides = Expect<
  Equal<(typeof Launch)["~provides"], "action:promote" | "action:abort" | "action:ship">
>;

Launch.render(async (props, { actions }) => (
  <Block summary={props.title}>
    <Actions>
      <Button
        label="Promote"
        // @ts-expect-error promote takes args, so it must be bound with .with()
        action={actions.promote}
        confirm={{ title: "Sure?" }}
      />
      <Button
        label="Promote to prod"
        // @ts-expect-error .with args are checked against the args schema
        action={actions.promote.with({ environment: "prod" })}
        confirm={{ title: "Sure?" }}
      />
      {/* @ts-expect-error a module-level action definition is not a bound action */}
      <Button label="Abort now" action={abort} />
      <Button label="Abort" action={actions.abort} />
    </Actions>
  </Block>
));

Launch.render((props, { actions }) => {
  // @ts-expect-error actions not attached to this block are not in the render context
  actions.setDeadline;
  return <Block summary={props.title} />;
});

Launch.render((_props, context) => {
  // @ts-expect-error the render context has no viewer: one tree is shared by every viewer
  context.viewer;
  return <Block summary="shared" />;
});
