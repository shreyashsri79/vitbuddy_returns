import { spawnSync } from "node:child_process";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { createServer } from "node:https";
import { dirname, extname, join, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, ".expo", "auth-test-server");
const site = join(output, "site");
mkdirSync(output, { recursive: true });
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// Export with the test environment so SDK 57's development dotenv HMR cannot
// override the fixture configuration. HTTPS also exercises the release guard.
run(process.execPath, [
  join(root, "node_modules", "expo", "bin", "cli"),
  "export",
  "--clear",
  "--platform",
  "web",
  "--output-dir",
  site,
  "--max-workers",
  "2",
]);
const key = join(output, "key.pem");
const cert = join(output, "cert.pem");
run("openssl", [
  "req",
  "-x509",
  "-newkey",
  "rsa:2048",
  "-nodes",
  "-days",
  "1",
  "-keyout",
  key,
  "-out",
  cert,
  "-subj",
  "/CN=localhost",
  "-addext",
  "subjectAltName=DNS:localhost,IP:127.0.0.1",
]);
const types = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
const server = createServer(
  { key: readFileSync(key), cert: readFileSync(cert) },
  (request, response) => {
    try {
      const pathname = decodeURIComponent(
        new URL(request.url, "https://localhost:8084").pathname,
      );
      let file = resolve(site, "." + pathname);
      if (!file.startsWith(site + sep) && file !== site) {
        response.writeHead(403).end();
        return;
      }
      if (!existsSync(file) || !statSync(file).isFile())
        file = join(site, "index.html");
      response.writeHead(200, {
        "Content-Type": types[extname(file)] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      createReadStream(file).pipe(response);
    } catch {
      response.writeHead(400).end();
    }
  },
);
server.listen(8084, "127.0.0.1", () =>
  console.log("Auth test preview: https://localhost:8084"),
);
