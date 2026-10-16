import type { BlockUiNode } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Either, Option, Record, Schema } from "effect";
import {
  APPROVAL_TREE,
  AUDIENCE_SLOT_TREE,
  AUDIENCE_TREE,
  BLOCK_UI_NODE_FIXTURES,
  block,
  GITHUB_PR_TREE,
  header,
  line,
  node,
  POLL_TREE,
  submitButton,
  text,
} from "./__fixtures__";
import { BLOCK_UI_ATTRS_SCHEMAS } from "./attrs";
import {
  BLOCK_UI_AUDIENCE_NODES,
  BLOCK_UI_AUDIENCE_SLOT,
  BLOCK_UI_FLOW_GROUP,
  BLOCK_UI_FLOW_PARENTS,
  BLOCK_UI_UNSUPPORTED,
} from "./names.ts";
import { sanitizeBlockUiDocument } from "./sanitize.ts";
import { blockUiSchema } from "./schema.ts";
import { validateBlockUiDocument } from "./validate.ts";

const CREATOR = { kind: "creator" } as const;
const ADMINS = { kind: "roles", roles: ["admin"] } as const;
const ON_CALL = { kind: "members", memberIds: ["member_1"] } as const;

const reasonField = (attrs = {}) =>
  node("uiTextInput", { input: "reason", label: "Reason", ...attrs });

const sendActions = (attrs?: { readonly audience: typeof CREATOR }) =>
  node("uiActions", attrs, [submitButton("Send")]);

const FIXTURE_NODES = Array.flatMap(
  [
    ...Record.values(BLOCK_UI_NODE_FIXTURES),
    GITHUB_PR_TREE,
    POLL_TREE,
    APPROVAL_TREE,
    AUDIENCE_TREE,
    AUDIENCE_SLOT_TREE,
  ],
  (document) => {
    const walk = (nodes: ReadonlyArray<BlockUiNode>): ReadonlyArray<BlockUiNode> =>
      Array.flatMap(nodes, (child) => [child, ...walk(child.content ?? [])]);

    return walk(document.content);
  },
);

const acceptsAudienceAttr = (type: keyof typeof BLOCK_UI_ATTRS_SCHEMAS) =>
  Option.match(
    Array.findFirst(FIXTURE_NODES, (fixture) => fixture.type === type),
    {
      onNone: () => false,
      onSome: (fixture) =>
        Either.isRight(
          Schema.decodeUnknownEither(Schema.asSchema(BLOCK_UI_ATTRS_SCHEMAS[type]), {
            onExcessProperty: "error",
          })({
            ...fixture.attrs,
            audience: CREATOR,
          }),
        ),
    },
  );

const audienceIssues = (json: unknown) =>
  validateBlockUiDocument(json).pipe(
    Effect.flip,
    Effect.map(({ issues }) =>
      Array.filter(issues, ({ path }) => path.at(-1) === "audience").map(({ path, message }) => ({
        path,
        message,
      })),
    ),
  );

const STRUCTURE_AUDIENCE_NODES = ["uiSection", "uiColumns", "uiTabs", "uiForm"];
const ZONE_AUDIENCE_NODES = ["uiActions", "uiButton", "uiMenu"];

describe("audience placement lists", () => {
  it("name every node whose content takes flow elements, plus the action zone", () => {
    const schema = blockUiSchema();
    const flowNode = schema.nodes.uiDivider;

    expect(
      Record.keys(schema.nodes)
        .filter((name) => schema.nodes[name].contentMatch.matchType(flowNode) !== null)
        .toSorted(),
    ).toEqual(BLOCK_UI_FLOW_PARENTS.filter((name) => name !== "uiActions").toSorted());
    expect(
      schema.nodes.uiActions.contentMatch.matchType(schema.nodes[BLOCK_UI_AUDIENCE_SLOT]),
    ).not.toBeNull();
  });

  it("name every authorable flow, structure and zone element", () => {
    const schema = blockUiSchema();

    expect(
      [
        ...Record.keys(schema.nodes)
          .filter((name) => schema.nodes[name].isInGroup(BLOCK_UI_FLOW_GROUP))
          .filter((name) => name !== BLOCK_UI_UNSUPPORTED && name !== BLOCK_UI_AUDIENCE_SLOT),
        ...STRUCTURE_AUDIENCE_NODES,
        ...ZONE_AUDIENCE_NODES,
      ].toSorted(),
    ).toEqual([...BLOCK_UI_AUDIENCE_NODES].toSorted());
  });

  it("match the attr schemas that declare an audience", () => {
    const declaring = Record.keys(BLOCK_UI_ATTRS_SCHEMAS).filter(acceptsAudienceAttr);

    expect(declaring.toSorted()).toEqual([...BLOCK_UI_AUDIENCE_NODES].toSorted());
  });
});

