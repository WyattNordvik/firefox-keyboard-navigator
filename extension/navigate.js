(() => {
  "use strict";
  const K = globalThis.KeyNav;
  let bindings = {...K.defaults}, panel, shadow, mode, prefix = "", markers = [], scrollTimer, restoreFocus, hintScrollMode, pickerOpening=false;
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
  const controls = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="slider"], video, [tabindex]:not([tabindex="-1"])';
  const escape = () => {panel?.remove(); panel = shadow = mode = null; prefix = ""; markers = []; restoreFocus=hintScrollMode=null; clearTimeout(scrollTimer);};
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
      .hint,.notice,.guide{box-sizing:border-box;position:fixed;font:600 14px/1.44 system-ui,sans-serif;color:#eef7f4;background:#141b21;border:1px solid #415350;box-shadow:0 8px 30px #0007}
      .hint{padding:2px 5px;line-height:17px;min-width:24px;text-align:center;white-space:nowrap;color:#112b22;background:#a5f3d3;border-color:#245445;border-radius:6px;font:750 13px/17px ui-monospace,monospace;box-shadow:0 0 0 1px #101b17d9,0 2px 8px #0009}
      .notice{bottom:14px;left:50%;transform:translateX(-50%);padding:8px 13px;border-radius:12px;border-left:3px solid #a5f3d3;max-width:90vw;text-align:center}
      .guide{top:14px;right:14px;padding:17px;width:min(432px,calc(100vw - 28px));max-height:calc(100vh - 28px);overflow:auto;pointer-events:auto;background:linear-gradient(145deg,#213430 0,#141b21 56%);border-radius:16px}
      .guide h2{font:740 20px/1.2 system-ui;margin:0 0 8px;letter-spacing:-.025em}.guide p{margin:8px 0;color:#aec2bc}
      .guide .quick-start{border:1px solid #415350;border-left:3px solid #a5f3d3;border-radius:10px;padding:9px 11px;background:#141b21;margin:9px 0 13px}
      .guide .key-group{margin:13px 0 0;color:#a5f3d3;font:700 10px system-ui;text-transform:uppercase;letter-spacing:.12em}
      .guide dl{display:grid;grid-template-columns:minmax(33px,auto) 1fr;gap:5px 10px;align-items:center;margin:12px 0}
      .guide dt,.guide dd{margin:0;padding:4px 0}.guide dt{white-space:nowrap}.guide dd{border-bottom:1px solid #34444b;color:#eef7f4}
      .guide .tag{color:#aec2bc;margin-top:12px;font-size:12px}
      .guide button{padding:8px 11px;width:100%;text-align:left;background:#1a242b;color:#eef7f4;border:1px solid #415350;border-radius:9px;font:670 13px system-ui;cursor:pointer}
      .guide button:hover,.guide button:focus-visible{border-color:#a5f3d3;outline:1px solid #a5f3d3;outline-offset:2px}
      .guide p:first-of-type{overflow-wrap:anywhere}
      .eyebrow{color:#a5f3d3;font:700 10px system-ui;letter-spacing:.13em;text-transform:uppercase;margin:0 0 4px}
      kbd{display:inline-block;text-align:center;min-width:23px;padding:2px 5px;border-radius:5px;border:1px solid #415350;background:#1a242b;color:#a5f3d3;font:700 12px/1.25 ui-monospace,monospace}
      @media (forced-colors:active){.hint,.notice,.guide{border:1px solid CanvasText}.guide button:focus-visible{outline-color:Highlight}}
    `);
  }
  // Author components can put controls inside nested shadow trees. Do not
  // enter Firefox's own anonymous video/input UI; video gets its own controls.
  function authorRoot(el) {
    return el.shadowRoot ?? (el.localName.includes("-") ? el.openOrClosedShadowRoot : null);
  }
  function* queryControls(root, selector) {
    for (const el of root.querySelectorAll("*")) {
      if (el.matches(selector)) yield el;
      const nested = authorRoot(el);
      if (nested) yield* queryControls(nested,selector);
    }
  }
  function deepActive() {
    let el=document.activeElement;
    while (el) {
      const focused=authorRoot(el)?.activeElement;
      if (!focused || focused===el) return el;
      el=focused;
    }
    return null;
  }
  function composedParent(el) {
    return el.assignedSlot || el.parentElement || el.getRootNode().host || null;
  }
  function composedClosest(el,selector) {
    for (let node=el; node; node=composedParent(node)) if (node.matches(selector)) return node;
    return null;
  }
  function pointHits(el,x,y) {
    let hit=document.elementFromPoint(x,y);
    // A hit on a shadow control is initially reported as its outer host.
    while (hit && hit!==el) {
      const root=authorRoot(hit), inner=root?.elementFromPoint?.(x,y);
      if (!inner || inner===hit || inner.getRootNode()!==root && !inner.assignedSlot) break;
      hit=inner;
    }
    for (let node=hit; node; node=composedParent(node)) if (node===el) return true;
    return false;
  }
  function targetRect(el) {
    if (!el.isConnected || composedClosest(el,'[inert], [hidden], [aria-hidden="true"], [aria-disabled="true"]') || el.matches(":disabled")) return null;
    if (!(el instanceof HTMLElement)) return null;
    for (let node=el;node;node=composedParent(node)) if (getComputedStyle(node).opacity==="0") return null;
    const style = getComputedStyle(el);
    if (style.visibility !== "visible" || style.pointerEvents === "none") return null;
    for (const r of el.getClientRects()) {
      const left=Math.max(0,r.left), top=Math.max(0,r.top), right=Math.min(innerWidth,r.right), bottom=Math.min(innerHeight,r.bottom);
      if (right-left < 6 || bottom-top < 6) continue;
      const points = [[(right+left)/2,(bottom+top)/2],[left+3,top+3],[right-3,bottom-3],[left+3,bottom-3],[right-3,top+3]];
      if (points.some(([x,y]) => pointHits(el,x,y))) return {left,top};
    }
    return null;
  }
  function placeBadge(badge,{left,top},used) {
    const x=Math.min(innerWidth-(badge.textContent.includes(" · Video") ? 88 : 36),left+2);
    let y=Math.min(innerHeight-25,top+2);
    for (let n=0;n<8 && used.some(([a,b])=>Math.abs(a-x)<36 && Math.abs(b-y)<22);n++) y=(y+22)%Math.max(1,innerHeight-24);
    used.push([x,y]);
    badge.style.left=Math.max(0,x)+"px";badge.style.top=Math.max(0,y)+"px";
  }
  function showHints(kind) {
    escape(); mode = kind;
    const out = [];
    for (const el of queryControls(document,kind === "fields" ? fields : kind === "actionHints" ? "a[href]" : controls)) {
      if (kind === "actionHints" && !K.webAddress(el.href)) continue;
      if (el.matches('input[type="password"], input[type="file"], input[type="hidden"]')) continue;
      const r = targetRect(el);
      if (!r) continue;
      const parent = composedClosest(composedParent(el),controls);
      if (parent?.matches('a[href], button') && targetRect(parent)) continue;
      out.push({el, ...r});
    }
    out.sort((a,b) => a.top-b.top || a.left-b.left);
    overlay();
    const live = add("div", "notice", out.length ? `${out.length} targets · Type a mint label · Escape cancels` : "No visible targets here · Scroll and try again");
    live.setAttribute("role","status");
    const labels = K.labels(out.length);
    const used = [];
    markers = out.map(({el,left,top}, i) => {
      const badge = add("span", "hint", labels[i]);
      badge.setAttribute("aria-hidden","true");
      if (el instanceof HTMLVideoElement) badge.textContent += " · Video";
      placeBadge(badge,{left,top},used);
      return {el,badge,label:labels[i],visible:true};
    });
  }
  function showHelp() {
    escape(); mode = "help"; overlay();
    const guide = add("section", "guide");
    guide.setAttribute("role","dialog");
    guide.setAttribute("aria-label","Keyboard Navigator quick start");
    add("div","eyebrow","Navigator / Guide",guide);
    add("h2","","Keyboard Navigator",guide);
    const showKey=key=>/^[A-Z]$/.test(key) ? ["Shift",key] : [key.toUpperCase()];
    const intro=add("p","quick-start","",guide);
    intro.append("Press ");
    for (const [index,key] of showKey(bindings.hints).entries()) {
      if (index) intro.append(" + ");
      add("kbd","",key,intro);
    }
    intro.append(" and type the mint label next to the item you want.");
    function group(title,rows) {
      add("h3","key-group",title,guide);
      const list=add("dl","","",guide);
      for (const [keys,description] of rows) {
        const term=add("dt","","",list);
        keys.forEach((key,index)=>{if (index) term.append(" + ");add("kbd","",key,term);});
        add("dd","",description,list);
      }
    }
    const rows=names=>names.map(name=>[showKey(bindings[name]),K.actions[name][1]]);
    group("Links & tabs",rows(["hints","linkActions","tabSearch","back","forward"]));
    group("Move around",rows(["next","prev","pageNext","pagePrev","top","bottom"]));
    group("Typing & controls",[...rows(["edit","help"]),[["Alt","Shift","K"],"Toggle Navigator (Option on Mac)"],[["Esc"],"Close the active menu"]]);
    add("p","tag","Use a Video hint for play, pause, mute, and seeking. Typing in a field uses the website’s normal keys.",guide);
    const close = add("button","","Close shortcut guide",guide);
    close.type="button"; close.addEventListener("click",escape);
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
    add("div","eyebrow","Navigator / Link",box);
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
  function showVideoActions(video) {
    const previous=deepActive();
    overlay(); mode="videoMenu";restoreFocus=previous;
    const box=add("section","guide",null);
    box.setAttribute("role","dialog");box.setAttribute("aria-label","Video controls");
    add("div","eyebrow","Navigator / Media",box);
    add("h2","","Video controls",box);
    const status=add("p","","",box);status.setAttribute("role","status");
    const buttons=new Map();
    const refresh=()=>{
      if (mode!=="videoMenu") return;
      buttons.get("play").textContent=video.paused?"Play":"Pause";
      buttons.get("mute").textContent=video.muted?"Unmute (M)":"Mute (M)";
      buttons.get("back").disabled=buttons.get("forward").disabled=!video.seekable.length;
    };
    const act=choice=>{
      if (!video.isConnected) {dismissMenu();return;}
      status.textContent="";
      if (choice==="close") {dismissMenu();return;}
      if (choice==="play") {
        if (video.paused) video.play().then(refresh,()=>{status.textContent="This player could not start.";});
        else video.pause();
      } else if (choice==="mute") video.muted=!video.muted;
      else if (video.seekable.length) {
        const ranges=video.seekable;const wanted=video.currentTime+(choice==="back"?-5:5);
        let target=ranges.start(0);
        for (let i=0;i<ranges.length;i++) {
          const candidate=Math.max(ranges.start(i),Math.min(wanted,ranges.end(i)));
          if (Math.abs(candidate-wanted)<Math.abs(target-wanted)) target=candidate;
        }
        video.currentTime=target;
      }
      refresh();
    };
    for (const [id,title] of [["play","Play"],["back","Back 5 seconds (←)"],["forward","Forward 5 seconds (→)"],["mute","Mute (M)"],["close","Close (Esc)"]]) {
      const button=add("button","",title,add("p","","",box));button.type="button";
      button.addEventListener("click",()=>act(id));buttons.set(id,button);
    }
    box.addEventListener("keydown", event=>{
      if (!event.isTrusted || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key==="Tab") {
        consume(event);
        const list=[...buttons.values()].filter(button=>!button.disabled), i=list.indexOf(shadow.activeElement);
        list[(i+(event.shiftKey?-1:1)+list.length)%list.length]?.focus();
        return;
      }
      if (event.shiftKey) return;
      const choice={ArrowLeft:"back",ArrowRight:"forward",m:"mute"}[event.key];
      if (choice) {consume(event);if (!event.repeat) act(choice);}
    });
    refresh();buttons.get("play").focus({preventScroll:true});
  }
  function activate(el) {
    escape();
    if (!targetRect(el)) return;
    if (el instanceof HTMLVideoElement) {showVideoActions(el);return;}
    const link = composedClosest(el,"a[href]");
    if (link && !/^(https?:|mailto:|tel:)$/i.test(link.protocol)) {link.focus();return;}
    if (K.typing(el) || el.matches('input, select, textarea, [role="slider"], [type="submit"], [type="reset"]') || el.form) {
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
    if (key === "Escape" && mode) {consume(event); if (mode==="linkMenu" || mode==="videoMenu") dismissMenu(); else escape();return;}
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
    if (!active || event.altKey || event.ctrlKey || event.metaKey || event.composedPath().some(K.typing) || K.typing(deepActive())) return;
    if (mode === "help" || mode === "linkMenu" || mode === "videoMenu") return;
    if (mode === "links" && key === bindings.linkActions) {
      consume(event); if (!event.repeat) showHints("actionHints");return;
    }
    if (mode==="fields" || mode==="links" || mode==="actionHints") {
      if (event.repeat) return;
      if (hintScrollMode && (/^[a-z]$/.test(key) || key==="Backspace")) {
        consume(event);
        repositionMarkers();
      }
      if (key === "Backspace") {consume(event);prefix=prefix.slice(0,-1);}
      else if (/^[a-z]$/.test(key)) {consume(event);prefix+=key;}
      else {if (key==="Tab") escape();return;}
      const valid = markers.filter(({label,visible}) => visible && label.startsWith(prefix));
      if (valid.length===1 && valid[0].label===prefix) {if (mode==="actionHints") showLinkActions(valid[0].el); else activate(valid[0].el);return;}
      if (!valid.length) prefix = "";
      for (const item of markers) item.badge.hidden=!item.visible || !item.label.startsWith(prefix);
      return;
    }
    const action=Object.keys(bindings).find(name=>bindings[name]===key);
    if (!action) return;
    if (event.repeat && ["hints","linkActions","tabSearch","back","forward","edit","help","top","bottom"].includes(action)) return;
    consume(event);
    if (action==="hints") showHints("links");
    else if (action==="linkActions") showHints("actionHints");
    else if (action==="tabSearch") {
      if (pickerOpening) return;
      escape();pickerOpening=true;
      browser.runtime.sendMessage({type:"keynav-open-picker"}).then(opened=>{
        if (!opened && active && !mode) notify("Could not open tab search");
      }).catch(()=>{if (active && !mode) notify("Could not open tab search");}).finally(()=>{pickerOpening=false;});
    }
    else if (action==="edit") showHints("fields");
    else if (action==="help") showHelp();
    else if (action==="back" || action==="forward") {
      escape();
      if (action==="back") window.history.back();
      else window.history.forward();
    }
    else {escape();scroll(action,event);}
  },true);
  window.addEventListener("click", event => {if(panel && !event.composedPath().includes(panel)) escape();}, true);
  function repositionMarkers() {
    const used=[];
    for (const item of markers) {
      const rect=targetRect(item.el);
      item.visible=!!rect;item.badge.style.visibility="";
      item.badge.hidden=!rect || !item.label.startsWith(prefix);
      if (rect && !item.badge.hidden) placeBadge(item.badge,rect,used);
    }
    hintScrollMode=null;clearTimeout(scrollTimer);
  }
  function reposition() {
    if (mode!=="fields" && mode!=="links" && mode!=="actionHints") return;
    if (!hintScrollMode) for (const item of markers) item.badge.style.visibility="hidden";
    hintScrollMode=mode;
    clearTimeout(scrollTimer);
    const owner=panel;
    scrollTimer=setTimeout(()=>{
      if (owner!==panel) return;
      if (prefix) repositionMarkers();
      else showHints(hintScrollMode);
    },140);
  }
  window.addEventListener("resize",reposition);
  window.addEventListener("scroll",reposition,true);
  window.addEventListener("pagehide",()=>{escape();active=false;stateRevision++;});
})();
