/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import NewCircleScreen from "@/app/(app)/(tabs)/(home,inbox,search)/circle/new";

interface MockCircleRow {
  readonly team: { readonly id: string; readonly slug: string } | undefined;
}

interface MockChildren {
  readonly children: ReactNode;
}

interface MockToolbarButtonProps extends MockChildren {
  readonly onPress: () => void;
  readonly disabled: boolean;
}

interface MockState {
  circleChat: boolean;
  complete: boolean;
  external: string | undefined;
  rows: ReadonlyArray<MockCircleRow>;
  suffixCalls: number;
}

const mockSuffixBatches = [
  ["k7", "m2p9", "x1y2z3", "abcdefghijkl"],
  ["q4", "r5s6", "t7u8v9", "mnopqrstuvwx"],
];

const mockReplace = jest.fn();
const mockMutate = jest.fn();
const mockRun = jest.fn();
const mockToast = jest.fn();
const mockState: MockState = {
  circleChat: true,
  complete: true,
  external: undefined,
  rows: [],
  suffixCalls: 0,
};

jest.mock("@reintersect/database/zero/react", () => ({
  useZero: () => ({ mutate: mockMutate, run: mockRun }),
  useQuery: () => [mockState.rows, { type: mockState.complete ? "complete" : "unknown" }],
}));
jest.mock("@reintersect/zero", () => ({
  mutators: { team: { create: (input: unknown) => input } },
  queries: {
    circles: { byId: (input: unknown) => input, myCircles: () => "myCircles" },
  },
}));
jest.mock("@reintersect/zero/helpers", () => ({
  ...jest.requireActual("../../../../packages/zero/src/helpers/circleSlugCandidates"),
  createCircleSlugSuffixes: () => {
    const batch = mockSuffixBatches[Math.min(mockState.suffixCalls, mockSuffixBatches.length - 1)];
    mockState.suffixCalls += 1;
    return batch;
  },
}));
jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/circleSlug"),
);
jest.mock("expo-router", () => {
  const { Pressable, Text } = require("react-native") as typeof import("react-native");
  const Toolbar = ({ children }: MockChildren) => <>{children}</>;
  Toolbar.Button = ({ onPress, disabled, children }: MockToolbarButtonProps) => (
    <Pressable testID="create" onPress={onPress} accessibilityState={{ disabled }}>
      <Text>{children}</Text>
    </Pressable>
  );
  return {
    Stack: { Screen: () => null, Toolbar },
    useLocalSearchParams: () => ({ external: mockState.external }),
    useRouter: () => ({ back: jest.fn(), replace: mockReplace }),
  };
});
jest.mock("@reintersect/ui-react-native", () =>
  jest.requireActual("@/components/chat/rows/rowsJestMocks").uiMock(),
);
jest.mock("@/components/native/TextField", () => ({
  TextField: require("react-native").TextInput,
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/settings/SettingsScaffold", () => ({
  SettingsScaffold: ({ children }: MockChildren) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
}));
jest.mock("@/hooks/useTheme", () => ({
  useTheme: () => ({ brand: "#773aed", brandForeground: "#ffffff", tertiary: "#a1a1aa" }),
}));
jest.mock("@/hooks/useCircleChatFlag", () => ({
  useCircleChatEnabled: () => mockState.circleChat,
}));
jest.mock("@/components/emoji/EmojiPickerProvider", () => ({
  useEmojiPicker: () => ({ pickEmoji: jest.fn() }),
}));
jest.mock("lucide-react-native", () => ({ Lock: () => null }));
jest.mock("posthog-react-native", () => ({ useFeatureFlagResult: () => undefined }));
jest.mock("@/lib/posthog", () => ({ posthog: {} }));
jest.mock("@/lib/constants", () => ({ dev: false }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn(), success: jest.fn() } }));
jest.mock("@/lib/toast", () => ({ showToast: (options: unknown) => mockToast(options) }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

const settles = () =>
  mockMutate.mockReturnValue({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  });

const rejects = () =>
  mockMutate.mockReturnValueOnce({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "error", error: { message: "Rejected" } }),
  });

const createdArgs = (call = 0) =>
  mockMutate.mock.calls[call]?.[0] as Record<string, unknown> | undefined;

const typeName = (screen: ReturnType<typeof render>, name: string) =>
  fireEvent.changeText(screen.getByTestId("newCircleNameInput"), name);

beforeEach(() => {
  mockReplace.mockReset();
  mockMutate.mockReset();
  mockRun.mockReset();
  mockToast.mockReset();
  mockRun.mockResolvedValue({ slug: "planning" });
  Object.assign(mockState, {
    circleChat: true,
    complete: true,
    external: undefined,
    rows: [],
    suffixCalls: 0,
  });
});

