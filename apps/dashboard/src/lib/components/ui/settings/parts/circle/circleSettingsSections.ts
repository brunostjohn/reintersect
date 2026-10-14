import { Array } from "effect";

export const CIRCLE_SETTINGS_SECTIONS = [
  "general",
  "access",
  "members",
  "connections",
  "emoji",
  "notifications",
  "statuses",
  "webhooks",
  "memory",
  "integrations",
] as const;

export type CircleSettingsSection = (typeof CIRCLE_SETTINGS_SECTIONS)[number];

export interface CircleSettingsSectionsOptions {
  readonly canManage: boolean;
  readonly connections: boolean;
  readonly chat: boolean;
  readonly memory: boolean;
  readonly integrations: boolean;
}

export const circleSettingsSections = (options: CircleSettingsSectionsOptions) => {
  const visible = {
    general: options.canManage,
    access: options.canManage,
    members: options.canManage,
    connections: options.canManage && options.connections,
    emoji: true,
    notifications: true,
    statuses: options.chat,
    webhooks: options.canManage,
    memory: options.memory,
    integrations: options.canManage && options.integrations,
  } satisfies Record<CircleSettingsSection, boolean>;

  return Array.filter(CIRCLE_SETTINGS_SECTIONS, (section) => visible[section]);
};
