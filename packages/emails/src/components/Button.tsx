import type { ReactNode } from "react";
import { Button as ReactEmailButton } from "react-email";
import { useEmailShell } from "#context";
import { EMAIL_FONT_STACK, EMAIL_SIGNAL } from "#theme";

interface ButtonProps {
  readonly href: string;
  readonly children: ReactNode;
}

export const Button = ({ href, children }: ButtonProps) => {
  const { scale } = useEmailShell();
  const { size, weight, padY, padX } = scale.button;

  return (
    <ReactEmailButton
      href={href}
      className="em-button"
      style={{
        fontFamily: EMAIL_FONT_STACK,
        fontSize: `${size}px`,
        fontWeight: weight,
        padding: `${padY}px ${padX}px`,
        borderRadius: "6px",
        backgroundColor: EMAIL_SIGNAL.rest,
        color: EMAIL_SIGNAL.text,
        textDecoration: "none",
      }}
    >
      {children}
    </ReactEmailButton>
  );
};
