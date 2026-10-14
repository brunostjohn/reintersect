import type { Component } from "svelte";
import type { ActionSearchResult } from "$lib/search/types";
import Bot from "@lucide/svelte/icons/bot";
import Brain from "@lucide/svelte/icons/brain";
import FileText from "@lucide/svelte/icons/file-text";
import House from "@lucide/svelte/icons/house";
import Plus from "@lucide/svelte/icons/plus";
import Settings from "@lucide/svelte/icons/settings";
import Variable from "@lucide/svelte/icons/variable";
import Workflow from "@lucide/svelte/icons/workflow";
import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { page } from "$app/state";
import { useActiveConversationsCircle } from "$lib/components/composer/useComposerCircles.svelte";
import { dialogHandoff } from "$lib/components/dialogHandoff.svelte";
import { usePassportEligibility } from "$lib/components/passport/data/usePassportEligibility.svelte";
import { usePublicLinksFlag } from "$lib/components/publicLinks/usePublicLinksFlag.svelte";
import { getSettingsNavigation } from "$lib/components/ui/settings/settingsNavigation";
import { useZeroQuery } from "$lib/components/zero";
import {
  useAgentMemoryFeature,
  useFeatureFlag,
  useMemberCircles,
  useOrgPermissions,
} from "$lib/hooks";
import { useAgentNoun } from "$lib/preferences";
import { resultKey } from "$lib/search/types";
import { useActiveCircle } from "$lib/stores/activeCircle.svelte";
import { CREATE_CONTEXT, PAGE_CONTEXT } from "./actionContext";

interface PaletteActionDefinition {
  id: string;
  path: string[];
  icon: Component;
  emoji?: string;
  avatarId?: string;
  context: string;
  aliases?: string[];
  shortcut?: string;
  run: () => void;
}

export const ACTION_PATH_SEPARATOR = " → ";

const SETTINGS_ROOT = m.common_labels_settings();

const toAction = ({ id, aliases = [], ...definition }: PaletteActionDefinition) =>
  ({
    ...definition,
    title: definition.path.join(ACTION_PATH_SEPARATOR),
    key: resultKey("action", id),
    kind: "action",
    id,
    aliases,
  }) satisfies ActionSearchResult;

const openSettings = (href: string) => {
  const state = page.url.pathname.startsWith("/settings")
    ? { ...page.state }
    : { settingsReturnMeToUrl: page.url.pathname };

  void goto(href, { state });
};

