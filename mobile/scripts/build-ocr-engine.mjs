import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(resolve(root, path));
// Embed the portable LSTM core in the worker itself. No importScripts/CDN fetch
// is needed; this intentionally favours one small compatible engine over SIMD variants.
const worker = Buffer.concat([
  read("node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js"),
  Buffer.from("\n"),
  read("node_modules/tesseract.js/dist/worker.min.js"),
]);
const language = read("assets/ocr/eng.traineddata");
const expected = read("assets/ocr/eng.sha256").toString().trim();
if (createHash("sha256").update(language).digest("hex") !== expected)
  throw new Error("OCR model checksum mismatch");
const script = read("node_modules/tesseract.js/dist/tesseract.min.js")
  .toString()
  .replace(/<\/script/gi, "<\\/script");
const runtime = read("scripts/ocr/runtime.js").toString();
const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; img-src data: blob:; style-src 'unsafe-inline'; connect-src blob:"></head><body><script>${script}</script><script>const ENGINE_WORKER=${JSON.stringify(worker.toString("base64"))}; const ENGINE_LANGUAGE=${JSON.stringify(language.toString("base64"))};\n${runtime}</script></body></html>`;
writeFileSync(resolve(root, "assets/ocr/engine.html"), html);
console.log(
  `Bundled local OCR: ${(Buffer.byteLength(html) / 1024 / 1024).toFixed(1)} MB`,
);
