const test=require("node:test"), assert=require("node:assert/strict");
const K=require("../extension/keys.js");
const fs=require("node:fs");
test("defaults and custom bindings",()=>{
  assert.equal(K.valid(K.defaults),true);
  const rebinding={...K.defaults,hints:"b"};
  assert.deepEqual(K.load(rebinding),rebinding);
  for (const hints of ["j","Alt+F","",null,"é","ff"]) {
    assert.deepEqual(K.load({...K.defaults,hints}),K.defaults);
  }
  assert.equal(K.normalize("G"),"G");
});
test("hint labels are deterministic and prefix-free",()=>{
  for (const n of [0,1,25,26,27,200,676,677]) {
    const labels=K.labels(n);
    assert.equal(labels.length,n);
    assert.equal(new Set(labels).size,n);
    assert.equal(new Set(labels.map(label=>label.length)).size,n?1:0);
    assert.deepEqual(K.labels(n),labels);
  }
});
test("editable target detection",()=>{
  assert.equal(K.typing({isContentEditable:true}),true);
  assert.equal(K.typing({closest:()=>({})}),true);
  assert.equal(K.typing({closest:()=>null}),false);
  assert.equal(K.typing(undefined),false);
});
test("manifest requests storage, clipboard writing, and tab metadata, not history",()=>{
  const manifest=JSON.parse(fs.readFileSync("extension/manifest.json","utf8"));
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual(manifest.permissions,["storage","clipboardWrite","tabs"]);
  assert.deepEqual(manifest.content_scripts[0].matches,["https://*/*","http://*/*"]);
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.required,["none"]);
  for (const file of [...manifest.background.scripts,...manifest.content_scripts[0].js,manifest.options_ui.page]) assert.ok(fs.existsSync("extension/"+file),file);
});
test("link action addresses and binding upgrades",()=>{
  const {linkActions,back,forward,...legacy}=K.defaults;
  assert.equal(K.load(legacy).back,"H");
  assert.equal(K.load(legacy).forward,"L");
  assert.equal(K.load({...legacy,top:"H"}).top,"H");
  assert.notEqual(K.load({...legacy,top:"H"}).back,"H");
  assert.equal(K.load(legacy).linkActions,"F");
  assert.equal(K.load({...legacy,hints:"F"}).hints,"F");
  assert.notEqual(K.load({...legacy,hints:"F"}).linkActions,"F");
  assert.equal(K.webAddress("https://example.com/test"),"https://example.com/test");
  for (const url of ["javascript:alert(1)","data:text/html,example","https://user:pass@example.com","about:config","/relative"]) assert.equal(K.webAddress(url),null);
});
test("tab search matches title and site without changing tab order",()=>{
  const tabs=[{title:"Dune sequel",site:"imdb.com"},{title:"Dune trailer",site:"youtube.com"},{title:"Local news",site:"youtube.com"}];
  assert.deepEqual(K.matchingTabs(tabs," YOUTUBE  Dune "),[tabs[1]]);
  assert.deepEqual(K.matchingTabs(tabs,""),tabs);
  assert.deepEqual(K.matchingTabs(tabs,"not found"),[]);
  const {tabSearch,...old}=K.defaults;
  assert.equal(K.load({...old,hints:"T"}).hints,"T");
  assert.notEqual(K.load({...old,hints:"T"}).tabSearch,"T");
});
