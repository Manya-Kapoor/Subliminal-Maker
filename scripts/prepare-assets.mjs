import { mkdir, readFile, copyFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";

// Keep the buildless site self-contained, including the encoder and English voice.
const assets = "dist/client/assets/";
const vendor = assets + "vendor/";
await mkdir(vendor, { recursive: true });
const copies = {
  "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2": assets + "dm-sans.woff2",
  "node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2": assets + "instrument-serif.woff2",
  "node_modules/@fontsource-variable/dm-sans/LICENSE": vendor + "dm-sans-license.txt",
  "node_modules/@fontsource/instrument-serif/LICENSE": vendor + "instrument-serif-license.txt",
  "node_modules/mespeak/src/mespeak_config.json": vendor + "speech-config.json",
  "node_modules/mespeak/voices/en/en-us.json": vendor + "english.json",
  "node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.js": vendor + "ffmpeg-core.js"
};
await Promise.all(Object.entries(copies).map(([from, to]) => copyFile(from, to)));
const speechCore = await readFile("node_modules/mespeak/src/ESpeak.js", "utf8");
const speechApi = await readFile("node_modules/mespeak/src/index.js", "utf8");
// The published package exposes two CommonJS modules. Wrap them for a classic web worker.
const wrap = source => "(function(){var module={exports:{}};\n" + source + "\nreturn module.exports;})()";
await writeFile(vendor + "speech.js", "var speechImplementation=" + wrap(speechCore) + ";\nvar speech=" +
  wrap(speechApi.replace('require("./ESpeak.js")', "speechImplementation")) + ";\n");
const wasm = await readFile("node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.wasm");
await writeFile(vendor + "codec.bin", gzipSync(wasm, { level: 9 }));
