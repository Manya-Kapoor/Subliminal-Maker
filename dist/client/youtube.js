const domains = new Set(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com"]);
const idFormat = /^[A-Za-z0-9_-]{11}$/;

export function parseYouTubeLink(input) {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  let url;
  try { url = new URL(text.includes("://") ? text : "https://" + text); } catch { return null; }
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  let id;
  if (["youtu.be","www.youtu.be"].includes(url.hostname) && parts.length === 1) id = parts[0];
  if (domains.has(url.hostname)) {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else if (parts.length === 2 && ["shorts","embed","live"].includes(parts[0])) id = parts[1];
  }
  if (!idFormat.test(id || "")) return null;
  const timestamp = url.searchParams.get("t") || url.searchParams.get("start") || "";
  const units = timestamp.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  const seconds = units ? (+units[1] || 0)*3600 + (+units[2] || 0)*60 + (+units[3] || 0) : Number(timestamp);
  return { id, start:Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0 };
}

export function showYouTubePlayer(container, video) {
  if (!video || !idFormat.test(video.id)) { container.replaceChildren(); return; }
  const player = document.createElement("iframe"); player.title = video.title || "YouTube video";
  player.allow = "autoplay; encrypted-media; picture-in-picture"; player.allowFullscreen = true;
  player.referrerPolicy = "strict-origin-when-cross-origin";
  const url = new URL("https://www.youtube.com/embed/" + video.id);
  if (video.start > 0) url.searchParams.set("start",video.start);
  player.src = url.href; container.replaceChildren(player);
}
