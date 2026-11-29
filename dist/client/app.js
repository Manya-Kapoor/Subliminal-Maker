import { icon, fillIcons } from "./icons.js";
import { setupAffirmations } from "./affirmations.js";
import { parseYouTubeLink, showYouTubePlayer } from "./youtube.js";
import { restore, persist } from "./storage.js";
import { decodeFile, prepareClips, renderMedia } from "./media.js";
import { durationFor } from "./mix.js";
import { scenes, setupVisuals } from "./visuals.js";

const $ = id => document.getElementById(id);
const sliders = [
  { key:"speed", label:"Speed of affirmations", min:.5, max:5, step:.1, suffix:"×" },
  { key:"layers", label:"Number of affirmations", min:1, max:100, step:1, suffix:"", note:"Repeat and mix your entries in overlapping layers." },
  { key:"volume", label:"Volume of layered affirmations", min:1, max:100, step:1, suffix:"%" }
];
const defaults = { speed:1.5, layers:12, volume:25, background:{mode:"silent",file:null}, visual:{mode:"gif",gif:scenes[0],pictures:[],custom:null} };
const previous = await restore().catch(() => null);
const saved = { ...defaults, ...previous?.settings };
const draft = { ...saved };
let duration = previous?.duration || null;
let timer, durationTimer, durationRevision = 0;
let active, playerURL, toastTimer;
const feedback = new Map();
const unavailable = "YouTube search needs a server API key. You can still use an audio file for your mix.";

function notify(message) {
  clearTimeout(toastTimer); $("toast").textContent = message; $("toast").hidden = false;
  toastTimer = setTimeout(() => $("toast").hidden = true, 3600);
}
function storeProject() {
  clearTimeout(timer);
  return persist({ ...sources.snapshot(), settings:saved, duration }).catch(() => notify("This project is available for this session. Browser storage could not save it."));
}
function scheduleStore() { clearTimeout(timer); timer = setTimeout(storeProject, 250); }
function updateDuration() {
  const revision = ++durationRevision;
  clearTimeout(durationTimer);
  $("duration-info").textContent = duration ? "seconds" : "seconds · auto";
  $("reset-duration").hidden = !duration;
  if (duration) return;
  $("duration").placeholder = "Auto";
  durationTimer = setTimeout(async () => {
    try {
      const clips = await prepareClips(sources.activeEntries());
      if (revision !== durationRevision) return;
      const seconds = durationFor(clips, { speed:saved.speed, background:saved.background.mode });
      $("duration").placeholder = seconds ? String(Math.ceil(seconds * 10) / 10) : "Auto";
    } catch { /* The actionable error is shown when the user previews or renders. */ }
  }, 400);
}
const controls = key => '<span class="state-note" data-state="' + key + '" aria-live="polite"></span>' +
  '<button class="save" data-save="' + key + '">Save</button><button class="preview" data-preview="' + key + '">' + icon("play") + 'Preview</button>';
for (const config of sliders) {
  const row = document.createElement("div"); row.className = "mix-row";
  const { key, label, min, max, step, suffix, note } = config;
  row.innerHTML = '<div><h3><label for="' + key + '">' + label + '</label></h3>' + (note ? '<p>' + note + '</p>' : '') + '</div>' +
    '<div class="range-wrap"><input type="range" id="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '"><div class="limits"><span>' + min + suffix + '</span><span>' + max + suffix + '</span></div></div>' +
    '<output class="value-box" for="' + key + '" id="' + key + '-value"></output><div class="actions">' + controls(key) + '</div>';
  $("mix-settings").append(row);
  $(key).oninput = () => { draft[key] = Number($(key).value); feedback.delete(key); paintControls(); };
}
document.querySelectorAll("[data-controls]").forEach(el => el.innerHTML = controls(el.dataset.controls));
function paintControls() {
  const auto = draft.visual.mode === "custom" && draft.visual.custom;
  for (const { key, min, max, suffix } of sliders) {
    const input = $(key);
    input.value = draft[key]; input.style.setProperty("--fill", (draft[key] - min) / (max - min) * 100 + "%");
    input.disabled = key === "layers" && Boolean(auto);
    const output = $(key + "-value");
    output.textContent = input.disabled ? "Auto" : draft[key] + suffix;
    input.setAttribute("aria-valuetext", input.disabled ? "Auto · matched to video" : draft[key] + suffix);
    if (key === "layers") {
      input.closest(".mix-row").querySelector("p").textContent = "Repeat and mix your entries in overlapping layers." + (auto ? " Auto · matched to video. Audio keeps " + saved.layers + " layers." : "");
    }
  }
  document.querySelectorAll("[data-state]").forEach(el => {
    const key = el.dataset.state;
    el.textContent = draft[key] !== saved[key] ? "Unsaved" : feedback.get(key) || "";
  });
  document.querySelectorAll("input[name=background]").forEach(input => input.checked = draft.background.mode === input.value);
  $("youtube-panel").hidden = draft.background.mode !== "youtube";
  $("music-name").textContent = draft.background.file?.name || "";
}
function validateSection(key) {
  if (key === "background" && draft.background.mode === "youtube" && !draft.background.file) throw new Error("Choose a background audio file for your mix first.");
  if (key === "visual" && draft.visual.mode === "custom" && !draft.visual.custom) throw new Error("Upload a video first.");
  if (key === "visual" && draft.visual.mode === "pictures" && !draft.visual.pictures.length) throw new Error("Choose at least one picture first.");
}
document.querySelectorAll("[data-save]").forEach(button => button.onclick = async () => {
  const key = button.dataset.save;
  try {
    validateSection(key); saved[key] = draft[key]; feedback.set(key,"Saved"); paintControls();
    updateDuration(); await storeProject();
    setTimeout(() => { feedback.delete(key); paintControls(); }, 2000);
  } catch (error) { notify(error.message); }
});
document.querySelectorAll("[data-preview]").forEach(button => button.onclick = () => run(button.dataset.preview, button.dataset.preview === "visual" ? "mp4" : "wav", true));
document.querySelectorAll("[data-export]").forEach(button => button.onclick = () => run(null,button.dataset.export,false));

