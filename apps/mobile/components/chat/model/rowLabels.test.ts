/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { conversationTitle } from "./rowLabels";

jest.mock("@reintersect/effect/schema", () => jest.requireActual("./jestMocks").effectSchemaMock());
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("./jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("./jestMocks").tiptapValidatorsMock(),
);

describe("conversationTitle", () => {
  it("keeps a real title and names an empty one", () => {
    expect(conversationTitle("Team price")).toBe("Team price");
    expect(conversationTitle("   ")).toBe("Untitled conversation");
    expect(conversationTitle(null)).toBe("Untitled conversation");
  });
});
