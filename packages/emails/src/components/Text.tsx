import type { ReactNode } from "react";
import type { EmailSpacing, EmailTone } from "#types";
import { useEmailShell } from "#context";
import { EMAIL_LIGHT, EMAIL_TONE_CLASS, typeStyle } from "#theme";
import { withoutWidow } from "#typography";

interface TextProps {
  readonly children: ReactNode;
  readonly tone?: EmailTone;
  readonly spacing?: EmailSpacing;
}

export const Text = ({ children, tone = "ink", spacing = "block" }: TextProps) => {
  const { scale } = useEmailShell();

  return (
    <p
      className={EMAIL_TONE_CLASS[tone]}
      style={{
        ...typeStyle(scale.body),
        margin: `0 0 ${scale.spacing[spacing]}px`,
        color: EMAIL_LIGHT[tone],
      }}
    >
      {withoutWidow(children)}
    </p>
  );
};
