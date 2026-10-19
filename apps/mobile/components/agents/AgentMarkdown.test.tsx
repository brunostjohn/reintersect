/// <reference types="jest" />

import { fireEvent, render } from "@testing-library/react-native";
import { Dimensions, PixelRatio } from "react-native";
import { imageVariantWidth } from "@/lib/imageSizing";
import { AgentMarkdown } from "./AgentMarkdown";

const mockOpenImage = jest.fn();
const mockPush = jest.fn();
const mockOpenBrowser = jest.fn();
const mockCopy = jest.fn();
const mockPostResult = jest.fn();
const mockConversationResult = jest.fn();
const mockPostQueryDetails = jest.fn((): { type: string } => ({ type: "complete" }));
const mockConversationQueryDetails = jest.fn((): { type: string } => ({ type: "complete" }));
const mockRenderMention = jest.fn(
  (attrs: { itemType: string; text?: string }) => `custom:${attrs.itemType}:${attrs.text}`,
);
const mockTiptapOptions: {
  renderMention?: (attrs: { itemType: string; text?: string }) => string;
} = {};
const mockResolveImageSource = jest.fn(({ src, width }: { src: string | null; width?: number }) =>
  src ? { uri: `${src}?w=${width}` } : undefined,
);

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@reintersect/ui-react-native", () => {
  const { createContext } = jest.requireActual<typeof import("react")>("react");
  const { Pressable, Text, View } = require("react-native");
  return {
    Badge: { Root: View },
    Button: Pressable,
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    RemoteImage: require("react-native").Image,
    Text,
    TextClassContext: createContext<string | undefined>(undefined),
  };
});
jest.mock("marked", () => require("../../node_modules/marked/lib/marked.umd.js"));
jest.mock("react-native-reanimated", () => {
  const { View } = require("react-native");
  const passthrough = (value: unknown) => value;
  class Keyframe {
    duration() {
      return this;
    }
  }
  return {
    __esModule: true,
    default: { View },
    Easing: { cubic: passthrough, out: () => passthrough },
    Keyframe,
    useReducedMotion: () => false,
  };
});
jest.mock("react-native-svg", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  const { Text, View } = require("react-native");
  const Group = ({ children }: { children?: import("react").ReactNode }) =>
    createElement(View, null, children);
  return {
    __esModule: true,
    default: Group,
    Circle: Group,
    G: Group,
    Line: Group,
    Path: Group,
    Text: ({ children }: { children?: import("react").ReactNode }) =>
      createElement(Text, null, children),
  };
});
jest.mock("@reintersect/tiptap/react-native", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  const { Text } = require("react-native");
  return {
    ContentCard: ({ title }: { title: string }) => createElement(Text, null, title),
    LineStrut: () => null,
    MentionChip: ({
      attrs,
      label,
      status,
    }: {
      attrs: { itemType: string };
      label: string;
      status?: string;
    }) => createElement(Text, null, `${attrs.itemType}:${label}${status ? `:${status}` : ""}`),
    useInlineBoxAlignment: () => ({ style: undefined, onStrutLayout: () => undefined }),
    MentionNode: ({ node }: { node: { attrs: { itemType: string; text: string } } }) =>
      mockTiptapOptions.renderMention?.(node.attrs) ??
      createElement(Text, null, `${node.attrs.itemType}:${node.attrs.text}`),
    mentionFallbackLeading: () => null,
    mentionFallbackLabel: (attrs: { text?: string | null; id: string | null }) =>
      attrs.text ?? attrs.id ?? "",
    INLINE_IMAGE_WIDTH: 1536,
    THUMBNAIL_IMAGE_WIDTH: 768,
    resolveImageSource: (options: { src: string | null; width?: number }) =>
      mockResolveImageSource(options),
    TiptapContent: ({
      content,
    }: {
      content: { content: { attrs: { language: string }; content: { text: string }[] }[] };
    }) => {
      const [block] = content.content;
      return createElement(Text, null, `${block?.attrs.language}|${block?.content[0]?.text}`);
    },
    useTiptapContentOptions: () => mockTiptapOptions,
    highlightCode: (code: string, language: string | null) =>
      language === "typescript" ? [{ className: "keyword", text: `${language}|${code}` }] : null,
    MONO_FONT_CLASS: "font-mono",
  };
});
jest.mock("@reintersect/tiptap/isomorphic", () => ({
  getPreferredImageDimensions: ({ width, height }: { width: number; height: number }) => ({
    aspectRatio: width / height,
    preferredWidth: 600,
  }),
  MAX_IMAGE_HEIGHT: 400,
  MAX_IMAGE_WIDTH: 600,
  plainTextFromContent: (content: { text?: string }) => content.text ?? "",
  TABLE_CELL_MIN_WIDTH: 64,
  toMentionable: (type: string) =>
    ({ circle: "circle", conversation: "post", person: "person" })[type],
  videoMomentText: () => "",
}));
jest.mock("@reintersect/tiptap/isomorphic/codeBlock", () => ({
  formatLanguageLabel: (language: string | null) => language ?? "Plaintext",
}));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: { result: unknown; details?: { type: string } } | false) => [
    query ? query.result : undefined,
    query ? (query.details ?? { type: "complete" }) : { type: "complete" },
  ],
}));
jest.mock("@reintersect/zero", () => ({
  queries: {
    circles: {
      byId: () => ({ result: { id: "circle-1", name: "Frens", emoji: "🎉" } }),
      findBySlug: () => ({ result: undefined }),
    },
    people: { person: () => ({ result: { user: { name: "Bruno St John" } } }) },
    posts: {
      thisPost: ({ postId }: { postId: string }) => ({
        result: mockPostResult(postId),
        details: mockPostQueryDetails(),
      }),
    },
    ai: {
      conversation: ({ id }: { id: string }) => ({
        result: mockConversationResult(id),
        details: mockConversationQueryDetails(),
      }),
    },
  },
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: mockOpenBrowser }));
jest.mock("@/components/agents/AgentMessageActions", () => ({
  copyAgentText: (text: string) => {
    mockCopy(text);
    return Promise.resolve(true);
  },
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null, useIconColor: () => "#000000" }));
jest.mock("@/hooks/useTheme", () => ({
  useResolvedScheme: () => "light",
  useTheme: () => ({ border: "#e4e4e7", mutedForeground: "#71717a" }),
}));
jest.mock("@/lib/haptics", () => ({ haptics: { success: jest.fn(), tap: jest.fn() } }));
jest.mock("@/components/ImageLightbox", () => ({
  useImageLightbox: () => ({ open: mockOpenImage }),
}));
jest.mock("@/hooks/useAuthHeaders", () => ({ useAuthHeaders: () => ({ Cookie: "private" }) }));
jest.mock("@/lib/constants", () => ({
  API_URL: "https://api.example.com",
  DASHBOARD_URL: "https://app.example.com",
}));
jest.mock("@/lib/routes", () => ({ redirectUrlToRoute: () => null }));

