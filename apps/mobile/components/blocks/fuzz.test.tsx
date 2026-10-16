/// <reference types="jest" />

import type { FuzzedBlock, FuzzMode } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
import type { ReactNode } from "react";
import type { BlockSession } from "@/components/blocks/core/types";
import type { NativeMenuItem } from "@/components/native/types";
import {
  FUZZ_VIEWER_ID,
  fuzzBlock,
  fuzzBlockSource,
} from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
import { TiptapContentProvider } from "@reintersect/tiptap/react-native";
import { render } from "@testing-library/react-native";
import { Array, Either, Option } from "effect";
import { Text } from "react-native";
import { BlockUiTree } from "@/components/blocks/core/BlockUiTree";
import { BlockScope } from "@/components/blocks/core/context";
import { STATIC_SESSION } from "@/components/blocks/core/session";
import { IntegrationBlockStore } from "@/components/blocks/core/store";

const SEEDS = 300;
const TIMEOUT = 600_000;

jest.mock("@sentry/react-native", () => ({
  ErrorBoundary: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@reintersect/ui-react-native", () => {
  const { createContext } = jest.requireActual<typeof import("react")>("react");
  const { Text: MockText, TextInput: MockTextInput, View: MockView } = require("react-native");

  return {
    ...jest.requireActual("@reintersect/ui-react-native/theme"),
    Text: MockText,
    EmojiText: MockText,
    Input: MockTextInput,
    Textarea: MockTextInput,
    RemoteImage: MockView,
    Icon: () => null,
    Tooltip: {
      Root: MockView,
      Trigger: ({ children }: { children: ReactNode }) => children,
      Content: ({ children }: { children: ReactNode }) => children,
    },
    TextClassContext: createContext<string | undefined>(undefined),
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  };
});
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  Easing: { linear: undefined },
  useAnimatedStyle: (updater: () => unknown) => updater(),
  useReducedMotion: () => true,
  useSharedValue: (value: unknown) => ({ get: () => value, set: () => undefined }),
  withRepeat: (value: unknown) => value,
  withTiming: (value: unknown) => value,
}));
jest.mock("lowlight", () => ({ common: {}, createLowlight: () => ({ registered: () => false }) }));
jest.mock("@/hooks/useTheme", () => {
  const { THEME } = jest.requireActual("@reintersect/ui-react-native/theme");

  return { useTheme: () => THEME.light, useResolvedScheme: () => "light" };
});
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/menus/NativeDropdown", () => {
  const { Text: MockText, View: MockView } = require("react-native");
  const flatten = (items: ReadonlyArray<NativeMenuItem>): ReadonlyArray<NativeMenuItem> =>
    items.flatMap((item) => [item, ...flatten(item.submenu ?? [])]);

  return {
    NativeDropdown: ({
      items,
      children,
    }: {
      items: ReadonlyArray<NativeMenuItem>;
      children: ReactNode;
    }) => (
      <MockView>
        {children}
        {flatten(items).map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fuzzed menus repeat labels on purpose
          <MockText key={index}>{item.label}</MockText>
        ))}
      </MockView>
    ),
  };
});
jest.mock("@/components/native/NativeSheet", () => ({
  NativeSheet: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/lib/haptics", () => ({
  haptics: { select: () => undefined, tap: () => undefined, success: () => undefined },
}));
jest.mock("@/lib/toast", () => ({ showToast: () => undefined }));
jest.mock("@/lib/optionalNativeModule", () => ({ loadOptionalModule: () => null }));
jest.mock("expo-clipboard", () => ({ setStringAsync: () => Promise.resolve(true) }));
jest.mock("expo-image", () => ({ Image: () => null }));
jest.mock("@/components/ImageLightbox", () => ({
  useImageLightbox: () => ({ open: () => undefined }),
}));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/Facehash", () => ({
  Facehash: () => null,
  facehashInitials: (name: string) => name.slice(0, 1),
}));

const interactiveSession = (block: FuzzedBlock): BlockSession => ({
  mode: { kind: "interactive" },
  writable: true,
  block: { id: `fuzz_${block.mode}_${block.seed}`, revision: 1, final: false },
  viewer: { memberId: FUZZ_VIEWER_ID, name: "Fuzz viewer", imageUrl: undefined },
  viewerValue: (input) =>
    Option.getOrUndefined(
      Option.map(
        Array.findFirst(block.viewerValues, (row) => row.input === input),
        (row) => row.value,
      ),
    ),
  tallies: (input) => Array.filter(block.tallies, (row) => row.input === input),
  setViewerValue: () => undefined,
  dispatch: () => Promise.resolve({ status: "completed" }),
  search: () => Promise.resolve({ status: "completed", options: [] }),
});

const renderBlock = (block: FuzzedBlock) =>
  render(
    <TiptapContentProvider
      onOpenLink={() => undefined}
      assetBaseUrl="https://api.test"
      renderReferenceBlock={(attrs) => <Text>{attrs.url}</Text>}
      renderReferenceChip={(attrs) => <Text>{attrs.url}</Text>}
    >
      <BlockScope
        session={block.seed % 2 === 0 ? interactiveSession(block) : STATIC_SESSION}
        store={new IntegrationBlockStore(`fuzz_${block.mode}_${block.seed}`)}
        frame={{ attribution: block.attribution, bare: false, fromDevInstall: false }}
        audienceSlots={Array.filter(block.slots, ({ visible }) => visible)}
      >
        <BlockUiTree tree={block.document} />
      </BlockScope>
    </TiptapContentProvider>,
  );

const describeCall = (args: ReadonlyArray<unknown>) =>
  Array.join(
    Array.map(args, (arg) => String(arg)),
    " ",
  ).slice(0, 600);

describe.each(["realistic", "chaos"] as const)("block renderer fuzz, %s", (mode: FuzzMode) => {
  it(
    `renders ${SEEDS} seeds without throwing or logging errors`,
    () => {
      const errors = jest.spyOn(console, "error").mockImplementation(() => undefined);
      const failures = Array.filterMap(Array.range(0, SEEDS - 1), (seed) => {
        const block = fuzzBlock({ seed, mode });

        errors.mockClear();

        const rendered = Either.try({
          try: () => renderBlock(block).unmount(),
          catch: (cause) => String(cause),
        });
        const problem = Either.match(rendered, {
          onLeft: Option.some,
          onRight: () => Option.map(Array.head(errors.mock.calls), (call) => describeCall(call)),
        });

        return Option.map(problem, (message) => ({
          seed,
          message,
          source: fuzzBlockSource(block),
        }));
      });

      errors.mockRestore();

      expect(failures.slice(0, 3)).toEqual([]);
    },
    TIMEOUT,
  );
});
