import { icon } from "./icons.js";
import { attachSuggestions } from "./suggestions.js";
import { requestedCount } from "./generate.js";
import { decodeFile } from "./media.js";

const $ = id => document.getElementById(id);
const modes = ["manual","prompt","voice"];
const entry = (source, text) => ({ id:crypto.randomUUID(), source, text });

export function setupAffirmations(previous, { onChange, onSwitch, onListen, notify }) {
  // Earlier projects stored typed and generated text together. Keep those edited lines
  // in the written draft and keep original recordings in the voice draft.
  let entries = previous?.entries?.map(item => ({
    ...item, source:item.file ? "voice" : item.source === "prompt" ? "prompt" : "manual"
  })) || [entry("manual","I speak with confidence.")];
  let mode = modes.includes(previous?.sourceMode) ? previous.sourceMode :
    entries.some(item => item.file) && !entries.some(item => item.text?.trim()) ? "voice" : "manual";
  if (!entries.some(item => item.source === "manual")) entries.push(entry("manual",""));
  let generatedFor = previous?.generatedFor || "";
  let worker, job, autoTimer, usedWriter = false;
  let ideaHistory = previous?.ideaHistory || [];
  $("prompt").value = previous?.promptRequest || "";
  const activeEntries = () => entries.filter(item => item.source === mode && (item.file || item.text.trim()));
  const generated = () => entries.filter(item => item.source === "prompt");

  function countEntries() {
    const count = activeEntries().length;
    $("entry-count").textContent = count + (count === 1 ? " entry" : " entries");
  }
  function changed() { countEntries(); onChange(); }
  function listStatus() {
    const count = generated().length;
    $("preview-lines").disabled = !count;
    if (job) return;
    $("generation-status").textContent = !count ? "" :
      count + (count === 1 ? " line" : " lines") + " in your mix." + ($("prompt").value.trim() !== generatedFor ? " Generate again to use the edited prompt." : "");
  }
  function remove(id) {
    entries = entries.filter(item => item.id !== id);
    paintEntries(); listStatus(); changed();
  }
  function paintEntries(focusId) {
    $("entries").replaceChildren(); $("generated-lines").replaceChildren(); $("recordings").replaceChildren();
    let manualNumber = 0, generatedNumber = 0;
    for (const item of entries) {
      const row = document.createElement(item.source === "prompt" ? "li" : "div");
      const removeButton = document.createElement("button");
      removeButton.type = "button"; removeButton.className = "icon-button remove"; removeButton.innerHTML = icon("close");
      removeButton.onclick = () => remove(item.id);
      if (item.file) {
        row.className = "recording";
        const play = document.createElement("button"); play.className = "icon-button"; play.innerHTML = icon("play");
        play.setAttribute("aria-label","Listen to " + item.file.name); play.onclick = () => onListen(item);
        const name = document.createElement("span"); name.className = "file-name"; name.textContent = item.file.name;
        removeButton.setAttribute("aria-label","Remove " + item.file.name);
        row.append(play,name,removeButton); $("recordings").append(row);
      } else {
        const isManual = item.source === "manual";
        const label = isManual ? "Affirmation " + ++manualNumber : "Generated affirmation " + ++generatedNumber;
        const field = document.createElement("textarea"); field.rows = 2; field.value = item.text;
        field.placeholder = "Write an affirmation…"; field.setAttribute("aria-label",label);
        field.oninput = () => { item.text = field.value; changed(); };
        row.className = "entry"; removeButton.setAttribute("aria-label","Remove " + label.toLowerCase());
        row.append(field,removeButton); $(isManual ? "entries" : "generated-lines").append(row);
        if (isManual) attachSuggestions(field,"manual");
        if (item.id === focusId) field.focus();
      }
    }
    if (!generatedNumber && $("lines-dialog").open) $("lines-dialog").close();
    countEntries();
  }
  function paintMode() {
    modes.forEach(name => { $(name + "-pane").hidden = mode !== name; });
    document.querySelectorAll('input[name="source"]').forEach(input => { input.checked = input.value === mode; });
    countEntries(); listStatus();
  }
  function finishJob() {
    job = null; $("inspire").disabled = false;
    $("generate").disabled = false; $("cancel-generation").hidden = true; $("generation-progress").hidden = true;
  }
  function cancelJob() {
    if (!job) return;
    worker?.terminate(); worker = null; finishJob(); listStatus();
  }
  function switchMode(next) {
    if (mode === next) return;
    clearTimeout(autoTimer);
    cancelJob(); onSwitch(); mode = next;
    paintMode(); changed();
  }
  document.querySelectorAll('input[name="source"]').forEach(input => input.onchange = () => switchMode(input.value));
  $("add-entry").onclick = () => {
    const line = entry("manual",""); entries.push(line); paintEntries(line.id); changed();
  };
  attachSuggestions($("prompt"),"prompt",() => ideaHistory);
  $("prompt").addEventListener("input",() => {
    cancelJob(); clearTimeout(autoTimer); $("prompt-ideas").hidden = true; listStatus(); onChange();
    if (usedWriter && $("prompt").value.trim().length >= 4) {
      autoTimer = setTimeout(() => { if (document.activeElement === $("prompt") && mode === "prompt") start("ideas"); },1800);
    }
  });
  function showIdeas(ideas) {
    const box = $("prompt-ideas"); box.replaceChildren();
    ideaHistory = [...new Set([...ideas,...ideaHistory])].slice(0,30);
    for (const idea of ideas) {
      const button = document.createElement("button"); button.type = "button"; button.textContent = idea;
      button.onclick = () => {
        clearTimeout(autoTimer); $("prompt").value = idea; box.hidden = true; listStatus(); onChange(); $("generate").focus();
      };
      box.append(button);
    }
    box.hidden = false; onChange();
  }
  $("preview-lines").onclick = () => {
    if (generated().length) $("lines-dialog").showModal();
  };
  $("close-lines").onclick = $("done-lines").onclick = () => $("lines-dialog").close();
  $("cancel-generation").onclick = () => { clearTimeout(autoTimer); cancelJob(); };
  $("inspire").onclick = () => start("ideas");
  $("generate").onclick = () => start("affirmations");
  function start(task) {
    clearTimeout(autoTimer);
    const prompt = $("prompt").value.trim();
    if (task === "affirmations" && !prompt) { $("prompt").focus(); notify("Describe an intention first."); return; }
    if (job?.task === "ideas" && task === "affirmations") cancelJob();
    if (job) return;
    const id = crypto.randomUUID(), count = requestedCount(prompt); job = { id, task };
    $("prompt-ideas").hidden = true;
    $("generate").disabled = task !== "ideas"; $("inspire").disabled = true; $("cancel-generation").hidden = false;
    $("generation-progress").hidden = false; $("generation-progress").removeAttribute("value");
    $("generation-status").textContent = "Preparing the on-device AI…";
    function fail(message) {
      worker?.terminate(); worker = null; finishJob();
      $("generation-status").textContent = message || "The AI could not start. Check your connection and try again.";
    }
    try {
      worker ??= new Worker("ai/affirmations.worker.js",{type:"module"});
      worker.onerror = () => fail("The AI could not load. Check your connection and try again.");
      worker.onmessage = ({data}) => {
        if (data.id !== job?.id) return;
        if (data.status === "progress") {
          $("generation-status").textContent = data.message || "Generating affirmations…";
          if (Number.isFinite(data.progress)) $("generation-progress").value = data.progress;
          else $("generation-progress").removeAttribute("value");
        } else if (data.status === "error") fail(data.message);
        else if (data.status === "done") {
          usedWriter = true;
          if (task === "ideas") {
            const ideas = (data.ideas || []).filter(idea => typeof idea === "string" && idea.trim());
            if (!ideas.length) return fail("The AI could not write a prompt. Try another topic.");
            finishJob(); showIdeas(ideas); $("generation-status").textContent = "Choose an idea to edit or generate its affirmations."; return;
          }
          const lines = [...new Set((data.lines || []).filter(line => typeof line === "string" && line.trim()))];
          if (lines.length < count) return fail("The AI did not finish the requested list. Generate again to retry.");
          entries = entries.filter(item => item.source !== "prompt").concat(lines.map(line => entry("prompt",line)));
          generatedFor = prompt; finishJob(); paintEntries(); listStatus(); changed();
          if (mode === "prompt" && !$("lines-dialog").open) $("lines-dialog").showModal();
        }
      };
      worker.postMessage({ id, task, prompt, count });
    } catch { fail("This browser could not start the AI worker. Try a current browser."); }
  }

  async function addRecordings(files) {
    for (const file of files) {
      try { await decodeFile(file); entries.push({id:crypto.randomUUID(),source:"voice",file}); paintEntries(); changed(); }
      catch (error) { notify(error.message); }
    }
  }
  $("voice-upload").onclick = () => $("voices").click();
  $("voices").onchange = event => { const files = [...event.target.files]; event.target.value = ""; addRecordings(files); };
  const drop = $("voice-upload");
  drop.ondragover = event => { event.preventDefault(); drop.classList.add("drag"); };
  drop.ondragleave = () => drop.classList.remove("drag");
  drop.ondrop = event => { event.preventDefault(); drop.classList.remove("drag"); addRecordings([...event.dataTransfer.files]); };
  paintEntries(); paintMode();
  return { activeEntries, snapshot:() => ({ entries, sourceMode:mode, promptRequest:$("prompt").value, generatedFor, ideaHistory }) };
}
