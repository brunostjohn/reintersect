/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import {
  Bold,
  Document,
  Paragraph,
  type ReintersectChild,
  type ReintersectElement,
} from "@reintersect/jsx";
import { inspectReintersectDocumentInput, renderReintersect } from "@reintersect/jsx/internal";
import { Context, Effect } from "effect";

class Greeting extends Context.Tag("Greeting")<Greeting, string>() {}

const helloDocument = {
  content: [{ content: [{ text: "Hello", type: "text" }], type: "paragraph" }],
  type: "doc",
};

describe("function components", () => {
  it.effect("defers components until the document renders", () =>
    Effect.gen(function* () {
      const calls: Array<string> = [];
      const Tracked = () => {
        calls.push("rendered");
        return <Paragraph>Hello</Paragraph>;
      };
      const element = (
        <Document>
          <Tracked />
        </Document>
      );

      expect(calls).toEqual([]);
      const input = yield* renderReintersect(element);
      expect(calls).toEqual(["rendered"]);
      expect(inspectReintersectDocumentInput(input)).toEqual(helloDocument);
    }),
  );

  it.effect("awaits async components", () =>
    Effect.gen(function* () {
      const AsyncGreeting = async ({ name }: { readonly name: string }) => <Bold>{name}</Bold>;
      const input = yield* renderReintersect(
        <Document>
          <Paragraph>
            Hi <AsyncGreeting name="Ada" />
          </Paragraph>
        </Document>,
      );

      expect(inspectReintersectDocumentInput(input).content).toEqual([
        {
          content: [
            { text: "Hi ", type: "text" },
            { marks: [{ type: "bold" }], text: "Ada", type: "text" },
          ],
          type: "paragraph",
        },
      ]);
    }),
  );

  it.effect("resolves async root components before inferring the document", () =>
    Effect.gen(function* () {
      const AsyncRoot = async () => (
        <Document>
          <Paragraph>Hello</Paragraph>
        </Document>
      );
      const InlineRoot = async () => "Hello";
      const explicit = yield* renderReintersect(<AsyncRoot />, { strict: true });
      const inferred = yield* renderReintersect(<InlineRoot />);

      expect(inspectReintersectDocumentInput(explicit)).toEqual(helloDocument);
      expect(inspectReintersectDocumentInput(inferred)).toEqual(helloDocument);
    }),
  );

  it.effect("runs Effect components in the caller's context with the effect family", () =>
    Effect.gen(function* () {
      const EffectGreeting = () =>
        Effect.map(Greeting, (greeting) => <Paragraph>{greeting}</Paragraph>);
      const input = yield* renderReintersect(
        <Document>
          <EffectGreeting />
        </Document>,
        { family: "effect" },
      ).pipe(Effect.provideService(Greeting, "Hello"));

      expect(inspectReintersectDocumentInput(input)).toEqual(helloDocument);
    }),
  );

  it.effect("rejects Effect components under the async family", () =>
    Effect.gen(function* () {
      const EffectGreeting = () => Effect.succeed(<Paragraph>Hello</Paragraph>);
      const error = yield* renderReintersect(
        <Document>
          <EffectGreeting />
        </Document>,
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentComponentError",
        component: "EffectGreeting",
        path: ["children", 0],
        reason: "effect-unsupported",
      });
    }),
  );

  it.effect("reports failed Effect components with their typed failure", () =>
    Effect.gen(function* () {
      const Failing = () => Effect.fail("lookup failed");
      const error = yield* renderReintersect(
        <Document>
          <Failing />
        </Document>,
        { family: "effect" },
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentComponentError",
        cause: "lookup failed",
        component: "Failing",
        reason: "failed",
      });
    }),
  );

  it.effect("reports thrown components with their name and path", () =>
    Effect.gen(function* () {
      const cause = new Error("boom");
      const Thrower = (): ReintersectChild => {
        throw cause;
      };
      const error = yield* renderReintersect(
        <Document>
          <Paragraph>
            before <Thrower />
          </Paragraph>
        </Document>,
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentComponentError",
        cause,
        component: "Thrower",
        path: ["children", 0, "children", 0, 1],
        reason: "threw",
      });
    }),
  );

  it.effect("reports rejected async components with their name and path", () =>
    Effect.gen(function* () {
      const Rejecter = (): Promise<ReintersectChild> => Promise.reject(new Error("nope"));
      const error = yield* renderReintersect(
        <Document>
          <Rejecter />
        </Document>,
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentComponentError",
        component: "Rejecter",
        path: ["children", 0],
        reason: "rejected",
      });
    }),
  );

  it.effect("keeps rejecting Promise children outside components", () =>
    Effect.gen(function* () {
      const child = Promise.resolve("late") as unknown as ReintersectChild;
      const error = yield* renderReintersect(<Document>{child}</Document>).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentInvalidElementError",
        reason: "unsupported-child",
        receivedType: "promise",
      });
    }),
  );

  it.effect("stops unbounded component recursion", () =>
    Effect.gen(function* () {
      const Recurse = (): ReintersectElement => <Recurse />;
      const error = yield* renderReintersect(
        <Document>
          <Recurse />
        </Document>,
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentComponentError",
        component: "Recurse",
        reason: "depth-exceeded",
      });
    }),
  );

  it.effect("detects components that return their own element", () =>
    Effect.gen(function* () {
      const SelfReturning = (): ReintersectElement => selfElement;
      const selfElement = <SelfReturning />;
      const nested = yield* renderReintersect(<Document>{selfElement}</Document>).pipe(Effect.flip);
      const root = yield* renderReintersect(selfElement).pipe(Effect.flip);

      expect(nested._tag).toBe("ReintersectDocumentCyclicChildrenError");
      expect(root._tag).toBe("ReintersectDocumentCyclicChildrenError");
    }),
  );
});
