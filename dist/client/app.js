import { icon, fillIcons } from "./icons.js";
import { setupAffirmations } from "./affirmations.js";
import { parseYouTubeLink, createYouTubePlayer } from "./youtube.js";
import { voices, getVoice } from "./voices.js";
import { restore, persist } from "./storage.js";
import { decodeFile, prepareClips, renderMedia, musicCredit } from "./media.js";
import { durationFor } from "./mix.js";
import { scenes, setupVisuals } from "./visuals.js";

const $ = id => document.getElementById(id);
const sliders = [
  { key:"speed", label:"Speed of affirmations", min:.5, max:5, step:.1, suffix:"×" },
  { key:"layers", label:"Number of affirmations", min:1, max:100, step:1, suffix:"", note:"Repeat and mix your entries in overlapping layers." },
  { key:"volume", label:"Volume of layered affirmations", min:1, max:100, step:1, suffix:"%" }
];
const defaults = { speed:1.5, layers:12, volume:25, background:{mode:"silent",file:null}, visual:{mode:"gif",gif:scenes[0],pictures:[],custom:null} };
const [previous, catalog] = await Promise.all([restore().catch(() => null),
  fetch("licensed-soundtracks.json").then(r => { if (!r.ok) throw new Error(); return r.json(); }).catch(() => ({}))]);
const artistTrack = id => Object.hasOwn(catalog,id) ? catalog[id] : null;
const saved = { ...defaults, ...previous?.settings };
// Persist the small selection synchronously. A refresh can interrupt IndexedDB
// while it is still committing the larger recordings and artwork.
const backgroundKey = "subliminal-maker.background.v1";
try {
  const choice = JSON.parse(localStorage.getItem(backgroundKey));
  if (choice && ["youtube","silent","same"].includes(choice.mode)) {
    const old = saved.background;
    const sameTrack = !old.video || old.video.id === choice.video?.id;
    saved.background = {mode:choice.mode,video:choice.video,file:choice.attached && sameTrack ? old.file : null};
  }
} catch { /* IndexedDB still restores the project if local storage is disabled. */ }
function rememberBackground() {
  const {mode,video,file} = saved.background;
  try { localStorage.setItem(backgroundKey,JSON.stringify({mode,video,attached:Boolean(file)})); }
  catch { /* The ordinary project save still runs. */ }
}
saved.voice = getVoice(saved.voice).id;
const draft = { ...saved };
let duration = previous?.duration || null;
let timer, durationTimer, durationRevision = 0;
let active, playerURL, toastTimer;
let monitorAudio, monitorURL, startVoiceOnPlay = false;
const feedback = new Map();
const unavailable = "YouTube search needs a server API key. You can still paste a video link or browse the licensed recordings.";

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
      const clips = await prepareClips(sources.activeEntries(),saved.voice,{cachedOnly:true});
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
  const video = draft.background.video;
  $("licensed-choice").value = !draft.background.file && artistTrack(video?.id) ? video.id : "";
  if (draft.background.mode === "youtube" && video) {
    const track = artistTrack(video.id), availability = $("mix-availability");
    $("copy-credit").hidden = !track || Boolean(draft.background.file);
    if (draft.background.file) availability.textContent = "Your audio file supplies the music for previews and downloads.";
    else if (track) {
      const source = document.createElement("a"); source.href = track.source; source.target = "_blank"; source.rel = "noopener";
      source.textContent = track.title + " by " + track.artist;
      const license = document.createElement("a"); license.href = track.licenseUrl; license.target = "_blank"; license.rel = "noopener"; license.textContent = track.license;
      availability.replaceChildren("Mix & download · ",source," · ",license,". Credit is included in your export. If you post it on YouTube, include this music credit in the description.");
    } else availability.textContent = "Listen alongside your affirmations here. This recording has no linked, licensed download.";
  }
}
function validateSection(key) {
  if (key === "background" && draft.background.mode === "youtube" && !draft.background.file && !draft.background.video) throw new Error("Choose a YouTube video or attach a soundtrack first.");
  if (key === "visual" && draft.visual.mode === "custom" && !draft.visual.custom) throw new Error("Upload a video first.");
  if (key === "visual" && draft.visual.mode === "pictures" && !draft.visual.pictures.length) throw new Error("Choose at least one picture first.");
}
document.querySelectorAll("[data-save]").forEach(button => button.onclick = async () => {
  const key = button.dataset.save;
  try {
    validateSection(key); saved[key] = draft[key];
    if (key === "background") rememberBackground();
    feedback.set(key,"Saved"); paintControls();
    updateDuration(); await storeProject();
    setTimeout(() => { feedback.delete(key); paintControls(); }, 2000);
  } catch (error) { notify(error.message); }
});
document.querySelectorAll("[data-preview]").forEach(button => button.onclick = () => run(button.dataset.preview, button.dataset.preview === "visual" ? "mp4" : "wav", true));
document.querySelectorAll("[data-export]").forEach(button => button.onclick = () => run(null,button.dataset.export,false));