function stop() {
  active?.abort(); active = null;
  $("dock-content").querySelectorAll("audio, video").forEach(media => { media.pause(); media.removeAttribute("src"); media.load(); });
  $("dock-content").replaceChildren(); $("dock").hidden = true;
  if (playerURL) { URL.revokeObjectURL(playerURL); playerURL = null; }
}
async function run(section, format, preview, selected = sources.activeEntries()) {
  stop();
  // Unload the embedded player whenever another source begins playing.
  if ($("youtube-player").firstChild) $("youtube-player").replaceChildren();
  const request = new AbortController(); active = request;
  const settings = { ...saved, duration, previewLimit:preview ? 8 : null };
  if (section === "solo") Object.assign(settings,{ speed:1,volume:100,layers:1,background:{mode:"silent"},duration:null });
  else if (section) settings[section] = draft[section];
  $("dock-title").textContent = section === "solo" ? "Voice preview" : preview ? (format === "wav" ? "Mix preview" : "Video preview") : "Download " + format.toUpperCase();
  $("dock").hidden = false;
  const label = document.createElement("p"), bar = document.createElement("progress"); bar.max = 1;
  $("dock-content").append(label,bar);
  try {
    const blob = await renderMedia(selected, settings, format, request.signal, (message, fraction) => {
      label.textContent = message + (fraction > 0 ? " " + Math.round(fraction * 100) + "%" : ""); bar.value = fraction;
    });
    request.signal.throwIfAborted();
    const url = URL.createObjectURL(blob); playerURL = url;
    const player = document.createElement(["mp4","webm"].includes(format) ? "video" : "audio");
    player.src = url; player.controls = true; player.playsInline = true; player.preload = "metadata";
    player.onplay = () => $("youtube-player").replaceChildren();
    $("dock-content").replaceChildren(player);
    if (preview) await player.play().catch(() => {});
    else {
      const link = document.createElement("a"); link.href = url; link.download = "subliminal-mix." + format; link.className = "download-link";
      link.innerHTML = icon("download") + "Download " + format.toUpperCase(); $("dock-content").append(link); link.click();
    }
  } catch (error) {
    if (!request.signal.aborted) { $("dock-title").textContent = "Media unavailable"; $("dock-content").textContent = error.message; }
  }
}
$("dock-close").onclick = stop;
$("listen").onclick = () => run("solo","wav",true);
const sources = setupAffirmations(previous, {
  onChange:() => { updateDuration(); scheduleStore(); },
  onSwitch:stop,
  onListen:item => run("solo","wav",true,[item]),
  notify
});
$("duration").value = duration || "";
$("duration").oninput = () => {
  if ($("duration").value && (!$("duration").validity.valid || !Number.isFinite($("duration").valueAsNumber))) return;
  duration = $("duration").valueAsNumber || null; updateDuration(); scheduleStore();
};
$("duration").onchange = () => {
  if (!$("duration").validity.valid) { $("duration").value = duration || ""; notify("Choose a positive duration in tenths of a second."); }
};
$("reset-duration").onclick = () => { duration = null; $("duration").value = ""; updateDuration(); scheduleStore(); };

