import type { EmailSender } from "#types";
import { createContext, useContext } from "react";
import { EMAIL_SCALE } from "#theme";

interface EmailShellContextValue {
  readonly assetOrigin: string;
  readonly sender?: EmailSender;
}

export const EmailShellContext = createContext<EmailShellContextValue>({
  assetOrigin: "https://example.invalid",
});

export const useEmailShell = () => ({ ...useContext(EmailShellContext), scale: EMAIL_SCALE });
