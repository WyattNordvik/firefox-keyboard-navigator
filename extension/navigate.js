(() => {
  "use strict";
  const K = globalThis.KeyNav;
  let bindings = {...K.defaults}, panel, shadow, mode, prefix = "", markers = [], refresh, restoreFocus, pickerKey, pickerInput;
  let active = false, stateRevision = 0, togglePending = false;
  function syncState() {
    const revision = ++stateRevision;
    browser.runtime.sendMessage({type:"keynav-state"}).then(enabled => {
      if (revision === stateRevision) setActive(enabled);
    }).catch(() => {});
  }
  browser.runtime.onMessage.addListener((message,sender) => {
    if (sender.id !== browser.runtime.id || message?.type !== "keynav-changed") return;
    stateRevision++;
    setActive(message.active);
  });
  syncState();
  window.addEventListener("pageshow", event => {if (event.persisted) syncState();});
  browser.storage.local.get("bindings").then(prefs => {bindings = K.load(prefs.bindings);}).catch(() => {});
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.bindings) bindings = K.load(changes.bindings.newValue);
  });
  const fields = 'textarea, input:not([type]), input:is([type="text"],[type="search"],[type="url"],[type="email"],[type="tel"],[type="number"]), [role="textbox"], [contenteditable="true"], [contenteditable=""]';
  const controls = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [tabindex]:not([tabindex="-1"])';
  const escape = () => {panel?.remove(); panel = shadow = mode = null; prefix = ""; markers = []; restoreFocus=pickerKey=pickerInput=null; cancelAnimationFrame(refresh);};
  function setActive(enabled) {
    active = enabled === true;
    if (!active) escape();
  }
  function dismissMenu() {
    const target=restoreFocus;
    escape();
    if (target?.isConnected) target.focus({preventScroll:true});
  }
  function notify(message) {
    escape();overlay();mode="notice";
    add("div","notice",message).setAttribute("role","status");
    const notice=panel;setTimeout(() => {if (panel===notice) escape();},1500);
  }
  function add(tag, className, message, mount = shadow) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (message) el.textContent = message;
    mount.append(el);
    return el;
  }
  function overlay() {
    panel = document.createElement("div");
    Object.assign(panel.style, {position:"fixed",inset:"0",zIndex:"2147483647",pointerEvents:"none"});
    shadow = panel.attachShadow({mode:"closed"});
    document.documentElement.append(panel);
    add("style", "", `
      :host{all:initial}
      .hint,.notice,.guide{box-sizing:border-box;position:fixed;font:600 14px system-ui;color:#fff;background:#19263d;border:2px solid #ffdf81;border-radius:6px;box-shadow:0 3px 14px #0008}
      .hint{padding:2px 5px;line-height:17px;min-width:24px;text-align:center;white-space:nowrap;color:#1d2230;background:#ffdf81;border-color:#302c23}
      .notice{bottom:14px;left:50%;transform:translateX(-50%);padding:7px 12px;max-width:90vw;text-align:center}
      .guide{top:12px;right:12px;padding:16px;width:min(440px,95vw);max-height:90vh;overflow:auto;pointer-events:auto}
      .tab-picker{top:10vh;left:50%;right:auto;transform:translateX(-50%);width:min(620px,92vw)}
      .tab-picker input{box-sizing:border-box;width:100%;padding:9px;border:1px solid #aabbd9;border-radius:5px;background:#fff;color:#19263d;font:inherit}
      .tab-list{max-height:49vh;overflow:auto;margin:8px 0}.tab-row{padding:8px;border-radius:5px;cursor:pointer;overflow-wrap:anywhere}
      .tab-row[aria-selected="true"]{background:#ffdf81;color:#19263d}.tab-site{font-size:12px;font-weight:400}
      .guide h2{font:700 19px system-ui;margin:0 0 8px}.guide dl{display:grid;grid-template-columns:minmax(38px,auto) 1fr;gap:6px 12px;margin:13px 0}.guide dd{margin:0}
      kbd{color:#ffdf81;font:700 14px ui-monospace,monospace}.guide button{padding:6px 10px;background:#ffdf81;color:#19263d;border:0;border-radius:5px;font:700 14px system-ui}
    `);
  }
  function targetRect(el) {
    if (!el.isConnected || el.closest('[inert], [aria-hidden="true"], [aria-disabled="true"]') || el.matches(":disabled")) return null;
    const style = getComputedStyle(el);
    if (style.visibility !== "visible" || style.opacity === "0" || style.pointerEvents === "none") return null;
    for (const r of el.getClientRects()) {
      const left=Math.max(0,r.left), top=Math.max(0,r.top), right=Math.min(innerWidth,r.right), bottom=Math.min(innerHeight,r.bottom);
      if (right-left < 6 || bottom-top < 6) continue;
      const points = [[(right+left)/2,(bottom+top)/2],[left+3,top+3],[right-3,bottom-3]];
      if (points.some(([x,y]) => {const hit = document.elementFromPoint(x,y);return hit === el || (hit && el.contains(hit));})) return {left,top};
    }
    return null;
  }
  function showHints(kind) {
    escape(); mode = kind;
    const out = [];
    for (const el of document.querySelectorAll(kind === "fields" ? fields : kind === "actionHints" ? "a[href]" : controls)) {
      if (kind === "actionHints" && !K.webAddress(el.href)) continue;
      if (el.matches('input[type="password"], input[type="file"], input[type="hidden"]')) continue;
      const r = targetRect(el);
      if (!r) continue;
      const parent = el.parentElement?.closest(controls);
      if (parent?.matches('a[href], button') && targetRect(parent)) continue;
      out.push({el, ...r});
    }
    out.sort((a,b) => a.top-b.top || a.left-b.left);
    overlay();
    const live = add("div", "notice", out.length ? `${out.length} targets · Type a yellow label · Escape cancels` : "No visible targets here · Scroll and try again");
    live.setAttribute("role","status");
    const labels = K.labels(out.length);
    const used = [];
    markers = out.map(({el,left,top}, i) => {
      const badge = add("span", "hint", labels[i]);
      badge.setAttribute("aria-hidden","true");
      const x = Math.min(innerWidth-36, left+2);
      let y = Math.min(innerHeight-25, top+2);
      for (let n=0; n<8 && used.some(([a,b]) => Math.abs(a-x)<36 && Math.abs(b-y)<22); n++) y = (y+22) % Math.max(1,innerHeight-24);
      used.push([x,y]);
      badge.style.left = Math.max(0,x) + "px"; badge.style.top = Math.max(0,y) + "px";
      return {el,badge,label:labels[i]};
    });
  }
  function showHelp() {
    escape(); mode = "help"; overlay();
    const guide = add("section", "guide");
    guide.setAttribute("role","dialog");
    guide.setAttribute("aria-label","Keyboard Navigator quick start");
    add("h2","","Keyboard Navigator",guide);
    add("p","",`Press ${bindings.hints}, then type the yellow label next to what you want. Scroll and use ${bindings.hints} again to see farther down. Escape closes any overlay. Press Alt+Shift+K to pause or resume across tabs.`,guide);
    add("p","",`Press ${bindings.linkActions} for link actions. Type a yellow label to choose a link. Then Enter opens it, N opens a background tab, and C copies the address.`,guide);
    add("p","","Try it on YouTube: scroll to the video you want, then hint it directly. Inside a text field, your normal typing takes over.",guide);
    const list = add("dl","","",guide);
    for (const [name,[,description]] of Object.entries(K.actions)) {
      add("kbd","",bindings[name],add("dt","","",list)); add("dd","",description,list);
    }
    const close = add("button","","Close tutorial (Esc)",guide);
    close.type="button"; close.addEventListener("click",escape);
  }
  function showTabPicker() {
    const previous=document.activeElement;
    escape();restoreFocus=previous;mode="tabs";overlay();
    const owner=panel, box=add("section","guide tab-picker");
    box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");box.setAttribute("aria-label","Switch tabs");
    add("h2","","Switch tabs",box);
    const input=add("input","","",box);
    input.type="search";input.placeholder="Type a tab title or site";input.autocomplete="off";
    input.setAttribute("role","combobox");input.setAttribute("aria-autocomplete","list");
    input.setAttribute("aria-label","Search open tabs");input.setAttribute("aria-expanded","true");
    input.setAttribute("aria-controls","keynav-tab-list");
    const list=add("div","tab-list","",box);
    list.id="keynav-tab-list";list.setAttribute("role","listbox");list.setAttribute("aria-label","Open tabs");
    const status=add("p","","Loading tabs…",box);status.setAttribute("role","status");
    let tabs=[], matches=[], selected=0, pending=false;
    function highlight() {
      for (const [i,row] of Array.from(list.children).entries()) row.setAttribute("aria-selected",String(i===selected));
      const row=list.children[selected];
      if (row) {input.setAttribute("aria-activedescendant",row.id);row.scrollIntoView({block:"nearest"});}
      else input.removeAttribute("aria-activedescendant");
    }
    function draw() {
      matches=K.matchingTabs(tabs,input.value);
      selected=0;
      list.replaceChildren();
      for (const [index,tab] of matches.entries()) {
        const row=add("div","tab-row","",list);
        row.id="keynav-tab-"+index;row.setAttribute("role","option");
        add("div","",tab.title,row);
        add("div","tab-site",[tab.site,tab.active?"Current tab":""].filter(Boolean).join(" · "),row);
        row.addEventListener("click", event=>{if (event.isTrusted) choose(index);});
      }
      status.textContent=matches.length ? `${matches.length} ${matches.length===1?"tab":"tabs"} · ↑ ↓ to choose · Enter to switch · Esc to close` : "No matching tabs";
      highlight();
    }
    async function choose(index) {
      const tab=matches[index];
      if (!tab || pending) return;
      pending=true;
      try {
        const switched=await browser.runtime.sendMessage({type:"keynav-pick-tab",id:tab.id});
        if (panel!==owner) return;
        if (switched) dismissMenu();
        else status.textContent="That tab is no longer available. Press Esc and reopen the search.";
      } catch {if (panel===owner) status.textContent="Could not switch tabs.";}
      finally {pending=false;}
    }
    pickerInput=draw;
    pickerKey=event=>{
      if (!event.isTrusted || event.isComposing) return;
      if (event.key==="Tab") {consume(event);return;}
      if (event.key==="ArrowDown" || event.key==="ArrowUp") {
        consume(event);
        if (matches.length) {selected=(selected+(event.key==="ArrowDown"?1:-1)+matches.length)%matches.length;highlight();}
      } else if (event.key==="Enter") {consume(event);if (!event.repeat) choose(selected);}
    };
    input.focus({preventScroll:true});
    browser.runtime.sendMessage({type:"keynav-list-tabs"}).then(found=>{
      if (panel!==owner) return;
      if (!Array.isArray(found)) {status.textContent="Could not read the tabs in this window.";return;}
      tabs=found;draw();
    }).catch(()=>{if(panel===owner) status.textContent="Could not read the tabs in this window.";});
  }
  function showLinkActions(link) {
    const address = K.webAddress(link?.href);
    if (!address || !targetRect(link)) return;
    escape();
    restoreFocus=link;
    mode="linkMenu";overlay();
    const box=add("section","guide");
    box.setAttribute("role","dialog");
    box.setAttribute("aria-label","Link actions");
    box.setAttribute("aria-modal","true");
    add("h2","","Link actions",box);
    add("p","",link.textContent?.trim().slice(0,120) || new URL(address).hostname,box);
    const activateChoice = action => {
      if (action === "same") {activate(link);return;}
      dismissMenu();
      if (action === "new") {
        browser.runtime.sendMessage({type:"keynav-open-background",address}).then(opened=>{
          if (active && !mode) notify(opened ? "Opened in a background tab" : "Could not open a new tab");
        }).catch(() => {if (active && !mode) notify("Could not open a new tab");});
      } else if (action === "copy") {
        browser.runtime.sendMessage({type:"keynav-copy",address}).then(copied=>{
          if (active && !mode) notify(copied ? "Link copied" : "Could not copy the link");
        }).catch(() => {if (active && !mode) notify("Could not copy the link");});
      }
    };
    for (const [action,label] of [["same","Open link (Enter)"],["new","Open in background tab (N)"],["copy","Copy link address (C)"],["cancel","Cancel (Esc)"]]) {
      const row=add("p","","",box), button=add("button","",label,row);
      button.type="button";
      button.addEventListener("click",()=>action === "cancel" ? dismissMenu() : activateChoice(action));
    }
    box.querySelector("button").focus({preventScroll:true});
    box.addEventListener("keydown", event => {
      if (!event.isTrusted || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key==="Tab") {
        consume(event);
        const buttons=[...box.querySelectorAll("button")], index=buttons.indexOf(shadow.activeElement);
        buttons[(index+(event.shiftKey?-1:1)+buttons.length)%buttons.length].focus();
        return;
      }
      if (event.shiftKey) return;
      const action = {"n":"new","c":"copy"}[event.key];
      if (action) {consume(event);if (!event.repeat) activateChoice(action);}
    });
  }
  function activate(el) {
    escape();
    if (!targetRect(el)) return;
    const link = el.closest("a[href]");
    if (link && !/^(https?:|mailto:|tel:)$/i.test(link.protocol)) {link.focus();return;}
    if (K.typing(el) || el.matches('input, select, textarea, [type="submit"], [type="reset"]') || el.form) {
      el.focus(); return;
    }
    el.focus({preventScroll:true}); el.click();
  }
  function scroller(event) {
    let el = event.composedPath()[0];
    if (!(el instanceof HTMLElement) || el === document.body || el === document.documentElement) return window;
    while (el && el !== document.body) {
      if (el.scrollHeight > el.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
      el = el.parentElement;
    }
    return window;
  }
  function scroll(action,event) {
    const area=scroller(event);
    const pace = area === window ? innerHeight : area.clientHeight;
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    if (action === "top" || action === "bottom") area.scrollTo({top:action === "top" ? 0 : Number.MAX_SAFE_INTEGER,behavior});
    else area.scrollBy({top:({next:110,prev:-110,pageNext:pace*.85,pagePrev:-pace*.85})[action],behavior});
  }
  function consume(event) {event.preventDefault();event.stopImmediatePropagation();}
  window.addEventListener("keydown", event => {
    if (!event.isTrusted || event.defaultPrevented || event.isComposing || event.keyCode===229) return;
    const key = event.key;
    if (key === "Escape" && mode) {consume(event); if (mode==="linkMenu" || mode==="tabs") dismissMenu(); else escape();return;}
    if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === "KeyK") {
      if (event.repeat) return;
      consume(event);
      if (togglePending) return;
      togglePending=true;
      escape();
      browser.runtime.sendMessage({type:"keynav-toggle"}).then(() => {
        overlay();mode="notice";
        add("div","notice",active?`Navigator on across tabs · ${bindings.help} for shortcuts`:"Navigator paused across tabs").setAttribute("role","status");
        const notice=panel;setTimeout(() => {if(panel===notice) escape();},1500);
      }).catch(syncState).finally(() => {togglePending=false;});
      return;
    }
    if (mode==="tabs") {
      event.stopImmediatePropagation();
      pickerKey?.(event);
      return;
    }
    if (!active || event.altKey || event.ctrlKey || event.metaKey || event.composedPath().some(K.typing)) return;
    if (mode === "help" || mode === "linkMenu" || mode === "tabs") return;
    if (mode === "links" && key === bindings.linkActions) {
      consume(event); if (!event.repeat) showHints("actionHints");return;
    }
    if (mode==="fields" || mode==="links" || mode==="actionHints") {
      if (event.repeat) return;
      if (key === "Backspace") {consume(event);prefix=prefix.slice(0,-1);}
      else if (/^[a-z]$/.test(key)) {consume(event);prefix+=key;}
      else {if (key==="Tab") escape();return;}
      const valid = markers.filter(({label}) => label.startsWith(prefix));
      if (valid.length===1 && valid[0].label===prefix) {if (mode==="actionHints") showLinkActions(valid[0].el); else activate(valid[0].el);return;}
      if (!valid.length) prefix = "";
      for (const item of markers) item.badge.hidden=!item.label.startsWith(prefix);
      return;
    }
    const action=Object.keys(bindings).find(name=>bindings[name]===key);
    if (!action) return;
    if (event.repeat && ["hints","linkActions","tabSearch","back","forward","edit","help","top","bottom"].includes(action)) return;
    consume(event);
    if (action==="hints") showHints("links");
    else if (action==="linkActions") showHints("actionHints");
    else if (action==="tabSearch") showTabPicker();
    else if (action==="edit") showHints("fields");
    else if (action==="help") showHelp();
    else if (action==="back" || action==="forward") {
      escape();
      if (action==="back") window.history.back();
      else window.history.forward();
    }
    else {escape();scroll(action,event);}
  },true);
  for (const name of ["keypress","keyup","beforeinput","input","compositionstart","compositionupdate","compositionend","paste","copy","cut"]) {
    window.addEventListener(name,event=>{
      if (mode!=="tabs" || !event.composedPath().includes(panel)) return;
      event.stopImmediatePropagation();
      if (name==="input") pickerInput?.();
    },true);
  }
  window.addEventListener("click", event => {if(panel && !event.composedPath().includes(panel)) escape();}, true);
  function reposition() {
    if (mode!=="fields" && mode!=="links" && mode!=="actionHints") return;
    cancelAnimationFrame(refresh);
    refresh=requestAnimationFrame(()=>showHints(mode));
  }
  window.addEventListener("resize",reposition);
  window.addEventListener("scroll",reposition,true);
  window.addEventListener("pagehide",()=>{escape();active=false;stateRevision++;});
})();