let youtubeAvailable = false;
const localSetup = ["localhost","127.0.0.1"].includes(location.hostname);
function showUnavailable() {
  $("youtube-status").textContent = unavailable;
  if (localSetup) {
    const link = document.createElement("a"); link.href = "/setup/youtube"; link.textContent = "Connect YouTube";
    $("youtube-status").append(" ",link);
  }
}
fetch("api/config").then(response => response.json()).then(value => {
  youtubeAvailable = Boolean(value.youtube);
  if (youtubeAvailable) $("youtube-status").textContent = ""; else showUnavailable();
}).catch(showUnavailable);
document.querySelectorAll("input[name=background]").forEach(input => input.onchange = () => {
  draft.background = { ...draft.background,mode:input.value }; feedback.delete("background");
  if (input.value !== "youtube") $("youtube-player").replaceChildren();
  else showYouTubePlayer($("youtube-player"),draft.background.video);
  paintControls();
});
$("music-upload").onclick = () => $("music").click();
$("music").onchange = async event => {
  const file = event.target.files[0]; event.target.value = ""; if (!file) return;
  try { await decodeFile(file); draft.background = { ...draft.background,mode:"youtube",file }; feedback.delete("background"); paintControls(); }
  catch (error) { notify(error.message); }
};
function chooseYouTubeVideo(video) {
  stop();
  draft.background = { ...draft.background, mode:"youtube", video };
  feedback.delete("background"); paintControls();
  showYouTubePlayer($("youtube-player"),video);
}
$("youtube-link-form").onsubmit = event => {
  event.preventDefault();
  const video = parseYouTubeLink($("youtube-link").value);
  if (!video) {
    $("youtube-link-status").textContent = "Paste a link to a YouTube video, Short, or livestream.";
    $("youtube-link").focus(); return;
  }
  $("youtube-link-status").textContent = "";
  chooseYouTubeVideo(video);
};
let searchRequest;
$("youtube-form").onsubmit = async event => {
  event.preventDefault(); searchRequest?.abort(); searchRequest = new AbortController();
  if (!youtubeAvailable) { showUnavailable(); return; }
  const query = $("youtube-query").value.trim(); if (!query) { $("youtube-query").focus(); return; }
  $("youtube-status").textContent = "Searching YouTube…"; $("youtube-results").replaceChildren();
  try {
    const response = await fetch("api/youtube?q=" + encodeURIComponent(query), {signal:searchRequest.signal});
    const result = await response.json(); if (!response.ok) throw new Error(result.error);
    $("youtube-status").textContent = result.items.length ? "Choose a result to listen." : "No matching videos.";
    result.items.forEach(item => {
      if (!/^[A-Za-z0-9_-]{11}$/.test(item.id)) return;
      const button = document.createElement("button");
      const title = new DOMParser().parseFromString(item.title,"text/html").documentElement.textContent;
      const thumbnail = new Image(); thumbnail.alt = ""; thumbnail.loading = "lazy";
      thumbnail.src = item.thumbnail || "https://i.ytimg.com/vi/" + item.id + "/default.jpg";
      const caption = document.createElement("span"); caption.textContent = title;
      button.append(thumbnail,caption);
      button.onclick = () => { $("youtube-link-status").textContent = ""; chooseYouTubeVideo({id:item.id,title}); };
      $("youtube-results").append(button);
    });
  } catch (error) { if (error.name !== "AbortError") $("youtube-status").textContent = error.message; }
};

setupVisuals(() => draft.visual, value => { draft.visual = value; feedback.delete("visual"); paintControls(); },notify);
for (let i = 0; i < 83; i++) {
  const x = i / 82;
  const peaks = [[.15,.08,.7],[.39,.12,1],[.56,.07,.73],[.81,.09,.81]];
  const envelope = peaks.reduce((sum,[center,width,height]) => sum + height * Math.exp(-Math.pow((x - center) / width,2)),0);
  const bar = document.createElement("b"); bar.style.height = (3 + 79 * envelope * (.32 + .68 * Math.abs(Math.sin(i * 1.23 + .5)))) + "%";
  bar.style.opacity = String(.4 + .55 * Math.sin(Math.PI * x)); $("waveform").append(bar);
}
fillIcons(); paintControls(); updateDuration();
if (draft.background.mode === "youtube") showYouTubePlayer($("youtube-player"),draft.background.video);
window.addEventListener("pagehide", () => { if (timer) storeProject(); });
