import type { HomeSetupChecklist } from "$lib/components/setup";
import { deriveSetupItems } from "$lib/components/setup";
import { AGENT_NOUN_FORMS } from "$lib/preferences/agentNoun.svelte";

const STORY_SETUP_ITEMS = deriveSetupItems({
  flow: "owner",
  hasProvider: true,
  memberCount: 14,
  pendingInvites: 0,
  githubActive: false,
  linearActive: false,
  connectionCount: 0,
  ownPosts: 0,
  ownReplies: 0,
  ownDecisions: 0,
  domainClaimed: true,
  usesPublicEmailDomain: false,
  landingCircle: { emoji: "💬", name: "General" },
  landingPath: "/circles/general",
  skipped: [],
  agentNoun: AGENT_NOUN_FORMS.agent,
});

export class StorySetupChecklist implements HomeSetupChecklist {
  #dismissed = $state(false);

  readonly ready = true;
  readonly settled = true;
  readonly items = STORY_SETUP_ITEMS;
  readonly openItems = STORY_SETUP_ITEMS.filter(({ done }) => !done);
  readonly doneCount = STORY_SETUP_ITEMS.length - this.openItems.length;
  readonly total = STORY_SETUP_ITEMS.length;
  readonly workspaceName: string;

  constructor(workspaceName: string) {
    this.workspaceName = workspaceName;
  }

  get visible() {
    return !this.#dismissed && this.openItems.length > 0;
  }

  dismiss() {
    this.#dismissed = true;
  }

  select() {}

  skip() {}
}
