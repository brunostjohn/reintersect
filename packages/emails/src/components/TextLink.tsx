import type { ReactNode } from "react";
import { EMAIL_FONT_STACK, EMAIL_LIGHT } from "#theme";

const LINK_TONES = {
  ink: { className: "em-link", color: EMAIL_LIGHT.ink, weight: 500 },
  muted: { className: "em-link-muted", color: EMAIL_LIGHT.muted, weight: 400 },
} as const;

interface TextLinkProps {
  readonly href: string;
  readonly children: ReactNode;
  readonly tone?: keyof typeof LINK_TONES;
}

export const TextLink = ({ href, children, tone = "ink" }: TextLinkProps) => {
  const { className, color, weight } = LINK_TONES[tone];

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={className}
      style={{
        fontFamily: EMAIL_FONT_STACK,
        fontWeight: weight,
        color,
        textDecoration: "underline",
        textDecorationColor: EMAIL_LIGHT.underline,
        textDecorationThickness: "1px",
        textUnderlineOffset: "3px",
      }}
    >
      {children}
    </a>
  );
};
