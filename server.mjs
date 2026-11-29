import { createServer } from "node:http";
import { stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { extname, resolve, sep } from "node:path";

const root = fileURLToPath(new URL("./dist/", import.meta.url));
const types = { ".html":"text/html; charset=utf-8", ".js":"text/javascript", ".css":"text/css", ".json":"application/json", ".svg":"image/svg+xml", ".gif":"image/gif", ".woff2":"font/woff2", ".txt":"text/plain" };
const port = Number(process.env.PORT || 4173);
function json(res, status, value) {
  res.writeHead(status, { "content-type":"application/json", "cache-control":"no-store" });
  res.end(JSON.stringify(value));
}
export async function youtubeSearch(query, apiKey) {
  if (!apiKey) return { status: 503, data: { error: "YouTube search needs a server API key. You can still use an audio file for your mix." } };
  if (!query.trim()) return { status: 400, data: { error: "Enter a song or video title." } };
  const params = new URLSearchParams({ key: apiKey, part:"snippet", type:"video", videoEmbeddable:"true", maxResults:"5", q:query.slice(0,200) });
  const response = await fetch("https://www.googleapis.com/youtube/v3/search?" + params, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) return { status: 502, data: { error: "YouTube search is unavailable. Check the server API key and quota, or choose an audio file." } };
  const { items } = await response.json();
  return { status: 200, data: { items: items.map(item => ({ id: item.id.videoId, title: item.snippet.title })) } };
}
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, {error:"Use GET."});
    if (url.pathname === "/api/config") return json(res, 200, { youtube: Boolean(process.env.YOUTUBE_API_KEY) });
    if (url.pathname === "/api/youtube") {
      const { status, data } = await youtubeSearch(url.searchParams.get("q") || "", process.env.YOUTUBE_API_KEY);
      return json(res, status, data);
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
