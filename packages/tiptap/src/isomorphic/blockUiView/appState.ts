import type { BlockUiAttributionIcon, IntegrationBlockInactiveReason } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Option, Predicate } from "effect";

interface IntegrationBlockApp {
  readonly name: string;
  readonly system: boolean;
  readonly archivedAt?: number | null;
}

export interface IntegrationBlockAppSource {
  readonly install?: { readonly status?: string } | null | undefined;
  readonly app?: IntegrationBlockApp | null | undefined;
}

export interface InactiveNoteOptions {
  readonly reason: IntegrationBlockInactiveReason;
  readonly app: string | undefined;
}

interface InactiveNote {
  readonly named: (app: string) => string;
  readonly unnamed: () => string;
}

const INACTIVE_NOTES: { readonly [Reason in IntegrationBlockInactiveReason]: InactiveNote } = {
  uninstalled: {
    named: (app) => m.integration_blocks_frame_app_uninstalled({ app }),
    unnamed: m.integration_blocks_frame_app_uninstalled_unnamed,
  },
  retired: {
    named: (app) => m.integration_blocks_frame_app_retired({ app }),
    unnamed: m.integration_blocks_frame_app_retired_unnamed,
  },
};

export const integrationBlockInactiveReason = ({ install, app }: IntegrationBlockAppSource) => {
  if (install?.status === "Revoked") return "uninstalled" as const;
  if (install?.status === "Suspended" || Predicate.isNotNullable(app?.archivedAt)) {
    return "retired" as const;
  }

  return undefined;
};

export const integrationBlockAppFields = (
  source: IntegrationBlockAppSource,
  icon: BlockUiAttributionIcon,
) => {
  const inactive = integrationBlockInactiveReason(source);
  const attribution = Option.match(Option.fromNullable(source.app), {
    onNone: () => ({}),
    onSome: ({ name, system }) => ({ attribution: { name, system, ...icon } }),
  });

  return {
    ...attribution,
    ...(inactive === undefined ? {} : { readOnly: true, inactive }),
  };
};

export const inactiveNoteText = ({ reason, app }: InactiveNoteOptions) =>
  Option.match(Option.fromNullable(app), {
    onNone: INACTIVE_NOTES[reason].unnamed,
    onSome: INACTIVE_NOTES[reason].named,
  });
