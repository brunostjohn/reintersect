export const MATH_FONT_CLASS = "font-[System]";

const SYMBOLS: Readonly<Record<string, string>> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  phi: "φ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Pi: "Π",
  Sigma: "Σ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  sum: "Σ",
  prod: "Π",
  int: "∫",
  infty: "∞",
  partial: "∂",
  nabla: "∇",
  cdot: "·",
  times: "×",
  div: "÷",
  pm: "±",
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  equiv: "≡",
  to: "→",
  rightarrow: "→",
  leftarrow: "←",
  Rightarrow: "⇒",
  in: "∈",
  ldots: "…",
  cdots: "⋯",
  lvert: "|",
  rvert: "|",
  vert: "|",
  mid: "|",
  lVert: "‖",
  rVert: "‖",
  langle: "⟨",
  rangle: "⟩",
  quad: " ",
  qquad: " ",
  left: "",
  right: "",
};

const SUPERSCRIPTS: Readonly<Record<string, string>> = Object.fromEntries(
  Array.from("0123456789+-=()ni", (char, index) => [char, "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ"[index] ?? char]),
);

const SUBSCRIPTS: Readonly<Record<string, string>> = Object.fromEntries(
  Array.from("0123456789+-=()aehijklmnoprstuvx", (char, index) => [
    char,
    "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ"[index] ?? char,
  ]),
);

const ACCENTS: Readonly<Record<string, string>> = {
  hat: "̂",
  widehat: "̂",
  bar: "̄",
  overline: "̄",
  tilde: "̃",
  vec: "⃗",
  dot: "̇",
};

const script = (marker: string, content: string) => {
  const table = marker === "^" ? SUPERSCRIPTS : SUBSCRIPTS;
  const chars = Array.from(content);
  if (chars.every((char) => table[char] !== undefined))
    return chars.map((char) => table[char]).join("");
  return chars.length === 1 ? `${marker}${content}` : `${marker}(${content})`;
};

const group = (content: string) => (/[\s+\-−=*/]/.test(content) ? `(${content})` : content);

const STRUCTURES: readonly [RegExp, (...parts: string[]) => string][] = [
  [
    /\\frac\{([^{}]*)\}\{([^{}]*)\}/g,
    (_match, top = "", bottom = "") => `${group(top)}/${group(bottom)}`,
  ],
  [/\\sqrt\{([^{}]*)\}/g, (_match, content = "") => `√${group(content)}`],
  [
    /\\(hat|widehat|bar|overline|tilde|vec|dot)\{([^{}]*)\}/g,
    (_match, accent = "", content = "") => `${content}${ACCENTS[accent] ?? ""}`,
  ],
  [
    /\\(?:operatorname|mathrm|mathbf|mathit|mathcal|text)\{([^{}]*)\}/g,
    (_match, content = "") => content,
  ],
  [/([_^])\{([^{}]*)\}/g, (_match, marker = "", content = "") => script(marker, content)],
  [/([_^])([^\s{}\\(])/g, (_match, marker = "", content = "") => script(marker, content)],
];

const resolveStructures = (source: string, passes: number): string => {
  const next = STRUCTURES.reduce(
    (text, [pattern, replace]) => text.replace(pattern, replace),
    source,
  );
  return next === source || passes === 0 ? next : resolveStructures(next, passes - 1);
};

export const readableMath = (tex: string) =>
  resolveStructures(
    tex.replace(/\\([a-zA-Z]+)/g, (match, name: string) => SYMBOLS[name] ?? match),
    8,
  )
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/\\[,;:! ]/g, " ")
    .replace(/[{}]/g, "")
    .replace(/(^|[\s(=<>])-/g, "$1−")
    .replace(/\s+/g, " ")
    .trim();
