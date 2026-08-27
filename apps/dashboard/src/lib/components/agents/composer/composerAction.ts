export type ComposerAction = "send" | "stop" | "stopping";

interface ComposerActionInputs {
  isGenerating: boolean;
  isStopping: boolean;
  hasPrompt: boolean;
  runningTriggeredByOther?: boolean;
}

export const getComposerAction = ({
  isGenerating,
  isStopping,
  hasPrompt,
  runningTriggeredByOther = false,
}: ComposerActionInputs): ComposerAction => {
  if (isStopping) return "stopping";
  if (isGenerating && runningTriggeredByOther) return "stop";
  if (isGenerating && !hasPrompt) return "stop";

  return "send";
};
