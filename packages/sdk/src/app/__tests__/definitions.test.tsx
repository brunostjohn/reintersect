import { describe, expect, it } from "@effect/vitest";
import {
  choice,
  createReintersectApp,
  defineAction,
  defineBlock,
  defineReference,
  secret,
} from "@reintersect/sdk/app";
import { Block, Button, ChoiceGroup, Form, Section } from "@reintersect/sdk/components";
import { z } from "zod";

const empty = z.object({});

const bare = (type: string) => defineBlock({ type, props: empty, state: empty, initialState: {} });

const destructive = defineAction("wipe", { destructive: true }, async () => ({ notice: "Wiped" }));

const safe = defineAction("safe", {}, async () => ({ notice: "Safe" }));

const unsafeProps = (props: unknown) => props as never;

describe("definition guards", () => {
  it("rejects identifiers outside the wire grammar", () => {
    expect(() => bare("Go No Go")).toThrow('The block type "Go No Go" must match [a-z0-9-]{1,48}.');
    expect(() => defineAction("setDeadline", {}, async () => undefined)).toThrow(TypeError);
    expect(() => choice(["yes", "yes"])).toThrow('The choice value "yes" is used more than once.');
    expect(() => createReintersectApp({ name: "!!" })).toThrow(TypeError);
  });

  it("validates reference patterns with the server grammar", () => {
    expect(() =>
      defineReference("bad", {
        patterns: { x: unsafeProps("https://*.com/:id") },
        resolve: async () => ({ externalId: "x", title: "x" }),
      }),
    ).toThrow(/spans a public suffix/);
  });

  it("guards app composition at runtime", () => {
    const Card = bare("card").render(() => <Block summary="Card" />);
    const app = createReintersectApp({ name: "Guards" }).addBlock(Card);

    expect(() => app.addBlock(unsafeProps(Card))).toThrow(
      'Block "card" is already part of this app.',
    );
    expect(() => app.addBlock(unsafeProps(bare("plain")))).toThrow("has no view");
    expect(() =>
      app.addBlock(
        unsafeProps(
          defineBlock({
            type: "needs-env",
            props: empty,
            state: empty,
            initialState: {},
            env: { TOKEN: secret() },
          }).render(() => <Block summary="x" />),
        ),
      ),
    ).toThrow("reads env.TOKEN, which the app's env does not declare");
  });

  it("throws TypeErrors when a Button's props do not fit its type", () => {
    const render = (view: Parameters<ReturnType<typeof bare>["render"]>[0]) =>
      view({}, unsafeProps({}));

    expect(() =>
      Button(unsafeProps({ type: "link", label: "Docs", href: "https://x.dev", action: {} })),
    ).toThrow('<Button label="Docs"> of type "link" does not take action.');
    expect(() => Button(unsafeProps({ type: "copy", label: "Copy" }))).toThrow(
      'of type "copy" needs copy.',
    );
    expect(() => Button(unsafeProps({ type: "menu", label: "More" }))).toThrow(
      'has an unknown type "menu".',
    );
    expect(() => Button(unsafeProps({ type: "submit", label: "Send" }))).toThrow(
      'has an unknown type "submit".',
    );
    expect(() => Button(unsafeProps({ label: "Nothing" }))).toThrow(
      'of type "action" needs action.',
    );
    expect(() => Button(unsafeProps({ label: "Fake", action: { name: "x" } }))).toThrow(
      "needs a bound action",
    );
    expect(() =>
      Button(unsafeProps({ type: "toggle", label: "Open", section: "settings" })),
    ).toThrow("section must be a section handle");
    expect(render).toBeDefined();
  });

  it("requires confirm for destructive actions at runtime", () => {
    const Danger = defineBlock({
      type: "danger",
      props: empty,
      state: empty,
      initialState: {},
      actions: { destructive, safe },
    });
    const refs = { "~reintersect/action": { name: "wipe", destructive: true, fields: [] } };

    expect(() => Button(unsafeProps({ label: "Wipe", action: refs }))).toThrow("add confirm.");
    expect(
      Button(
        unsafeProps({
          label: "Wipe",
          action: refs,
          confirm: { title: "Wipe?" },
        }),
      ),
    ).toBeDefined();
    expect(Danger.type).toBe("danger");
  });

  it("rejects missing handles, labels and form actions", () => {
    expect(() => Section(unsafeProps({ handle: "settings", children: "x" }))).toThrow(TypeError);
    expect(() =>
      ChoiceGroup(
        unsafeProps({
          input: {
            "~reintersect/input": {
              name: "vote",
              values: ["yes", "no"],
              multiple: false,
              anonymous: false,
            },
          },
          label: "Vote",
          labels: { yes: "Yes" },
        }),
      ),
    ).toThrow('labels has no label for the choice "no"');
    expect(() => Form(unsafeProps({ action: {}, children: () => null }))).toThrow(
      "<Form> action must be a bound action",
    );
  });
});
