import type { ToolkitConnectionState } from "@composio/core";
import type { MultiExecuteItem, SearchStatusEntry, ToolkitAuthType } from "#ai/schema";
import { internalToolkitSlug, publicToolkitSlug } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe, Schema } from "effect";
import { MultiExecuteAuthSchema, SearchResultSchema, SearchStatusEntrySchema } from "#ai/schema";

export const MULTI_EXECUTE_SLUG = "COMPOSIO_MULTI_EXECUTE_TOOL";
export const SEARCH_SLUG = "COMPOSIO_SEARCH_TOOLS";

export type MultiExecuteRoute =
  | { readonly kind: "personal" }
  | { readonly kind: "workspace" }
  | { readonly kind: "reject"; readonly message: string };

export type ToolkitAuthTypes = ReadonlyMap<string, ToolkitAuthType>;

export const isConnectedWithAuth = (item: ToolkitConnectionState) =>
  item.isNoAuth !== true && item.connection?.isActive === true;

export const authTypeOf = (
  personallyActive: boolean,
  workspaceActive: boolean,
): Option.Option<ToolkitAuthType> => {
  if (personallyActive && workspaceActive) return Option.some("both");
  if (personallyActive) return Option.some("user");
  if (workspaceActive) return Option.some("workspace");

  return Option.none();
};

const connectedSlugs = (items: ReadonlyArray<ToolkitConnectionState>) =>
  new Set(
    Array.filterMap(items, (item) =>
      isConnectedWithAuth(item) ? Option.some(item.slug.toLowerCase()) : Option.none(),
    ),
  );

export const buildToolkitAuthTypes = (
  personal: ReadonlyArray<ToolkitConnectionState>,
  workspace: ReadonlyArray<ToolkitConnectionState>,
): ToolkitAuthTypes => {
  const personalSlugs = connectedSlugs(personal);
  const workspaceSlugs = connectedSlugs(workspace);

  return new Map(
    Array.filterMap([...new Set([...personalSlugs, ...workspaceSlugs])], (slug) =>
      Option.map(
        authTypeOf(personalSlugs.has(slug), workspaceSlugs.has(slug)),
        (authType) => [slug, authType] as const,
      ),
    ),
  );
};

const toolkitOfToolSlug = (toolSlug: string, authTypes: ToolkitAuthTypes) => {
  const upper = toolSlug.toUpperCase();

  return pipe(
    [...authTypes.keys()],
    Array.filter((slug) => upper.startsWith(`${slug.toUpperCase()}_`)),
    Array.sort(Order.reverse(Order.mapInput(Order.number, (slug: string) => slug.length))),
    Array.head,
  );
};

const decodeMultiExecuteAuth = Schema.decodeUnknownOption(MultiExecuteAuthSchema);

const MIXED_TARGETS_MESSAGE =
  "This request mixes tools that run with the personal connection and tools that run with the workspace connection. Split it into separate connected-app requests, one per auth value.";

const resolveItemTarget = (
  item: MultiExecuteItem,
  authTypes: ToolkitAuthTypes,
): MultiExecuteRoute => {
  const toolSlug = item.tool_slug ?? "";

  if (item.auth !== undefined && Option.isNone(decodeMultiExecuteAuth(item.auth))) {
    return {
      kind: "reject",
      message: `auth must be "user" or "workspace", but this call passed ${JSON.stringify(item.auth)}.`,
    };
  }

  const authType = Option.flatMapNullable(toolkitOfToolSlug(toolSlug, authTypes), (toolkit) =>
    authTypes.get(toolkit),
  );

  if (item.auth === "workspace") {
    return Option.exists(authType, (type) => type === "workspace" || type === "both")
      ? { kind: "workspace" }
      : {
          kind: "reject",
          message: `"${toolSlug}" has no workspace-level connection, so auth: "workspace" cannot be used for it. Use auth: "user" or omit auth.`,
        };
  }

  if (item.auth === "user") return { kind: "personal" };

  return Option.match(authType, {
    onNone: () => ({ kind: "personal" }) as const,
    onSome: (type) => {
      if (type === "workspace") return { kind: "workspace" } as const;
      if (type === "both") {
        const toolkit = Option.getOrElse(toolkitOfToolSlug(toolSlug, authTypes), () => toolSlug);

        return {
          kind: "reject",
          message: `Both a personal and a workspace connection exist for "${toolkit}". Re-issue this call with auth: "user" or auth: "workspace" on every tools[] item that uses "${toolkit}" tools.`,
        } as const;
      }

      return { kind: "personal" } as const;
    },
  });
};

