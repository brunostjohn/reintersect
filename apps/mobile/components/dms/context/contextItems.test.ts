/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ContextSectionName } from "./contextItems";
import type { ContextPromise, ContextWaiting, DmContextSections } from "./types";
import { contextItems, toggleSection } from "./contextItems";
import { CONTEXT_SECTION_LIMITS } from "./contextRows";

jest.mock("ics", () => ({ createEvent: jest.fn() }));
jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);

const NONE: ReadonlySet<ContextSectionName> = new Set();

const EMPTY: DmContextSections = {
  call: null,
  promises: [],
  waiting: [],
  decisions: [],
  agentChats: [],
  circles: [],
  memories: [],
};

const promise = (id: string, state: ContextPromise["state"]) => ({ id, state }) as ContextPromise;

const waiting = (id: string): ContextWaiting => ({
  id,
  title: `Waiting ${id}`,
  machineTitle: false,
  side: "partner",
  circle: null,
  lastMessageAt: 0,
  href: `/conversation/${id}`,
});

const waitingRows = (count: number) =>
  Array.from({ length: count }, (_, index) => waiting(`w${index}`));

describe("contextItems", () => {
  it("renders nothing for empty sections", () => {
    expect(contextItems({ sections: EMPTY, expanded: NONE })).toEqual([]);
  });

  it("flattens sections in order with namespaced keys and spacing", () => {
    const items = contextItems({
      sections: {
        ...EMPTY,
        call: { id: "c1", title: null, live: true, scheduledFor: null, circle: null, href: "/c1" },
        promises: [promise("p1", "open"), promise("p2", "done")],
        memories: [{ id: "m1", text: "Prefers mornings" }],
      },
      expanded: NONE,
    });

    expect(items.map(({ key, spacing }) => [key, spacing])).toEqual([
      ["call:header", "section"],
      ["call:c1", "inner"],
      ["promises:header", "section"],
      ["promises:p1", "inner"],
      ["promises:p2", "none"],
      ["memory:header", "section"],
      ["memory:m1", "inner"],
      ["memory:note", "inner"],
    ]);
  });

  it("counts open promises, every row elsewhere, and never the call", () => {
    const headers = contextItems({
      sections: {
        ...EMPTY,
        call: { id: "c1", title: null, live: false, scheduledFor: 1, circle: null, href: "/c1" },
        promises: [promise("p1", "done")],
        waiting: waitingRows(2),
      },
      expanded: NONE,
    }).flatMap((item) => (item.kind === "header" ? [[item.section, item.count]] : []));

    expect(headers).toEqual([
      ["call", null],
      ["promises", null],
      ["waiting", 2],
    ]);
  });

  it("caps a long section behind a more toggle until it is expanded", () => {
    const sections = { ...EMPTY, waiting: waitingRows(CONTEXT_SECTION_LIMITS.waiting + 2) };
    const collapsed = contextItems({ sections, expanded: NONE });
    const open = contextItems({ sections, expanded: new Set(["waiting"]) });

    expect(collapsed.filter(({ kind }) => kind === "waiting")).toHaveLength(
      CONTEXT_SECTION_LIMITS.waiting,
    );
    expect(collapsed.at(-1)).toMatchObject({ kind: "more", overflow: 2, expanded: false });
    expect(open.filter(({ kind }) => kind === "waiting")).toHaveLength(
      CONTEXT_SECTION_LIMITS.waiting + 2,
    );
    expect(open.at(-1)).toMatchObject({ kind: "more", overflow: 2, expanded: true });
  });

  it("keeps every key unique", () => {
    const items = contextItems({
      sections: { ...EMPTY, waiting: waitingRows(3), memories: [{ id: "w0", text: "Same id" }] },
      expanded: NONE,
    });

    expect(new Set(items.map(({ key }) => key)).size).toBe(items.length);
  });
});

describe("toggleSection", () => {
  it("adds and removes a section without touching the original set", () => {
    const opened = toggleSection(NONE, "circles");

    expect([...opened]).toEqual(["circles"]);
    expect([...toggleSection(opened, "circles")]).toEqual([]);
    expect([...NONE]).toEqual([]);
  });
});
