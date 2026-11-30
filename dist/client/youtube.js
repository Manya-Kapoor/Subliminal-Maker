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

let api;
function loadPlayerAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (api) return api;
  api = new Promise((resolve,reject) => {
    const script = document.createElement("script");
    const timer = setTimeout(fail,16000);
    function fail() { clearTimeout(timer); script.remove(); api = null; reject(new Error("YouTube controls unavailable")); }
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); resolve(window.YT); };
    script.onerror = fail; script.src = "https://www.youtube.com/iframe_api"; document.head.append(script);
  });
  return api;
}

export function createYouTubePlayer(container, setStatus, setTitle, onPlay, onPause = () => {}) {
  let player, frame, selected, ready = false, requested = false, playing = false;
  function clear() {
    selected = null; ready = false; frame = null; requested = false; playing = false;
    player?.destroy(); player = null; container.replaceChildren();
  }
  function show(video) {
    clear();
    if (!video || !idFormat.test(video.id)) return;
    selected = video;
    const element = document.createElement("iframe");
    element.title = video.title || "Selected YouTube video";
    element.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture"; element.allowFullscreen = true;
    element.referrerPolicy = "strict-origin-when-cross-origin";
    const url = new URL("https://www.youtube.com/embed/" + video.id);
    url.searchParams.set("enablejsapi","1"); url.searchParams.set("origin",location.origin); url.searchParams.set("playsinline","1");
    if (video.start > 0) url.searchParams.set("start",video.start);
    element.src = url.href; frame = element; container.append(element);
    setStatus("Video selected. Press play to listen.");
    loadPlayerAPI().then(YT => {
      if (frame !== element) return;
      player = new YT.Player(element,{events:{
        onReady(event) {
          if (frame !== element) return;
          ready = true;
          const title = event.target.getVideoData()?.title;
          if (title) setTitle(video.id,title);
          if (requested && !document.hidden) { requested = false; event.target.playVideo(); }
        },
        onStateChange(event) {
          if (frame !== element) return;
          playing = event.data === 1;
          if (playing) { onPlay(); setStatus("Playing on YouTube."); }
          if (event.data === 2 || event.data === 0) { onPause(); setStatus("Video selected."); }
        },
        onAutoplayBlocked() { if (frame === element) setStatus("Press play inside the YouTube player to listen."); },
        onError(event) {
          if (frame !== element) return;
          requested = false; playing = false; onPause();
          const messages = {
            2:"YouTube could not open this video ID.", 5:"This browser could not play the embedded video.",
            100:"This video is private or unavailable.", 101:"The owner has restricted embedded playback.",
            150:"The owner has restricted embedded playback.", 153:"YouTube could not identify this embedded player."
          };
          setStatus((messages[event.data] || "YouTube could not play this video here.") + " Your selection is saved. Try Watch on YouTube.");
        }
      }});
    }).catch(() => { if (frame === element) setStatus("Use the player controls or Watch on YouTube to listen."); });
  }
  return { show, clear, pause() { requested = false; if (ready) player?.pauseVideo(); },
    preview() {
      if (!selected) return;
      container.scrollIntoView({block:"center"}); frame?.focus({preventScroll:true});
      if (playing) onPlay(); else if (ready) player?.playVideo(); else requested = true;
    }
  };
}