export const usePaletteActions = () => {
  const agentNoun = useAgentNoun();
  const orgPermissions = useOrgPermissions();
  const memberCircles = useMemberCircles();
  const memoryFeature = useAgentMemoryFeature();
  const activeCircle = useActiveCircle();
  const conversationsCircle = useActiveConversationsCircle();
  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const chatImportFlag = useFeatureFlag(
    () => "slack-import",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const callsFlag = useFeatureFlag(
    () => "calls",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const publicLinksFlag = usePublicLinksFlag();
  const passport = usePassportEligibility(() => true);
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());

  const agentsEnabled = $derived(agentsFlag.flagValue === true);
  const activeManagedCircle = $derived(
    (circlesQuery.current ?? []).find(
      ({ role, team }) =>
        team?.id === activeCircle.circleId && (role === "owner" || role === "admin"),
    )?.team,
  );

  const navigation = $derived<PaletteActionDefinition[]>([
    {
      id: "home",
      path: [m.sidebar_nav_home()],
      icon: House,
      context: PAGE_CONTEXT,
      aliases: ["notifications", "inbox"],
      run: () => void goto(resolve("/")),
    },
    {
      id: "drafts",
      path: [m.common_labels_drafts()],
      icon: FileText,
      context: PAGE_CONTEXT,
      run: () => void goto(resolve("/drafts")),
    },
  ]);

  const newConversation = $derived<PaletteActionDefinition[]>(
    Array.map(Array.fromNullable(conversationsCircle.circleId), (circleId) => ({
      id: "new-conversation",
      path: [m.common_labels_new_conversation()],
      icon: Plus,
      context: CREATE_CONTEXT,
      aliases: ["post", "compose"],
      run: () => dialogHandoff.openComposerFromPalette({ circleId }),
    })),
  );

  const agents = $derived<PaletteActionDefinition[]>(
    agentsEnabled
      ? [
          {
            id: "new-agent-chat",
            path: [m.palette_new_agent_chat({ noun: agentNoun.lower })],
            icon: Plus,
            avatarId: "new-agent-chat",
            context: CREATE_CONTEXT,
            aliases: ["ask", agentNoun.lower],
            run: () => void goto(resolve("/agents")),
          },
          {
            id: "all-agent-chats",
            path: [m.palette_action_all_agent_chats({ noun: agentNoun.lower })],
            icon: Bot,
            avatarId: "all-agent-chats",
            context: PAGE_CONTEXT,
            run: () => void goto(resolve("/agents/all")),
          },
        ]
      : [],
  );

  const settingsSections = $derived(
    getSettingsNavigation({
      isAdminOrOwner: orgPermissions.hasRole(["admin", "owner"]),
      memberCircles: memberCircles.current,
      pendingInvitesCount: 0,
      hasAgentsFeatureFlag: agentsEnabled,
      hasChatImportFeatureFlag: chatImportFlag.flagValue,
      hasCallsFeatureFlag: callsFlag.flagValue,
      hasPublicLinksFeatureFlag: publicLinksFlag.flagValue,
      hasPassport: passport.eligible,
      agentsLabel: agentNoun.titlePlural,
    }).flatMap((group) =>
      group.subsections.map(
        (subsection): PaletteActionDefinition => ({
          id: `settings-${group.id}-${subsection.id}`,
          path: [SETTINGS_ROOT, group.name, subsection.name],
          icon: subsection.icon ?? Settings,
          emoji: subsection.emoji,
          context: PAGE_CONTEXT,
          run: () => openSettings(subsection.href),
        }),
      ),
    ),
  );

  const agentSettings = $derived<PaletteActionDefinition[]>(
    agentsEnabled
      ? [
          {
            id: "connectors",
            name: m.common_labels_connectors(),
            icon: Workflow,
            href: "/settings/agents/connectors",
          },
          {
            id: "env-vars",
            name: m.common_labels_environment_variables(),
            icon: Variable,
            href: "/settings/agents/env-vars",
          },
          ...(memoryFeature.current
            ? [
                {
                  id: "memory",
                  name: m.common_labels_memory(),
                  icon: Brain,
                  href: "/settings/agents/memory",
                },
              ]
            : []),
        ].map(({ id, name, icon, href }) => ({
          id: `settings-agents-${id}`,
          path: [SETTINGS_ROOT, agentNoun.titlePlural, name],
          icon,
          context: PAGE_CONTEXT,
          run: () => openSettings(href),
        }))
      : [],
  );

  const circleSettings = $derived<PaletteActionDefinition[]>(
    activeManagedCircle
      ? [
          {
            id: `circle-settings-${activeManagedCircle.slug}`,
            path: [SETTINGS_ROOT, m.circles_actions_circle_settings(), activeManagedCircle.name],
            icon: Settings,
            emoji: activeManagedCircle.emoji,
            context: PAGE_CONTEXT,
            run: () => openSettings(`/settings/circle/${activeManagedCircle.slug}`),
          },
        ]
      : [],
  );

  const actions = $derived(
    [
      ...navigation,
      ...newConversation,
      ...agents,
      {
        id: "settings",
        path: [SETTINGS_ROOT],
        icon: Settings,
        context: PAGE_CONTEXT,
        aliases: ["preferences"],
        shortcut: "Mod+,",
        run: () => openSettings("/settings"),
      },
      ...settingsSections,
      ...agentSettings,
      ...circleSettings,
    ].map(toAction),
  );

  return {
    get current() {
      return actions;
    },
  };
};