const layoutWidth = { nativeEvent: { layout: { width: 320, height: 200 } } };

afterEach(() => {
  jest.restoreAllMocks();
  mockPostResult.mockReset();
  mockConversationResult.mockReset();
  mockPostQueryDetails.mockReset().mockReturnValue({ type: "complete" });
  mockConversationQueryDetails.mockReset().mockReturnValue({ type: "complete" });
  mockRenderMention.mockClear();
  mockTiptapOptions.renderMention = undefined;
});

it.each([
  [1, 390, 768],
  [3, 390, 1536],
  [3, 1024, 2560],
])("sizes inline attachments for %sx density at %s points", (density, width, expected) => {
  jest.spyOn(PixelRatio, "get").mockReturnValue(density);
  jest
    .spyOn(Dimensions, "get")
    .mockReturnValue({ width, height: 844, scale: density, fontScale: 1 });
  mockResolveImageSource.mockClear();

  render(<AgentMarkdown content={'<Image assetId="photo-1" alt="Photo" />'} />);

  expect(mockResolveImageSource).toHaveBeenCalledWith(
    expect.objectContaining({ src: "photo-1", width: expected }),
  );
});

it.each([
  [1, 320],
  [3, 768],
  [4, 1536],
])("sizes gallery thumbnails for %sx density", (density, expected) => {
  jest.spyOn(PixelRatio, "get").mockReturnValue(density);
  mockResolveImageSource.mockClear();
  mockOpenImage.mockClear();

  const screen = render(
    <AgentMarkdown content={'<Gallery>\n<Image assetId="photo-1" alt="Photo" />\n</Gallery>'} />,
  );

  expect(mockResolveImageSource).toHaveBeenCalledWith(
    expect.objectContaining({ src: "photo-1", width: expected }),
  );
  fireEvent.press(screen.getByRole("imagebutton"));
  expect(mockOpenImage).toHaveBeenCalledWith({ alt: "Photo", uri: "photo-1?w=2560" });
});

