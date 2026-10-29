import type { AST } from "@reintersect/database/zero/internals";
import {
  type AnyQueryDefinition,
  isQuery,
  isQueryDefinition,
  type TableSchema,
} from "@reintersect/database/zero";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Array, Either, Match, Option, Predicate, Record, Schema, SchemaAST } from "effect";
import { activityQueries } from "#queries/activity";
import { agentAppPreviewQueries } from "#queries/agentAppPreviews";
import { agentEnvironmentVariableQueries } from "#queries/agentEnvironmentVariables";
import { aiQueries } from "#queries/ai";
import { appInstallQueries } from "#queries/appInstalls";
import { appInvocationQueries } from "#queries/appInvocations";
import { appStreamQueries } from "#queries/appStreams";
import { appQueries } from "#queries/apps";
import { callDebriefQueries } from "#queries/callDebrief";
import { callRecapQueries } from "#queries/callRecap";
import { callQueries } from "#queries/calls";
import { chatArchiveQueries } from "#queries/chatArchive";
import { chatImportQueries } from "#queries/chatImports";
import { circleAgentNotepadQueries, proactiveReadQueries } from "#queries/circleAgentNotepad";
import { circleChatQueries } from "#queries/circleChat";
import { circleChatLinkQueries } from "#queries/circleChatLinks";
import { circleQueries } from "#queries/circles";
import { circleDiscoverQueries } from "#queries/circlesDiscover";
import { citationQueries } from "#queries/citations";
import { connectQueries } from "#queries/connect";
import { connectorResourceQueries } from "#queries/connectorResources";
import { conversationNudgeQueries } from "#queries/conversationNudges";
import { customEmojiQueries } from "#queries/customEmoji";
import { decisionQueries } from "#queries/decisions";
import { developerQueries } from "#queries/developer";
import { dmContextQueries } from "#queries/dmContext";
import { dmExtrasQueries } from "#queries/dmExtras";
import { editorDraftQueries } from "#queries/editorDrafts";
import { eventQueries } from "#queries/events";
import { externalWaitQueries } from "#queries/externalWaits";
import { favouriteQueries } from "#queries/favourites";
import { fileQueries } from "#queries/files";
import { homeQueries } from "#queries/home";
import { hostedBlockQueries } from "#queries/hostedBlocks";
import { integrationBlockMirrorQueries } from "#queries/integrationBlockMirrors";
import { integrationBlockQueries } from "#queries/integrationBlocks";
import { integrationQueries } from "#queries/integrations";
import { agentToolApprovalQueries, mcpConnectionQueries, mcpConnectorQueries } from "#queries/mcp";
import { memberProfileQueries } from "#queries/memberProfile";
import { memoryQueries } from "#queries/memories";
import { modelPoolQueries } from "#queries/modelPool";
import { mySearches, mySearchHistory } from "#queries/mySearches";
import { notificationQueries } from "#queries/notifications";
import { orgQueries } from "#queries/orgs";
import { panelTabQueries } from "#queries/panelTabs";
import { personQueries } from "#queries/people";
import { personIdentityQueries } from "#queries/persons";
import { pollQueries } from "#queries/polls";
import { postDraftQueries } from "#queries/postDrafts";
import { postQueries } from "#queries/posts";
import { publicLinkQueries } from "#queries/publicLinks";
import { referenceContextQueries } from "#queries/referenceContexts";
import { repliesQueries } from "#queries/replies";
import { reviewCommentQueries } from "#queries/reviewComments";
import { storyQueries } from "#queries/stories";
import { teamBookmarkQueries } from "#queries/teamBookmarks";
import { videoAssetQueries, videoMomentReactionQueries } from "#queries/videos";
import { voiceQueries } from "#queries/voice";
import { schema } from "#schema";

