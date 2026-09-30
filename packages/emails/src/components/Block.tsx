import type { ReactNode } from "react";
import type { EmailSpacing } from "#types";
import { useEmailShell } from "#context";

interface BlockProps {
  readonly children: ReactNode;
  readonly spacing?: EmailSpacing;
}

export const Block = ({ children, spacing = "block" }: BlockProps) => {
  const { scale } = useEmailShell();

  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
      <tbody>
        <tr>
          <td style={{ paddingBottom: `${scale.spacing[spacing]}px` }}>{children}</td>
        </tr>
      </tbody>
    </table>
  );
};
