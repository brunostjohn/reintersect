import type {
  DiscordImportScheduledCall,
  DiscordImportSchedulingService,
} from "#chatImport/discord/crawl/types";
import type { ChatImportScheduledCall, ChatImportSchedulingService } from "#chatImport/types";
import { Array, Context, Effect, Layer, Ref } from "effect";

type ScheduledCall = ChatImportScheduledCall | DiscordImportScheduledCall;

export class ChatImportScheduling extends Context.Tag(
  "@reintersect/background-jobs/ChatImportScheduling",
)<ChatImportScheduling, ChatImportSchedulingService & DiscordImportSchedulingService>() {}

export class ChatImportSchedulingRecorder extends Context.Tag(
  "@reintersect/background-jobs/ChatImportSchedulingRecorder",
)<ChatImportSchedulingRecorder, Ref.Ref<ReadonlyArray<ScheduledCall>>>() {}

export const ChatImportSchedulingTest = Layer.unwrapEffect(
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<ScheduledCall>>([]);

    const record = (call: ScheduledCall) => Ref.update(calls, Array.append(call));

    return Layer.merge(
      Layer.succeed(ChatImportSchedulingRecorder, calls),
      Layer.succeed(ChatImportScheduling, {
        proposal: (options) => record({ job: "proposal", ...options }),
        extras: (importId, options) => record({ job: "extras", importId, ...options }),
        messages: (partId, options) => record({ job: "messages", partId, ...options }),
        files: (options) => record({ job: "files", ...options }),
        promote: (options) => record({ job: "promote", ...options }),
        fold: (options) => record({ job: "fold", ...options }),
        finalize: (options) => record({ job: "finalize", ...options }),
        indexConversations: (postIds) => record({ job: "indexConversations", postIds }),
        summarizePost: (options) => record({ job: "summarizePost", ...options }),
        recomputeTopCommenters: (postId) => record({ job: "recomputeTopCommenters", postId }),
        bindPost: (postId) => record({ job: "bindPost", postId }),
        avatars: (importId) => record({ job: "avatars", importId }),
        materializeDms: (options) => record({ job: "materializeDms", ...options }),
        scopeEmoji: (importId) => record({ job: "scopeEmoji", importId }),
        indexArchive: (options) => record({ job: "indexArchive", ...options }),
        probe: (options) => record({ job: "probe", ...options }),
        createCircles: (options) => record({ job: "createCircles", ...options }),
        materializeDmPair: (options) => record({ job: "materializeDmPair", ...options }),
        memberSuggestions: (options) => record({ job: "memberSuggestions", ...options }),
        classifyReplyChains: (options) => record({ job: "classifyReplyChains", ...options }),
        structure: (options) => record({ job: "structure", ...options }),
        bindReferences: (options) => record({ job: "bindReferences", ...options }),
        historyPromises: (options) => record({ job: "historyPromises", ...options }),
        discordHistory: (options) => record({ job: "discordHistory", ...options }),
        discordCrawlChannel: (options) => record({ job: "discordCrawlChannel", ...options }),
        discordLeave: (options) => record({ job: "discordLeave", ...options }),
      }),
    );
  }),
);
