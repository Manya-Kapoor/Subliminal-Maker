import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { youtubeSearch } from "./dist/server/index.js";

const keyPath = new URL("./.env.youtube.local", import.meta.url);

export async function localKey() {
  if (process.env.YOUTUBE_API_KEY) return process.env.YOUTUBE_API_KEY.trim();
  try { return (await readFile(keyPath, "utf8")).trim(); }
  catch (error) { if (error.code === "ENOENT") return ""; throw error; }
}

function setupPage(message = "", success = false) {
  // All messages are fixed application strings. Never include a submitted value in the page.
  const details = success ? '<p>Your local studio can now search for songs.</p><p><a href="/">Open Subliminal Maker</a></p>' :
    '<ol><li>Select a Google Cloud project and enable <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">YouTube Data API v3</a>.</li>' +
    '<li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Credentials</a> and choose <strong>Create credentials → API key</strong>.</li>' +
    '<li>Under <strong>API restrictions</strong>, select <strong>Restrict key → YouTube Data API v3</strong> and save. This app calls Google from its server.</li></ol>' +
    '<form method="post" action="/setup/youtube"><label for="key">YouTube API key</label><input id="key" type="password" name="key" required maxlength="300" autocomplete="off" spellcheck="false"><button class="save">Test and save key</button></form>' +
    '<p>The studio tests one search with Google and saves a working key in a private project file on this computer. Your published site uses a separate runtime secret.</p>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Connect YouTube · Subliminal Maker</title><link rel="stylesheet" href="/style.css"><style>main{max-width:670px;margin:7vh auto;padding:24px}h1{font-size:3rem}p,li{line-height:1.6;margin:14px 0}ol{padding-left:1.3em}form{border-top:1px solid var(--line);padding-top:18px}label,input{display:block}input{width:100%;margin:7px 0 13px;padding:10px}a{color:var(--wine)}[role=alert]{font-weight:650}</style></head><body><main><h1>' +
    (success ? "YouTube connected" : "Connect YouTube") + '</h1>' + (message ? '<p role="alert">' + message + '</p>' : '') + details + '</main></body></html>';
}
export async function handleSetup(req, res) {
  // Same-origin form navigation needs its Origin header for the POST check below.
  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "same-origin",
    "content-security-policy": "default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
  function send(status, message, success) { res.writeHead(status, headers); res.end(setupPage(message, success)); }
  const host = req.headers.host || "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host)) return send(403, "Open this page on localhost.");
  if (req.method === "GET") return send(200, "");
  if (req.method !== "POST") return send(405, "Use the key entry form.");
  if (req.headers.origin !== "http://" + host || req.headers["content-type"]?.split(";")[0] !== "application/x-www-form-urlencoded") {
    return send(403, "Open the setup form on this computer and try again.");
  }
  if (process.env.YOUTUBE_API_KEY) return send(409, "The running server already has YOUTUBE_API_KEY set. Update that environment variable to change the key.");
  let body = "";
  for await (const chunk of req) {
    if (body.length + chunk.length > 1024) return send(400, "Enter a single API key.");
    body += chunk.toString();
  }
  const key = new URLSearchParams(body).get("key")?.trim();
  if (!key || key.length > 300 || /\s/.test(key)) return send(400, "Enter a valid API key.");
  const test = await youtubeSearch("instrumental music", key);
  if (!test.ok) return send(test.status, (await test.json()).error);
  const temporary = new URL(keyPath.href + "." + randomUUID());
  try {
    await writeFile(temporary, key + "\n", { mode: 0o600, flag: "wx" });
    await rename(temporary, keyPath);
  } finally { await unlink(temporary).catch(() => {}); }
  return send(200, "", true);
}
