"use strict";
const input=document.getElementById("query"), list=document.getElementById("results"), status=document.getElementById("status");
let tabs=[], matches=[], selected=0, pending=false;
function highlight() {
  for (const [i,row] of Array.from(list.children).entries()) row.setAttribute("aria-selected",String(i===selected));
  const row=list.children[selected];
  if (row) {input.setAttribute("aria-activedescendant",row.id);row.scrollIntoView({block:"nearest"});}
  else input.removeAttribute("aria-activedescendant");
}
function draw() {
  matches=KeyNav.matchingTabs(tabs,input.value);selected=0;list.replaceChildren();
  for (const [i,tab] of matches.entries()) {
    const row=document.createElement("div"), title=document.createElement("div"), site=document.createElement("div"), marker=document.createElement("span");
    row.id="tab-"+i;row.className="tab-row";row.setAttribute("role","option");
    title.className="tab-title";title.textContent=tab.title;
    site.className="tab-site";site.textContent=[tab.site,tab.active?"Current tab":""].filter(Boolean).join(" · ");
    marker.className="tab-selection";marker.textContent="↵";marker.setAttribute("aria-hidden","true");
    row.append(title,site,marker);list.append(row);
    row.addEventListener("click",event=>{if (event.isTrusted) choose(i);});
  }
  status.textContent=matches.length ? `${matches.length} ${matches.length===1?"tab":"tabs"}` : "No matching tabs";
  highlight();
}
async function choose(index) {
  const tab=matches[index];
  if (!tab || pending) return;
  pending=true;
  try {
    const ok=await browser.runtime.sendMessage({type:"keynav-pick-tab",id:tab.id});
    if (!ok) status.textContent="That tab is no longer available. Close and reopen tab search.";
  } catch {status.textContent="Could not switch tabs.";}
  finally {pending=false;}
}
input.addEventListener("input",draw);
input.addEventListener("keydown",event=>{
  if (!event.isTrusted || event.isComposing) return;
  if (event.key==="ArrowDown" || event.key==="ArrowUp") {
    event.preventDefault();
    if (matches.length) {selected=(selected+(event.key==="ArrowDown"?1:-1)+matches.length)%matches.length;highlight();}
  } else if (event.key==="Enter") {event.preventDefault();if (!event.repeat) choose(selected);}
});
async function closePicker() {
  const win=await browser.windows.getCurrent();
  if (win.type==="popup") await browser.windows.remove(win.id);
}
document.getElementById("close").addEventListener("click",closePicker);
window.addEventListener("keydown",event=>{
  if (event.isTrusted && !event.isComposing && event.key==="Escape") {event.preventDefault();closePicker();}
});
browser.runtime.sendMessage({type:"keynav-list-tabs"}).then(found=>{
  if (!Array.isArray(found)) {status.textContent="Could not read the tabs in the source window.";return;}
  tabs=found;draw();
}).catch(()=>{status.textContent="Could not read the tabs in the source window.";});
