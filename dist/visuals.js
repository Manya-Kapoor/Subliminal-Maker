import { icon } from "./icons.js";

export const scenes = [
  { id:"rain", title:"Rain on glass", tags:"rain city evening window" },
  { id:"clouds", title:"Pink clouds", tags:"sky pastel sunset dreamy clouds" },
  { id:"ocean", title:"Ocean tide", tags:"beach waves sea water ocean" }
].map(scene => ({ ...scene, src:"assets/loops/" + scene.id + ".gif", thumb:"assets/loops/" + scene.id + "-thumb.gif" }));
const $ = id => document.getElementById(id);

export function setupVisuals(getVisual, update, notify) {
  let urls = [];
  let uploadedGif = getVisual().gif.file ? getVisual().gif : null;
  const objectURL = file => { const url = URL.createObjectURL(file); urls.push(url); return url; };
  function select(partial) { update({ ...getVisual(), ...partial }); paint(); }
  function paint() {
    const visual = getVisual();
    urls.forEach(url => URL.revokeObjectURL(url)); urls = [];
    document.querySelectorAll("[data-select]").forEach(button => button.setAttribute("aria-pressed", button.dataset.select === visual.mode));
    const query = $("gif-search").value.trim().toLowerCase();
    const library = $("gif-library"); library.replaceChildren();
    for (const scene of [...scenes, ...(uploadedGif ? [uploadedGif] : [])]) {
      if (!(scene.title + " " + (scene.tags || "")).toLowerCase().includes(query)) continue;
      const button = document.createElement("button"); button.type = "button"; button.title = scene.title;
      button.setAttribute("aria-label", scene.title);
      button.setAttribute("aria-pressed", visual.mode === "gif" && scene.id === visual.gif.id);
      const img = new Image(); img.alt = ""; img.src = scene.file ? objectURL(scene.file) : scene.thumb;
      button.append(img); button.onclick = () => select({ mode:"gif", gif:scene });
      library.append(button);
    }
    if (!library.children.length) { const note = document.createElement("small"); note.textContent = "No matching GIFs."; library.append(note); }
    const well = $("picture-well"); well.replaceChildren();
    if (!visual.pictures.length) well.innerHTML = icon("stack");
    visual.pictures.forEach((file, i) => {
      const item = document.createElement("div"); item.className = "picture-item";
      const img = new Image(); img.src = objectURL(file); img.alt = "Slide " + (i + 1) + ", " + file.name; item.append(img);
      for (const [label, glyph, move] of [["Move earlier","‹",-1],["Move later","›",1],["Remove","×",0]]) {
        const button = document.createElement("button"); button.textContent = glyph;
        button.setAttribute("aria-label", label + " " + file.name);
        button.title = label; button.disabled = move < 0 && i === 0 || move > 0 && i === visual.pictures.length - 1;
        button.onclick = () => {
          const pictures = [...getVisual().pictures];
          if (move) [pictures[i], pictures[i + move]] = [pictures[i + move], pictures[i]];
          else pictures.splice(i, 1);
          select({ mode:"pictures", pictures });
        };
        item.append(button);
      }
      well.append(item);
    });
    const videoWell = $("video-well"); videoWell.replaceChildren();
    if (!visual.custom) videoWell.innerHTML = icon("film");
    else {
      const video = document.createElement("video"); video.src = objectURL(visual.custom.file);
      video.muted = true; video.playsInline = true; video.preload = "metadata";
      const name = document.createElement("small");
      name.textContent = visual.custom.file.name + " · " + visual.custom.duration.toFixed(2) + " s";
      videoWell.append(video, name);
    }
  }
  document.querySelectorAll("[data-select]").forEach(button => button.onclick = () => select({ mode:button.dataset.select }));
  $("gif-search").oninput = paint;
  for (const [button, input] of [["gif-upload","gif-file"],["pictures-upload","pictures"],["video-upload","video-file"]]) $(button).onclick = () => $(input).click();
  $("gif-file").onchange = async event => {
    const file = event.target.files[0]; event.target.value = "";
    if (!file) return;
    try {
      const header = await file.slice(0, 6).text();
      if (!["GIF87a","GIF89a"].includes(header)) throw new Error("Choose a GIF image.");
      const test = new Image(); const url = URL.createObjectURL(file);
      try { test.src = url; await test.decode(); } finally { URL.revokeObjectURL(url); }
      uploadedGif = { id:crypto.randomUUID(), title:file.name, file };
      $("gif-search").value = ""; select({ mode:"gif", gif:uploadedGif });
    } catch { notify("Could not read that GIF. Choose another image."); }
  };
  $("pictures").onchange = async event => {
    const files = [...event.target.files]; event.target.value = "";
    const room = 10 - getVisual().pictures.length;
    if (files.length > room) notify("A slideshow fits 10 pictures. Only the available spaces were filled.");
    const valid = [];
    for (const file of files.slice(0, room)) {
      const url = URL.createObjectURL(file);
      try { const img = new Image(); img.src = url; await img.decode(); valid.push(file); }
      catch { notify("Could not read " + file.name + " as a picture."); }
      finally { URL.revokeObjectURL(url); }
    }
    if (valid.length) select({ mode:"pictures", pictures:[...getVisual().pictures, ...valid].slice(0,10) });
  };
  let videoRequest = 0;
  $("video-file").onchange = async event => {
    const file = event.target.files[0]; event.target.value = ""; if (!file) return;
    const request = ++videoRequest, url = URL.createObjectURL(file);
    const video = document.createElement("video"); video.preload = "metadata"; video.muted = true;
    try {
      const duration = await new Promise((resolve,reject) => {
        const timer = setTimeout(() => reject(new Error("Video duration could not be read.")), 15000);
        function done(fn, value) { clearTimeout(timer); fn(value); }
        video.onerror = () => done(reject,new Error("Choose a video your browser can play."));
        function readDuration() {
          if (!video.videoWidth) return;
          if (Number.isFinite(video.duration) && video.duration > 0) done(resolve,video.duration);
          else if (video.duration === Infinity && video.currentTime < 1e8) video.currentTime = 1e9;
        }
        video.onloadedmetadata = readDuration; video.ondurationchange = readDuration; video.onseeked = readDuration;
        video.src = url;
      });
      if (request === videoRequest) select({ mode:"custom", custom:{ file, duration } });
    } catch (error) { notify(error.message); }
    finally { video.onloadedmetadata = video.onseeked = video.ondurationchange = video.onerror = null; video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); }
  };
  paint();
}