it("renders parsed formatting, tasks, tables, and opens a safe image", () => {
  mockOpenImage.mockReset();
  mockResolveImageSource.mockClear();
  const screen = render(
    <AgentMarkdown
      content={
        "# Summary\n\n- [x] Ship\n- [ ] Review\n\n| Item | State |\n| --- | --- |\n| App | Done |\n\n![Chart](https://images.example.com/chart.png)\n\n`code`"
      }
    />,
  );
  expect(screen.getByText("Summary")).toBeTruthy();
  expect(screen.getByText("Ship")).toBeTruthy();
  expect(screen.getByText("Done")).toBeTruthy();
  expect(screen.getByText(/code/)).toBeTruthy();
  expect(screen.queryByText("☑")).toBeNull();
  fireEvent.press(screen.getByRole("imagebutton"));
  expect(mockResolveImageSource).toHaveBeenCalledWith(
    expect.objectContaining({
      src: "https://images.example.com/chart.png",
      width: imageVariantWidth({
        layoutWidth: Math.min(600, Dimensions.get("window").width),
        widths: [320, 768, 1536, 2560],
      }),
    }),
  );
  expect(mockOpenImage).toHaveBeenCalledWith({
    alt: "Chart",
    uri: "https://images.example.com/chart.png?w=2560",
  });
});

it("numbers an ordered list from its start", () => {
  const screen = render(<AgentMarkdown content={"1. First\n2. Second\n\n3. Third"} />);
  expect(screen.getByText("1.")).toBeTruthy();
  expect(screen.getByText("2.")).toBeTruthy();
});

it("highlights code with the shared highlighter inside one frame and copies it", () => {
  mockCopy.mockReset();
  const screen = render(<AgentMarkdown content={"```ts\nconst a = 1;\n```"} />);
  expect(screen.getByText("typescript|const a = 1;")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Copy code" }));
  expect(mockCopy).toHaveBeenCalledWith("const a = 1;");
});

it("renders math as a readable labelled expression and copies the source", () => {
  mockCopy.mockReset();
  const screen = render(
    <AgentMarkdown
      content={
        "Holds while $\\lvert h_i - \\hat{h} \\rvert < \\epsilon$ for $5 and $10.\n\n$$\n\\operatorname{pitch}(n) = \\sum_{i=0}^{n} \\frac{h_i}{1 + e^{-\\gamma i}}\n$$"
      }
    />,
  );
  expect(screen.getByText("Math")).toBeTruthy();
  expect(screen.getByText("pitch(n) = Σᵢ₌₀ⁿ hᵢ/(1 + e^(−γ i))")).toBeTruthy();
  expect(screen.getByText(/\| hᵢ − h\u0302 \| < ε/)).toBeTruthy();
  expect(screen.getByText(/for \$5 and \$10/)).toBeTruthy();
  expect(screen.queryByText(/\$\$/)).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Copy" }));
  expect(mockCopy).toHaveBeenCalledWith(
    "\\operatorname{pitch}(n) = \\sum_{i=0}^{n} \\frac{h_i}{1 + e^{-\\gamma i}}",
  );
});

it("draws a chart from Point children instead of raw MDX", () => {
  const screen = render(
    <AgentMarkdown
      content={
        'Latency:\n\n<Chart kind="line" title="p95 response time" unit="ms">\n<Point label="Mon" value={182} />\n<Point label="Tue" value={174} />\n</Chart>'
      }
    />,
  );
  const chart = screen.getByRole("image");
  expect(chart.props.accessibilityLabel).toBe("p95 response time, ms, Mon: 182, Tue: 174");
  fireEvent(chart, "layout", layoutWidth);
  expect(screen.getByText("Mon")).toBeTruthy();
  expect(screen.queryByText(/<Point/)).toBeNull();
  expect(screen.queryByText(/<Chart/)).toBeNull();
});

it("keeps Details collapsed until its title is pressed", () => {
  const screen = render(
    <AgentMarkdown
      content={
        '<Details title="The full backoff math">\n- attempt 1: 1s\n- attempt 2: 2s\n</Details>'
      }
    />,
  );
  expect(screen.queryByText(/<Details/)).toBeNull();
  expect(screen.queryByText("attempt 1: 1s")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "The full backoff math" }));
  expect(screen.getByText("attempt 1: 1s")).toBeTruthy();
});

