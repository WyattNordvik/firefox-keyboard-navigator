"""Run with an installed Firefox; uses a throwaway profile and a local fixture."""
import contextlib
import http.server
import json
import os
import platform
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import zipfile

root = Path(__file__).resolve().parents[1]
firefox = os.environ.get("FIREFOX") or shutil.which("firefox") or "/Applications/Firefox.app/Contents/MacOS/firefox"

class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"""<!doctype html><title>Keyboard fixture</title><h1>Test targets</h1>
        <button id="sample">Sample</button><input id="field" type="text">
        <script>sample.addEventListener('click',()=>document.body.dataset.clicked='yes');
        window.addEventListener('keydown',e=>{if(e.key==='i') document.body.dataset.siteSawSearchKey='yes'},true)</script>
        <a id="actionLink" href="/destination">Action link</a> <a id="otherLink" href="/other-destination">Second link</a><div style="height:2200px"></div><a href="/next">Far away</a>"""
        if self.path=="/already-open":
            body=body.replace(b"<title>Keyboard fixture",b"<title>Different test destination")
        if self.path=="/hint-stability":
            links="".join(f'<a style="display:inline-block;margin-right:8px" href="/stable-{i}">Item {i}</a>' for i in range(30))
            body=(f'<!doctype html><title>Stable hints</title><div style="height:32px"></div><main>{links}</main><div style="height:2000px"></div>').encode()
        if self.path=="/media":
            body=b"""<!doctype html><title>Embedded media fixture</title>
            <style>body{margin:16px} video{display:block;margin-top:30px;background:#25254b;width:360px;height:200px}</style>
            <test-gallery></test-gallery>
            <video id="movie" playsinline controls></video>
            <script>
            customElements.define("test-gallery",class extends HTMLElement {
              connectedCallback(){
                const root=this.attachShadow({mode:"closed"});
                root.innerHTML='<div id="wrap"><test-arrows></test-arrows><span id="slide">Slide 2</span></div>';
                const field=document.createElement("input");
                field.type="text"; field.id="closed-field";
                field.addEventListener("input",()=>document.body.dataset.typed=field.value);
                root.append(field);
                const output=root.querySelector("#slide");
                let n=2;
                root.addEventListener("slide-step",e=>{
                  n+=e.detail;output.textContent="Slide "+n;document.body.dataset.slide=n;
                });
                document.body.dataset.slide=n;
              }
            });
            customElements.define("test-arrows",class extends HTMLElement {
              connectedCallback(){
                const root=this.attachShadow({mode:"open"});
                root.innerHTML='<button id="prev">Previous</button> <button id="next">Next</button> <button id="blocked" disabled>Disabled</button> <button id="hidden" style="opacity:0">Hidden</button><span style="display:inline-block;position:relative"><button id="covered">Covered</button><span style="position:absolute;inset:0;background:#fff"></span></span>';
                for(const [id,amount] of [["prev",-1],["next",1]]) root.getElementById(id).onclick=()=>{
                   this.dispatchEvent(new CustomEvent("slide-step",{detail:amount,bubbles:true}));
                };
              }
            });
            const c=document.createElement("canvas"); c.width=80;c.height=45;
            const ctx=c.getContext("2d");ctx.fillStyle="#385c91";ctx.fillRect(0,0,80,45);
            const stream=c.captureStream(12);
            let x=0; setInterval(()=>{ctx.fillStyle="#385c91";ctx.fillRect(0,0,80,45);ctx.fillStyle="#a5f3d3";ctx.fillRect(x++%75,9,8,8)},83);
            const movie=document.getElementById("movie"); movie.srcObject=stream;
            </script>"""
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, message, *args):
        pass

