importScripts("assets/vendor/ffmpeg-core.js");

async function openEncoder() {
  const response = await fetch("assets/vendor/codec.bin");
  if (!response.ok) throw new Error("The media encoder could not load. Reopen the studio and try again.");
  const binary = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return createFFmpegCore({ wasmBinary: new Uint8Array(binary) });
}

self.onmessage = async ({ data }) => {
  try {
    const { wav, format, visual, duration } = data;
    self.postMessage({ message: "Loading media encoder…", progress: 0 });
    const core = await openEncoder();
    core.FS.writeFile("mix.wav", new Uint8Array(wav));
    const video = format === "mp4" || format === "webm";
    const args = ["-hide_banner", "-loglevel", "error"];
    const logs = [];
    core.setLogger(({ message }) => { logs.push(message); if (logs.length > 6) logs.shift(); });
    if (video) {
      if (visual.mode === "pictures") {
        for (let i = 0; i < visual.files.length; i++) core.FS.writeFile("still-" + i + ".png", new Uint8Array(visual.files[i]));
        args.push("-stream_loop", "-1", "-framerate", "1/3", "-i", "still-%d.png");
      } else {
        const name = visual.mode === "gif" ? "scene.gif" : "clip";
        core.FS.writeFile(name, new Uint8Array(visual.files[0]));
        if (visual.mode === "gif") args.push("-stream_loop", "-1", "-ignore_loop", "1");
        args.push("-i", name);
      }
      args.push("-i", "mix.wav", "-map", "0:v:0", "-map", "1:a:0", "-t", String(duration));
      const filters = ["scale=w='min(iw,960)':h=-2", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "setsar=1"];
      if (visual.mode !== "custom") filters.unshift("fps=24");
      args.push("-vf", filters.join(","), "-pix_fmt", "yuv420p", "-threads", "1");
      if (format === "mp4") {
        args.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart");
      } else {
        args.push("-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "1100k", "-c:a", "libopus", "-b:a", "96k", "-ar", "48000");
      }
    } else {
      args.push("-i", "mix.wav", "-c:a", "libmp3lame", "-b:a", "160k");
    }
    const attribution = [data.credit,video && visual.attribution].filter(Boolean).join(" | ");
    if (attribution) args.push("-metadata", "comment=" + attribution);
    const name = "subliminal." + format;
    const message = video ? "Rendering " + format.toUpperCase() + "…" : "Encoding MP3…";
    self.postMessage({ message, progress: .02 });
    core.setProgress(({ time }) => self.postMessage({ message, progress: Math.min(.99, Math.max(.02, time / (duration * 1e6))) }));
    if (core.exec(...args, name) !== 0) throw new Error("Could not encode this media. " + logs.join(" ").slice(-250));
    const bytes = core.FS.readFile(name);
    self.postMessage({ bytes: bytes.buffer }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message || "Rendering stopped. Try a shorter track or a smaller video." });
  }
};