it("resolves inline mentions into chips", () => {
  const screen = render(
    <AgentMarkdown
      content={
        'Looping in <Mention type="person" id="member-1" label="Old name" /> from <Mention type="circle" id="circle-1" />.'
      }
    />,
  );
  expect(screen.getByText("person:Bruno St John")).toBeTruthy();
  expect(screen.getByText("circle:Frens")).toBeTruthy();
  expect(screen.queryByText(/<Mention/)).toBeNull();
});

it("resolves generic conversation mentions to accessible agent chats or posts", () => {
  mockTiptapOptions.renderMention = mockRenderMention;

  mockPostResult.mockImplementation((id: string) => {
    if (id === "post-1") return { title: { text: "Post title" }, team: { emoji: "📝" } };
    if (id === "both-1") return { title: { text: "Post wins" } };
    return undefined;
  });
  mockConversationResult.mockImplementation((id: string) => {
    if (id === "agent-chat-1") return { title: "Agent chat title" };
    if (id === "both-1") return { title: "Agent chat loses" };
    return undefined;
  });

  const screen = render(
    <AgentMarkdown
      content={
        '<Mention type="conversation" id="agent-chat-1" label="Private serialized title" /> and <Mention type="conversation" id="post-1" label="Old post title" /> and <Mention type="conversation" id="hidden-chat-1" label="Hidden private title" /> and <Mention type="conversation" id="both-1" label="Conflicting serialized title" />'
      }
    />,
  );

  expect(mockRenderMention).toHaveBeenCalledWith(
    expect.objectContaining({ itemType: "agentConversation", text: "Agent chat title" }),
  );
  expect(mockRenderMention).toHaveBeenCalledWith(
    expect.objectContaining({ itemType: "post", text: "Post title" }),
  );
  expect(screen.getByText("post:Conversation:unavailable")).toBeTruthy();
  expect(mockRenderMention).toHaveBeenCalledWith(
    expect.objectContaining({ itemType: "post", text: "Post wins" }),
  );
  expect(mockRenderMention).not.toHaveBeenCalledWith(
    expect.objectContaining({ itemType: "agentConversation", text: "Agent chat loses" }),
  );
  expect(mockRenderMention).toHaveBeenCalledTimes(3);
  expect(screen.queryByText("Private serialized title")).toBeNull();
  expect(screen.queryByText("Hidden private title")).toBeNull();
  expect(screen.queryByText("Conflicting serialized title")).toBeNull();
});

it("does not render a navigable generic conversation mention while targets are loading", () => {
  mockPostQueryDetails.mockReturnValue({ type: "unknown" });
  mockConversationQueryDetails.mockReturnValue({ type: "unknown" });

  const screen = render(
    <AgentMarkdown
      content={
        'Still loading <Mention type="conversation" id="chat-1" label="Private serialized title" />.'
      }
    />,
  );

  expect(screen.queryByText(/^(post|agentConversation):/)).toBeNull();
  expect(screen.queryByText("Private serialized title")).toBeNull();
});

it("renders badges, keys and unclosed tags without raw markup", () => {
  const screen = render(
    <AgentMarkdown
      content={
        'Deploys are <Badge label="paused" variant="destructive" />, press <Kbd keys="mod+K" />.\n\n<Callout title="Heads up">\nStill streaming'
      }
    />,
  );
  expect(screen.getByText("paused")).toBeTruthy();
  expect(screen.getByText("⌘ K")).toBeTruthy();
  expect(screen.getByText("Still streaming")).toBeTruthy();
  expect(screen.queryByText(/<Callout|<Badge|<Kbd/)).toBeNull();
});