it("submits the name's URL with a candidate batch and opens the committed circle", async () => {
  settles();
  mockRun.mockResolvedValue({ slug: "planning-k7" });
  const screen = render(<NewCircleScreen />);
  typeName(screen, "Planning");
  fireEvent.press(screen.getByTestId("create"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/circle/planning-k7"));
  expect(createdArgs()).toMatchObject({
    name: "Planning",
    slug: "planning",
    slugSuffixes: mockSuffixBatches[0],
    external: false,
    kind: "chat",
    visibility: "public",
  });
  expect(mockRun).toHaveBeenCalledWith({ circleId: createdArgs()?.id }, { type: "complete" });
});

it("previews a suffixed URL when a known circle already uses the name", () => {
  mockState.rows = [{ team: { id: "circle-other", slug: "planning" } }];
  const screen = render(<NewCircleScreen />);
  typeName(screen, "Planning");
  expect(screen.getByTestId("newCircleUrlPreview").props.children).toBe(
    m.sidebar_circles_form_url_preview({ slug: "planning-k7" }),
  );
});

it("shows no URL line while the name's URL is free", () => {
  mockState.rows = [{ team: { id: "circle-other", slug: "design" } }];
  const screen = render(<NewCircleScreen />);
  typeName(screen, "Planning");
  expect(screen.queryByTestId("newCircleUrlPreview")).toBeNull();
});

it("waits for the circle list before enabling create", () => {
  mockState.complete = false;
  settles();
  const screen = render(<NewCircleScreen />);
  typeName(screen, "Planning");
  expect(screen.getByTestId("create").props.accessibilityState).toMatchObject({ disabled: true });
  fireEvent.press(screen.getByTestId("create"));
  expect(mockMutate).not.toHaveBeenCalled();
});

it("keeps the name and refreshes the URL candidates when creation fails", async () => {
  rejects();
  const screen = render(<NewCircleScreen />);
  typeName(screen, "Planning");
  fireEvent.press(screen.getByTestId("create"));
  await waitFor(() =>
    expect(mockToast).toHaveBeenCalledWith({
      kind: "error",
      title: m.sidebar_circles_create_failed(),
    }),
  );
  expect(mockReplace).not.toHaveBeenCalled();
  expect(screen.getByTestId("newCircleNameInput").props.value).toBe("Planning");

  settles();
  fireEvent.press(screen.getByTestId("create"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/circle/planning"));
  expect(createdArgs(1)?.slugSuffixes).toEqual(mockSuffixBatches[1]);
  expect(createdArgs(1)?.id).toBe(createdArgs(0)?.id);
});

it("creates the discussion style the person picked", async () => {
  settles();
  const screen = render(<NewCircleScreen />);
  fireEvent.press(screen.getByTestId("newCircleKind-posts"));
  expect(screen.getByTestId("newCircleKind-posts").props.accessibilityState).toMatchObject({
    checked: true,
  });
  typeName(screen, "Research");
  fireEvent.press(screen.getByTestId("create"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  expect(createdArgs()).toMatchObject({ slug: "research", kind: "posts" });
});

it("shows no style and sends no kind without circle chat", async () => {
  mockState.circleChat = false;
  settles();
  const screen = render(<NewCircleScreen />);
  expect(screen.queryByTestId("newCircleKind")).toBeNull();
  typeName(screen, "Planning");
  fireEvent.press(screen.getByTestId("create"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  expect(createdArgs()).not.toHaveProperty("kind");
});

it("creates a private circle when the switch is on", async () => {
  settles();
  const screen = render(<NewCircleScreen />);
  fireEvent(screen.getByTestId("newCirclePrivateSwitch"), "valueChange", true);
  typeName(screen, "Planning");
  fireEvent.press(screen.getByTestId("create"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  expect(createdArgs()).toMatchObject({ visibility: "private" });
});

it("explains an external circle and sends it without a style", async () => {
  mockState.external = "1";
  settles();
  const screen = render(<NewCircleScreen />);
  expect(screen.getByText(m.connect_sidebar_create_external_description())).toBeTruthy();
  expect(screen.getByTestId("newCircleNextStep").props.children).toBe(
    m.connect_sidebar_create_external_next_step(),
  );
  expect(screen.queryByTestId("newCircleKind")).toBeNull();
  typeName(screen, "Acme partnership");
  fireEvent.press(screen.getByTestId("create"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  expect(createdArgs()).toMatchObject({ external: true, slug: "acme-partnership" });
  expect(createdArgs()).not.toHaveProperty("kind");
});

it("asks for a name once the name is cleared", () => {
  const screen = render(<NewCircleScreen />);
  expect(screen.queryByTestId("newCircleNameError")).toBeNull();
  typeName(screen, "P");
  typeName(screen, "   ");
  expect(screen.getByTestId("newCircleNameError").props.children).toBe(
    m.sidebar_circles_form_name_required(),
  );
  expect(screen.getByTestId("create").props.accessibilityState).toMatchObject({ disabled: true });
});
