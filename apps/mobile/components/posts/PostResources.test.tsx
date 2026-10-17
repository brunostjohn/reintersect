/// <reference types="jest" />

import { act, render, waitFor } from "@testing-library/react-native";
import { PostResources } from "./PostResources";

const mockMutate = jest.fn();
const mockMenuItems: { current: { label: string; onPress: () => void }[] } = { current: [] };
const mockToast = jest.fn();
const mockPost = {
  id: "post-1",
  teamId: "circle-1",
  authorId: "author-1",
  resources: [
    {
      externalRef: "resource-1",
      provider: "linear",
      boundBy: "linked",
      resource: { title: "Roadmap", url: "https://linear.app/example" },
    },
  ],
  mentions: [],
  mentionedIn: [],
};
const mockIdentity = { isAdminOrOwner: false, memberId: "viewer-1" };

jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [[{ teamId: "circle-1", role: "member" }]],
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/tiptap/isomorphic", () => ({ plainTextFromContent: () => "" }));
jest.mock("@/components/posts/PostHeader", () => ({
  Clipboard: null,
  groupMenuItems: (groups: unknown[][]) => groups.flat(),
}));
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@reintersect/zero", () => ({
  queries: { circles: { myCircles: () => ({}) } },
  mutators: { post: { dismissResource: (input: unknown) => input } },
}));
jest.mock("@/components/agents/AgentLink", () => ({
  safeAgentLink: () => true,
  useOpenAgentLink: () => jest.fn(),
}));
jest.mock("@/components/native/NativeContextMenu", () => ({
  NativeContextMenu: ({
    items,
    children,
  }: {
    items: { label: string; onPress: () => void }[];
    children: unknown;
  }) => {
    mockMenuItems.current = items;
    return children;
  },
}));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({ children }: { children: unknown }) => children,
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/settings/integrations/ProviderLogo", () => ({ ProviderLogo: () => null }));
jest.mock("@/hooks/useTheme", () => ({ useResolvedScheme: () => "light" }));
jest.mock("@/components/posts/postContext", () => ({ usePost: () => ({ post: mockPost }) }));
jest.mock("@/hooks/useMe", () => ({
  useMe: () => ({ isAdminOrOwner: mockIdentity.isAdminOrOwner }),
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => mockIdentity.memberId }));
jest.mock("@/lib/analytics", () => ({ captureMobileEvent: jest.fn() }));
jest.mock("@/lib/constants", () => ({ dev: true }));
jest.mock("@/lib/posthog", () => ({ posthog: {} }));
jest.mock("@/lib/toast", () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("posthog-react-native", () => ({ useFeatureFlagResult: () => ({ enabled: true }) }));

beforeEach(() => {
  mockMutate.mockReset();
  mockMenuItems.current = [];
  mockToast.mockReset();
  mockIdentity.isAdminOrOwner = false;
  mockIdentity.memberId = "viewer-1";
});

it("does not offer resource management to a viewer", () => {
  const screen = render(<PostResources />);
  expect(screen.getByText("Roadmap")).toBeTruthy();
  expect(mockMenuItems.current.map((item) => item.label)).toEqual(["Open"]);
});

it("keeps a resource attached when the server rejects unlink", async () => {
  mockIdentity.memberId = "author-1";
  mockMutate.mockReturnValue({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "error", error: { message: "Rejected" } }),
  });
  const screen = render(<PostResources />);
  const unlink = mockMenuItems.current.find((item) => item.label === "Unlink")?.onPress;
  expect(unlink).toBeDefined();
  act(() => unlink?.());

  await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByText("Undo")).toBeNull());
  expect(screen.getByText("Roadmap")).toBeTruthy();
});
