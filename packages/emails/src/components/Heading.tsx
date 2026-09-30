import type { ReactNode } from "react";
import type { EmailSpacing } from "#types";
import { useEmailShell } from "#context";
import { EMAIL_LIGHT, typeStyle } from "#theme";
import { withoutWidow } from "#typography";

const HEADING_LEVELS = {
  1: { Tag: "h1", step: "display", className: "em-ink em-display" },
  2: { Tag: "h2", step: "title", className: "em-ink" },
} as const;

interface HeadingProps {
  readonly children: ReactNode;
  readonly level?: keyof typeof HEADING_LEVELS;
  readonly spacing?: EmailSpacing;
}

export const Heading = ({ children, level = 1, spacing = "block" }: HeadingProps) => {
  const { scale } = useEmailShell();
  const { Tag, step, className } = HEADING_LEVELS[level];

  return (
    <Tag
      className={className}
      style={{
        ...typeStyle(scale[step]),
        margin: `0 0 ${scale.spacing[spacing]}px`,
        color: EMAIL_LIGHT.ink,
      }}
    >
      {withoutWidow(children)}
    </Tag>
  );
};
