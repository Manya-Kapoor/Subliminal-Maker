import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../dist/server/index.js";

const request = path => new Request("https://studio.example" + path);
test("the hosted config exposes only key availability", async () => {
  for (const key of ["","example-only"]) {
    const response = await worker.fetch(request("/api/config"), { YOUTUBE_API_KEY:key });
    assert.deepEqual(await response.json(), { youtube:Boolean(key) });
    assert.equal(response.headers.get("cache-control"),"no-store");
  }
});
test("the server searches the official API and returns embeddable video results", async t => {
  const key = "example-only";
  t.mock.method(globalThis,"fetch",async (url, options) => {
    const endpoint = new URL(url);
    assert.equal(endpoint.origin,"https://www.googleapis.com");
    assert.equal(endpoint.pathname,"/youtube/v3/search");
    assert.equal(endpoint.searchParams.get("q"),"rain sounds");
    assert.equal(endpoint.searchParams.get("videoEmbeddable"),"true");
    assert.equal(endpoint.searchParams.has("key"),false);
    assert.equal(options.headers["X-Goog-Api-Key"],key);
    assert.equal(options.redirect,"manual");
    return Response.json({items:[{id:{videoId:"12345678901"},snippet:{title:"Soft rain",thumbnails:{medium:{url:"https://i.ytimg.com/vi/12345678901/mqdefault.jpg"}}}}]});
  });
  const result = await worker.fetch(request("/api/youtube?q=rain+sounds"),{YOUTUBE_API_KEY:key});
  assert.deepEqual(await result.json(),{items:[{id:"12345678901",title:"Soft rain",thumbnail:"https://i.ytimg.com/vi/12345678901/mqdefault.jpg"}]});
});
test("the hosted endpoint handles missing keys, empty searches and provider quota", async t => {
  assert.equal((await worker.fetch(request("/api/youtube?q=test"),{})).status,503);
  assert.equal((await worker.fetch(request("/api/youtube?q="),{YOUTUBE_API_KEY:"example-only"})).status,400);
  t.mock.method(globalThis,"fetch",async () => Response.json({error:{errors:[{reason:"quotaExceeded"}]}},{status:403}));
  const response=await worker.fetch(request("/api/youtube?q=song"),{YOUTUBE_API_KEY:"example-only"});
  assert.equal(response.status,429);
  assert.match((await response.json()).error,/quota/);
});
test("non-API requests reach the app assets", async () => {
  const result=await worker.fetch(request("/assets/mark.svg"),{ASSETS:{fetch:async req=>new Response(new URL(req.url).pathname)}});
  assert.equal(await result.text(),"/assets/mark.svg");
});

test("downloads resolve only cataloged originals and preserve the artist's audio bytes", async t => {
  const original = "https://www.scottbuckley.com.au/library/wp-content/uploads/2021/01/test.mp3";
  const id = "tG8DOwmS8MI", url = "/api/soundtracks/" + id;
  const catalog = { [id]:{audio:original} };
  const env = {ASSETS:{fetch:async req => {
    assert.equal(new URL(req.url).pathname,"/licensed-soundtracks.json");
    return Response.json(catalog);
  }}};
  const bytes = Uint8Array.of(0xff,0xf3,0x00,0xef);
  const upstream = t.mock.method(globalThis,"fetch",async (url,options) => {
    assert.equal(url,original); assert.equal(options.redirect,"manual");
    return new Response(bytes);
  });
  const ok = await worker.fetch(request(url),env);
  assert.equal(ok.headers.get("content-type"),"audio/mpeg");
  assert.deepEqual(new Uint8Array(await ok.arrayBuffer()),bytes);
  assert.equal((await worker.fetch(request("/api/soundtracks/N2cPyl83tkQ"),env)).status,404);
  assert.equal((await worker.fetch(request("/api/soundtracks/bad-id"),env)).status,400);
  catalog[id].audio = "https://other.example/track.mp3";
  assert.equal((await worker.fetch(request(url),env)).status,502);
  assert.equal(upstream.mock.callCount(),1);
});
