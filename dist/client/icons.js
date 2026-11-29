const paths = {
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r=".6"/><circle cx="3.5" cy="12" r=".6"/><circle cx="3.5" cy="18" r=".6"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  pen: '<path d="m14 5 5 5M4 20l1-6L16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L10 19z"/>',
  spark: '<path d="m10 3 1.9 5.6L17 11l-5.1 2.4L10 19l-2-5.6L3 11l5-2.4zM19 2l.8 2.2L22 5l-2.2.8L19 8l-.8-2.2L16 5l2.2-.8z"/>',
  mic: '<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5.5 10.5v1a6.5 6.5 0 0 0 13 0v-1M12 18v3m-4 0h8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="m6 6 12 12M6 18 18 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  music: '<path d="M9 18V6l11-3v12M9 9l11-3"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="15" rx="3" ry="2.5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  gif: '<rect x="2" y="4.5" width="20" height="15" rx="3"/><path stroke-width="1.4" d="M8.7 9.5H6.3v5h2.4V12H7.5m4-2.5v5m3.5 0v-5h3m-3 2.3h2.5"/>',
  image: '<rect x="2.5" y="3.5" width="19" height="17" rx="3"/><path d="m4 18 6-6 4 4 3-3 4 5"/><circle cx="16.5" cy="8.3" r="1.3"/>',
  stack: '<path d="M4 16 2 6l14-3 1 4"/><rect x="6" y="8" width="16" height="13" rx="2"/><path d="m7 19 5-5 3 3 3-3 3 3"/>',
  video: '<rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-4v12l-6-4"/>',
  film: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M17 4v16M2 9h5m-5 6h5m10-6h5m-5 6h5"/>',
  check: '<path d="m4 12 5 5L20 6"/>'
};
export function icon(name) {
  return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + paths[name] + '</svg>';
}
export function fillIcons(root = document) {
  root.querySelectorAll("i[data-icon]").forEach(i => { i.outerHTML = icon(i.dataset.icon); });
}
