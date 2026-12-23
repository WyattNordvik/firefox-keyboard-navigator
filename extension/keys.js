(() => {
  "use strict";
  const actions = {
    hints: ["f", "Show visible link and control hints"],
    next: ["j", "Scroll down"],
    prev: ["k", "Scroll up"],
    pageNext: ["d", "Scroll down one screen"],
    pagePrev: ["u", "Scroll up one screen"],
    top: ["g", "Jump to the top"],
    bottom: ["G", "Jump to the bottom"],
    edit: ["i", "Hint visible text fields"],
    help: ["?", "Show the shortcut tutorial"]
  };
  const defaults = Object.fromEntries(Object.entries(actions).map(([name, [key]]) => [name, key]));
  const normalize = value => {
    const key = String(value ?? "").trim();
    return /^[a-zA-Z0-9?;.,]$/.test(key) ? key : null;
  };
  const valid = candidate => {
    const keys = Object.keys(actions).map(name => normalize(candidate?.[name]));
    return keys.every(Boolean) && new Set(keys).size === keys.length;
  };
  const load = candidate => valid(candidate) ? Object.fromEntries(Object.keys(actions).map(name => [name, normalize(candidate[name])])) : {...defaults};
  const alphabet = "asdfghjklqwertyuiopzxcvbnm";
  function labels(count) {
    if (!Number.isSafeInteger(count) || count <= 0) return [];
    let n = 1;
    while (alphabet.length ** n < count) n++;
    return Array.from({length: count}, (_, index) => {
      let out = "";
      for (let k = 0; k < n; k++) {
        out = alphabet[index % alphabet.length] + out;
        index = Math.floor(index / alphabet.length);
      }
      return out;
    });
  }
  const typing = element => !!element?.closest?.('input, textarea, select, [role="textbox"], [role="combobox"], [contenteditable]:not([contenteditable="false"])') || !!element?.isContentEditable;
  globalThis.KeyNav = {actions, defaults, normalize, valid, load, labels, typing};
  if (typeof module !== "undefined") module.exports = globalThis.KeyNav;
})();
