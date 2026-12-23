"use strict";
browser.runtime.onMessage.addListener((message,sender) => {
  const id=sender.tab?.id;
  if (!Number.isInteger(id) || (message?.type !== "keynav-state" && message?.type !== "keynav-set")) return;
  const key = "tab-"+id;
  if (message.type === "keynav-set") return browser.storage.session.set({[key]:message.enabled===true});
  return browser.storage.session.get(key).then(result=>result[key]===true);
});
browser.tabs.onRemoved.addListener(id=>{browser.storage.session.remove("tab-"+id).catch(()=>{});});
