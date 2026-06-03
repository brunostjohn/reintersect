export const normalizeHTMLAttributes = (attrs?: Record<string, unknown>) => {
  if (!attrs) {
    return {};
  }

  const { key: _key, ...htmlAttrs } = attrs;
  return htmlAttrs;
};

export const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const styleObjectToString = (styleObj: Record<string, string>) =>
  Object.entries(styleObj)
    .filter(([, value]) => value != null && value !== "")
    .map(([key, value]) => {
      const cssKey = key.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);
      return `${cssKey}: ${value}`;
    })
    .join("; ");

const UNSAFE_ATTRIBUTE_VALUE_PATTERN = /[&"<>]/;

const escapeAttributeValue = (value: string) => {
  if (!UNSAFE_ATTRIBUTE_VALUE_PATTERN.test(value)) {
    return value;
  }

  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
};

export const serializeAttributeValue = (value: unknown) => {
  if (typeof value === "object" && value !== null) {
    return escapeAttributeValue(styleObjectToString(value as Record<string, string>));
  }
  return escapeAttributeValue(String(value));
};

export const serializeAttributes = (attrs: Record<string, unknown>) =>
  Object.entries(attrs)
    .filter(([, value]) => value != null && value !== false)
    .map(([key, value]) => {
      if (value === true) return key;
      return `${key}="${serializeAttributeValue(value)}"`;
    })
    .join(" ");
