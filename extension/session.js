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
  if (message?.type === "keynav-open-picker") {
    const source=sender.tab;
    if (!Number.isInteger(source?.id) || !Number.isInteger(source.windowId)) return;
    return updates.then(async ()=>{
      if (!(await readActive())) return false;
      const tab=await browser.tabs.get(source.id);
      if (!tab.active || tab.windowId!==source.windowId) return false;
      const url=new URL(browser.runtime.getURL("picker.html"));
      url.searchParams.set("source",String(tab.id));
      await browser.windows.create({url:url.href,type:"popup",width:630,height:530,incognito:tab.incognito===true});
      return true;
    }).catch(()=>false);
  }
  if (message?.type === "keynav-list-tabs" || message?.type === "keynav-pick-tab") {
    const page=typeof sender.url==="string" ? new URL(sender.url) : null;
    const isPicker=page && page.href.split(/[?#]/,1)[0]===browser.runtime.getURL("picker.html");
    const sourceId=isPicker && page.searchParams.get("source");
    if (!/^[0-9]+$/.test(sourceId || "") || !Number.isInteger(sender.tab?.windowId)) return;
    return updates.then(async ()=>{
      if (!(await readActive())) return null;
      const [source,picker]=await Promise.all([browser.tabs.get(Number(sourceId)),browser.windows.get(sender.tab.windowId)]);
      if (source.incognito!==picker.incognito || picker.type!=="popup" || source.windowId===picker.id) return null;
      const tabs=(await browser.tabs.query({windowId:source.windowId,hidden:false})).sort((a,b)=>a.index-b.index);
      if (message.type==="keynav-pick-tab") {
        const target=tabs.find(tab=>tab.id===message.id);
        if (!target) return false;
        await browser.tabs.update(target.id,{active:true});
        await browser.windows.update(target.windowId,{focused:true});
        await browser.windows.remove(picker.id);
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
