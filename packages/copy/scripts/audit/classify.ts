import type { CopyCategory, RootContext } from "#audit/types";
import ts from "typescript";
import {
  collapseWhitespace,
  hasLetter,
  isCopyCandidate,
  isSentence,
  isUrlOrPath,
  PLACEHOLDER,
} from "#audit/text";
import {
  ANALYTICS_CALLEE,
  COPY_ATTRIBUTES,
  DIALOG_CALLEE,
  EVENT_PROPERTIES,
  FIELD_NAMES,
  isSkippedAttribute,
  MATCHING_CALLEE,
  SKIPPED_CALLEES,
  VARIANT_OBJECTS,
} from "#audit/vocabulary";

export type StringNode =
  | ts.StringLiteral
  | ts.NoSubstitutionTemplateLiteral
  | ts.TemplateExpression;

export interface Verdict {
  readonly category: CopyCategory;
  readonly context: string;
}

type Invocation = ts.CallExpression | ts.NewExpression;

interface FieldAssignment extends ts.BinaryExpression {
  readonly left: ts.PropertyAccessExpression;
}

const EQUALITY_OPERATORS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

const TRANSPARENT_OPERATORS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.PlusToken,
]);

export const isStringNode = (node: ts.Node): node is StringNode =>
  ts.isStringLiteral(node) ||
  ts.isNoSubstitutionTemplateLiteral(node) ||
  ts.isTemplateExpression(node);

export const displayText = (node: StringNode) =>
  ts.isTemplateExpression(node)
    ? node.head.text +
      node.templateSpans
        .map((span) => `\${${span.expression.getText()}}${span.literal.text}`)
        .join("")
    : node.text;

const analysisText = (node: StringNode) =>
  ts.isTemplateExpression(node)
    ? node.head.text +
      node.templateSpans.map((span) => `${PLACEHOLDER}${span.literal.text}`).join("")
    : node.text;

const calleeOf = (call: Invocation) => collapseWhitespace(call.expression.getText());

const isArgumentOf = (call: Invocation, child: ts.Node) =>
  (call.arguments ?? []).some((argument) => argument === child);

const nameOf = (name: ts.Node | undefined) =>
  name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined;

const isSkippedCall = (call: Invocation, child: ts.Node) => {
  const callee = calleeOf(call);

  if (SKIPPED_CALLEES.some((pattern) => pattern.test(callee))) return true;
  if (ANALYTICS_CALLEE.test(callee) && call.arguments?.[0] === child) return true;

  return MATCHING_CALLEE.test(callee) && isArgumentOf(call, child);
};

const isSkippedProperty = (property: ts.PropertyAssignment, child: ts.Node) => {
  const name = nameOf(property.name) ?? "";

  return (
    VARIANT_OBJECTS.has(name) || (EVENT_PROPERTIES.has(name) && property.initializer === child)
  );
};

const isNamedBy = (parent: ts.Node, child: ts.Node) =>
  "name" in parent &&
  parent.name === child &&
  !ts.isObjectBindingPattern(child) &&
  !ts.isArrayBindingPattern(child);

const skippedBy = (child: ts.Node, parent: ts.Node) =>
  ts.isTypeNode(parent) ||
  ts.isImportDeclaration(parent) ||
  ts.isExportDeclaration(parent) ||
  ts.isImportEqualsDeclaration(parent) ||
  ts.isExternalModuleReference(parent) ||
  ts.isModuleDeclaration(parent) ||
  ts.isTemplateSpan(parent) ||
  ts.isComputedPropertyName(parent) ||
  isNamedBy(parent, child) ||
  (ts.isElementAccessExpression(parent) && parent.argumentExpression === child) ||
  (ts.isCaseClause(parent) && parent.expression === child) ||
  (ts.isJsxAttribute(parent) && isSkippedAttribute(parent.name.getText())) ||
  (ts.isBinaryExpression(parent) && EQUALITY_OPERATORS.has(parent.operatorToken.kind)) ||
  ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && isSkippedCall(parent, child)) ||
  (ts.isPropertyAssignment(parent) && isSkippedProperty(parent, child));

const isSkipped = (child: ts.Node): boolean => {
  const { parent } = child;

  if (parent === undefined || ts.isSourceFile(parent)) return false;

  return skippedBy(child, parent) || isSkipped(parent);
};

const isTransparent = (parent: ts.Node, child: ts.Node) =>
  ts.isParenthesizedExpression(parent) ||
  ts.isAsExpression(parent) ||
  ts.isSatisfiesExpression(parent) ||
  ts.isNonNullExpression(parent) ||
  ts.isTypeAssertionExpression(parent) ||
  (ts.isConditionalExpression(parent) && parent.condition !== child) ||
  (ts.isBinaryExpression(parent) && TRANSPARENT_OPERATORS.has(parent.operatorToken.kind));

interface ValueSite {
  readonly child: ts.Node;
  readonly parent: ts.Node;
}

