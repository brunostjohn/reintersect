/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { m } from "@reintersect/copy/messages";
import { perspectiveName } from "./participantView";

const MEMBER_VIEW = { memberWorkspace: null, homeWorkspace: null };

const CONNECTED_VIEW = { memberWorkspace: "Sandbox", homeWorkspace: "Reintersect" };

it("qualifies people from other workspaces from the viewer's side", () => {
  expect(
    perspectiveName({
      kind: "external",
      name: "Fabia",
      workspace: "Sandbox",
      perspective: MEMBER_VIEW,
    }),
  ).toBe(m.connect_calls_person_workspace({ name: "Fabia", workspace: "Sandbox" }));
  expect(
    perspectiveName({ kind: "member", name: "Ada", workspace: null, perspective: CONNECTED_VIEW }),
  ).toBe(m.connect_calls_person_workspace({ name: "Ada", workspace: "Sandbox" }));
});

it("leaves the viewer's own workspace and plain members unqualified", () => {
  expect(
    perspectiveName({
      kind: "external",
      name: "Bruno",
      workspace: "Reintersect",
      perspective: CONNECTED_VIEW,
    }),
  ).toBe("Bruno");
  expect(
    perspectiveName({ kind: "member", name: "Ada", workspace: null, perspective: MEMBER_VIEW }),
  ).toBe("Ada");
  expect(
    perspectiveName({ kind: "guest", name: null, workspace: null, perspective: CONNECTED_VIEW }),
  ).toBeNull();
});
