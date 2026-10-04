import { m } from "@reintersect/copy/messages";

export const createCirclesLabel = (count: number) =>
  count > 0 ? m.chat_import_create_circles({ count }) : m.chat_import_continue_without_circles();

export const CIRCLES_CREATING_LINE = m.chat_import_circles_creating();

export const PROPOSAL_FAILED_LINE = m.chat_import_proposal_failed();

export const PROPOSAL_FAILED_HINT = m.chat_import_proposal_failed_hint();

export const PROPOSAL_EXHAUSTED_LINE = m.chat_import_proposal_exhausted();

export const PROPOSAL_EXHAUSTED_HINT = m.chat_import_proposal_exhausted_hint();
