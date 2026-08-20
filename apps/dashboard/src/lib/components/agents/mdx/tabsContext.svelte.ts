import { getContext, setContext } from "svelte";

const TABS_CONTEXT_KEY = Symbol("agent-mdx-tabs");

export class AgentTabs {
  readonly id: string;
  labels = $state<string[]>([]);
  active = $state(0);

  constructor(id: string) {
    this.id = id;
  }

  register(label: string) {
    const index = this.labels.length;

    this.labels.push(label);

    return index;
  }

  select(index: number) {
    this.active = index;
  }

  triggerId(index: number) {
    return `${this.id}-tab-${index}`;
  }

  panelId(index: number) {
    return `${this.id}-panel-${index}`;
  }
}

export const setTabsContext = (id: string) => setContext(TABS_CONTEXT_KEY, new AgentTabs(id));

export const getTabsContext = () => getContext<AgentTabs | undefined>(TABS_CONTEXT_KEY);
