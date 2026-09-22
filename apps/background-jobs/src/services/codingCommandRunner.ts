export const COMMAND_RUNTIME_DIR = "/reintersect/sandbox/.reintersect";
export const COMMAND_RUNNER_PATH = "/opt/reintersect/runtime/command-runner.mjs";
export const COMMAND_INPUT_PATH = "/opt/reintersect/runtime/command-input.mjs";

export const commandDirectory = (commandId: string) =>
  `${COMMAND_RUNTIME_DIR}/commands/${commandId}`;