const valueSite = (child: ts.Node): ValueSite =>
  isTransparent(child.parent, child) ? valueSite(child.parent) : { child, parent: child.parent };

const dialogCallOf = (property: ts.PropertyAssignment) => {
  const call = property.parent.parent;

  return ts.isCallExpression(call) &&
    DIALOG_CALLEE.test(calleeOf(call)) &&
    isArgumentOf(call, property.parent)
    ? call
    : undefined;
};

const propertyVerdict = (property: ts.PropertyAssignment): Verdict | undefined => {
  const name = nameOf(property.name) ?? "";
  const dialog = name === "description" ? dialogCallOf(property) : undefined;

  if (dialog !== undefined) return { category: "call", context: `${calleeOf(dialog)}()` };
  if (FIELD_NAMES.has(name)) return { category: "field", context: `${name}:` };
  if (COPY_ATTRIBUTES.has(name)) return { category: "attribute", context: `${name}:` };

  return undefined;
};

const defaultVerdict = (declaration: ts.BindingElement | ts.ParameterDeclaration) => {
  const key = ts.isBindingElement(declaration) ? declaration.propertyName : undefined;
  const name = nameOf(key ?? declaration.name) ?? "";

  return FIELD_NAMES.has(name) || COPY_ATTRIBUTES.has(name)
    ? { category: "field" as const, context: `${name} =` }
    : undefined;
};

const isFieldAssignment = (parent: ts.Node, child: ts.Node): parent is FieldAssignment =>
  ts.isBinaryExpression(parent) &&
  parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
  parent.right === child &&
  ts.isPropertyAccessExpression(parent.left) &&
  FIELD_NAMES.has(parent.left.name.text);

const rootVerdict = (root: RootContext): Verdict =>
  root.kind === "attribute"
    ? { category: "attribute", context: `${root.name}={...}` }
    : { category: "text", context: `<${root.element}>` };

const jsxAttributeOf = (parent: ts.Node) => {
  if (ts.isJsxAttribute(parent)) return parent;
  if (ts.isJsxExpression(parent) && ts.isJsxAttribute(parent.parent)) return parent.parent;
  return undefined;
};

const jsxElementName = (parent: ts.Node) => {
  if (ts.isJsxElement(parent)) return parent.openingElement.tagName.getText();
  if (ts.isJsxFragment(parent)) return "fragment";
  return "component";
};

const jsxVerdict = (node: ts.Node, parent: ts.Node): Verdict | undefined => {
  const attribute = jsxAttributeOf(parent);
  if (attribute) {
    const name = attribute.name.getText();
    return COPY_ATTRIBUTES.has(name) && !isSkippedAttribute(name)
      ? { category: "attribute", context: `${name}={...}` }
      : undefined;
  }
  if (ts.isJsxExpression(parent) && parent.expression === node) {
    return { category: "text", context: `<${jsxElementName(parent.parent)}>` };
  }
  return undefined;
};

const directVerdict = (child: ts.Node, parent: ts.Node, root: RootContext | undefined) => {
  if ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && isArgumentOf(parent, child)) {
    const callee = calleeOf(parent);

    return DIALOG_CALLEE.test(callee)
      ? { category: "call" as const, context: `${callee}()` }
      : undefined;
  }
  if (ts.isPropertyAssignment(parent) && parent.initializer === child) {
    return propertyVerdict(parent);
  }
  if ((ts.isBindingElement(parent) || ts.isParameter(parent)) && parent.initializer === child) {
    return defaultVerdict(parent);
  }
  if (isFieldAssignment(parent, child)) {
    return { category: "field" as const, context: `${parent.left.getText()} =` };
  }
  if (ts.isExpressionStatement(parent) && ts.isSourceFile(parent.parent) && root !== undefined) {
    return rootVerdict(root);
  }

  return undefined;
};

const sentenceContext = (parent: ts.Node) => {
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
    return `${calleeOf(parent).slice(0, 60)}()`;
  }
  if (ts.isVariableDeclaration(parent)) return `const ${nameOf(parent.name) ?? "binding"}`;
  if (ts.isPropertyAssignment(parent)) return `${nameOf(parent.name) ?? "property"}:`;
  if (ts.isReturnStatement(parent)) return "return";
  if (ts.isArrayLiteralExpression(parent)) return "array element";

  return ts.SyntaxKind[parent.kind];
};

export const judge = (node: StringNode, root: RootContext | undefined): Verdict | undefined => {
  if (isSkipped(node)) return undefined;

  const text = analysisText(node);
  const site = valueSite(node);
  const jsx = jsxVerdict(site.child, site.parent);

  if (jsx !== undefined) return hasLetter(text) && !isUrlOrPath(text) ? jsx : undefined;

  const direct = directVerdict(site.child, site.parent, root);

  if (direct !== undefined) return isCopyCandidate(text) ? direct : undefined;

  return isSentence(text)
    ? { category: "sentence", context: sentenceContext(site.parent) }
    : undefined;
};
