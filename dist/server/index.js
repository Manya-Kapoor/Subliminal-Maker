const unavailable = "YouTube search needs a server API key. You can still use an audio file for your mix.";
function json(data, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export async function youtubeSearch(query, key) {
  if (!key) return json({ error: unavailable }, 503);
  if (!query.trim()) return json({ error: "Enter a song or video title." }, 400);
  const params = new URLSearchParams({ part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "5", q: query.trim().slice(0, 200) });
  try {
    const response = await fetch("https://www.googleapis.com/youtube/v3/search?" + params, {
      headers: { "X-Goog-Api-Key": key }, signal: AbortSignal.timeout(12000), redirect: "manual"
    });
    if (response.status >= 300 && response.status < 400) {
      return json({ error: "Google redirected the search request. Try your search again." }, 502);
    }
    const result = await response.json();
    if (!response.ok) {
      const reasons = [...(result.error?.errors || []), ...(result.error?.details || [])].map(item => item.reason);
      if (reasons.some(reason => ["quotaExceeded","dailyLimitExceeded","rateLimitExceeded"].includes(reason))) {
        return json({ error: "This Google Cloud project's YouTube search quota has been reached. Check its quota or try again later." }, 429);
      }
      if (reasons.includes("SERVICE_DISABLED") || reasons.includes("accessNotConfigured")) {
        return json({ error: "Enable YouTube Data API v3 in the Google Cloud project that owns this key, then try again." }, 503);
      }
      return json({ error: "Google rejected the search request. Check the key and allow YouTube Data API v3 for server-side requests." }, 502);
    }
    const items = (result.items || []).filter(item => item.id?.videoId && typeof item.snippet?.title === "string")
      .map(item => ({
        id: item.id.videoId, title: item.snippet.title,
        thumbnail: item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url ||
          "https://i.ytimg.com/vi/" + item.id.videoId + "/default.jpg"
      }));
    return json({ items });
  } catch { return json({ error: "The server could not reach YouTube. Try your search again." }, 502); }
}

export async function searchRoute(request, key) {
  const url = new URL(request.url);
  if (!["/api/config","/api/youtube"].includes(url.pathname)) return null;
  if (request.method !== "GET") return json({ error: "Use GET." }, 405);
  if (url.pathname === "/api/config") return json({ youtube: Boolean(key) });
  return youtubeSearch(url.searchParams.get("q") || "", key);
}

export default {
  async fetch(request, env) {
    const response = await searchRoute(request, env.YOUTUBE_API_KEY);
    if (response) return response;
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("File not found.", { status: 404 });
  }
};
