import type { EmailSpacing } from "#types";
import { useEmailShell } from "#context";
import { EMAIL_LIGHT, typeStyle } from "#theme";

interface OneTimeCodeProps {
  readonly code: string;
  readonly spacing?: EmailSpacing;
}

export const OneTimeCode = ({ code, spacing = "block" }: OneTimeCodeProps) => {
  const { scale } = useEmailShell();

  return (
    <p
      className="em-ink em-code"
      style={{
        ...typeStyle(scale.code),
        margin: `0 0 ${scale.spacing[spacing]}px`,
        color: EMAIL_LIGHT.ink,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {code}
    </p>
  );
};
