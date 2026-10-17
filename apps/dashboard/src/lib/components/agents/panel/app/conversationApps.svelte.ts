import type { AppTabAvailability, AppTabState } from "$lib/components/agents/panel/types";
import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { getContext, setContext } from "svelte";
import { clampTabTitle } from "$lib/components/agents/panel/tabTitles";
import { useIntegrationsFlag } from "$lib/components/apps/useIntegrationsFlag.svelte";
import { useZeroQuery } from "$lib/components/zero";
import { conversationAppsOf } from "./conversationApps";

export interface ConversationAppsOptions {
  readonly conversationId: () => string | undefined;
}

const CONVERSATION_APPS_KEY = Symbol("agent-conversation-apps");

interface AppSelection {
  readonly conversationId: string;
  readonly appId: string;
}

export class ConversationApps {
  readonly #options: ConversationAppsOptions;
  readonly #flag = useIntegrationsFlag();
  readonly #previewRows;
  readonly #installs;
  readonly #derived = $derived.by(() =>
    conversationAppsOf({
      previews: this.#previewRows.current ?? [],
      installs: this.#installs.current ?? [],
    }),
  );
  readonly #failed = $derived.by(
    () => this.#previewRows.error !== undefined || this.#installs.error !== undefined,
  );
  readonly #availability = $derived.by((): AppTabAvailability => {
    if (this.#flag.state === "disabled") return "absent";
    if (this.#derived.apps.length > 0) return "available";
    if (this.#flag.state === "loading" || this.#failed) return "pending";
    if (!(this.#previewRows.complete && this.#installs.complete)) return "pending";

    return "absent";
  });
  #selection = $state<AppSelection>();
  readonly #selected = $derived.by(() => {
    const { apps } = this.#derived;
    const selection = this.#selection;
    const chosen =
      selection?.conversationId === this.#options.conversationId()
        ? apps.find(({ appId }) => appId === selection?.appId)
        : undefined;

    return chosen ?? apps[0];
  });
  readonly #tabState = $derived.by(
    (): AppTabState => ({
      availability: this.#availability,
      title:
        this.#derived.apps.length === 1
          ? clampTabTitle({
              text: this.#derived.apps[0]?.name ?? "",
              fallback: m.agents_panel_app_label(),
            })
          : m.agents_panel_app_label(),
    }),
  );

  constructor(options: ConversationAppsOptions) {
    this.#options = options;
    this.#previewRows = useZeroQuery(() => {
      const conversationId = options.conversationId();

      return conversationId === undefined || !this.#flag.enabled
        ? undefined
        : queries.agentAppPreviews.forConversation({ conversationId });
    });
    this.#installs = useZeroQuery(() =>
      options.conversationId() === undefined || !this.#flag.enabled
        ? undefined
        : queries.appInstalls.mine({}),
    );
  }

  get apps() {
    return this.#derived.apps;
  }

  get firstPreview() {
    return this.#derived.previews.at(0);
  }

  get availability() {
    return this.#availability;
  }

  get failed() {
    return this.#failed && this.#derived.apps.length === 0;
  }

  get selected() {
    return this.#selected;
  }

  get tabState() {
    return this.#tabState;
  }

  has = (appId: string) => this.#derived.apps.some((app) => app.appId === appId);

  select = (appId: string) => {
    const conversationId = this.#options.conversationId();

    if (conversationId !== undefined) this.#selection = { conversationId, appId };
  };

  retry = () => {
    this.#previewRows.refetch();
    this.#installs.refetch();
  };
}

export const provideConversationApps = (apps: ConversationApps) =>
  setContext(CONVERSATION_APPS_KEY, apps);

export const useConversationApps = () =>
  getContext<ConversationApps | undefined>(CONVERSATION_APPS_KEY);
