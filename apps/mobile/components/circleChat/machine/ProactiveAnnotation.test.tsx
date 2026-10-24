/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ReactNode } from "react";
import type { MachineActions } from "./types";
import { m } from "@reintersect/copy/messages";
import { render } from "@testing-library/react-native";
import { CHAT_SIZE } from "@/components/chat/model/chatSize";
import { fixtureMessage, PLAIN_NOTE, RICH_NOTE, TRIAGE, WAITING } from "./machineFixtures";
import { ProactiveAnnotation } from "./ProactiveAnnotation";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/tiptap/react-native", () =>
  jest.requireActual("@/components/chat/rows/rowsJestMocks").tiptapNativeMock(),
);
jest.mock("@reintersect/ui-react-native", () =>
  jest.requireActual("@/components/chat/rows/rowsJestMocks").uiMock(),
);
jest.mock("react-native-reanimated", () =>
  jest.requireActual("@/components/chat/rows/rowsJestMocks").reanimatedMock(),
);
jest.mock("./machineMotion", () => ({ nudgeReveal: undefined }));
jest.mock("./ProactiveFeedback", () => ({ ProactiveFeedback: () => null }));
jest.mock("./ProactiveCitation", () => ({ ProactiveCitation: () => null }));
jest.mock("@/components/chat/rows/ChatRowFlashOverlay", () => ({
  ChatRowFlashOverlay: () => null,
}));
jest.mock("@/lib/lists/listRowKey", () => ({ useListRowKey: () => "row-note" }));
jest.mock("@/components/blocks/host/rowHost", () => ({
  BlockRow: ({ inset, children }: { inset: number; children: ReactNode }) => {
    const { View } = jest.requireActual("react-native");

    return <View testID={`blockRow-${inset}`}>{children}</View>;
  },
}));

const ACTIONS: MachineActions = {
  teamId: "team-launch",
  teamSlug: "launch",
  jumpToMessage: () => undefined,
  openConversation: () => undefined,
};

const annotation = (content: typeof RICH_NOTE) =>
  render(
    <ProactiveAnnotation
      row={fixtureMessage({ id: "note", conversation: WAITING, proactive: TRIAGE, content })}
      proactive={TRIAGE}
      previous={undefined}
      flash={null}
      actions={ACTIONS}
    />,
  );

describe("ProactiveAnnotation", () => {
  it("renders an agent-written note as a document beside the feedback buttons", () => {
    const screen = annotation(RICH_NOTE);

    expect(screen.getByTestId(`blockRow-${CHAT_SIZE.proactiveInset + 80}`)).toBeTruthy();
    expect(screen.getByTestId("chatBody").props.children).toContain("Checkout errors jumped");
    expect(screen.queryByTestId("machineText")).toBeNull();
  });

  it("announces who wrote a rich note before its body", () => {
    const screen = annotation(RICH_NOTE);

    expect(screen.getByText(`${m.circle_chat_machine_written()}:`)).toBeTruthy();
  });

  it("keeps a plain note on the compact machine line", () => {
    const screen = annotation(PLAIN_NOTE);

    expect(screen.getByTestId("machineText")).toBeTruthy();
    expect(screen.queryByTestId("chatBody")).toBeNull();
    expect(screen.queryByText(`${m.circle_chat_machine_written()}:`)).toBeNull();
  });
});
