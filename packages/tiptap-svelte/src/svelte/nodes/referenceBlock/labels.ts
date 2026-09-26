export const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const normalizeLabel = (text: string) => text.trim().toLowerCase().replace(/s$/u, "");

interface RedundantPillOptions {
  readonly label: string;
  readonly kind: string;
  readonly source: string;
  readonly stateText: string | undefined;
}

export const isRedundantPill = ({ label, kind, source, stateText }: RedundantPillOptions) => {
  const normalized = normalizeLabel(label);

  return (
    normalized === normalizeLabel(kind) ||
    normalized === normalizeLabel(source) ||
    (stateText?.toLowerCase().startsWith(label.trim().toLowerCase()) ?? false)
  );
};
