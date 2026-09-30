import type { ReactNode } from "react";
import type { EmailSpacing } from "#types";
import { useEmailShell } from "#context";
import { typeStyle } from "#theme";
import { Block } from "./Block";

interface ActionsProps {
  readonly primary: ReactNode;
  readonly secondary?: ReactNode;
  readonly spacing?: EmailSpacing;
}

export const Actions = ({ primary, secondary, spacing = "section" }: ActionsProps) => {
  const { scale } = useEmailShell();

  return (
    <Block spacing={spacing}>
      <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
        <tbody>
          <tr>
            <td className="em-action" style={{ verticalAlign: "middle" }}>
              {primary}
            </td>
            {secondary ? (
              <td
                className="em-action em-action-secondary"
                style={{
                  ...typeStyle(scale.body),
                  paddingLeft: `${scale.actionGap}px`,
                  verticalAlign: "middle",
                }}
              >
                {secondary}
              </td>
            ) : null}
          </tr>
        </tbody>
      </table>
    </Block>
  );
};
