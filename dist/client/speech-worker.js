import { env, StyleTextToSpeech2Model, Tensor } from "./ai/vendor/transformers.min.js";
import { phonemize } from "./speech/vendor/phonemize.js";

const modelName = "onnx-community/Kokoro-82M-v1.0-ONNX";
const revision = "1939ad2a8e416c0acfeecc08a694d14ef25f2231";
const voiceNames = new Set(["af_heart", "af_bella", "bf_emma", "am_michael", "am_fenrir", "bm_george"]);
const sampleRate = 24000;
const styles = new Map();
let engine;
let queue = Promise.resolve();

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;
env.backends.onnx.wasm.wasmPaths = { mjs: new URL("./ai/vendor/ort-runtime.js", import.meta.url).href };

async function localAsset(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error("A speech file could not load. Refresh the studio and try again.");
  return response;
}

async function loadEngine(report) {
  report("Loading the on-device voice model…");
  const [runtime, vocabulary] = await Promise.all([
    localAsset("./ai/vendor/ort-gzip.bin"),
    localAsset("./speech/vocabulary.json").then(response => response.json())
  ]);
  const wasm = runtime.body.pipeThrough(new DecompressionStream("gzip"));
  env.backends.onnx.wasm.wasmBinary = await new Response(wasm).arrayBuffer();
  let lastPercent = -1;
  const model = await StyleTextToSpeech2Model.from_pretrained(modelName, {
    revision, device: "wasm", dtype: "q8",
    progress_callback(event) {
      if (event.status !== "progress" || !event.file?.endsWith(".onnx")) return;
      const percent = Math.min(100, Math.floor(100 * event.loaded / (event.total || 92361116)));
      if (percent === lastPercent) return;
      lastPercent = percent;
      report(percent === 100 ? "Preparing the voice model…" : "Loading the voice model · " + percent + "%");
    }
  });
  return { model, vocabulary };
}

async function getStyle(voice) {
  if (!styles.has(voice)) {
    const response = await localAsset("./speech/voices/" + voice + ".bin");
    const table = new Float32Array(await response.arrayBuffer());
    if (table.length !== 510 * 256) throw new Error("This voice file is incomplete. Refresh and try again.");
    styles.set(voice, table);
  }
  return styles.get(voice);
}

// Bound eSpeak's input separately from the model's phoneme context window.
// Prefer natural pauses, then spaces, and retain the entire remainder.
function* splitText(text, limit, minimum) {
  const sentenceEnd = /[.!?;…](?=\s|$)/g;
  const phraseEnd = /[,—](?=\s|$)|\s/g;
  while (text.length > limit) {
    const prefix = text.slice(0, limit);
    let cut = 0;
    for (const punctuation of [sentenceEnd, phraseEnd]) {
      for (const match of prefix.matchAll(punctuation)) {
        if (match.index >= minimum) cut = match.index + 1;
      }
      if (cut) break;
    }
    if (!cut) cut = /[\uD800-\uDBFF]$/.test(prefix) ? limit - 1 : limit;
    const segment = text.slice(0, cut).trim();
    if (segment) yield segment;
    text = text.slice(cut).trimStart();
  }
  if (text) yield text;
}

async function* tokenGroups(text, voice, vocabulary) {
  for (const section of splitText(text, 750, 400)) {
    const phones = await phonemize(section, voice.startsWith("b") ? "b" : "a");
    for (const phrase of splitText(phones, 240, 125)) {
      if (!/\p{L}/u.test(phrase)) continue;
      const tokens = Array.from(phrase, phone => vocabulary[phone]).filter(id => id !== undefined);
      if (tokens.length) yield tokens;
    }
  }
}

function makeWav(chunks) {
  let peak = 0, sumSquares = 0, audible = 0, length = 0;
  for (const chunk of chunks) {
    length += chunk.length;
    for (const sample of chunk) {
      const magnitude = Math.abs(sample);
      if (magnitude > peak) peak = magnitude;
      if (magnitude > 0.01) { sumSquares += sample * sample; audible++; }
    }
  }
  if (!audible || !Number.isFinite(sumSquares)) throw new Error("The voice could not read this text. Try a short English sentence.");
  const gain = Math.min(0.11 / Math.sqrt(sumSquares / audible), 0.94 / peak);
  const leading = Math.round(sampleRate * 0.08);
  const frames = leading + length + Math.round(sampleRate * 0.15);
  const buffer = new ArrayBuffer(44 + frames * 2);
  const header = new DataView(buffer);
  for (const [offset, word] of [[0, "RIFF"], [8, "WAVEfmt "], [36, "data"]]) {
    for (let i = 0; i < word.length; i++) header.setUint8(offset + i, word.charCodeAt(i));
  }
  for (const [offset, value] of [[4, buffer.byteLength - 8], [16, 16], [24, sampleRate], [28, sampleRate * 2], [40, frames * 2]]) {
    header.setUint32(offset, value, true);
  }
  for (const [offset, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) header.setUint16(offset, value, true);
  let offset = 44 + leading * 2;
  for (const chunk of chunks) {
    for (const sample of chunk) {
      header.setInt16(offset, Math.round(sample * gain * 32767), true);
      offset += 2;
    }
  }
  return buffer;
}

async function speak({ id, text, voice = "af_heart" }) {
  const report = status => self.postMessage({ id, status });
  if (!voiceNames.has(voice)) throw new Error("Choose one of the six available voices.");
  if (typeof text !== "string" || !/[\p{L}\p{N}]/u.test(text)) throw new Error("Enter an English affirmation to read aloud.");
  try {
    engine ??= await loadEngine(report);
  } catch (error) {
    throw new Error("The neural voice model could not load. Check your connection and try again. " + error.message);
  }
  report("Synthesizing speech…");
  const table = await getStyle(voice);
  const speed = new Tensor("float32", new Float32Array([0.94]), [1]);
  const chunks = [];
  for await (const tokens of tokenGroups(text.trim(), voice, engine.vocabulary)) {
    const offset = tokens.length * 256;
    const embeddings = new Tensor("float32", table.subarray(offset, offset + 256), [1, 256]);
    const ids = new Tensor("int64", BigInt64Array.from([0, ...tokens, 0], BigInt), [1, tokens.length + 2]);
    if (chunks.length) report("Synthesizing passage " + (chunks.length + 1) + "…");
    const { waveform } = await engine.model({ input_ids: ids, style: embeddings, speed });
    chunks.push(waveform.data);
  }
  const wav = makeWav(chunks);
  self.postMessage({ id, wav }, [wav]);
}

self.onmessage = ({ data }) => {
  queue = queue.then(() => speak(data)).catch(error => self.postMessage({ id: data.id, error: error.message }));
};
