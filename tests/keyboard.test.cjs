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
test("manifest only requests storage and normal web pages",()=>{
  const manifest=JSON.parse(fs.readFileSync("extension/manifest.json","utf8"));
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual(manifest.permissions,["storage"]);
  assert.deepEqual(manifest.content_scripts[0].matches,["https://*/*","http://*/*"]);
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.required,["none"]);
  for (const file of [...manifest.background.scripts,...manifest.content_scripts[0].js,manifest.options_ui.page]) assert.ok(fs.existsSync("extension/"+file),file);
});
