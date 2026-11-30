import { suggestText } from "./generate.js";

let nextId = 0;
let current;
document.addEventListener("click",event => {
  if (current && !current.field.parentElement?.contains(event.target)) current.close();
});
export function attachSuggestions(field, mode, getIdeas = () => []) {
  const list = document.createElement("div");
  list.id = "suggestions-" + ++nextId; list.className = "suggest-list";
  list.setAttribute("role","listbox"); list.setAttribute("aria-label","Suggestions"); list.hidden = true;
  field.after(list);
  field.setAttribute("role","combobox"); field.setAttribute("aria-autocomplete","list");
  field.setAttribute("aria-controls",list.id); field.setAttribute("aria-expanded","false");
  let active = -1;
  function close() {
    active = -1; list.hidden = true;
    if (current?.field === field) current = null;
    field.removeAttribute("aria-activedescendant"); field.setAttribute("aria-expanded","false");
  }
  function choose(option) {
    field.value = option.textContent;
    field.dispatchEvent(new Event("input",{bubbles:true}));
    close();
  }
  function open() {
    if (current && current.field !== field) current.close();
    current = { field,close };
    active = -1; field.removeAttribute("aria-activedescendant"); list.replaceChildren();
    const choices = suggestText(mode, field.value, getIdeas());
    choices.forEach((value, i) => {
      const option = document.createElement("button"); option.type = "button"; option.tabIndex = -1;
      option.id = list.id + "-" + i; option.setAttribute("role","option"); option.setAttribute("aria-selected","false");
      option.textContent = value;
      option.onmousedown = e => e.preventDefault();
      option.onclick = () => choose(option);
      list.append(option);
    });
    list.hidden = !choices.length; field.setAttribute("aria-expanded",String(choices.length > 0));
  }
  field.addEventListener("focus",open); field.addEventListener("input",open);
  field.addEventListener("keydown",event => {
    if (event.isComposing) return;
    if (event.key === "Tab") { close(); return; }
    if (event.key === "Escape" && !list.hidden) { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key === "Enter" && !list.hidden && active >= 0) {
      event.preventDefault(); choose(list.children[active]); return;
    }
    if (!["ArrowDown","ArrowUp"].includes(event.key) || event.altKey || event.shiftKey) return;
    if (list.hidden) open();
    if (!list.children.length) return;
    event.preventDefault();
    const delta = event.key === "ArrowDown" ? 1 : -1;
    active = active < 0 ? (delta > 0 ? 0 : list.children.length - 1) : (active + delta + list.children.length) % list.children.length;
    [...list.children].forEach((option,i) => option.setAttribute("aria-selected",String(i === active)));
    field.setAttribute("aria-activedescendant",list.children[active].id);
  });
}
