import { env, pipeline, TextStreamer, InterruptableStoppingCriteria, StoppingCriteriaList } from "./vendor/transformers.min.js";

// Each job returns progress, an error, or a complete list of ideas or affirmations.
// Terminating the worker cancels both model loading and inference.
const modelId = "onnx-community/SmolLM2-360M-Instruct-ONNX";
const revision = "fe7c7db4c8921c9e3fa1c65cfd296fb3b1b1a8f9";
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
        const percent = Math.min(100, Math.floor(100 * event.loaded / (event.total || 363115149)));
        if (percent !== lastPercent) {
          lastPercent = percent;
          report(percent === 100 ? "Preparing the AI model…" : "Loading AI model · " + percent + "%", percent);
        }
      }
    }
  });
  return generator;
}

function parseList(output) {
  return output.replace(/<\|[\w_]+\|>/g,"").replace(/[*_]/g,"")
    .split(/(?:^|\s+)\d{1,3}[.)]\s+|\n+/)
    .map(line => line.trim().replace(/^[\s"'“”•\-]+|[\s"'“”]+$/g,""))
    .map(line => line.match(/^.+?[.!?](?=\s|$)/)?.[0] || "")
    .filter(line => line.length >= 12 && line.length <= 220
      && /\b(?:I|my|me)\b/i.test(line));
}

const instructionWords = new Set(("about affirmations affirmation short positive generate write create give request want wants would like feel feeling feels someone myself more that this with when while into them these those your first person please help helps some each every words sentences lines specific practice practicing trying learning learn able need beginner starting start focus focused intention intentions three five ten make").split(" "));
function topicWords(prompt) {
  const words = [...new Set((prompt.toLowerCase().match(/[a-z]{3,}/g) || []).filter(word => !instructionWords.has(word) &&
    !["the","and","for","can","are","how","but","one","not","her","his","our","out","its","say","should","from","their","they","have","will","which","what","gets","being","very","just","without"].includes(word)))];
  const broad = new Set("calm calmly steadier steady stay feel patient patience confident confidently confidence ease through learn better class during ready less enough new different enjoy build become myself really still stronger work working throw hold".split(" "));
  const specific = words.filter(word => !broad.has(word));
  return specific.length ? specific : words;
}
function stem(word) {
  return word.length > 5 ? word.slice(0,Math.max(4,word.length - 3)) : word;
}

async function generate(prompt, count, ideas, report) {
  const writer = await getGenerator(report);
  const lines = [], seen = new Set();
  const words = topicWords(prompt), roots = words.map(stem);
  const system = ideas
    ? "You help someone find three concrete, personal angles for their affirmation practice. Write short requests that they can give an affirmation writer. Keep their subject and use their words. Return only the numbered requests."
    : "Write grounded, kind first-person affirmations in the speaker's voice. Attend closely to the situation, actions and feelings in their intention. Make each line practical, personal and different. Use varied natural language and concrete details. Avoid promises of fantasies, generic praise and repeated wording. Return only a numbered list.";
  for (let attempt = 0; lines.length < count && attempt < Math.ceil(count / 5) + 5; attempt++) {
    const remaining = Math.min(5, count - lines.length);
    const brief = ideas
      ? (prompt ? "My topic: " + prompt : "Choose original intentions from different parts of everyday life.") + "\nWrite " + remaining + " imaginative one-sentence requests for affirmations. Explore a physical action, a small setback, and a sign of progress within this activity."
      : "My intention: " + prompt + "\nWrite " + remaining + " distinct first-person affirmations about this intention. Keep each to one complete sentence, around 10–16 words. Use the specific subject throughout.";
    const messages = [
      {role:"system",content:system},
      {role:"user",content:ideas ? "Give three specific intentions for baking bread." : "Give three personal affirmations for shaping bread dough."},
      {role:"assistant",content:ideas ? "1. Help me trust my hands when I shape my first loaf.\n2. How can I feel patient as I wait for bread dough to rise?\n3. Give me affirmations for sharing a loaf even when it looks uneven." : "1. I notice how the bread dough changes beneath my hands.\n2. My uneven loaf can still be worth sharing.\n3. I can pause and let the dough rest before shaping it again."},
      {role:"user",content:brief + (words.length ? "\nWork these topic words into your list: " + words.slice(-14).join(", ") + "." : "") + (lines.length ? "\nAlready covered: " + lines.slice(-5).join(" ") + "\nExplore a fresh action or a sign of progress in this same situation." : "")}
    ];
    const prefix = ideas ? "1. Help me" : "1. I";
    const heading = prompt ? "Topic: " + prompt + "\n" : "";
    const input = writer.tokenizer.apply_chat_template(messages, { tokenize:false, add_generation_prompt:true }) + heading + prefix;
    let streamed = "";
    let current = 0;
    const stop = new InterruptableStoppingCriteria(), criteria = new StoppingCriteriaList();
    criteria.push(stop);
    const streamer = new TextStreamer(writer.tokenizer, {
      skip_prompt:true, skip_special_tokens:true,
      callback_function(fragment) {
        streamed += fragment;
        if (parseList(prefix + streamed).length >= remaining) stop.interrupt();
        const number = Math.min(count, lines.length + 1 + (streamed.match(/\n\s*\d+[.)]/g) || []).length);
        if (number !== current) {
          current = number;
          report("Writing " + (ideas ? "idea " : "affirmation ") + number + " of " + count + "…");
        }
      }
    });
    report(ideas ? "Thinking of prompt ideas…" : "Writing affirmations…");
    const result = await writer(input, {
      max_new_tokens: Math.min(220, remaining * 30 + 24), streamer, stopping_criteria:criteria,
      do_sample:true, temperature:ideas ? .65 : .45, top_p:.85, repetition_penalty:1.06,
      return_full_text: false
    });
    for (const line of parseList(prefix + result[0].generated_text)) {
      const key = line.toLowerCase().replace(/[^a-z0-9 ]/g,"").replace(/\s+/g," ").trim();
      if (roots.length && !roots.some(root => key.split(" ").some(word => word.startsWith(root)))) continue;
      if (!/bread|dough|loaf|bak(e|ing)/i.test(prompt) && /\b(bread|dough|loaf)\b/i.test(key)) continue;
      if (!seen.has(key)) { seen.add(key); lines.push(line); }
      if (lines.length >= count) break;
    }
  }
  if (lines.length < count) throw new Error("The model did not finish the full list. Try again, or describe one specific situation.");
  return lines;
}

self.onmessage = async ({ data }) => {
  const { id } = data;
  if (active) {
    self.postMessage({ id, status:"error", message:"The AI writer is already working." });
    return;
  }
  const prompt = String(data.prompt || "").trim();
  const ideas = data.task === "ideas";
  if (!prompt && !ideas) {
    self.postMessage({ id, status:"error", message:"Describe your intention first." });
    return;
  }
  if (prompt.length > 3000) {
    self.postMessage({ id, status:"error", message:"Shorten the intention to 3,000 characters or fewer before generating." });
    return;
  }
  active = true;
  const count = ideas ? 3 : Math.max(10, Math.min(100, Math.trunc(Number(data.count) || 10)));
  const report = (message, progress) => self.postMessage({ id, status:"progress", message, progress });
  try {
    const result = await generate(prompt, count, ideas, report);
    self.postMessage({ id, status:"done", [ideas ? "ideas" : "lines"]:result });
  } catch (error) {
    const detail = error?.message || "";
    const message = /fetch|network|download/i.test(detail) ? "The model download could not finish. Check your connection and try again."
      : /memory|allocation/i.test(detail) ? "This device ran out of memory loading the AI writer. Close unused tabs and try again."
      : detail.startsWith("The model did not") ? detail : "The on-device AI writer could not finish. Try again in an up-to-date browser.";
    self.postMessage({ id, status:"error", message });
  } finally { active = false; }
};
