"use strict";
const settings=document.getElementById("settings"), bindings=document.getElementById("bindings"), status=document.getElementById("status"), inputs={};
for (const [name,[key,description]] of Object.entries(KeyNav.actions)) {
  const label=document.createElement("label"), input=document.createElement("input");
  label.textContent=description;input.type="text";input.maxLength=1;input.required=true;
  input.spellcheck=false;input.autocomplete="off";input.value=key;
  inputs[name]=input;label.append(input);bindings.append(label);
}
const numberTabs=document.getElementById("numberTabs");
function populate(values) {for(const name of Object.keys(inputs)) inputs[name].value=values[name];}
browser.storage.local.get(["bindings","numberTabs"]).then(result=>{populate(KeyNav.load(result.bindings));numberTabs.checked=result.numberTabs===true;}).catch(()=>{status.textContent="Could not load shortcut settings.";});
async function save(candidate) {
  if (!KeyNav.valid(candidate)) {status.textContent="Each shortcut needs a different valid key.";return;}
  try {
    await browser.storage.local.set({bindings:candidate,numberTabs:numberTabs.checked});populate(candidate);
    status.textContent="Shortcuts saved.";
  } catch {status.textContent="Could not save shortcut settings.";}
}
settings.addEventListener("submit",event=>{
  event.preventDefault();save(Object.fromEntries(Object.entries(inputs).map(([name,input])=>[name,KeyNav.normalize(input.value)])));
});
document.getElementById("reset").addEventListener("click",()=>{numberTabs.checked=false;save({...KeyNav.defaults});});
document.getElementById("practice").addEventListener("click",()=>browser.tabs.create({url:browser.runtime.getURL("practice.html")}));
