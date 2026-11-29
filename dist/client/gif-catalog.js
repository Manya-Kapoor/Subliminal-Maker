// Wikimedia Commons exposes its search and original files over CORS.
// Keep attribution with the selected File when saving the project.
const catalogURL = "https://commons.wikimedia.org/w/api.php";
const clientName = "SubliminalMaker/1.0 (https://github.com/Manya-Kapoor/Subliminal-Maker)";

function plainMetadata(value) {
  if (!value) return "";
  const template = document.createElement("template");
  template.innerHTML = value;
  return template.content.textContent.replace(/\s+/g, " ").trim();
}

function webLink(value) {
  if (!value) return "";
  try {
    const url = new URL(value, catalogURL);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch { return ""; }
}

function asScene(page) {
  const photo = page.imageinfo?.[0];
  const frames = Number(photo?.metadata?.find(field => field.name === "frameCount")?.value);
  if (photo?.mime !== "image/gif" || !(frames > 1) || !photo.url) return null;
  const metadata = photo.extmetadata || {};
  return {
    id: "commons-" + page.pageid,
    title: page.title.replace(/^File:/, "").replace(/\.gif$/i, "").replaceAll("_", " "),
    provider: "Wikimedia Commons",
    src: photo.url,
    thumb: photo.thumburl || photo.url,
    size: photo.size,
    frames,
    sourceUrl: webLink(photo.descriptionurl),
    artist: plainMetadata(metadata.Artist?.value),
    license: plainMetadata(metadata.LicenseShortName?.value),
    licenseUrl: webLink(metadata.LicenseUrl?.value)
  };
}

export async function searchGifs(query, { cursor = null, signal } = {}) {
  const term = query.trim();
  if (!term) return { items: [], nextCursor: null };
  const params = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", origin: "*",
    generator: "search", gsrsearch: term + ' filemime:"image/gif"', gsrnamespace: "6", gsrlimit: "20",
    prop: "imageinfo", iiprop: "url|mime|size|metadata|extmetadata", iiurlwidth: "240",
    iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl"
  });
  let nextCursor = cursor;
  // A Commons search can include single-frame GIFs. Look ahead through empty
  // pages and preserve the provider cursor so the picker can continue searching.
  for (let pageIndex = 0; pageIndex < 3; pageIndex++) {
    if (nextCursor) {
      params.set("gsroffset", String(nextCursor.gsroffset));
      params.set("continue", nextCursor.continue);
    }
    const response = await fetch(catalogURL + "?" + params, {
      headers: { "Api-User-Agent": clientName }, credentials: "omit", signal
    });
    if (response.status === 429) throw new Error("Wikimedia Commons is receiving many searches. Try again shortly.");
    if (!response.ok) throw new Error("Wikimedia Commons could not complete the GIF search. Try again.");
    const result = await response.json();
    if (result.error) throw new Error("Wikimedia Commons could not complete the GIF search. Try again.");
    const items = (result.query?.pages || [])
      .sort((a, b) => a.index - b.index)
      .map(asScene).filter(Boolean);
    nextCursor = result.continue || null;
    if (items.length || !nextCursor) return { items, nextCursor };
  }
  return { items: [], nextCursor };
}

export async function loadCatalogGif(item, { signal } = {}) {
  const url = new URL(item.src);
  if (url.origin !== "https://upload.wikimedia.org") throw new Error("Choose a GIF from the catalog.");
  const response = await fetch(url, { credentials: "omit", signal });
  if (!response.ok) throw new Error("This GIF could not be downloaded. Try another result.");
  const blob = await response.blob();
  const signature = await blob.slice(0, 6).text();
  if (!["GIF87a", "GIF89a"].includes(signature)) throw new Error("The selected file could not be read as a GIF.");
  return new File([blob], item.title + ".gif", { type: "image/gif" });
}
