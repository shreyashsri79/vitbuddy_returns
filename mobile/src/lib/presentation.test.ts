import { strict as assert } from "node:assert";
import { test } from "node:test";
import { languages, translate } from "../i18n";
import catalogs from "../i18n/catalogs.json";
import messages from "../i18n/messages.json";
import { themes } from "../ui/theme";
function luminance(hex: string) {
  const rgb = hex
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
test("all five approved palettes have readable text, controls, and warning colors", () => {
  assert.equal(Object.keys(themes).length, 5);
  for (const theme of Object.values(themes)) {
    const c = theme.colors;
    for (const [a, b] of [
      [c.ink, c.surface],
      [c.muted, c.surface],
      [c.canvasInk, c.canvas],
      [c.canvasMuted, c.canvas],
      [c.onAction, c.action],
      [c.warningInk, c.warning],
      [c.eventInk, c.event],
      [c.signalInk, c.signal],
    ])
      assert(
        contrast(a, b) >= 4.5,
        `${theme.id}: ${a}/${b} contrast ${contrast(a, b)}`,
      );
  }
});
test("each offered language has an offline catalog and preserves interpolation markers", () => {
  const data = catalogs as Record<string, Record<string, string>>;
  for (const language of Object.keys(languages).filter(
    (code) => code !== "en",
  )) {
    assert(data[language], `Missing ${language}`);
    assert(Object.keys(data[language]).length > 400, `Incomplete ${language}`);
    for (const message of messages)
      assert(data[language][message], `${language}: missing ${message}`);
    for (const [source, target] of Object.entries(data[language]))
      assert.deepEqual(
        target.match(/\{\{\d+\}\}/g)?.sort() ?? [],
        source.match(/\{\{\d+\}\}/g)?.sort() ?? [],
        `${language}: ${source}`,
      );
  }
});
test("translation handles complete interpolated messages and leaves unknown user content intact", () => {
  assert.equal(translate("Today", "en"), "Today");
  assert.notEqual(translate("Today", "hi"), "Today");
  assert(!translate("8 classes remaining", "hi").includes("{{"));
  assert(translate("8 classes remaining", "hi").includes("8"));
  assert.equal(
    translate("My personally written campus post 92817", "ta"),
    "My personally written campus post 92817",
  );
});