with tempfile.TemporaryDirectory(prefix="keynav-firefox-") as directory, http.server.ThreadingHTTPServer(("127.0.0.1",0),Fixture) as server:
    base=Path(directory)
    profile=base/"profile"
    profile.mkdir()
    with zipfile.ZipFile(base/"keynav.xpi","w") as archive:
        for path in sorted((root/"extension").iterdir()):
            if path.name=="navigate.js" and os.environ.get("KEYNAV_TEST_TRACE"):
                source=path.read_text()
                marker="    out.sort((a,b) => a.top-b.top || a.left-b.left);"
                source=source.replace(marker,marker+"""
    document.documentElement.dataset.keynavTrace=JSON.stringify(out.map(({el,left,top},i)=>[
      K.labels(out.length)[i], el.localName, el.id, el.getAttribute('aria-label') || el.getAttribute('title'), el.textContent?.trim().slice(0,45),left,top,el.getRootNode().host?.localName || null
    ]));
    document.documentElement.dataset.keynavRoots=JSON.stringify([...queryControls(document, "test-gallery, test-arrows, shreddit-gallery-carousel, shreddit-player, button")]
      .filter(el=>el.localName!=="button" || el.getRootNode()!==document)
      .map(el=>[el.localName,el.id,!!authorRoot(el),typeof authorRoot(el)?.elementFromPoint,
        el.getRootNode().host?.localName,el.getBoundingClientRect().x,el.getBoundingClientRect().y,
        !!targetRect(el)]).slice(0,50));
""")
                archive.writestr(path.name,source)
            else:
                archive.write(path,path.name)
    with socket.socket() as probe:
        probe.bind(("127.0.0.1",0))
        port=probe.getsockname()[1]
    (profile/"user.js").write_text(f'user_pref("marionette.port", {port});\n'
                                   'user_pref("browser.newtabpage.enabled", false);\n'
                                   'user_pref("app.update.auto", false);\n'
                                   'user_pref("media.autoplay.default", 5);\n'
                                   'user_pref("browser.shell.checkDefaultBrowser", false);\n')
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f"http://127.0.0.1:{server.server_port}"
    with (base/"firefox.log").open("w+") as log:
        proc=subprocess.Popen([firefox,"--headless","--no-remote","--profile",str(profile),"--marionette","about:blank"],
                              stdout=log,stderr=subprocess.STDOUT)
        try:
            for _ in range(100):
                try:
                    channel=socket.create_connection(("127.0.0.1",port),timeout=1)
                    break
                except OSError:
                    time.sleep(.2)
            else:
                log.seek(0)
                raise RuntimeError("Could not connect to isolated Firefox: "+log.read())
            with contextlib.closing(channel):
                channel.settimeout(15)
                stream=channel.makefile("rb")
                def receive():
                    size=b""
                    while (digit:=stream.read(1)) != b":":
                        if not digit:
                            raise EOFError("Firefox closed connection")
                        size+=digit
                    return json.loads(stream.read(int(size)))
                receive()
                sequence=0
                def call(name, **params):
                    global sequence
                    sequence+=1
                    packet=json.dumps([0,sequence,name,params]).encode()
                    channel.sendall(str(len(packet)).encode()+b":"+packet)
                    _, ident,error,data=receive()
                    assert ident==sequence
                    if error:
                        raise RuntimeError(f"{name}: {error}")
                    return data
                def evaluate(script):
                    return call("WebDriver:ExecuteScript",script=script,args=[])["value"]
                def keys(key, modifiers=()):
                    keydown=lambda value:{"type":"keyDown","value":value}
                    keyup=lambda value:{"type":"keyUp","value":value}
                    actions=[*map(keydown,modifiers),keydown(key),keyup(key),*map(keyup,reversed(modifiers))]
                    call("WebDriver:PerformActions",actions=[{"type":"key","id":"smoke-keyboard","actions":actions}])
                    call("WebDriver:ReleaseActions")
                call("WebDriver:NewSession",capabilities={"alwaysMatch":{}})
                received=call("Addon:Install",path=str(base/"keynav.xpi"),temporary=True)
                print("Temporary install:",received,flush=True)
                call("WebDriver:Navigate",url=url)
                first=call("WebDriver:GetWindowHandle")["value"]
                second=call("WebDriver:NewWindow",type="tab")["handle"]
                call("WebDriver:SwitchToWindow",handle=second)
                call("WebDriver:Navigate",url=url+"/already-open")
                call("WebDriver:SwitchToWindow",handle=first)
                time.sleep(.4)
                keys("f")
                assert evaluate("return document.documentElement.children.length") == 2
                keys("K",("\ue00a","\ue008"))
                time.sleep(.2)
                assert evaluate("return document.documentElement.children.length") == 3
                keys("f")
                keys("a")
                assert evaluate("return document.body.dataset.clicked") == "yes"
                keys("i")
                keys("a")
                for value in "fjk":
                    keys(value)
                assert evaluate("return document.querySelector('input').value") == "fjk"
                evaluate("document.activeElement.blur()")
                keys("d")
                time.sleep(.6)
                assert evaluate("return scrollY") > 100
                keys("?")
                assert evaluate("return document.documentElement.children.length") == 3
                keys("\ue00c")
                assert evaluate("return document.documentElement.children.length") == 2
                evaluate("document.querySelector('#actionLink').focus()")
                keys("F",("\ue008",))
                assert evaluate("return document.documentElement.children.length") == 3
                keys("a")
                keys("\ue00c")
                assert evaluate("return document.activeElement.id") == "actionLink"
                keys("F",("\ue008",))
                keys("s")
                keys("c")
                time.sleep(.3)
                assert evaluate("return document.documentElement.children.length") == 3
                keys("\ue00c")
                evaluate("const field=document.querySelector('#field'); field.value=''; field.focus()")
                paste_modifier = "\ue03d" if platform.system() == "Darwin" else "\ue009"
                keys("v",(paste_modifier,))
                assert evaluate("return document.querySelector('#field').value") == url+"/other-destination"
                evaluate("document.activeElement.blur()")
                keys("F",("\ue008",))
                keys("a")
                keys("n")
                time.sleep(.3)
                assert evaluate("return document.visibilityState") == "visible"
                assert evaluate("return location.pathname") == "/"
                handles=call("WebDriver:GetWindowHandles")
                handles=handles["value"] if isinstance(handles,dict) else handles
                new_handle=next(handle for handle in handles if handle not in (first,second))
                call("WebDriver:SwitchToWindow",handle=new_handle)
                assert evaluate("return location.pathname") == "/destination"
                call("WebDriver:CloseWindow")
                call("WebDriver:SwitchToWindow",handle=first)
                call("WebDriver:Navigate",url=url+"/next")
                time.sleep(.4)
                keys("f")
                assert evaluate("return document.documentElement.children.length") == 3
                keys("\ue00c")
                keys("H",("\ue008",))
                for _ in range(20):
                    if evaluate("return location.pathname") == "/": break
                    time.sleep(.1)
                assert evaluate("return location.pathname") == "/"
                time.sleep(.3)
                keys("L",("\ue008",))
                for _ in range(20):
                    if evaluate("return location.pathname") == "/next": break
                    time.sleep(.1)
                assert evaluate("return location.pathname") == "/next"
                call("WebDriver:SwitchToWindow",handle=second)
                keys("f")
                assert evaluate("return document.documentElement.children.length") == 3
                third=call("WebDriver:NewWindow",type="tab")["handle"]
                call("WebDriver:SwitchToWindow",handle=third)
                call("WebDriver:Navigate",url=url+"/new-tab")
                time.sleep(.4)
                keys("f")
                assert evaluate("return document.documentElement.children.length") == 3
                keys("K",("\ue00a","\ue008"))
                time.sleep(.2)
                for handle in (first,second):
                    call("WebDriver:SwitchToWindow",handle=handle)
                    assert evaluate("return document.documentElement.children.length") == 2
                    keys("f")
                    assert evaluate("return document.documentElement.children.length") == 2
                call("WebDriver:SwitchToWindow",handle=first)
                keys("K",("\ue00a","\ue008"))
                time.sleep(.25)
                keys("2",("\ue00a",))
                assert evaluate("return document.visibilityState") == "visible"
                original=call("WebDriver:GetWindowHandles")
                original=set(original["value"] if isinstance(original,dict) else original)
                keys("T",("\ue008",))
                for _ in range(25):
                    handles=call("WebDriver:GetWindowHandles")
                    added=set(handles["value"] if isinstance(handles,dict) else handles)-original
                    if added: break
                    time.sleep(.1)
                assert len(added)==1
                assert evaluate("return document.documentElement.children.length") == 2
                call("WebDriver:SwitchToWindow",handle=added.pop())
                call("WebDriver:CloseWindow")
                call("WebDriver:SwitchToWindow",handle=first)
                call("WebDriver:Navigate",url=url+"/hint-stability")
                time.sleep(.35)
                keys("f")
                keys("a")
                evaluate("""
                    const added=document.createElement('a'); added.href='/unexpected';
                    added.textContent='New item';
                    Object.assign(added.style,{position:'absolute',left:'8px',top:'12px'});
                    document.querySelector('main').prepend(added);
                    window.scrollTo(0,5);
                """)
                time.sleep(.35)
                keys("a")
                for _ in range(20):
                    if evaluate("return location.pathname") == "/stable-0": break
                    time.sleep(.1)
                assert evaluate("return location.pathname") == "/stable-0"
                call("WebDriver:Navigate",url=url+"/media")
                time.sleep(.45)
                def pick(letter):
                    keys("f")
                    assert evaluate("return document.documentElement.children.length") == 3
                    if os.environ.get("KEYNAV_TEST_TRACE"):
                        print("Visible candidates:",evaluate("return document.documentElement.dataset.keynavTrace"),flush=True)
                        print("Root candidates:",evaluate("return document.documentElement.dataset.keynavRoots"),flush=True)
                    keys(letter)
                pick("s")
                assert evaluate("return document.body.dataset.slide") == "3", "Nested gallery next did not activate"
                pick("a")
                assert evaluate("return document.body.dataset.slide") == "2", "Nested gallery previous did not activate"
                pick("f")
                assert evaluate("return document.documentElement.children.length") == 3, "Video hint did not open the media menu"
                assert evaluate("return document.querySelector('video').paused") is True
                keys("\ue007")
                for _ in range(20):
                    if not evaluate("return document.querySelector('video').paused"): break
                    time.sleep(.1)
                assert evaluate("return document.querySelector('video').paused") is False
                keys("m")
                assert evaluate("return document.querySelector('video').muted") is True
                keys("\ue007")
                assert evaluate("return document.querySelector('video').paused") is True
                keys("\ue00c")
                assert evaluate("return document.documentElement.children.length") == 2
                keys("i")
                keys("a")
                for letter in "fjkm": keys(letter)
                assert evaluate("return document.body.dataset.typed") == "fjkm", "Closed-root text input lost its keystrokes"
                print("Passed: nested open/closed gallery arrows, excluded disabled/hidden/covered controls, and silent video play, mute, pause, and Escape.")
                print("Passed: core navigation, separate popup window, and stable labels after scrolling with a partly typed hint.")
                if os.environ.get("KEYNAV_LIVE_GALLERY"):
                    call("WebDriver:Navigate",url=os.environ["KEYNAV_LIVE_GALLERY"])
                    time.sleep(4)
                    print("Live page:",evaluate("return document.title"),flush=True)
                    keys("f")
                    candidates=evaluate("return JSON.parse(document.documentElement.dataset.keynavTrace || '[]')")
                    roots=evaluate("return JSON.parse(document.documentElement.dataset.keynavRoots || '[]')")
                    def arrow(items,name):
                        found=[row[0] for row in items if row[7]=="gallery-carousel" and row[3]==name]
                        assert len(found)==1, (name,items)
                        return found[0]
                    for k in arrow(candidates,"Next page"): keys(k)
                    time.sleep(.65)
                    keys("f")
                    advanced=evaluate("return JSON.parse(document.documentElement.dataset.keynavTrace || '[]')")
                    previous=[row[0] for row in advanced if row[7]=="gallery-carousel" and row[3] in ("Previous page","Previous")]
                    assert len(previous)==1, ["Previous arrow missing after navigating", [row for row in advanced if row[7]=="gallery-carousel"]]
                    for k in previous[0]: keys(k)
                    time.sleep(.65)
                    keys("f")
                    returned=evaluate("return JSON.parse(document.documentElement.dataset.keynavTrace || '[]')")
                    assert not any(row[7]=="gallery-carousel" and row[3] in ("Previous page","Previous") for row in returned), "Previous did not return to first slide"
                    print("Passed live Reddit post: Next activated the gallery, and Previous returned to its initial slide.",flush=True)
                    if os.environ.get("KEYNAV_LIVE_VIDEO"):
                        call("WebDriver:Navigate",url=os.environ["KEYNAV_LIVE_VIDEO"])
                        time.sleep(4)
                        print("Live video page:",evaluate("return document.title"),flush=True)
                        keys("f")
                        video=evaluate("return JSON.parse(document.documentElement.dataset.keynavTrace || '[]').filter(row=>row[1]==='video' || /play|pause|mute|slider/i.test(row[3]||''))")
                        print("Live video hints:",video,flush=True)
                        hints=[row[0] for row in video if row[1]=="video"]
                        assert hints, "No Video hint on the live Reddit video"
                        for k in hints[0]: keys(k)
                        assert evaluate("return document.documentElement.lastElementChild.tagName")=="DIV", "No media menu after choosing the video"
                        keys("\ue00c")
                        print("Passed live Reddit video hint discovery and activation without playing the video.",flush=True)
        finally:
            server.shutdown()
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
