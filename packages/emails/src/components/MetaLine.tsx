import type { ReactNode } from "react";
import type { EmailSpacing } from "#types";
import { useEmailShell } from "#context";
import { EMAIL_LIGHT, typeStyle } from "#theme";
import { keepTogether, withoutWidow } from "#typography";

interface MetaLineProps {
  readonly children: ReactNode;
  readonly spacing?: EmailSpacing;
}

export const MetaLine = ({ children, spacing = "tight" }: MetaLineProps) => {
  const { scale } = useEmailShell();

  return (
    <p
      className="em-muted"
      style={{
        ...typeStyle(scale.meta),
        margin: `0 0 ${scale.spacing[spacing]}px`,
        color: EMAIL_LIGHT.muted,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {withoutWidow(keepTogether(children))}
    </p>
  );
};
