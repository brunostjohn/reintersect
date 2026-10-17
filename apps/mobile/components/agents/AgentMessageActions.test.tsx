/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import { act, fireEvent, render } from "@testing-library/react-native";
import { ListRowKeyContext } from "@/lib/lists/listRowKey";
import { AgentMessageActions } from "./AgentMessageActions";

jest.mock("@/components/native/Icon", () => ({ useIconColor: () => "#000000" }));
jest.mock("@/components/agents/AgentMessageParts", () => ({ AgentSpinner: () => null }));
jest.mock("@/components/publicLinks/CopyFeedbackIcon", () => ({ CopyFeedbackIcon: () => null }));
jest.mock("@/components/publicLinks/useCopyFeedback", () => ({
  useCopyFeedback: () => ({ copied: false, copy: jest.fn() }),
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("@/lib/toast", () => ({ showToast: jest.fn() }));

const deferred = () => {
  const resolvers: Array<() => void> = [];
  const promise = new Promise<void>((resolve) => {
    resolvers.push(() => resolve());
  });

  return {
    promise,
    resolve: () => {
      for (const resolve of resolvers) resolve();
    },
  };
};

const actionsUnder = (rowKey: string, onRegenerate: () => Promise<void>) => (
  <ListRowKeyContext.Provider value={rowKey}>
    <AgentMessageActions copyText="" onRegenerate={onRegenerate} />
  </ListRowKeyContext.Provider>
);

it("drops a pending spinner when reused for another row and ignores the old row's late finish", async () => {
  const first = deferred();
  const second = deferred();
  const screen = render(actionsUnder("row-a", () => first.promise));
  const regenerate = () => screen.getByLabelText(m.agents_activity_message_regenerate());

  fireEvent.press(regenerate());
  expect(regenerate().props.accessibilityState).toMatchObject({ busy: true });

  screen.rerender(actionsUnder("row-b", () => second.promise));
  expect(regenerate().props.accessibilityState).toMatchObject({ busy: false });

  fireEvent.press(regenerate());
  expect(regenerate().props.accessibilityState).toMatchObject({ busy: true });

  await act(async () => {
    first.resolve();
    await first.promise;
  });
  expect(regenerate().props.accessibilityState).toMatchObject({ busy: true });

  await act(async () => {
    second.resolve();
    await second.promise;
  });
  expect(regenerate().props.accessibilityState).toMatchObject({ busy: false });
});
