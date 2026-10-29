import type {
  AllowedScopesForConversationOptions,
  AllowedScopesForMemberOptions,
} from "#access/index";
import type { ReadableGraphOptions } from "#graph/index";
import type {
  EntityPageOptions,
  FindEntityAliasesOptions,
  FindMemoryDedupCandidatesOptions,
  FindMemoryRelationsOptions,
  FindNearDuplicatesOptions,
  FindPeopleOptions,
  FindSubjectRoleFactsOptions,
  LatestWorkStateOptions,
  PeopleFactsOptions,
  RetrieveMemoriesOptions,
  UpcomingMemoriesOptions,
  WalkEntityRelationsOptions,
} from "#search/index";
import type {
  AdvanceConversationCursorOptions,
  AdvancePostCursorOptions,
  ConsolidateGroupOptions,
  ForgetMemoriesOptions,
  GetScopeProfilesOptions,
  KnowHowSourcesChangedSinceOptions,
  LinkMemberEntitiesOptions,
  ListAnswerStyleOptions,
  ListForSummaryOptions,
  MarkConsolidatedOptions,
  MarkKeptOptions,
  MarkMemoriesUsedOptions,
  MemberKnowHowFactsOptions,
  MemoriesChangedSinceOptions,
  MemoryContradictionWrite,
  NarrowMemoryScopesOptions,
  PutKnowHowOptions,
  PutScopeProfileOptions,
  RecordMemoriesOptions,
  RescopeMemoryOptions,
  RetireSupersededChainsOptions,
  RetractMemoriesOptions,
  RetractSourceEventsOptions,
  RewindConversationCursorOptions,
  TakeContradictionOptions,
} from "#store/index";
import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { MeilisearchService } from "@reintersect/effect/services/meilisearch";
import { Config, Effect } from "effect";
import { allowedScopesForConversation, allowedScopesForMember } from "#access/index";
import { readableGraph } from "#graph/index";
import {
  entityPage,
  findEntityAliases,
  findMemoryDedupCandidates,
  findMemoryRelations,
  findNearDuplicates,
  findPeople,
  findSubjectRoleFacts,
  latestWorkState,
  peopleFacts,
  retrieveMemories,
  upcomingMemories,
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
  knowHowSourcesChangedSince,
  linkMemberEntities,
  listAnswerStyle,
  listForSummary,
  markConsolidated,
  markKept,
  markMemoriesUsed,
  memberKnowHowFacts,
  memoriesChangedSince,
  narrowMemoryScopes,
  putKnowHow,
  putScopeProfile,
  recordContradictions,
  recordMemories,
  rescopeMemory,
  retireSupersededChains,
  retractMemories,
  retractSourceEvents,
  rewindConversationCursor,
  takeContradiction,
} from "#store/index";

type MemoryServices = MeilisearchService | PrismaService;

const MEMORY_FORCE_HYBRID = Config.boolean("MEMORY_FORCE_HYBRID").pipe(Config.withDefault(false));

export type RetrieveOptions = Omit<RetrieveMemoriesOptions, "keywordOnly">;

export type FindDedupCandidatesOptions = Omit<FindMemoryDedupCandidatesOptions, "keywordOnly">;

export type FindPeopleForTopicOptions = Omit<FindPeopleOptions, "keywordOnly">;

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
        retrieveKeyword: (options: RetrieveOptions) =>
          onServices(retrieveMemories({ ...options, keywordOnly: true })),
        findDedupCandidates: (options: FindDedupCandidatesOptions) =>
          onServices(findMemoryDedupCandidates({ ...options, keywordOnly })),
        findSubjectRoleFacts: (options: FindSubjectRoleFactsOptions) =>
          onServices(findSubjectRoleFacts(options)),
        nearDuplicates: (options: FindNearDuplicatesOptions) =>
          onServices(findNearDuplicates(options)),
        latestWorkState: (options: LatestWorkStateOptions) => onServices(latestWorkState(options)),
        record: (options: RecordMemoriesOptions) => onServices(recordMemories(options)),
        forget: (options: ForgetMemoriesOptions) => onServices(forgetMemories(options)),
        rescope: (options: RescopeMemoryOptions) => onServices(rescopeMemory(options)),
        narrowScopes: (options: NarrowMemoryScopesOptions) =>
          onServices(narrowMemoryScopes(options)),
        markUsed: (options: MarkMemoriesUsedOptions) => onServices(markMemoriesUsed(options)),
        markKept: (options: MarkKeptOptions) => onServices(markKept(options)),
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
        answerStyle: {
          list: (options: ListAnswerStyleOptions) => onServices(listAnswerStyle(options)),
        },
        contradictions: {
          record: (rows: ReadonlyArray<MemoryContradictionWrite>) =>
            onServices(recordContradictions(rows)),
          take: (options: TakeContradictionOptions) => onServices(takeContradiction(options)),
        },
        workspace: {
          state: (organizationId: string) => onServices(consolidationState(organizationId)),
          changedSince: (options: MemoriesChangedSinceOptions) =>
            onServices(memoriesChangedSince(options)),
          markConsolidated: (options: MarkConsolidatedOptions) =>
            onServices(markConsolidated(options)),
          knowHowFacts: (options: MemberKnowHowFactsOptions) =>
            onServices(memberKnowHowFacts(options)),
          knowHowChangedSince: (options: KnowHowSourcesChangedSinceOptions) =>
            onServices(knowHowSourcesChangedSince(options)),
          putKnowHow: (options: PutKnowHowOptions) => onServices(putKnowHow(options)),
        },
        entities: {
          linkMembers: (options: LinkMemberEntitiesOptions) =>
            onServices(linkMemberEntities(options)),
          page: (options: EntityPageOptions) => onServices(entityPage(options)),
          findPeople: (options: FindPeopleForTopicOptions) =>
            onServices(findPeople({ ...options, keywordOnly })),
        },
        people: {
          facts: (options: PeopleFactsOptions) => onServices(peopleFacts(options)),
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
        timeline: {
          upcoming: (options: UpcomingMemoriesOptions) => onServices(upcomingMemories(options)),
        },
        graph: {
          readable: (options: ReadableGraphOptions) => onServices(readableGraph(options)),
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
