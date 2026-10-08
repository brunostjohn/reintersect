/// <reference types="jest" />

import type { ReactNode } from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";
import { PostExecuteProvider, usePostExecute } from "./PostExecuteSheet";

const mockMutate = jest.fn();
const mockAwaitAgentMutation = jest.fn();
const mockPush = jest.fn();
const mockToast = jest.fn();
const mockEnabled = { value: true };
const mockModel = {
  id: "model-1",
  provider: "anthropic",
  displayName: "Claude",
  defaultReasoningEffort: "low",
  reasoningEfforts: ["low"],
};

jest.mock("@reintersect/database/zero/react", () => ({
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/database/ulid", () => ({ createUlid: () => "event-1" }));
jest.mock("@reintersect/tiptap/isomorphic", () => ({
  buildDocFromText: (value: string) => ({ value }),
  trimJsonContent: (value: unknown) => value,
}));
jest.mock("@reintersect/ui-react-native", () => ({
  Button: require("react-native").Pressable,
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/components/native/NativeSheet", () => ({
  NativeSheet: ({
    visible,
    confirm,
    children,
  }: {
    visible: boolean;
    confirm: { testID: string; onPress: () => void; disabled?: boolean };
    children: ReactNode;
  }) => {
    const { Pressable: MockPressable, View: MockView } = require("react-native");
    return visible ? (
      <MockView>
        <MockPressable
          testID={confirm.testID}
          disabled={confirm.disabled}
          onPress={confirm.onPress}
        />
        {children}
      </MockView>
    ) : null;
  },
}));
jest.mock("@/hooks/useTheme", () => ({
  useResolvedScheme: () => "light",
  useTheme: () => ({ primary: "#773aed", tertiary: "#c7c7cc" }),
}));
jest.mock("@reintersect/zero", () => ({
  mutators: { ai: { executePost: (value: unknown) => value } },
}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/components/agents/AgentProviderNotice", () => ({
  AgentProviderNotice: () => null,
}));
jest.mock("zeego/dropdown-menu", () => {
  const { View: MockView } = require("react-native");
  const Part = ({ children }: { children?: ReactNode }) => <MockView>{children}</MockView>;
  return {
    CheckboxItem: Part,
    Content: Part,
    Group: Part,
    ItemIndicator: Part,
    ItemTitle: Part,
    Label: Part,
    Root: Part,
    Trigger: Part,
  };
});
jest.mock("@/components/models/ModelPicker", () => ({ ModelPicker: () => null }));
jest.mock("@/components/brand/BrandLogo", () => ({
  BrandLogo: () => null,
  MODEL_PROVIDER_BRANDS: {},
}));
jest.mock("@/components/PosthogTracker", () => ({
  useAgentsEnabled: () => mockEnabled.value,
}));
jest.mock("@/components/posts/postContext", () => ({
  useOptionalPost: () => ({ id: "post-1", teamId: "circle-1", team: null }),
}));
jest.mock("@/components/agents/AgentPicker", () => ({ AgentPicker: () => null }));
jest.mock("@/components/connect/circleConnectionContext", () => ({
  useCircleWritable: () => true,
}));
jest.mock("@/hooks/agents/useAgentKindSelection", () => ({
  useAgentKindSelection: () => ({
    flagEnabled: true,
    agent: "claudeCode",
    availability: { reintersect: "ready", claudeCode: "ready", codex: "connect" },
    select: jest.fn(),
    connect: jest.fn(),
  }),
}));
jest.mock("@reintersect/effect/schema", () => ({
  conversationTypeAllowsProvider: () => true,
}));
jest.mock("@/hooks/agents/useAgentModelProviderGate", () => ({
  useAgentModelProviderGate: () => ({ ready: true, blockedBy: null, staleProviders: false }),
}));
jest.mock("@/hooks/useAgentNoun", () => ({
  useAgentNoun: () => ({ lower: "agent", indefinite: "an agent" }),
}));
jest.mock("@/lib/agents/model", () => ({
  readAgentModelSelection: () => ({ model: mockModel, reasoningEffort: "low" }),
  useAgentModels: () => ({
    data: { models: [mockModel] },
    isSuccess: true,
    isPending: false,
    isError: false,
  }),
}));
jest.mock("@/lib/agents/mutation", () => ({
  awaitAgentMutation: (value: unknown) => mockAwaitAgentMutation(value),
}));
jest.mock("@/lib/analytics", () => ({ captureMobileEvent: jest.fn() }));
jest.mock("@/lib/auth", () => ({
  auth: {
    useSession: () => ({
      data: { user: { id: "user-1" }, session: { activeOrganizationId: "org-1" } },
    }),
  },
}));
jest.mock("@/lib/toast", () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));

const OpenExecute = () => {
  const execute = usePostExecute();
  return (
    <Pressable onPress={() => execute.open({ source: "actions_bar" })}>
      <Text>Open execute</Text>
    </Pressable>
  );
};

beforeEach(() => {
  mockMutate.mockReset();
  mockAwaitAgentMutation.mockReset();
  mockPush.mockReset();
  mockToast.mockReset();
  mockEnabled.value = true;
});

it("retains the direction note and sheet when the server rejects execution", async () => {
  mockMutate.mockReturnValue({});
  mockAwaitAgentMutation.mockRejectedValue(new Error("Rejected"));
  const screen = render(
    <PostExecuteProvider>
      <OpenExecute />
    </PostExecuteProvider>,
  );
  fireEvent.press(screen.getByText("Open execute"));
  fireEvent.changeText(screen.getByTestId("postExecuteNote"), "Check the latest decision");
  fireEvent.press(screen.getByTestId("postExecuteSubmit"));

  await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
  expect(screen.getByTestId("postExecuteNote").props.value).toBe("Check the latest decision");
  expect(mockPush).not.toHaveBeenCalled();
});

it("does not open execution when agents are unavailable", () => {
  mockEnabled.value = false;
  const screen = render(
    <PostExecuteProvider>
      <OpenExecute />
    </PostExecuteProvider>,
  );
  fireEvent.press(screen.getByText("Open execute"));
  expect(screen.queryByTestId("postExecuteNote")).toBeNull();
  expect(mockMutate).not.toHaveBeenCalled();
});

it("starts the execution on the chosen agent kind", async () => {
  mockMutate.mockReturnValue({});
  mockAwaitAgentMutation.mockResolvedValue(undefined);
  const screen = render(
    <PostExecuteProvider>
      <OpenExecute />
    </PostExecuteProvider>,
  );
  fireEvent.press(screen.getByText("Open execute"));
  fireEvent.press(screen.getByTestId("postExecuteSubmit"));

  await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
  expect(mockMutate).toHaveBeenCalledWith(
    expect.objectContaining({ conversationType: "claudeCode", modelId: "model-1" }),
  );
});
