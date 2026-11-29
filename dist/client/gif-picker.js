import { loadCatalogGif, searchGifs } from "./gif-catalog.js";

const $ = id => document.getElementById(id);
export function setupGifPicker(scenes, getVisual, choose) {
  let uploaded = getVisual().gif.file && !getVisual().gif.provider ? getVisual().gif : null;
  let items = [], cursor = null, query = "", timer, lookup, downloading, failed = false;
  let fileURL, fileSource;
  function status(message) {
    $("gif-status").textContent = message; $("gif-status").hidden = !message;
  }
  function cancelSelection() { downloading?.abort(); downloading = null; }
  async function pick(scene) {
    cancelSelection();
    if (!scene.provider || scene.file) { choose(scene); return; }
    const request = new AbortController(); downloading = request;
    status("Loading " + scene.title + "…");
    try {
      const file = await loadCatalogGif(scene,{signal:request.signal});
      if (request.signal.aborted) return;
      downloading = null; choose({ ...scene, file }); status("GIF selected.");
    } catch (error) {
      if (!request.signal.aborted) status(error.message || "This GIF could not load. Try another result.");
    }
  }
  function credit(scene) {
    const box = $("gif-credit"); box.replaceChildren();
    box.hidden = !scene.provider || getVisual().mode !== "gif";
    if (box.hidden) return;
    function link(text, url) {
      if (!url) { box.append(text); return; }
      const anchor = document.createElement("a"); anchor.href = url; anchor.textContent = text;
      anchor.target = "_blank"; anchor.rel = "noreferrer"; box.append(anchor);
    }
    link(scene.title,scene.sourceUrl);
    if (scene.artist) box.append(" · " + scene.artist);
    box.append(" · "); link(scene.license || scene.provider,scene.licenseUrl || scene.sourceUrl);
  }
  function paint() {
    const visual = getVisual(), selected = visual.gif;
    const library = $("gif-library"); library.replaceChildren();
    const matching = [...scenes,...(uploaded ? [uploaded] : [])].filter(scene =>
      (scene.title + " " + (scene.tags || "")).toLowerCase().includes(query.toLowerCase()));
    const candidates = [...matching,...items];
    if (!query && selected.provider) candidates.unshift(selected);
    const unique = new Map(candidates.map(scene => [scene.id,scene]));
    if (uploaded?.file !== fileSource) {
      if (fileURL) URL.revokeObjectURL(fileURL);
      fileSource = uploaded?.file; fileURL = fileSource ? URL.createObjectURL(fileSource) : null;
    }
    for (const scene of unique.values()) {
      const button = document.createElement("button"); button.type = "button"; button.title = scene.title;
      button.setAttribute("aria-label",scene.title);
      button.setAttribute("aria-pressed",String(visual.mode === "gif" && selected.id === scene.id));
      const img = new Image(); img.alt = ""; img.loading = "lazy"; img.decoding = "async";
      img.src = scene.thumb || (scene.id === uploaded?.id ? fileURL : scene.src);
      button.append(img); button.onclick = () => pick(scene.id === selected.id ? selected : scene);
      library.append(button);
    }
    const more = $("gif-more"); more.hidden = Boolean(query && !cursor && !failed);
    more.disabled = Boolean(lookup);
    more.textContent = failed ? "Retry search" : query ? "More GIFs" : "Browse more GIFs";
    credit(selected);
  }
  async function search(append = false) {
    lookup?.abort();
    if (!query) return;
    const request = new AbortController(); lookup = request; failed = false;
    status("Searching Wikimedia Commons…"); paint();
    try {
      const page = await searchGifs(query,{cursor:append ? cursor : null,signal:request.signal});
      if (request.signal.aborted) return;
      const results = append ? [...items,...page.items] : page.items;
      items = [...new Map(results.map(item => [item.id,item])).values()]; cursor = page.nextCursor;
      status(items.length ? items.length + " GIFs from Wikimedia Commons." : "No online GIFs matched this search.");
    } catch (error) {
      if (request.signal.aborted) return;
      failed = true; status(error.message === "Failed to fetch" ? "Could not reach Wikimedia Commons. Try again or upload a GIF." : error.message);
    } finally {
      if (lookup === request) { lookup = null; paint(); }
    }
  }
  function setQuery(value) {
    clearTimeout(timer); lookup?.abort(); lookup = null; cancelSelection();
    query = value.trim(); items = []; cursor = null; failed = false; status(""); paint();
    if (query) timer = setTimeout(() => search(),400);
  }
  $("gif-search").oninput = e => setQuery(e.target.value);
  $("gif-search").onkeydown = e => {
    if (e.key === "Enter" && query) { e.preventDefault(); clearTimeout(timer); search(); }
  };
  $("gif-more").onclick = () => {
    if (!query) { $("gif-search").value = "nature"; query = "nature"; }
    clearTimeout(timer); search(Boolean(cursor));
  };
  return {
    paint, cancelSelection,
    addUpload(scene) { uploaded = scene; $("gif-search").value = ""; setQuery(""); choose(scene); }
  };
}
