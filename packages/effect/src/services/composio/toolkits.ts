import type {
  AuthSchemeType,
  Composio,
  ToolkitListParams,
  ToolkitMangedByEnum,
  ToolkitSortByEnum,
} from "@composio/core";
import type { VercelProvider } from "@composio/vercel";
import type { Effect } from "effect";
import type { ToolkitListResponse } from "#services/composio/types";
import { type ComposioError, ComposioToolkitsCause } from "#errors/index";
import { wrapComposioAsync } from "#services/composio/utils";

export interface RawToolkitListQuery {
  search?: string;
  cursor?: string;
  limit?: number;
  category?: string;
  managedBy?: ToolkitMangedByEnum;
  sortBy?: ToolkitSortByEnum;
  includeDeprecated?: boolean;
}

interface AuthorizeToolkitArgs {
  userId: string;
  toolkitSlug: string;
  authConfigId?: string;
}

interface ToolkitAuthFieldsArgs {
  toolkitSlug: string;
  authScheme: AuthSchemeType;
  requiredOnly?: boolean;
}

export class ComposioToolkits {
  #composio;

  constructor(composio: Composio<VercelProvider>) {
    this.#composio = composio;
  }

  getBySlug(slug: string) {
    return wrapComposioAsync({
      operation: "toolkits.getBySlug",
      message: "Failed to get toolkit",
      cause: ComposioToolkitsCause,
      run: (signal) => this.#composio.toolkits.get(slug, { signal }),
    });
  }

  list(query?: ToolkitListParams) {
    return wrapComposioAsync({
      operation: "toolkits.list",
      message: "Failed to list toolkits",
      cause: ComposioToolkitsCause,
      run: (signal) => this.#composio.toolkits.get(query, { signal }),
    });
  }

  listRaw(query: RawToolkitListQuery): Effect.Effect<ToolkitListResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "toolkits.listRaw",
      message: "Failed to search toolkits",
      cause: ComposioToolkitsCause,
      run: (signal) =>
        this.#composio.getClient().toolkits.list(
          {
            search: query.search,
            cursor: query.cursor,
            limit: query.limit,
            category: query.category,
            managed_by: query.managedBy,
            sort_by: query.sortBy,
            include_deprecated: query.includeDeprecated,
          },
          { signal },
        ),
    });
  }

  authorize({ userId, toolkitSlug, authConfigId }: AuthorizeToolkitArgs) {
    return wrapComposioAsync({
      operation: "toolkits.authorize",
      message: "Failed to authorize toolkit",
      cause: ComposioToolkitsCause,
      run: (signal) =>
        this.#composio.toolkits.authorize(userId, toolkitSlug, authConfigId, { signal }),
    });
  }

  listCategories() {
    return wrapComposioAsync({
      operation: "toolkits.listCategories",
      message: "Failed to list toolkit categories",
      cause: ComposioToolkitsCause,
      run: (signal) => this.#composio.toolkits.listCategories({ signal }),
    });
  }

  getAuthConfigCreationFields({ toolkitSlug, authScheme, requiredOnly }: ToolkitAuthFieldsArgs) {
    return wrapComposioAsync({
      operation: "toolkits.getAuthConfigCreationFields",
      message: "Failed to get toolkit auth config creation fields",
      cause: ComposioToolkitsCause,
      run: () =>
        this.#composio.toolkits.getAuthConfigCreationFields(toolkitSlug, authScheme, {
          requiredOnly,
        }),
    });
  }

  getConnectedAccountInitiationFields({
    toolkitSlug,
    authScheme,
    requiredOnly,
  }: ToolkitAuthFieldsArgs) {
    return wrapComposioAsync({
      operation: "toolkits.getConnectedAccountInitiationFields",
      message: "Failed to get toolkit connected account initiation fields",
      cause: ComposioToolkitsCause,
      run: () =>
        this.#composio.toolkits.getConnectedAccountInitiationFields(toolkitSlug, authScheme, {
          requiredOnly,
        }),
    });
  }
}
