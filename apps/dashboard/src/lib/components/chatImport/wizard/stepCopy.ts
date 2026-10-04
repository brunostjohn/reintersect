import type { ChatImportRow, ChatImportWizardStep } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";
import { circlesCreationPhase } from "$lib/components/chatImport/circles/circlesCreation";
import { CONNECT_DESCRIPTION, CONNECT_TITLE } from "$lib/components/chatImport/connect/connectCopy";

export interface StepHeading {
  readonly title: string;
  readonly description: string;
}

export interface StepHeadingOptions {
  readonly step: ChatImportWizardStep;
  readonly row: ChatImportRow | null;
  readonly everyoneHere: boolean;
  readonly reviewing: boolean;
}

const EXPORT_IMPORTING_LINE = m.chat_import_export_importing();

const circlesDescription = (row: ChatImportRow | null) =>
  row && row.groups.length > 0
    ? m.chat_import_circles_description()
    : m.chat_import_circles_description_empty();

interface PeopleDescriptionOptions {
  readonly row: ChatImportRow | null;
  readonly everyoneHere: boolean;
}

const peopleDescription = ({ row, everyoneHere }: PeopleDescriptionOptions) => {
  const team = row?.sourceWorkspaceName ?? m.chat_import_people_team_fallback();
  if (everyoneHere) return m.chat_import_people_description_everyone_here({ team });

  return m.chat_import_people_description({
    people: m.chat_import_count_people({ count: row?.personCount ?? 0 }),
    team,
  });
};

const CIRCLES_REVIEW_DESCRIPTIONS = {
  settled: m.chat_import_circles_review_description(),
  creating: m.chat_import_circles_review_saved_description(),
  failed: m.chat_import_circles_review_failed_description(),
} as const;

const circlesReviewHeading = (row: ChatImportRow | null): StepHeading => ({
  title: m.chat_import_circles_title(),
  description: CIRCLES_REVIEW_DESCRIPTIONS[circlesCreationPhase(row?.circlesStatus)],
});

const PARTNERS_HEADING = {
  title: m.chat_import_partners_title(),
  description: m.chat_import_partners_description(),
} as const;

const REVIEW_HEADINGS: Partial<Record<ChatImportWizardStep, StepHeading>> = {
  partners: {
    title: m.chat_import_partners_title(),
    description: m.chat_import_partners_review_description(),
  },
  people: {
    title: m.chat_import_people_title(),
    description: m.chat_import_people_review_description(),
  },
  announce: {
    title: m.chat_import_announce_title(),
    description: m.chat_import_announce_review_description(),
  },
  extras: {
    title: m.chat_import_extras_title(),
    description: m.chat_import_extras_review_description(),
  },
};

export const stepHeading = ({
  step,
  row,
  everyoneHere,
  reviewing,
}: StepHeadingOptions): StepHeading => {
  if (reviewing && step === "circles") return circlesReviewHeading(row);

  const review = reviewing ? REVIEW_HEADINGS[step] : undefined;

  if (review) return review;
  if (step === "connect") return { title: CONNECT_TITLE, description: CONNECT_DESCRIPTION };
  if (step === "circles")
    return { title: m.chat_import_circles_title(), description: circlesDescription(row) };
  if (step === "partners") return PARTNERS_HEADING;
  if (step === "people") {
    return {
      title: m.chat_import_people_title(),
      description: peopleDescription({ row, everyoneHere }),
    };
  }
  if (step === "announce") {
    return {
      title: m.chat_import_announce_title(),
      description: m.chat_import_announce_description(),
    };
  }
  if (step === "extras") {
    return {
      title: m.chat_import_extras_title(),
      description: m.chat_import_extras_description(),
    };
  }
  if (row?.source === "export" || row?.provider === "discord") {
    return { title: m.chat_import_history_export_title(), description: EXPORT_IMPORTING_LINE };
  }

  return {
    title: m.chat_import_history_title(),
    description: m.chat_import_history_description(),
  };
};
