// Collect source-language UI messages without touching stored user content.
const ts = require("typescript"),
  fs = require("fs"),
  path = require("path");
const messages = new Set();
const clean = (s) => s.replace(/\s+/g, " ").trim();
function add(value) {
  value = clean(value);
  if (
    !value ||
    !/[A-Za-z]/.test(value) ||
    value.length < 2 ||
    value.startsWith("#") ||
    /^[Mm]\s*-?\d/.test(value) ||
    value.startsWith("url(#") ||
    /^(https?:|\.\.?\/|\/|[\w-]+:)/.test(value) ||
    /^(flex|column|row|center|stretch|absolute|relative|transparent|space-between|button|tab|radio|none|contain|cover|handled|bold|medium|heading|body|light|dark|en-IN|en-GB|hi-IN|ltr|rtl|web|ios|android|primary|secondary|ghost|default|numeric|email-address)$/.test(
      value,
    )
  )
    return;
  messages.add(value);
}
function textOf(node) {
  if (ts.isJsxText(node)) return clean(node.text);
  if (
    ts.isJsxExpression(node) &&
    node.expression &&
    ts.isStringLiteral(node.expression)
  )
    return node.expression.text;
  return null;
}
function visit(node) {
  // SVG geometry and illustration identifiers are implementation data, not copy.
  if (
    ts.isJsxAttribute(node) &&
    [
      "d",
      "transform",
      "strokeLinecap",
      "strokeLinejoin",
      "kind",
      "style",
      "colors",
      "tintColor",
      "source",
    ].includes(node.name.getText())
  )
    return;
  if (
    ts.isPropertyAssignment(node) &&
    ["glyph", "boxShadow"].includes(node.name.getText())
  )
    return;

  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    add(node.text);
  if (ts.isTemplateExpression(node)) {
    let value = node.head.text;
    node.templateSpans.forEach(
      (span, i) => (value += "{{" + i + "}}" + span.literal.text),
    );
    add(value);
  }
  if (
    ts.isJsxElement(node) &&
    ["Txt", "Text", "Eyebrow", "Tag"].includes(
      node.openingElement.tagName.getText(),
    )
  ) {
    let i = 0,
      value = "";
    for (const child of node.children) {
      const text = textOf(child);
      if (text !== null) {
        const raw = ts.isJsxText(child) ? child.text : text;
        value +=
          (/^\s/.test(raw) && value ? " " : "") +
          text +
          (/\s$/.test(raw) ? " " : "");
      } else if (ts.isJsxExpression(child) && child.expression)
        value += "{{" + i++ + "}}";
    }
    add(value);
  }
  ts.forEachChild(node, visit);
}
function walk(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );
}
for (const file of [
  ...walk("src/features"),
  ...walk("src/ui").filter((f) => !f.endsWith("illustrations.tsx")),
  ...walk("src/app"),
  "src/data/store.tsx",
  "src/data/studyStore.tsx",
  "src/lib/planner.ts",
  "src/lib/studyFiles.ts",
  "src/lib/studyFiles.web.ts",
].filter((f) => /\.tsx?$/.test(f))) {
  visit(
    ts.createSourceFile(
      file,
      fs.readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    ),
  );
}
// Labels defined outside screen components still belong to the UI catalog.
for (const file of ["src/lib/domain.ts", "src/ui/theme.ts"]) {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  function collect(node) {
    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText(source) === "label" &&
      ts.isStringLiteral(node.initializer)
    )
      add(node.initializer.text);
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(source) === "palette" &&
      node.arguments[2] &&
      ts.isStringLiteral(node.arguments[2])
    )
      add(node.arguments[2].text);
    ts.forEachChild(node, collect);
  }
  collect(source);
}
fs.writeFileSync(
  "src/i18n/messages.json",
  JSON.stringify([...messages].sort(), null, 2) + "\n",
);
console.log(messages.size + " source messages");