export const QUERY_DEFINITIONS = {
  activity: activityQueries,
  agentAppPreviews: agentAppPreviewQueries,
  agentEnvironmentVariables: agentEnvironmentVariableQueries,
  agentToolApprovals: agentToolApprovalQueries,
  ai: aiQueries,
  appInstalls: appInstallQueries,
  appInvocations: appInvocationQueries,
  apps: appQueries,
  calls: { ...callQueries, ...callDebriefQueries },
  callRecap: callRecapQueries,
  appStreams: appStreamQueries,
  citations: citationQueries,
  circles: { ...circleQueries, ...circleDiscoverQueries },
  circleAgentNotepad: circleAgentNotepadQueries,
  circleChat: circleChatQueries,
  circleChatLinks: circleChatLinkQueries,
  connect: connectQueries,
  connectorResources: connectorResourceQueries,
  conversation: externalWaitQueries,
  conversationNudges: conversationNudgeQueries,
  customEmoji: customEmojiQueries,
  decisions: decisionQueries,
  dmContext: dmContextQueries,
  dmExtras: dmExtrasQueries,
  drafts: editorDraftQueries,
  orgs: orgQueries,
  panelTabs: panelTabQueries,
  people: { ...personQueries, ...personIdentityQueries },
  postDrafts: postDraftQueries,
  reviewComments: reviewCommentQueries,
  posts: postQueries,
  publicLinks: publicLinkQueries,
  polls: pollQueries,
  referenceContexts: referenceContextQueries,
  searches: mySearches,
  searchHistory: mySearchHistory,
  stories: storyQueries,
  notifications: notificationQueries,
  replies: repliesQueries,
  teamBookmarks: teamBookmarkQueries,
  events: eventQueries,
  favourites: favouriteQueries,
  files: fileQueries,
  home: homeQueries,
  developer: developerQueries,
  hostedBlocks: hostedBlockQueries,
  integrationBlocks: integrationBlockQueries,
  integrationBlockMirrors: integrationBlockMirrorQueries,
  integrations: integrationQueries,
  memberProfile: memberProfileQueries,
  mcpConnections: mcpConnectionQueries,
  mcpConnectors: mcpConnectorQueries,
  memories: memoryQueries,
  modelPool: modelPoolQueries,
  proactiveReads: proactiveReadQueries,
  videoAssets: videoAssetQueries,
  videoMomentReactions: videoMomentReactionQueries,
  voice: voiceQueries,
  chatArchive: chatArchiveQueries,
  chatImports: chatImportQueries,
};

const SAMPLE_CTX = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const ARG_VARIANTS = 12;

const MAX_SAMPLE_DEPTH = 8;

const SAMPLE_ID = "tz4a98xxat96iws9zmbrgj3a";

type Condition = NonNullable<AST["where"]>;

type Subquery = NonNullable<AST["related"]>[number];

export interface JoinHints {
  readonly flip: boolean | undefined;
  readonly scalar: boolean | undefined;
}

export interface QueryEdge {
  readonly subquery: Subquery;
  readonly join: Option.Option<JoinHints>;
}

export interface NamedQueryDefinition {
  readonly name: string;
  readonly definition: AnyQueryDefinition;
}

export const registeredQueryNames = (tree: unknown): ReadonlyArray<string> => {
  if (isQuery(tree)) return [tree.queryName];
  if (!Predicate.isRecord(tree)) return [];

  return Array.flatMap(Record.toEntries(tree), ([key, value]) =>
    key === "~" ? [] : registeredQueryNames(value),
  );
};

export const namedQueryDefinitions = (
  tree: unknown,
  path: ReadonlyArray<string>,
): ReadonlyArray<NamedQueryDefinition> => {
  if (isQueryDefinition(tree)) return [{ name: path.join("."), definition: tree }];
  if (!Predicate.isRecord(tree)) return [];

  return Array.flatMap(Record.toEntries(tree), ([key, value]) =>
    namedQueryDefinitions(value, [...path, key]),
  );
};

const unionMembers = (ast: SchemaAST.AST): ReadonlyArray<SchemaAST.AST> =>
  SchemaAST.isUnion(ast) ? Array.flatMap(ast.types, unionMembers) : [ast];

