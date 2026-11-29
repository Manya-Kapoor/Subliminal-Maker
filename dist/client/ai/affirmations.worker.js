import { env, pipeline, TextStreamer } from "./vendor/transformers.min.js";

// One request at a time: { id, prompt, count }. Replies carry the same id and
// status "progress" (message, optional percent in progress), "done" (lines),
// or "error" (message). Terminating the worker cancels the current request.
const modelId = "onnx-community/SmolLM2-135M-Instruct-ONNX";
const revision = "b8a5c0f183b78c55955a5364f610c36668b5e681";
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;
env.backends.onnx.wasm.wasmPaths = { mjs: new URL("./vendor/ort-runtime.js", import.meta.url).href };

let generator;
let active = false;
async function getGenerator(report) {
  if (generator) return generator;
  report("Loading the on-device writer…");
  const binary = await fetch(new URL("./vendor/ort-gzip.bin", import.meta.url));
  if (!binary.ok) throw new Error("The local AI runtime could not load.");
  env.backends.onnx.wasm.wasmBinary = await new Response(binary.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  let lastPercent = -1;
  generator = await pipeline("text-generation", modelId, {
    device: "wasm", dtype: "int8", revision,
    progress_callback(event) {
      if (event.file?.endsWith(".onnx") && event.status === "progress") {
        const percent = Math.min(100, Math.floor(100 * event.loaded / (event.total || 135658354)));
        if (percent !== lastPercent) {
          lastPercent = percent;
          report(percent === 100 ? "Preparing the AI model…" : "Loading AI model · " + percent + "%", percent);
        }
      }
    }
  });
  return generator;
}

function extractLines(output) {
  const clean = output.replace(/<\|[\w_]+\|>/g, "").replace(/[*_]/g, "");
  const lines = clean.split(/(?:\s+|^)\d{1,3}[.)]\s*|\n+|(?<=[.!?])\s+(?=(?:I\b|My\b))/)
    .map(line => line.trim().replace(/^[\s"'“”•\-]+|[\s"'“”]+$/g, ""))
    .filter(line => /^(?:I\b|My\b)/i.test(line) && line.length >= 8 && line.length <= 240);
  return [...new Set(lines.map(line => line.replace(/[.!?;:,]*$/, ".")))];
}

async function generate(prompt, count, report) {
  const writer = await getGenerator(report);
  const lines = [];
  for (let attempt = 0; lines.length < count && attempt < Math.ceil(count / 5) + 2; attempt++) {
    const remaining = Math.min(6, count - lines.length);
    const messages = [
      { role: "system", content: "You write short first-person affirmations. Reply only with a numbered list. Keep each affirmation under 12 words." },
      { role: "user", content: "Give five short, positive, first-person affirmations about creative writing." },
      { role: "assistant", content: "1. I give my ideas space to unfold.\n2. My words are worth sharing.\n3. I make time to write each morning.\n4. I explore one new idea each day.\n5. I can start with a single sentence." },
      { role: "user", content: prompt + "\nGive " + remaining + " short, positive, first-person affirmations." +
        (lines.length ? "\nExplore something different from these previous lines: " + lines.slice(-3).join(" ") : "") }
    ];
    const prefix = "1. I";
    const input = writer.tokenizer.apply_chat_template(messages, { tokenize:false, add_generation_prompt:true }) + prefix;
    let streamed = "";
    let current = 0;
    const streamer = new TextStreamer(writer.tokenizer, {
      skip_prompt:true, skip_special_tokens:true,
      callback_function(fragment) {
        streamed += fragment;
        const number = Math.min(count, lines.length + 1 + (streamed.match(/\n\s*\d+[.)]/g) || []).length);
        if (number !== current) {
          current = number;
          report("Writing affirmation " + number + " of " + count + "…");
        }
      }
    });
    report("Writing affirmations…");
    const result = await writer(input, {
      max_new_tokens: Math.min(160, remaining * 22 + 12), streamer,
      do_sample: false, repetition_penalty: 1.07,
      return_full_text: false
    });
    for (const line of extractLines(prefix + result[0].generated_text)) {
      if (!lines.includes(line)) lines.push(line);
      if (lines.length >= count) break;
    }
  }
  if (!lines.length) throw new Error("The model did not return a complete affirmation. Try a more specific intention.");
  return lines;
}

self.onmessage = async ({ data }) => {
  const { id } = data;
  if (active) {
    self.postMessage({ id, status:"error", message:"The AI writer is already working." });
    return;
  }
  const prompt = String(data.prompt || "").trim();
  if (!prompt) {
    self.postMessage({ id, status:"error", message:"Describe your intention first." });
    return;
  }
  if (prompt.length > 3000) {
    self.postMessage({ id, status:"error", message:"Shorten the intention to 3,000 characters or fewer before generating." });
    return;
  }
  active = true;
  const count = Math.max(1, Math.min(100, Math.trunc(Number(data.count) || 5)));
  const report = (message, progress) => self.postMessage({ id, status:"progress", message, progress });
  try {
    const lines = await generate(prompt, count, report);
    self.postMessage({ id, status:"done", lines });
  } catch (error) {
    const detail = error?.message || "";
    const message = /fetch|network|download/i.test(detail) ? "The model download could not finish. Check your connection and try again."
      : /memory|allocation/i.test(detail) ? "This device ran out of memory loading the AI writer. Close unused tabs and try again."
      : detail.startsWith("The model did not") ? detail : "The on-device AI writer could not finish. Try again in an up-to-date browser.";
    self.postMessage({ id, status:"error", message });
  } finally { active = false; }
};
