import type {
  AllowedScopesForConversationOptions,
  AllowedScopesForMemberOptions,
} from "#access/index";
import type {
  FindEntityAliasesOptions,
  FindMemoryDedupCandidatesOptions,
  FindMemoryRelationsOptions,
  FindNearDuplicatesOptions,
  RetrieveMemoriesOptions,
  WalkEntityRelationsOptions,
} from "#search/index";
import type {
  AdvanceConversationCursorOptions,
  AdvancePostCursorOptions,
  ConsolidateGroupOptions,
  ForgetMemoriesOptions,
  GetScopeProfilesOptions,
  LinkMemberEntitiesOptions,
  ListForSummaryOptions,
  MarkConsolidatedOptions,
  MarkMemoriesUsedOptions,
  MemoriesChangedSinceOptions,
  PutScopeProfileOptions,
  RecordMemoriesOptions,
  RetireSupersededChainsOptions,
  RetractMemoriesOptions,
  RetractSourceEventsOptions,
  RewindConversationCursorOptions,
} from "#store/index";
import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { MeilisearchService } from "@reintersect/effect/services";
import { Config, Effect } from "effect";
import { allowedScopesForConversation, allowedScopesForMember } from "#access/index";
import {
  findEntityAliases,
  findMemoryDedupCandidates,
  findMemoryRelations,
  findNearDuplicates,
  retrieveMemories,
  walkEntityRelations,
} from "#search/index";
import {
  advanceConversationCursor,
  advancePostCursor,
  consolidateGroup,
  consolidationState,
  forgetMemories,
  getConversationCursor,
  getPostCursor,
  getScopeProfiles,
  linkMemberEntities,
  listForSummary,
  markConsolidated,
  markMemoriesUsed,
  memoriesChangedSince,
  putScopeProfile,
  recordMemories,
  retireSupersededChains,
  retractMemories,
  retractSourceEvents,
  rewindConversationCursor,
} from "#store/index";

type MemoryServices = MeilisearchService | PrismaService;

const MEMORY_FORCE_HYBRID = Config.boolean("MEMORY_FORCE_HYBRID").pipe(Config.withDefault(false));

export type RetrieveOptions = Omit<RetrieveMemoriesOptions, "keywordOnly">;

export type FindDedupCandidatesOptions = Omit<FindMemoryDedupCandidatesOptions, "keywordOnly">;

export class AgentMemory extends Effect.Service<AgentMemory>()(
  "@reintersect/agent-memory/AgentMemory",
  {
    dependencies: [PrismaService.Default, MeilisearchService.Default],
    effect: Effect.gen(function* () {
      const services = yield* Effect.context<MemoryServices>();
      const forceHybrid = yield* MEMORY_FORCE_HYBRID;

      const keywordOnly = dev && !forceHybrid;
      const onServices = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        Effect.provide(effect, services);

      return {
        retrieve: (options: RetrieveOptions) =>
          onServices(retrieveMemories({ ...options, keywordOnly })),
        findDedupCandidates: (options: FindDedupCandidatesOptions) =>
          onServices(findMemoryDedupCandidates({ ...options, keywordOnly })),
        nearDuplicates: (options: FindNearDuplicatesOptions) =>
          onServices(findNearDuplicates(options)),
        record: (options: RecordMemoriesOptions) => onServices(recordMemories(options)),
        forget: (options: ForgetMemoriesOptions) => onServices(forgetMemories(options)),
        markUsed: (options: MarkMemoriesUsedOptions) => onServices(markMemoriesUsed(options)),
        retractSourceEvents: (options: RetractSourceEventsOptions) =>
          onServices(retractSourceEvents(options)),
        retractMemories: (options: RetractMemoriesOptions) => onServices(retractMemories(options)),
        profile: {
          get: (options: GetScopeProfilesOptions) => onServices(getScopeProfiles(options)),
          put: (options: PutScopeProfileOptions) => onServices(putScopeProfile(options)),
          listForSummary: (options: ListForSummaryOptions) => onServices(listForSummary(options)),
        },
        consolidate: {
          group: (options: ConsolidateGroupOptions) => onServices(consolidateGroup(options)),
          retire: (options: RetireSupersededChainsOptions) =>
            onServices(retireSupersededChains(options)),
        },
        workspace: {
          state: (organizationId: string) => onServices(consolidationState(organizationId)),
          changedSince: (options: MemoriesChangedSinceOptions) =>
            onServices(memoriesChangedSince(options)),
          markConsolidated: (options: MarkConsolidatedOptions) =>
            onServices(markConsolidated(options)),
        },
        entities: {
          linkMembers: (options: LinkMemberEntitiesOptions) =>
            onServices(linkMemberEntities(options)),
        },
        aliases: {
          forEntities: (options: FindEntityAliasesOptions) =>
            onServices(findEntityAliases(options)),
        },
        relations: {
          forMemories: (options: FindMemoryRelationsOptions) =>
            onServices(findMemoryRelations(options)),
          walk: (options: WalkEntityRelationsOptions) => onServices(walkEntityRelations(options)),
        },
        cursors: {
          forConversation: (conversationId: string) =>
            onServices(getConversationCursor(conversationId)),
          advanceConversation: (options: AdvanceConversationCursorOptions) =>
            onServices(advanceConversationCursor(options)),
          rewindConversation: (options: RewindConversationCursorOptions) =>
            onServices(rewindConversationCursor(options)),
          forPost: (postId: string) => onServices(getPostCursor(postId)),
          advancePost: (options: AdvancePostCursorOptions) =>
            onServices(advancePostCursor(options)),
        },
        access: {
          allowedScopesForConversation: Effect.fn(
            "agentMemory.access.allowedScopesForConversation",
          )((options: AllowedScopesForConversationOptions) =>
            onServices(allowedScopesForConversation(options)),
          ),
          allowedScopesForMember: Effect.fn("agentMemory.access.allowedScopesForMember")(
            (options: AllowedScopesForMemberOptions) => onServices(allowedScopesForMember(options)),
          ),
        },
      };
    }),
  },
) {}
