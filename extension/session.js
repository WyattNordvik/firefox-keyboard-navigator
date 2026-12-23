"use strict";
const readActive = () => browser.storage.session.get("active").then(state => state.active === true);
let updates = Promise.resolve();

async function notifyPages(active) {
  const message = {type:"keynav-changed", active};
  const tabs = await browser.tabs.query({});
  await Promise.allSettled([
    browser.runtime.sendMessage(message),
    ...tabs.filter(tab => Number.isInteger(tab.id)).map(tab => browser.tabs.sendMessage(tab.id,message))
  ]);
}

browser.runtime.onMessage.addListener((message,sender) => {
  if (sender.id !== browser.runtime.id) return;
  if (message?.type === "keynav-list-tabs" || message?.type === "keynav-pick-tab") {
    const source=sender.tab;
    if (!Number.isInteger(source?.id) || !Number.isInteger(source.windowId)) return;
    return updates.then(async ()=>{
      if (!(await readActive())) return null;
      const tabs=(await browser.tabs.query({windowId:source.windowId,hidden:false})).sort((a,b)=>a.index-b.index);
      if (!tabs.some(tab=>tab.id===source.id && tab.active)) return null;
      if (message.type === "keynav-pick-tab") {
        const target=tabs.find(tab=>tab.id===message.id);
        if (!target) return false;
        if (source.id!==target.id) await browser.tabs.update(target.id,{active:true});
        return true;
      }
      return tabs.map(tab=>{
        let site="";
        try {site=new URL(tab.url).hostname;} catch {}
        return {id:tab.id,title:tab.title || "Untitled tab",site,active:tab.id===source.id};
      });
    }).catch(()=>null);
  }
  if (message?.type === "keynav-open-background") {
    const url = typeof message.address === "string" && KeyNav.webAddress(message.address);
    const source = sender.tab;
    if (!url || !Number.isInteger(source?.id) || !Number.isInteger(source.windowId)) return Promise.resolve(false);
    return browser.tabs.create({url, active:false, windowId:source.windowId, openerTabId:source.id})
      .then(() => true, () => false);
  }
  if (message?.type === "keynav-copy") {
    const address = typeof message.address === "string" && KeyNav.webAddress(message.address);
    if (!address) return Promise.resolve(false);
    return navigator.clipboard.writeText(address).then(() => true, () => false);
  }
  if (message?.type === "keynav-state") return updates.then(readActive);
  if (message?.type !== "keynav-toggle") return;
  const next = updates.then(async () => {
    const active = !(await readActive());
    await browser.storage.session.set({active});
    await notifyPages(active);
    return active;
  });
  updates = next.catch(() => {});
  return next;
});
