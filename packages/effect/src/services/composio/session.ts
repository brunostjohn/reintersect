import type {
  SessionExecuteMetaModifiers,
  SessionProxyExecuteParams,
  SessionWithoutMcp,
  ToolOptions,
  ToolRouterSessionExecuteOptions,
  ToolRouterToolkitsOptions,
  ToolRouterUpdateSessionConfig,
} from "@composio/core";
import type { VercelProvider } from "@composio/vercel";
import { ComposioSessionCause } from "#errors/index";
import { wrapComposioAsync } from "#services/composio/utils";

interface AuthorizeSessionToolkitArgs {
  toolkit: string;
  callbackUrl?: string;
  alias?: string;
}

interface ExecuteSessionToolArgs {
  toolSlug: string;
  arguments?: Record<string, unknown>;
  options?: ToolRouterSessionExecuteOptions;
}

export class ComposioSession {
  #session;

  constructor(session: SessionWithoutMcp<unknown, unknown, VercelProvider>) {
    this.#session = session;
  }

  get sessionId() {
    return this.#session.sessionId;
  }

  tools(modifiers?: ToolOptions & SessionExecuteMetaModifiers) {
    return wrapComposioAsync({
      operation: "session.tools",
      message: "Failed to get composio tools",
      cause: ComposioSessionCause,
      run: () => this.#session.tools(modifiers),
    });
  }

  authorize({ toolkit, callbackUrl, alias }: AuthorizeSessionToolkitArgs) {
    return wrapComposioAsync({
      operation: "session.authorize",
      message: "Failed to authorize toolkit for session",
      cause: ComposioSessionCause,
      run: () => this.#session.authorize(toolkit, { callbackUrl, alias }),
    });
  }

  toolkits(options?: ToolRouterToolkitsOptions) {
    return wrapComposioAsync({
      operation: "session.toolkits",
      message: "Failed to list session toolkits",
      cause: ComposioSessionCause,
      run: () => this.#session.toolkits(options),
    });
  }

  search(params: { query: string; toolkits?: string[] }) {
    return wrapComposioAsync({
      operation: "session.search",
      message: "Failed to search session tools",
      cause: ComposioSessionCause,
      run: () => this.#session.search(params),
    });
  }

  execute({ toolSlug, arguments: toolArguments, options }: ExecuteSessionToolArgs) {
    return wrapComposioAsync({
      operation: "session.execute",
      message: "Failed to execute session tool",
      cause: ComposioSessionCause,
      run: () => this.#session.execute(toolSlug, toolArguments, options),
    });
  }

  proxyExecute(params: SessionProxyExecuteParams) {
    return wrapComposioAsync({
      operation: "session.proxyExecute",
      message: "Failed to proxy execute through session",
      cause: ComposioSessionCause,
      run: () => this.#session.proxyExecute(params),
    });
  }

  update(config: ToolRouterUpdateSessionConfig) {
    return wrapComposioAsync({
      operation: "session.update",
      message: "Failed to update session",
      cause: ComposioSessionCause,
      run: () => this.#session.update(config),
    });
  }

  delete() {
    return wrapComposioAsync({
      operation: "session.delete",
      message: "Failed to delete session",
      cause: ComposioSessionCause,
      run: (signal) => this.#session.delete({ signal }),
    });
  }
}