describe("audience validation", () => {
  it.effect("accepts audiences on flow elements in flow positions", () =>
    Effect.gen(function* () {
      expect(yield* validateBlockUiDocument(AUDIENCE_TREE)).toEqual(AUDIENCE_TREE);
    }),
  );

  it.effect("accepts an audience on each button and the menu of the root zone", () =>
    Effect.gen(function* () {
      const document = block(
        line("Release 42"),
        node("uiActions", undefined, [
          node("uiButton", { buttonType: "copy", label: "Copy", copy: "x" }),
          node("uiButton", { buttonType: "copy", label: "Merge", copy: "y", audience: ADMINS }),
          node("uiMenu", { label: "More", audience: CREATOR }, [
            node("uiMenuItem", { itemType: "copy", label: "Copy id", copy: "42" }),
          ]),
        ]),
      );

      expect(yield* validateBlockUiDocument(document)).toEqual(document);
    }),
  );

  it.effect.each([
    [
      "a button inside a row",
      block(
        node("uiRow", undefined, [
          line("Left"),
          node("uiButton", { buttonType: "copy", label: "Copy", copy: "x", audience: CREATOR }),
        ]),
      ),
      ["content", 0, "content", 1, "attrs", "audience"],
      "<Button> can't carry an audience here; move it onto the enclosing <Row>",
    ],
    [
      "a menu item",
      block(
        node("uiActions", undefined, [
          node("uiMenu", { label: "More" }, [
            node("uiMenuItem", { itemType: "copy", label: "Copy", copy: "x", audience: CREATOR }),
          ]),
        ]),
      ),
      ["content", 0, "content", 0, "content", 0, "attrs", "audience"],
      "<MenuItem> can't carry an audience here; move it onto the enclosing <Menu>",
    ],
    [
      "a text inside a callout",
      block(node("uiCallout", undefined, [node("uiText", { audience: CREATOR }, [text("x")])])),
      ["content", 0, "content", 0, "attrs", "audience"],
      "<Text> can't carry an audience here; move it onto the enclosing <Callout>",
    ],
    [
      "a button inside a zone with an audience",
      block(
        line("Body"),
        node("uiActions", { audience: CREATOR }, [
          node("uiButton", { buttonType: "copy", label: "Copy", copy: "x", audience: ADMINS }),
        ]),
      ),
      ["content", 1, "content", 0, "attrs", "audience"],
      "<Button> sits inside another audience; audiences can't nest",
    ],
    [
      "the submit button of a form",
      block(
        node("uiForm", { action: { ref: "a0" } }, [
          reasonField(),
          node("uiActions", undefined, [
            node("uiButton", { buttonType: "submit", label: "Send", audience: CREATOR }),
          ]),
        ]),
      ),
      ["content", 0, "content", 1, "content", 0, "attrs", "audience"],
      "<Button> sits inside a <Form>; put the audience on the <Form>",
    ],
    [
      "a choice",
      block(
        node(
          "uiChoiceGroup",
          { input: "city", label: "City", appearance: "list", scope: "viewer", results: "none" },
          [node("uiChoice", { value: "a", label: "A", audience: CREATOR })],
        ),
      ),
      ["content", 0, "content", 0, "attrs", "audience"],
      "<ChoiceGroup> choice can't carry an audience here; move it onto the enclosing <ChoiceGroup>",
    ],
    [
      "an item",
      block(
        node("uiItemList", undefined, [
          node("uiItem", { audience: CREATOR }, [node("uiItemTitle", undefined, [text("One")])]),
        ]),
      ),
      ["content", 0, "content", 0, "attrs", "audience"],
      "<Item> can't carry an audience here; move it onto the enclosing <ItemList>",
    ],
    [
      "a column",
      block(
        node("uiColumns", undefined, [
          node("uiColumn", { audience: CREATOR }, [line("Left")]),
          node("uiColumn", undefined, [line("Right")]),
        ]),
      ),
      ["content", 0, "content", 0, "attrs", "audience"],
      "<Column> can't carry an audience here; move it onto the enclosing <Columns>",
    ],
    [
      "a tab",
      block(
        node("uiTabs", undefined, [
          node("uiTab", { label: "One", audience: CREATOR }, [line("x")]),
          node("uiTab", { label: "Two" }, [line("y")]),
        ]),
      ),
      ["content", 0, "content", 0, "attrs", "audience"],
      "<Tab> can't carry an audience here; move it onto the enclosing <Tabs>",
    ],
    [
      "an inline badge",
      block(
        node("uiSection", undefined, [
          node("uiText", undefined, [node("uiBadge", { label: "New", audience: CREATOR })]),
        ]),
      ),
      ["content", 0, "content", 0, "content", 0, "attrs", "audience"],
      "<Badge> can't carry an audience here; move it onto the enclosing <Text>",
    ],
    [
      "a header slot",
      block(
        node("uiHeader", undefined, [node("uiHeaderTitle", { audience: CREATOR }, [text("T")])]),
        line("Body"),
      ),
      ["content", 0, "content", 0, "attrs", "audience"],
      "<Header> title can't carry an audience; set it on a flow element instead",
    ],
    [
      "a header",
      block(
        node("uiHeader", { audience: CREATOR }, [node("uiHeaderTitle", undefined, [text("T")])]),
      ),
      ["content", 0, "attrs", "audience"],
      "<Header> can't carry an audience; set it on a flow element instead",
    ],
    [
      "a footer",
      block(line("Body"), node("uiFooter", { audience: CREATOR }, [line("Footer")])),
      ["content", 1, "attrs", "audience"],
      "<Footer> can't carry an audience; set it on a flow element instead",
    ],
    [
      "a node inside another audience",
      block(
        node("uiSection", { title: "Admin", audience: ADMINS }, [
          node("uiStack", { audience: ON_CALL }, [line("On call")]),
        ]),
      ),
      ["content", 0, "content", 0, "attrs", "audience"],
      "<Stack> sits inside another audience; audiences can't nest",
    ],
    [
      "a node deep inside another audience",
      block(
        node("uiSection", { audience: CREATOR }, [
          node("uiStack", undefined, [node("uiText", { audience: ON_CALL }, [text("Pager")])]),
        ]),
      ),
      ["content", 0, "content", 0, "content", 0, "attrs", "audience"],
      "<Text> sits inside another audience; audiences can't nest",
    ],
    [
      "a field inside a form",
      block(
        node("uiForm", { action: { ref: "a0" } }, [
          reasonField({ audience: CREATOR }),
          sendActions(),
        ]),
      ),
      ["content", 0, "content", 0, "attrs", "audience"],
      "<TextInput> sits inside a <Form>; put the audience on the <Form>",
    ],
    [
      "the submit row of a form",
      block(
        node("uiForm", { action: { ref: "a0" } }, [
          reasonField(),
          sendActions({ audience: CREATOR }),
        ]),
      ),
      ["content", 0, "content", 1, "attrs", "audience"],
      "<Actions> sits inside a <Form>; put the audience on the <Form>",
    ],
  ] as const)("rejects an audience on %s", ([, json, path, message]) =>
    Effect.gen(function* () {
      expect(yield* audienceIssues(json)).toEqual([{ path, message }]);
    }),
  );

  it.effect("accepts an audience on a form, and a form inside an audience", () =>
    Effect.gen(function* () {
      const document = block(
        node("uiForm", { action: { ref: "a0" }, audience: CREATOR }, [
          reasonField(),
          sendActions(),
        ]),
        node("uiSection", { audience: ADMINS }, [
          node("uiForm", { action: { ref: "a1" } }, [
            reasonField({ input: "note" }),
            sendActions(),
          ]),
        ]),
      );

      expect(yield* validateBlockUiDocument(document)).toEqual(document);
    }),
  );

  it.effect("reports a nested audience inside a form twice over", () =>
    Effect.gen(function* () {
      expect(
        yield* audienceIssues(
          block(
            node("uiForm", { action: { ref: "a0" }, audience: CREATOR }, [
              reasonField({ audience: ON_CALL }),
              sendActions(),
            ]),
          ),
        ),
      ).toEqual([
        {
          path: ["content", 0, "content", 0, "attrs", "audience"],
          message: "<TextInput> sits inside another audience; audiences can't nest",
        },
        {
          path: ["content", 0, "content", 0, "attrs", "audience"],
          message: "<TextInput> sits inside a <Form>; put the audience on the <Form>",
        },
      ]);
    }),
  );

  it.effect("still reports the other attrs of a node with a misplaced audience", () =>
    Effect.gen(function* () {
      const error = yield* validateBlockUiDocument(
        block(
          node(
            "uiChoiceGroup",
            { input: "city", label: "City", appearance: "list", scope: "viewer", results: "none" },
            [node("uiChoice", { value: "a", audience: CREATOR })],
          ),
        ),
      ).pipe(Effect.flip);

      expect(error.issues.map(({ reason, path }) => ({ reason, path }))).toEqual([
        { reason: "invalidAttrs", path: ["content", 0, "content", 0, "attrs", "audience"] },
        { reason: "invalidAttrs", path: ["content", 0, "content", 0, "attrs", "label"] },
      ]);
    }),
  );
});

describe("audience sanitizing", () => {
  it("drops misplaced audiences and keeps placed ones", () => {
    const sanitized = sanitizeBlockUiDocument(
      block(
        header("Deploy", node("uiBadge", { label: "New", audience: CREATOR })),
        node("uiRow", undefined, [
          line("Left"),
          node("uiButton", { buttonType: "copy", label: "Copy", copy: "x", audience: CREATOR }),
        ]),
        node("uiActions", undefined, [
          node("uiButton", { buttonType: "copy", label: "Merge", copy: "y", audience: CREATOR }),
        ]),
      ),
    );

    expect(sanitized.content).toEqual([
      header("Deploy", node("uiBadge", { label: "New" })),
      node("uiRow", undefined, [
        line("Left"),
        node("uiButton", { buttonType: "copy", label: "Copy", copy: "x" }),
      ]),
      node("uiActions", undefined, [
        node("uiButton", { buttonType: "copy", label: "Merge", copy: "y", audience: CREATOR }),
      ]),
    ]);
  });
});
