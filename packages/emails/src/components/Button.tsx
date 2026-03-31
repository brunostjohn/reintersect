import { type ButtonProps, Button as ReactEmailButton } from "@react-email/components";

export const Button = ({ children, ...props }: ButtonProps) => (
  <ReactEmailButton {...props} style={{ ...button, ...props.style }}>
    {children}
  </ReactEmailButton>
);

const button = {
  backgroundColor: "#9068F7",
  borderRadius: "3px",
  fontWeight: "600",
  color: "#fff",
  fontSize: "15px",
  textDecoration: "none",
  textAlign: "center" as const,
  display: "block",
  padding: "11px 23px",
};
