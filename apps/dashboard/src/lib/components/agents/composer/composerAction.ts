export type ComposerAction = "send" | "queue" | "stop" | "stopping";

interface ComposerActionInputs {
  isGenerating: boolean;
  isStopping: boolean;
  isCompacting: boolean;
  hasPrompt: boolean;
  hasAttachments: boolean;
}

export const getComposerAction = ({
  isGenerating,
  isStopping,
  isCompacting,
  hasPrompt,
  hasAttachments,
}: ComposerActionInputs): ComposerAction => {
  if (isStopping) return "stopping";
  if ((isGenerating || isCompacting) && (hasPrompt || hasAttachments)) return "queue";
  if (isGenerating) return "stop";

  return "send";
};
