import type {
  Composio,
  ExecuteToolModifiers,
  SchemaModifierOptions,
  ToolExecuteParams,
  ToolListParams,
  ToolProxyParams,
  ToolRetrievalOptions,
} from "@composio/core";
import type { VercelProvider } from "@composio/vercel";
import type { Effect } from "effect";
import type { ToolGetInputResponse, ToolProxyResponse } from "#services/composio/types";
import { type ComposioError, ComposioToolsCause } from "#errors/index";
import { wrapComposioAsync } from "#services/composio/utils";

type ToolGetInputBody = Parameters<Composio<VercelProvider>["tools"]["getInput"]>[1];

interface ExecuteToolArgs {
  slug: string;
  body: ToolExecuteParams;
  options?: ExecuteToolModifiers;
}

interface GetToolInputArgs {
  slug: string;
  body: ToolGetInputBody;
}

export class ComposioTools {
  #composio;

  constructor(composio: Composio<VercelProvider>) {
    this.#composio = composio;
  }

  getRawComposioToolBySlug(slug: string, options?: ToolRetrievalOptions) {
    return wrapComposioAsync({
      operation: "tools.getRawComposioToolBySlug",
      message: "Failed to get raw composio tool by slug",
      cause: ComposioToolsCause,
      run: (signal) => this.#composio.tools.getRawComposioToolBySlug(slug, options, { signal }),
    });
  }

  getRawComposioTools(query: ToolListParams, options?: SchemaModifierOptions) {
    return wrapComposioAsync({
      operation: "tools.getRawComposioTools",
      message: "Failed to get raw composio tools",
      cause: ComposioToolsCause,
      run: (signal) => this.#composio.tools.getRawComposioTools(query, options, { signal }),
    });
  }

  getRawToolRouterSessionTools(sessionId: string, options?: SchemaModifierOptions) {
    return wrapComposioAsync({
      operation: "tools.getRawToolRouterSessionTools",
      message: "Failed to get raw tool router session tools",
      cause: ComposioToolsCause,
      run: (signal) =>
        this.#composio.tools.getRawToolRouterSessionTools(sessionId, options, { signal }),
    });
  }

  execute({ slug, body, options }: ExecuteToolArgs) {
    return wrapComposioAsync({
      operation: "tools.execute",
      message: "Failed to execute tool",
      cause: ComposioToolsCause,
      run: (signal) => this.#composio.tools.execute(slug, body, { ...options, signal }),
    });
  }

  getInput({ slug, body }: GetToolInputArgs): Effect.Effect<ToolGetInputResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "tools.getInput",
      message: "Failed to get tool input",
      cause: ComposioToolsCause,
      run: (signal) => this.#composio.tools.getInput(slug, body, { signal }),
    });
  }

  proxyExecute(body: ToolProxyParams): Effect.Effect<ToolProxyResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "tools.proxyExecute",
      message: "Failed to proxy execute tool",
      cause: ComposioToolsCause,
      run: (signal) => this.#composio.tools.proxyExecute(body, { signal }),
    });
  }
}