export const routeMultiExecute = (
  items: ReadonlyArray<MultiExecuteItem>,
  authTypes: ToolkitAuthTypes,
): MultiExecuteRoute => {
  const targets = Array.map(items, (item) => resolveItemTarget(item, authTypes));

  const reject = Array.findFirst(targets, (target) => target.kind === "reject");
  if (Option.isSome(reject)) return reject.value;

  const hasPersonal = targets.some((target) => target.kind === "personal");
  const hasWorkspace = targets.some((target) => target.kind === "workspace");

  if (hasPersonal && hasWorkspace) return { kind: "reject", message: MIXED_TARGETS_MESSAGE };

  return hasWorkspace ? { kind: "workspace" } : { kind: "personal" };
};

export const stripItemAuth = (items: ReadonlyArray<MultiExecuteItem>) =>
  Array.map(items, ({ auth: _auth, ...item }) => item);

const decodeSearchResult = Schema.decodeUnknownOption(SearchResultSchema);
const decodeStatusEntry = Schema.decodeUnknownOption(SearchStatusEntrySchema);

const annotateStatusEntry = (entry: SearchStatusEntry, authTypes: ToolkitAuthTypes) => {
  const providerToolkit = internalToolkitSlug(entry.toolkit).toLowerCase();
  const toolkit = publicToolkitSlug(providerToolkit);
  const presented = { ...entry, toolkit };
  const authType = authTypes.get(providerToolkit);

  if (authType === undefined) return presented;

  if (authType === "workspace" && entry.has_active_connection !== true) {
    return {
      ...presented,
      auth_type: authType,
      has_active_connection: true,
      status_message: `Connected at workspace scope. Pass auth: "workspace" on connected-app items that use "${toolkit}" tools.`,
    };
  }

  if (authType === "both") {
    return {
      ...presented,
      auth_type: authType,
      status_message: `${entry.status_message ?? ""} Both personal and workspace connections exist for "${toolkit}": every connected-app item for this toolkit MUST pass auth: "user" or auth: "workspace".`,
    };
  }

  return { ...presented, auth_type: authType };
};

export const annotateSearchResult = (result: unknown, authTypes: ToolkitAuthTypes): unknown =>
  Option.match(decodeSearchResult(result), {
    onNone: () => result,
    onSome: (parsed) => ({
      ...parsed,
      data: {
        ...parsed.data,
        toolkit_connection_statuses: Array.map(parsed.data.toolkit_connection_statuses, (entry) =>
          Option.match(decodeStatusEntry(entry), {
            onNone: () => entry,
            onSome: (status) => annotateStatusEntry(status, authTypes),
          }),
        ),
      },
    }),
  });

const GITHUB_READ_PREFIX_PATTERN =
  /^GITHUB_(?:GET|LIST|SEARCH|FIND|FETCH|COMPARE|CHECK|DOWNLOAD|EXPORT|GENERATE)_/;
const GITHUB_COLLABORATION_WRITE_PATTERNS: ReadonlyArray<RegExp> = [
  /^GITHUB_(?:CREATE|UPDATE)_AN?_(?:ISSUE|COMMIT|GIST|DISCUSSION)_COMMENT$/,
  /^GITHUB_(?:CREATE|UPDATE)_A_REVIEW_COMMENT_FOR_A_PULL_REQUEST$/,
  /^GITHUB_CREATE_A_REPLY_FOR_A_REVIEW_COMMENT$/,
  /^GITHUB_CREATE_REACTION_FOR_/,
  /^GITHUB_(?:CREATE|UPDATE|SUBMIT|DISMISS)_A_REVIEW_FOR_A_PULL_REQUEST$/,
  /^GITHUB_(?:REQUEST|REMOVE_REQUESTED)_REVIEWERS_(?:FOR|FROM)_A_PULL_REQUEST$/,
  /^GITHUB_(?:ADD|SET|REMOVE)_(?:LABELS|ASSIGNEES)_(?:TO|FOR|FROM)_AN_ISSUE$/,
  /^GITHUB_REMOVE_(?:A_LABEL|ALL_LABELS)_FROM_AN_ISSUE$/,
  /^GITHUB_(?:CREATE|UPDATE)_AN_ISSUE$/,
  /^GITHUB_(?:CLOSE|LOCK|UNLOCK)_(?:AN_)?ISSUE$/,
  /^GITHUB_ADD_SUB_ISSUE$/,
  /^GITHUB_(?:CREATE|UPDATE)_A_MILESTONE$/,
  /^GITHUB_(?:RE_RUN|RERUN)_/,
  /^GITHUB_CANCEL_(?:A_)?WORKFLOW_RUN$/,
];

export const isGuardedGithubMutation = (toolSlug = "") => {
  const upper = toolSlug.toUpperCase();

  if (!upper.startsWith("GITHUB_")) return false;
  if (GITHUB_READ_PREFIX_PATTERN.test(upper)) return false;
  if (upper.startsWith("GITHUB_DELETE_")) return true;

  return !Array.some(GITHUB_COLLABORATION_WRITE_PATTERNS, (pattern) => pattern.test(upper));
};
