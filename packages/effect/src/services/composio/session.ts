import type {
  Composio,
  SessionExecuteMetaModifiers,
  SessionWithoutMcp,
  ToolOptions,
} from "@composio/core";
import type { VercelProvider } from "@composio/vercel";
import { ComposioGetToolsCause } from "#errors/index";
import { wrapComposioAsync } from "#services/composio/utils";

export class ComposioSession {
  #session;
  #composio;

  constructor(
    composio: Composio<VercelProvider>,
    session: SessionWithoutMcp<unknown, unknown, VercelProvider>,
  ) {
    this.#composio = composio;
    this.#session = session;
  }

  tools(modifiers?: ToolOptions & SessionExecuteMetaModifiers) {
    const session = this.#session;

    return wrapComposioAsync(
      "session.tools",
      () => session.tools(modifiers),
      ComposioGetToolsCause,
      "Failed to get composio tools",
    );
  }
}
