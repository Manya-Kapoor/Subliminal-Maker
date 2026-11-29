import { icon, fillIcons } from "./icons.js";
import { generateLines } from "./generate.js";
import { restore, persist } from "./storage.js";
import { decodeFile, prepareClips, renderMedia } from "./media.js";
import { durationFor } from "./mix.js";
import { scenes, setupVisuals } from "./visuals.js";

const $ = id => document.getElementById(id);
const newEntry = text => ({ id:crypto.randomUUID(), text });
const sliders = [
  { key:"speed", label:"Speed of affirmations", min:.5, max:5, step:.1, suffix:"×" },
  { key:"layers", label:"Number of affirmations", min:1, max:100, step:1, suffix:"", note:"Repeat and mix your entries in overlapping layers." },
  { key:"volume", label:"Volume of layered affirmations", min:1, max:100, step:1, suffix:"%" }
];
const defaults = { speed:1.5, layers:12, volume:25, background:{mode:"silent",file:null}, visual:{mode:"gif",gif:scenes[0],pictures:[],custom:null} };
const previous = await restore().catch(() => null);
const saved = { ...defaults, ...previous?.settings };
const draft = { ...saved };
let entries = previous?.entries || [newEntry("I speak with confidence.")];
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
  return persist({ entries, settings:saved, duration }).catch(() => notify("This project is available for this session. Browser storage could not save it."));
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
      const clips = await prepareClips(entries);
      if (revision !== durationRevision) return;
      const seconds = durationFor(clips, { speed:saved.speed, background:saved.background.mode });
      $("duration").placeholder = seconds ? String(Math.ceil(seconds * 10) / 10) : "Auto";
    } catch { /* The actionable error is shown when the user previews or renders. */ }
  }, 400);
}
function refreshSources() {
  const count = entries.filter(e => e.file || e.text.trim()).length;
  $("entry-count").textContent = count + (count === 1 ? " entry" : " entries");
  updateDuration();
}
function changeEntries() { refreshSources(); scheduleStore(); }
function removeEntry(id) { entries = entries.filter(e => e.id !== id); paintEntries(); changeEntries(); }
function paintEntries(focusId) {
  $("entries").replaceChildren(); $("recordings").replaceChildren();
  let number = 0;
  for (const entry of entries) {
    const row = document.createElement("div");
    const remove = document.createElement("button");
    remove.className = "icon-button remove"; remove.innerHTML = icon("close");
    remove.onclick = () => removeEntry(entry.id);
    if (entry.file) {
      row.className = "recording";
      const play = document.createElement("button"); play.className = "icon-button"; play.innerHTML = icon("play");
      play.setAttribute("aria-label","Listen to " + entry.file.name); play.onclick = () => run("solo","wav",true,[entry]);
      const name = document.createElement("span"); name.className = "file-name"; name.textContent = entry.file.name;
      remove.setAttribute("aria-label","Remove " + entry.file.name);
      row.append(play,name,remove); $("recordings").append(row);
    } else {
      row.className = "entry"; number++;
      const field = document.createElement("textarea"); field.rows = 2; field.value = entry.text;
      field.placeholder = "Write an affirmation…"; field.setAttribute("aria-label","Affirmation " + number);
      field.oninput = () => { entry.text = field.value; changeEntries(); };
      remove.setAttribute("aria-label","Remove affirmation " + number);
      row.append(field,remove); $("entries").append(row);
      if (entry.id === focusId) field.focus();
    }
  }
  refreshSources();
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
async function run(section, format, preview, selected = entries) {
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
$("add-entry").onclick = () => { const entry = newEntry(""); entries.push(entry); paintEntries(entry.id); changeEntries(); };
$("generate").onclick = () => {
  const request = $("prompt").value.trim();
  if (!request) { $("prompt").focus(); notify("Describe an intention to generate affirmations."); return; }
  const lines = generateLines(request).map(newEntry);
  entries.push(...lines); paintEntries(); changeEntries(); notify("Added " + lines.length + " editable affirmation" + (lines.length === 1 ? "." : "s."));
};

async function addRecordings(files) {
  for (const file of files) {
    try { await decodeFile(file); entries.push({ id:crypto.randomUUID(),file }); paintEntries(); changeEntries(); }
    catch (error) { notify(error.message); }
  }
}
$("voice-upload").onclick = () => $("voices").click();
$("voices").onchange = event => { const files = [...event.target.files]; event.target.value = ""; addRecordings(files); };
const drop = $("voice-upload");
drop.ondragover = event => { event.preventDefault(); drop.classList.add("drag"); };
drop.ondragleave = () => drop.classList.remove("drag");
drop.ondrop = event => { event.preventDefault(); drop.classList.remove("drag"); addRecordings([...event.dataTransfer.files]); };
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
  paintControls();
});
$("music-upload").onclick = () => $("music").click();
$("music").onchange = async event => {
  const file = event.target.files[0]; event.target.value = ""; if (!file) return;
  try { await decodeFile(file); draft.background = { mode:"youtube",file }; feedback.delete("background"); paintControls(); }
  catch (error) { notify(error.message); }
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
      button.textContent = title;
      button.onclick = () => {
        stop(); const player = document.createElement("iframe"); player.title = title; player.allow = "autoplay; encrypted-media; picture-in-picture"; player.allowFullscreen = true;
        player.src = "https://www.youtube.com/embed/" + item.id; $("youtube-player").replaceChildren(player);
      };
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
fillIcons(); paintEntries(); paintControls();
window.addEventListener("pagehide", () => { if (timer) storeProject(); });
