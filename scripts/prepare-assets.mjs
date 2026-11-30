import { mkdir, readFile, copyFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";

// Bundle the fonts and encoder used by the buildless site.
const assets = "dist/client/assets/";
const vendor = assets + "vendor/";
await mkdir(vendor, { recursive: true });
const copies = {
  "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2": assets + "dm-sans.woff2",
  "node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2": assets + "instrument-serif.woff2",
  "node_modules/@fontsource-variable/dm-sans/LICENSE": vendor + "dm-sans-license.txt",
  "node_modules/@fontsource/instrument-serif/LICENSE": vendor + "instrument-serif-license.txt",
  "node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.js": vendor + "ffmpeg-core.js"
};
await Promise.all(Object.entries(copies).map(([from, to]) => copyFile(from, to)));
const wasm = await readFile("node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.wasm");
await writeFile(vendor + "codec.bin", gzipSync(wasm, { level: 9 }));