function stop() {
  active?.abort(); active = null;
  const wasMonitoring = !$("voice-monitor").hidden;
  startVoiceOnPlay = false;
  if (monitorAudio) { monitorAudio.pause(); monitorAudio.removeAttribute("src"); monitorAudio.load(); monitorAudio = null; }
  if (monitorURL) { URL.revokeObjectURL(monitorURL); monitorURL = null; }
  $("voice-monitor-audio").replaceChildren(); $("voice-monitor").hidden = true;
  if (wasMonitoring) youtube.pause();
  $("dock-content").querySelectorAll("audio, video").forEach(media => { media.pause(); media.removeAttribute("src"); media.load(); });
  $("dock-content").replaceChildren(); $("dock").hidden = true;
  if (playerURL) { URL.revokeObjectURL(playerURL); playerURL = null; }
}
async function listenAlongside(selected, settings) {
  const request = new AbortController(); active = request;
  $("voice-monitor").hidden = false;
  $("voice-monitor-status").textContent = "Preparing your affirmations…";
  $("youtube-player").scrollIntoView({block:"center"});
  try {
    const blob = await renderMedia(selected,{...settings,background:{mode:"silent"}},"wav",request.signal,
      message => { if (!request.signal.aborted) $("voice-monitor-status").textContent = message; });
    request.signal.throwIfAborted();
    monitorURL = URL.createObjectURL(blob); monitorAudio = document.createElement("audio");
    monitorAudio.src = monitorURL; monitorAudio.controls = true; monitorAudio.setAttribute("aria-label","Your affirmations");
    monitorAudio.onended = () => { youtube.pause(); $("voice-monitor-status").textContent = "Preview finished."; };
    $("voice-monitor-audio").replaceChildren(monitorAudio);
    $("voice-monitor-status").textContent = "Listen with both players. Use their volume controls to balance the music and voice.";
    startVoiceOnPlay = true;
    if (document.visibilityState === "visible") youtube.preview();
  } catch (error) { if (!request.signal.aborted) $("voice-monitor-status").textContent = error.message; }
}
$("stop-monitor").onclick = stop;
document.addEventListener("visibilitychange",() => { if (document.hidden && !$("voice-monitor").hidden) stop(); });
async function run(section, format, preview, selected = sources.activeEntries()) {
  stop();
  const settings = { ...saved, duration, previewLimit:preview ? 8 : null };
  if (section === "solo") Object.assign(settings,{ speed:1,volume:100,layers:1,background:{mode:"silent"},duration:null });
  else if (section) settings[section] = draft[section];
  settings.artistTrack = settings.background.mode === "youtube" && !settings.background.file && artistTrack(settings.background.video?.id);
  const onlineOnly = settings.background.mode === "youtube" && !settings.background.file && !settings.artistTrack;
  if (section === "background" && onlineOnly) {
    if (draft.background.video) await listenAlongside(selected,settings); else notify("Choose a search result or paste a YouTube link first.");
    return;
  }
  if (onlineOnly && !preview) {
    $("dock-title").textContent = "This recording is available for listening";
    $("dock-content").textContent = "The studio has no licensed download for this video. Choose a result marked “Mix & download” to export with music, or use an audio file you have permission to mix.";
    $("dock").hidden = false; return;
  }
  if (onlineOnly) settings.background = { mode:"silent" };
  youtube.pause();
  const request = new AbortController(); active = request;
  $("dock-title").textContent = section === "solo" ? "Voice preview" : preview ? (onlineOnly ? "Affirmations preview" : format === "wav" ? "Mix preview" : "Video preview") : "Download " + format.toUpperCase();
  $("dock").hidden = false;
  const label = document.createElement("p"), bar = document.createElement("progress"); bar.max = 1;
  $("dock-content").append(label,bar);
  try {
    const blob = await renderMedia(selected, settings, format, request.signal, (message, fraction) => {
      label.textContent = message + (fraction > 0 ? " " + Math.round(fraction * 100) + "%" : ""); bar.value = fraction;
    });
    request.signal.throwIfAborted();
    updateDuration();
    const url = URL.createObjectURL(blob); playerURL = url;
    const player = document.createElement(["mp4","webm"].includes(format) ? "video" : "audio");
    player.src = url; player.controls = true; player.playsInline = true; player.preload = "metadata";
    player.onplay = () => youtube.pause();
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
  onChange:() => { paintVoice(); updateDuration(); scheduleStore(); },
  onSwitch:stop,
  onListen:item => run("solo","wav",true,[item]),
  notify
});
function paintVoice() {
  const recorded = document.querySelector('input[name=source]:checked')?.value === "voice";
  $("voice-note").hidden = !recorded;
  $("voice-loading-note").hidden = recorded;
  $("sample-voice").disabled = recorded;
  document.querySelectorAll('input[name=voice]').forEach(input => { input.disabled = recorded; input.checked = input.value === saved.voice; });
}
for (const gender of ["Female","Male"]) {
  const group = document.createElement("div"); group.className = "voice-group";
  const heading = document.createElement("h3"); heading.textContent = gender + " voices"; group.append(heading);
  const options = document.createElement("div"); options.className = "voice-options"; group.append(options);
  for (const voice of voices.filter(voice => voice.gender === gender)) {
    const label = document.createElement("label"), radio = document.createElement("input");
    radio.type = "radio"; radio.name = "voice"; radio.value = voice.id;
    const name = document.createElement("strong"), tone = document.createElement("small");
    name.textContent = voice.name; tone.textContent = voice.tone; label.append(radio,name,tone); options.append(label);
    radio.onchange = () => { stop(); saved.voice = draft.voice = voice.id; updateDuration(); storeProject(); };
  }
  $("voice-choices").append(group);
}
paintVoice();
$("sample-voice").onclick = () => {
  stop(); youtube.pause();
  const voice = getVoice(saved.voice);
  const sample = document.createElement("audio");
  sample.controls = true; sample.src = "assets/voice-samples/" + voice.name + ".wav";
  $("dock-title").textContent = voice.name + " · Voice sample";
  $("dock-content").replaceChildren(sample); $("dock").hidden = false;
  sample.play().catch(() => {});
};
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
function updateVideoTitle(id,title) {
  if (!title || draft.background.video?.id !== id) return;
  draft.background = { ...draft.background, video:{...draft.background.video,title} };
  $("selected-title").textContent = "Selected · " + title;
  if (saved.background.mode === "youtube" && saved.background.video?.id === id) {
    saved.background = { ...saved.background, video:{...saved.background.video,title} };
    if (draft.background.file === saved.background.file && draft.background.mode === "youtube") draft.background = saved.background;
    rememberBackground(); scheduleStore();
  }
}
const youtube = createYouTubePlayer($("youtube-player"),message => $("video-status").textContent = message,
  updateVideoTitle,() => {
    $("dock-content").querySelectorAll("audio,video").forEach(media => media.pause());
    if (monitorAudio && startVoiceOnPlay) {
      startVoiceOnPlay = false;
      monitorAudio.play().catch(() => { $("voice-monitor-status").textContent = "Press play on your affirmations to hear both together."; });
    }
  },() => { if (monitorAudio && !monitorAudio.paused) { monitorAudio.pause(); startVoiceOnPlay = !monitorAudio.ended; } });
