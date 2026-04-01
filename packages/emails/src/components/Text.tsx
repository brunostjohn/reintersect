import { Text as ReactEmailText, type TextProps } from "@react-email/components";

export const Text = ({ children, ...props }: TextProps) => (
  <ReactEmailText {...props} style={{ ...paragraph, ...props.style }}>
    {children}
  </ReactEmailText>
);

const paragraph = {
  fontSize: "15px",
  color: "#ffffff",
};
