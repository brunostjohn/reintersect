/// <reference types="jest" />
import { fireEvent, render } from "@testing-library/react-native";
import { Text } from "react-native";
import { TiptapContentProvider } from "./context";
import {
  agentReplyContent,
  callMessageSource,
  callSource,
  decisionContent,
  embedContent,
  pollAttrs,
  postContent,
} from "./richContentFixtures";
import { TiptapContent } from "./TiptapContent";

// biome-ignore lint/correctness/noUndeclaredVariables: provided by Jest
jest.mock("@reintersect/ui-react-native", () => {
  const { Text: NativeText } = require("react-native");
  const { createContext } = require("react");
  return {
    cn: (...values: string[]) => values.filter(Boolean).join(" "),
    Icon: () => null,
    RemoteImage: require("expo-image").Image,
    Text: NativeText,
    TextClassContext: createContext(undefined),
  };
});

// biome-ignore lint/correctness/noUndeclaredVariables: provided by Jest
jest.mock("./symbol", () => ({ ContentIcon: () => null }));

// biome-ignore lint/correctness/noUndeclaredVariables: provided by Jest
jest.mock("./codeHighlight", () => ({ highlightCode: () => undefined }));

// biome-ignore lint/correctness/noUndeclaredVariables: provided by Jest
const { fn } = jest;

// biome-ignore lint/correctness/noUndeclaredVariables: provided by Jest
jest.mock("@reintersect/copy/messages", () => ({
  m: new Proxy({}, { get: (_target, key) => () => String(key) }),
}));

it("renders every rich read-only node and mark from the current Tiptap dialect", () => {
  const screen = render(
    <TiptapContentProvider
      resolveCustomEmoji={(id) =>
        id === "emoji-1" ? "https://cdn.example.com/party.gif" : undefined
      }
    >
      <TiptapContent content={postContent} />
      <TiptapContent content={decisionContent} />
    </TiptapContentProvider>,
  );

  for (const text of [
    "Example guide",
    "Quoted source",
    "Decision summary",
    "Decision details",
    "Demo video",
    "Uploading video",
    "https://example.com/media",
  ]) {
    expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  }
  const emoji = screen.getByLabelText(":party:");
  expect(emoji.props.source).toEqual([{ uri: "https://cdn.example.com/party.gif" }]);
  fireEvent(emoji, "error", { nativeEvent: { error: "Image unavailable" } });
  expect(screen.getByText(":party:")).toBeTruthy();
  expect(screen.getByLabelText("▶ 0:42 Demo")).toBeTruthy();
  expect(screen.getByText(/Cited text/)).toBeTruthy();
});

it("renders tables, read-only polls and call quote sources without app slots", () => {
  const screen = render(
    <TiptapContentProvider>
      <TiptapContent content={embedContent} />
      <TiptapContent content={agentReplyContent} />
    </TiptapContentProvider>,
  );

  for (const text of ["Project", "Owner", "Status", "Launch", "Bruno", "Done", "Ana and Sam"]) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  for (const text of [
    "Where should we meet?",
    "Dublin",
    "Lisbon",
    "editor_poll_selection_hint",
    "Ship it Friday",
    "editor_quote_call_source",
    "editor_quote_call_message_source",
    "editor_agent_block_chat_fallback",
  ]) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(screen.queryByText("editor_quote_source_unavailable")).toBeNull();
});

it("hands polls, agent blocks and call quote sources to the app slots", () => {
  const renderPoll = fn(() => <Text>live poll</Text>);
  const renderAgentBlock = fn(() => <Text>agent card</Text>);
  const renderCallQuoteSource = fn(() => <Text>call source</Text>);
  const screen = render(
    <TiptapContentProvider
      renderPoll={renderPoll}
      renderAgentBlock={renderAgentBlock}
      renderCallQuoteSource={renderCallQuoteSource}
    >
      <TiptapContent content={embedContent} />
      <TiptapContent content={agentReplyContent} />
    </TiptapContentProvider>,
  );

  expect(screen.getByText("live poll")).toBeTruthy();
  expect(screen.queryByText("Dublin")).toBeNull();
  expect(renderPoll).toHaveBeenCalledWith(pollAttrs);
  expect(screen.getByText("agent card")).toBeTruthy();
  expect(renderAgentBlock).toHaveBeenCalledWith({ kind: "chat", id: "chat_1" });
  expect(screen.getAllByText("call source")).toHaveLength(2);
  expect(renderCallQuoteSource).toHaveBeenCalledWith(callSource);
  expect(renderCallQuoteSource).toHaveBeenCalledWith(callMessageSource);
});

it("opens conversation quote sources but never call sources through the press handler", () => {
  const onPressQuoteSource = fn();
  const screen = render(
    <TiptapContentProvider onPressQuoteSource={onPressQuoteSource}>
      <TiptapContent content={postContent} />
      <TiptapContent content={embedContent} />
    </TiptapContentProvider>,
  );

  fireEvent.press(screen.getByText("editor_provenance_open_reply"));
  expect(onPressQuoteSource).toHaveBeenCalledWith({ kind: "reply", id: "reply-1" });
  fireEvent.press(screen.getByText("editor_quote_call_source"));
  expect(onPressQuoteSource).toHaveBeenCalledTimes(1);
});
