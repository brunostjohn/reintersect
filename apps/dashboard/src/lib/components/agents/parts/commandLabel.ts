import { ELLIPSIS } from "./sentence";

const COMMAND_LABEL_WINDOW = 400;

const COMMAND_LABEL_MAX_LENGTH = 200;

const WHITESPACE_RUN = /\s+/gu;

export const commandLabel = (command: string) => {
  const oneLine = command.slice(0, COMMAND_LABEL_WINDOW).trim().replace(WHITESPACE_RUN, " ");

  if (command.length <= COMMAND_LABEL_WINDOW && oneLine.length <= COMMAND_LABEL_MAX_LENGTH) {
    return oneLine;
  }

  return `${oneLine.slice(0, COMMAND_LABEL_MAX_LENGTH - 1).trimEnd()}${ELLIPSIS}`;
};
