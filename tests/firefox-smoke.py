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
            archive.write(path,path.name)
    with socket.socket() as probe:
        probe.bind(("127.0.0.1",0))
        port=probe.getsockname()[1]
    (profile/"user.js").write_text(f'user_pref("marionette.port", {port});\n'
                                   'user_pref("browser.newtabpage.enabled", false);\n'
                                   'user_pref("app.update.auto", false);\n'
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
                print("Passed: core navigation, separate popup window, and stable labels after scrolling with a partly typed hint.")
        finally:
            server.shutdown()
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
