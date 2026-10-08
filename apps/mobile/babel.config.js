const rejectNonLiteralDynamicImports = ({ types: t }) => ({
  name: "reject-non-literal-dynamic-imports",
  visitor: {
    CallExpression(path) {
      if (!t.isImport(path.node.callee)) return;
      const [argument] = path.node.arguments;
      if (t.isStringLiteral(argument)) return;
      path.replaceWith(
        t.callExpression(t.memberExpression(t.identifier("Promise"), t.identifier("reject")), [
          t.newExpression(t.identifier("Error"), [
            t.stringLiteral("Dynamic import() with a non-literal argument is not bundled."),
          ]),
        ]),
      );
    },
  },
});

const BUILTIN_GLOBALS = ["Array", "Boolean", "Function", "Number", "Object", "String", "Symbol"];

const renameImportsShadowingGlobals = () => ({
  name: "rename-imports-shadowing-globals",
  visitor: {
    Program(path) {
      for (const name of BUILTIN_GLOBALS) {
        if (path.scope.getBinding(name)?.kind === "module") {
          path.scope.rename(name, path.scope.generateUid(name));
        }
      }
    },
  },
});

const simpleParamsForGenerators = ({ types: t }) => ({
  name: "simple-params-for-generators",
  visitor: {
    Function(path) {
      if (!path.node.generator) return;
      const prelude = [];
      path.node.params = path.node.params.map((param, index) => {
        if (t.isIdentifier(param) || t.isRestElement(param)) return param;
        const uid = path.scope.generateUidIdentifier(`gparam${index}`);
        if (t.isAssignmentPattern(param)) {
          prelude.push(
            t.variableDeclaration("const", [
              t.variableDeclarator(
                param.left,
                t.conditionalExpression(
                  t.binaryExpression("===", t.cloneNode(uid), path.scope.buildUndefinedNode()),
                  param.right,
                  t.cloneNode(uid),
                ),
              ),
            ]),
          );
        } else {
          prelude.push(
            t.variableDeclaration("const", [t.variableDeclarator(param, t.cloneNode(uid))]),
          );
        }
        return uid;
      });
      if (prelude.length > 0) {
        path.get("body").unshiftContainer("body", prelude);
      }
    },
  },
});

module.exports = (api) => {
  api.cache(true);

  return {
    presets: [
      ["babel-preset-expo", { jsxImportSource: "nativewind", unstable_transformImportMeta: true }],
      "nativewind/babel",
    ],
    plugins: [
      renameImportsShadowingGlobals,
      simpleParamsForGenerators,
      rejectNonLiteralDynamicImports,
      [
        "module-resolver",
        {
          alias: {
            "better-auth/react": "./node_modules/better-auth/dist/client/react/index.mjs",
            "better-auth/client/plugins":
              "./node_modules/better-auth/dist/client/plugins/index.mjs",
            "@better-auth/expo/client": "./node_modules/@better-auth/expo/dist/client.js",
            "@hookform/resolvers/effect-ts":
              "./node_modules/@hookform/resolvers/effect-ts/dist/effect-ts.mjs",
            "rivetkit/client": "./node_modules/rivetkit/dist/browser/client.js",
          },
        },
      ],
    ],
  };
};