const sampleOf = (ast: SchemaAST.AST, variant: number, depth: number): unknown => {
  if (depth > MAX_SAMPLE_DEPTH) return undefined;

  return Match.value(ast).pipe(
    Match.tag("Literal", ({ literal }) => literal),
    Match.tag("StringKeyword", "TemplateLiteral", () => SAMPLE_ID),
    Match.tag("NumberKeyword", () => 1),
    Match.tag("BooleanKeyword", () => variant % 2 === 0),
    Match.tag("Enums", ({ enums }) => enums[variant % enums.length]?.[1]),
    Match.tag("Refinement", ({ from }) => sampleOf(from, variant, depth + 1)),
    Match.tag("Transformation", ({ to }) => sampleOf(to, variant, depth + 1)),
    Match.tag("Suspend", ({ f }) => sampleOf(f(), variant, depth + 1)),
    Match.tag("Union", (union) => {
      const members = unionMembers(union);

      return sampleOf(members[variant % members.length] ?? union, variant, depth + 1);
    }),
    Match.tag("TupleType", ({ elements, rest }) => [
      ...Array.map(elements, ({ type }) => sampleOf(type, variant, depth + 1)),
      ...Array.map(variant % 2 === 1 ? Array.take(rest, 1) : [], ({ type }) =>
        sampleOf(type, variant, depth + 1),
      ),
    ]),
    Match.tag("TypeLiteral", ({ propertySignatures }) =>
      Object.fromEntries(
        Array.map(propertySignatures, ({ name, type }) => [
          name,
          sampleOf(type, variant, depth + 1),
        ]),
      ),
    ),
    Match.orElse(() => undefined),
  );
};

const argVariants = ({ validator }: AnyQueryDefinition) =>
  Schema.isSchema(validator)
    ? Array.makeBy(ARG_VARIANTS, (variant) => sampleOf(validator.ast, variant, 0))
    : [undefined];

export const sampledQueryAsts = ({ definition }: NamedQueryDefinition) =>
  Array.map(argVariants(definition), (args) =>
    Either.try(() => asQueryInternals(definition.fn({ args, ctx: SAMPLE_CTX })).ast),
  );

export const unbuildableQueries = (definitions: ReadonlyArray<NamedQueryDefinition>) =>
  Array.filterMap(definitions, (named) => {
    const built = sampledQueryAsts(named);

    return Array.isEmptyReadonlyArray(Array.getRights(built))
      ? Option.some(
          `${named.name}: no sampled args built a query (${String(Array.getLefts(built)[0])})`,
        )
      : Option.none();
  });

export const queryAliasOf = ({ alias, table }: AST) => (alias ?? table).replace(/^zsubq_/, "");

const literalPins = (condition: Condition | undefined): ReadonlyArray<string> => {
  if (condition === undefined) return [];
  if (condition.type === "and") return Array.flatMap(condition.conditions, literalPins);
  if (condition.type !== "simple" || condition.op !== "=") return [];

  return condition.left.type === "column" && condition.right.type === "literal"
    ? [condition.left.name]
    : [];
};

const conditionEdges = (condition: Condition | undefined): ReadonlyArray<QueryEdge> => {
  if (condition === undefined || condition.type === "simple") return [];
  if (condition.type === "correlatedSubquery") {
    return [
      {
        subquery: condition.related,
        join: Option.some({ flip: condition.flip, scalar: condition.scalar }),
      },
    ];
  }

  return Array.flatMap(condition.conditions, conditionEdges);
};

export const queryEdges = (node: AST): ReadonlyArray<QueryEdge> => [
  ...Array.map(node.related ?? [], (subquery) => ({ subquery, join: Option.none<JoinHints>() })),
  ...conditionEdges(node.where),
];

export const edgePath = (path: string, { subquery, join }: QueryEdge) =>
  `${path}${Option.isSome(join) ? ">" : "."}${queryAliasOf(subquery.subquery)}`;

export const pinsOneParentRow = (parent: AST, { subquery }: QueryEdge) => {
  const table: TableSchema = schema.tables[parent.table as keyof typeof schema.tables];
  const pinned = [...subquery.correlation.parentField, ...literalPins(parent.where)];

  return Array.some([table.primaryKey, ...(table.uniqueKeys ?? [])], (key) =>
    Array.every(key, (column) => pinned.includes(column)),
  );
};
