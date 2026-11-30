import { RATE, durationFor } from "./mix.js";

let speechWorker;
let speechId = 0;
const requests = new Map();
const textCache = new Map();
const fileCache = new WeakMap();
const decoder = new OfflineAudioContext(1, 1, RATE);

async function decode(bytes) {
  const audio = await decoder.decodeAudioData(bytes);
  if (!audio.length) throw new Error("This recording contains no audio.");
  if (audio.numberOfChannels === 1) return audio.getChannelData(0);
  const mono = new Float32Array(audio.length);
  for (let i = 0; i < audio.numberOfChannels; i++) {
    const channel = audio.getChannelData(i);
    for (let j = 0; j < mono.length; j++) mono[j] += channel[j] / audio.numberOfChannels;
  }
  return mono;
}

function speak(text, voice) {
  if (!speechWorker) {
    speechWorker = new Worker("speech-worker.js");
    speechWorker.onmessage = ({ data }) => {
      const pending = requests.get(data.id);
      if (!pending) return;
      requests.delete(data.id);
      if (data.error) pending.reject(new Error(data.error));
      else pending.resolve(data.wav);
    };
    speechWorker.onerror = () => {
      for (const pending of requests.values()) pending.reject(new Error("The English voice could not start. Reload the page and try again."));
      requests.clear(); speechWorker.terminate(); speechWorker = null;
    };
  }
  return new Promise((resolve, reject) => {
    const id = ++speechId;
    requests.set(id, { resolve, reject });
    speechWorker.postMessage({ id, text, voice });
  }).then(decode);
}

export function decodeFile(file) {
  if (!fileCache.has(file)) {
    fileCache.set(file, file.arrayBuffer().then(decode).catch(() => {
      fileCache.delete(file);
      throw new Error("Could not read " + file.name + ". Try a WAV, MP3, or M4A recording.");
    }));
  }
  return fileCache.get(file);
}

export async function prepareClips(entries, voice = "james") {
  return Promise.all(entries.filter(entry => entry.file || entry.text?.trim()).map(entry => {
    if (entry.file) return decodeFile(entry.file);
    const text = entry.text.trim();
    const key = JSON.stringify([voice,text]);
    if (!textCache.has(key)) {
      if (textCache.size >= 64) textCache.delete(textCache.keys().next().value);
      textCache.set(key, speak(text,voice).catch(error => { textCache.delete(key); throw error; }));
    }
    return textCache.get(key);
  }));
}

function runWorker(path, type, data, signal, progress, transfer = []) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(path, { type });
    const finish = (fn, value) => { worker.terminate(); signal.removeEventListener("abort", abort); fn(value); };
    const abort = () => finish(reject, new DOMException("Stopped", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data: reply }) => {
      if (reply.error) finish(reject, new Error(reply.error));
      else if (reply.bytes) finish(resolve, reply.bytes);
      else progress(reply);
    };
    worker.onerror = event => finish(reject, new Error(event.message || "The media worker stopped. Try a shorter duration."));
    worker.postMessage(data, transfer);
  });
}

async function makeStill(file) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 768; canvas.height = 432;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#211b21"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const fit = Math.min(canvas.width / image.width, canvas.height / image.height);
    const w = image.width * fit, h = image.height * fit;
    ctx.drawImage(image, (768 - w) / 2, (432 - h) / 2, w, h);
    const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    return png.arrayBuffer();
  } finally { URL.revokeObjectURL(url); }
}

async function visualBytes(visual) {
  if (visual.mode === "pictures") return { mode: visual.mode, files: await Promise.all(visual.pictures.map(makeStill)) };
  if (visual.mode === "custom") return { mode: visual.mode, files: [await visual.custom.file.arrayBuffer()] };
  const gif = visual.gif;
  if (gif.file) {
    const attribution = gif.provider ? [gif.title,gif.artist,gif.sourceUrl,gif.license,gif.licenseUrl].filter(Boolean).join(" · ") : "";
    return { mode: "gif", files: [await gif.file.arrayBuffer()], attribution };
  }
  const response = await fetch(gif.src);
  if (!response.ok) throw new Error("The selected GIF could not load. Select another GIF or upload one.");
  return { mode: "gif", files: [await response.arrayBuffer()] };
}

export async function renderMedia(entries, settings, format, signal, progress) {
  const video = ["mp4", "webm"].includes(format);
  const visual = settings.visual;
  if (video && visual.mode === "custom" && !visual.custom) throw new Error("Choose a custom video first.");
  if (video && visual.mode === "pictures" && !visual.pictures.length) throw new Error("Choose at least one picture first.");
  progress("Preparing voices…", 0);
  const clips = await prepareClips(entries, settings.voice);
  const videoDuration = video && visual.mode === "custom" ? visual.custom.duration : null;
  const options = { ...settings, visual: undefined, background: settings.background.mode, videoDuration };
  const duration = Math.min(videoDuration || options.duration || durationFor(clips, options), options.previewLimit || Infinity);
  const music = settings.background.mode === "youtube" && settings.background.file ? await decodeFile(settings.background.file) : null;
  const wav = await runWorker("mix-worker.js", "module", { clips, options, music }, signal,
    data => progress("Mixing affirmations…", data.progress * (format === "wav" ? 1 : .18)));
  if (format === "wav") return new Blob([wav], { type: "audio/wav" });
  signal.throwIfAborted();
  const prepared = video ? await visualBytes(visual) : null;
  const bytes = await runWorker("codec-worker.js", "classic", { wav, format, duration, visual: prepared }, signal,
    data => progress(data.message, .18 + .82 * data.progress), [wav, ...(prepared?.files || [])]);
  return new Blob([bytes], { type: { mp3: "audio/mpeg", mp4: "video/mp4", webm: "video/webm" }[format] });
}