function paintVideo() {
  const video = draft.background.mode === "youtube" && draft.background.video;
  $("selected-video").hidden = !video;
  document.querySelectorAll("#youtube-results button").forEach(button => button.setAttribute("aria-pressed",String(button.dataset.video === video?.id)));
  if (!video) { youtube.clear(); return; }
  $("selected-title").textContent = "Selected · " + (video.title || "YouTube video " + video.id);
  const watch = new URL("https://www.youtube.com/watch"); watch.searchParams.set("v",video.id);
  if (video.start) watch.searchParams.set("t",video.start + "s");
  $("youtube-watch").href = watch.href;
  youtube.show(video);
  if (!video.title) {
    fetch("api/video-title/" + encodeURIComponent(video.id)).then(async response => {
      if (response.ok) updateVideoTitle(video.id,(await response.json()).title);
    }).catch(() => {});
  }
}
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
  stop();
  draft.background = { ...draft.background,mode:input.value }; feedback.delete("background");
  paintVideo(); paintControls();
});
$("music-upload").onclick = () => $("music").click();
$("music").onchange = async event => {
  const file = event.target.files[0]; event.target.value = ""; if (!file) return;
  try { await decodeFile(file); draft.background = { ...draft.background,mode:"youtube",file }; feedback.delete("background"); paintControls(); }
  catch (error) { notify(error.message); }
};
function chooseYouTubeVideo(video) {
  stop();
  const differentVideo = draft.background.video?.id !== video.id;
  video = {...video,title:video.title || (!differentVideo && draft.background.video?.title) || artistTrack(video.id)?.title || ""};
  saved.background = draft.background = {mode:"youtube",video,file:differentVideo ? null : draft.background.file};
  rememberBackground(); feedback.set("background","Saved"); paintControls(); paintVideo(); updateDuration(); storeProject();
  $("selected-title").scrollIntoView({block:"nearest"});
}
for (const [id,track] of Object.entries(catalog).sort((a,b) => a[1].title.localeCompare(b[1].title))) {
  $("licensed-choice").add(new Option(track.title + " · " + track.artist,id));
}
$("soundtrack-library").hidden = !$("licensed-choice").options[1];
$("licensed-choice").onchange = event => {
  const id = event.target.value, track = artistTrack(id);
  if (track) chooseYouTubeVideo({id,title:track.title + " · " + track.artist});
};
$("copy-credit").onclick = async () => {
  const track = artistTrack(draft.background.video?.id);
  if (!track) return;
  const credit = musicCredit(track);
  try { await navigator.clipboard.writeText(credit); notify("Music credit copied."); }
  catch { $("mix-availability").textContent = credit; }
};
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
$("youtube-link").addEventListener("paste",event => {
  const text = event.clipboardData?.getData("text")?.trim();
  const video = text && parseYouTubeLink(text);
  if (!video) return;
  event.preventDefault(); $("youtube-link").value = text; $("youtube-link-status").textContent = "";
  chooseYouTubeVideo(video);
});
let searchRequest;
$("youtube-form").onsubmit = async event => {
  event.preventDefault(); searchRequest?.abort(); searchRequest = new AbortController();
  if (!youtubeAvailable) { showUnavailable(); return; }
  const query = $("youtube-query").value.trim(); if (!query) { $("youtube-query").focus(); return; }
  $("youtube-status").textContent = "Searching YouTube…"; $("youtube-results").replaceChildren();
  try {
    const response = await fetch("api/youtube?q=" + encodeURIComponent(query), {signal:searchRequest.signal});
    const result = await response.json(); if (!response.ok) throw new Error(result.error);
    $("youtube-status").textContent = result.items.length ? "Choose a video to save and listen." : "No matching videos.";
    result.items.forEach(item => {
      if (!/^[A-Za-z0-9_-]{11}$/.test(item.id)) return;
      const button = document.createElement("button");
      button.type = "button"; button.dataset.video = item.id;
      button.setAttribute("aria-pressed",String(draft.background.video?.id === item.id));
      const title = new DOMParser().parseFromString(item.title,"text/html").documentElement.textContent;
      const thumbnail = new Image(); thumbnail.alt = ""; thumbnail.loading = "lazy";
      thumbnail.src = item.thumbnail || "https://i.ytimg.com/vi/" + item.id + "/default.jpg";
      const caption = document.createElement("span"); caption.textContent = title;
      if (artistTrack(item.id)) { const badge = document.createElement("small"); badge.className = "mixable-label"; badge.textContent = "Mix & download"; caption.append(badge); }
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
paintVideo();
window.addEventListener("pagehide", () => { if (timer) storeProject(); });
