import type { EmailSpacing } from "#types";
import { useEmailShell } from "#context";
import { EMAIL_LIGHT } from "#theme";

interface DividerProps {
  readonly spacing?: EmailSpacing;
}

export const Divider = ({ spacing = "section" }: DividerProps) => {
  const { scale } = useEmailShell();
  const gap = `${scale.spacing[spacing]}px`;

  return (
    <table
      role="presentation"
      width="100%"
      cellPadding={0}
      cellSpacing={0}
      border={0}
      data-skip-in-text
    >
      <tbody>
        <tr>
          <td style={{ paddingTop: gap }}>
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
              <tbody>
                <tr>
                  <td
                    className="em-hair"
                    style={{
                      borderTop: `1px solid ${EMAIL_LIGHT.hairline}`,
                      paddingTop: gap,
                      fontSize: "1px",
                      lineHeight: "1px",
                    }}
                  >
                    &nbsp;
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  );
};
