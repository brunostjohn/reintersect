import type { Slack } from "#services/slack/index";
import { Effect, Stream } from "effect";

type SlackService = Parameters<typeof Slack.make>[0];

const unexpected = (method: keyof SlackService) => () =>
  Effect.dieMessage(`Unexpected Slack call: ${method}`);

const unexpectedStream = (method: keyof SlackService) => () =>
  Stream.dieMessage(`Unexpected Slack call: ${method}`);

export const makeSlackStub = (overrides: Partial<SlackService> = {}) =>
  ({
    authorizeUrl: () => {
      throw new Error("Unexpected Slack call: authorizeUrl");
    },
    exchangeCode: unexpected("exchangeCode"),
    revokeToken: unexpected("revokeToken"),
    teamInfo: unexpected("teamInfo"),
    listConversations: unexpectedStream("listConversations"),
    listConversationMembers: unexpected("listConversationMembers"),
    listUsers: unexpectedStream("listUsers"),
    listEmoji: unexpected("listEmoji"),
    listBookmarks: unexpected("listBookmarks"),
    listPins: unexpected("listPins"),
    postMessage: unexpected("postMessage"),
    searchMessages: unexpected("searchMessages"),
    downloadImage: unexpected("downloadImage"),
    respond: unexpected("respond"),
    downloadPrivateFile: unexpected("downloadPrivateFile"),
    connectAuthorizeUrl: unexpected("connectAuthorizeUrl"),
    connectExchangeCode: unexpected("connectExchangeCode"),
    connectOpenIdAuthorizeUrl: unexpected("connectOpenIdAuthorizeUrl"),
    connectOpenIdExchange: unexpected("connectOpenIdExchange"),
    postBotMessage: unexpected("postBotMessage"),
    updateMessage: unexpected("updateMessage"),
    deleteMessage: unexpected("deleteMessage"),
    joinConversation: unexpected("joinConversation"),
    conversationInfo: unexpected("conversationInfo"),
    listBotConversations: unexpectedStream("listBotConversations"),
    userInfo: unexpected("userInfo"),
    listUserGroups: unexpected("listUserGroups"),
    pinMessage: unexpected("pinMessage"),
    unpinMessage: unexpected("unpinMessage"),
    reactionsAdd: unexpected("reactionsAdd"),
    reactionsRemove: unexpected("reactionsRemove"),
    reactionsGet: unexpected("reactionsGet"),
    recentMessages: unexpected("recentMessages"),
    fileInfo: unexpected("fileInfo"),
    ...overrides,
  }) satisfies SlackService;
