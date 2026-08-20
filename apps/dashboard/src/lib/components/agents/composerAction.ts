export type ComposerAction = "send" | "stop" | "stopping";

interface ComposerActionInputs {
  isGenerating: boolean;
  isStopping: boolean;
  hasPrompt: boolean;
}

export const getComposerAction = ({
  isGenerating,
  isStopping,
  hasPrompt,
}: ComposerActionInputs): ComposerAction => {
  if (isStopping) return "stopping";
  if (isGenerating && !hasPrompt) return "stop";

  return "send";
};
