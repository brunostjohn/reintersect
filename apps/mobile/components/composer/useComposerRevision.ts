import type { FileAttachment } from "@/hooks/useFileAttachments";
import type { ImageAttachment } from "@/hooks/useImageAttachments";
import { useEffect, useRef, useState } from "react";

export interface ComposerRevisionInputs {
  readonly attachments: readonly ImageAttachment[];
  readonly files: readonly FileAttachment[];
  readonly teamId: string | undefined;
}

export const useComposerRevision = ({ attachments, files, teamId }: ComposerRevisionInputs) => {
  const revisionRef = useRef(0);
  const [edited, setEdited] = useState(false);
  const inputsRef = useRef({ attachments, files, teamId });

  useEffect(() => {
    const previous = inputsRef.current;
    const contentChanged = previous.attachments !== attachments || previous.files !== files;
    if (!contentChanged && previous.teamId === teamId) return;

    revisionRef.current += 1;
    if (contentChanged) setEdited(true);
    inputsRef.current = { attachments, files, teamId };
  }, [attachments, files, teamId]);

  const bump = () => {
    revisionRef.current += 1;
    setEdited(true);
  };

  return {
    bump,
    edited,
    getRevision: () => revisionRef.current,
    markEdited: () => setEdited(true),
  };
};
