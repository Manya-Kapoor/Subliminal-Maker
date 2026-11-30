import { createServer } from "node:http";
import { stat, readFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { extname, resolve, sep } from "node:path";
import { searchRoute } from "./dist/server/index.js";
import { localKey, handleSetup } from "./local-setup.mjs";

const root = fileURLToPath(new URL("./dist/client/", import.meta.url));
const types = { ".html":"text/html; charset=utf-8", ".js":"text/javascript", ".mjs":"text/javascript", ".css":"text/css", ".json":"application/json", ".svg":"image/svg+xml", ".gif":"image/gif", ".wav":"audio/wav", ".wasm":"application/wasm", ".woff2":"font/woff2", ".txt":"text/plain" };
const port = Number(process.env.PORT || 4173);
function json(res, status, value) {
  res.writeHead(status, { "content-type":"application/json", "cache-control":"no-store" });
  res.end(JSON.stringify(value));
}
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/setup/youtube") return await handleSetup(req, res);
    if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, {error:"Use GET."});
    if (url.pathname.startsWith("/api/")) {
      const response = await searchRoute(new Request(url, { method: req.method }), await localKey(),
        async () => JSON.parse(await readFile(resolve(root,"licensed-soundtracks.json"),"utf8")));
      if (!response) return json(res, 404, {error:"Unknown API route."});
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (!response.body) return res.end();
      return await pipeline(Readable.fromWeb(response.body),res);
    }
    const path = resolve(root, "." + decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
    if (!path.startsWith(resolve(root) + sep)) return json(res, 403, {error:"Access denied."});
    const stats = await stat(path);
    if (!stats.isFile()) return json(res, 404, {error:"File not found."});
    res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream", "content-length": stats.size, "x-content-type-options":"nosniff" });
    if (req.method === "HEAD") res.end(); else await pipeline(createReadStream(path), res);
  } catch (error) {
    if (res.headersSent) return res.destroy();
    json(res, error.code === "ENOENT" ? 404 : 500, { error: error.code === "ENOENT" ? "File not found." : "The request could not be completed." });
  }
}).listen(port, "127.0.0.1", () => console.log("Subliminal Maker is running at http://127.0.0.1:" + port));
