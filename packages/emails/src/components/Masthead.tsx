import { useEmailShell } from "#context";
import { Block } from "./Block";
import { Brand } from "./Brand";
import { FaceImage } from "./Face";

const SENDER_FACE = 40;

const SENDER_GAP = 14;

export const Masthead = () => {
  const { sender } = useEmailShell();

  return (
    <Block spacing="section">
      {sender ? (
        <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
          <tbody>
            <tr>
              <td style={{ verticalAlign: "middle" }}>
                <Brand asset="mark" />
              </td>
              <td style={{ verticalAlign: "middle", paddingLeft: `${SENDER_GAP}px` }}>
                <FaceImage {...sender} size={SENDER_FACE} />
              </td>
            </tr>
          </tbody>
        </table>
      ) : (
        <Brand asset="mark" />
      )}
    </Block>
  );
};
