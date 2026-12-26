"""Actual Sound Garden + Nonogram, synthetic Spotify metadata and playback events.
No Spotify login, external playback, audio requests or personal save.
"""
import functools
import http.server
from pathlib import Path
import re
import threading
import unittest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
html=(ROOT/"index.html").read_text()
html=re.sub(r"<script\b[^>]*>.*?</script>","",html,flags=re.S)
html=re.sub(r"<link\b[^>]*>","",html)
MOCK=r"""
window.sgQA={connected:true,ready:true,activeTrack:null,lastPlayback:null,played:[],added:[],needsGesture:false,failPlaylist:false};
const notify=()=>window.dispatchEvent(new CustomEvent('life-rpg:spotify-change'));
window.LifeRPGSpotifyBridge={
 state:()=>({connected:sgQA.connected,ready:sgQA.ready,activeTrack:sgQA.activeTrack,lastPlayback:sgQA.lastPlayback}),
 redirect:()=>location.origin+'/',clientId:()=>'',ready:Promise.resolve(),embedUrl:()=> 'about:blank',
 play:async t=>{sgQA.played.push(t.spotifyTrackId);if(sgQA.needsGesture){sgQA.needsGesture=false;return {needsGesture:true};}
 sgQA.activeTrack={id:t.spotifyTrackId,title:t.title,artist:t.artist};
 sgQA.lastPlayback={paused:false,track_window:{current_track:{id:t.spotifyTrackId,name:t.title,artists:[{name:t.artist}]}}};notify();return {needsGesture:false};},
 toggle:async()=>{if(sgQA.lastPlayback){sgQA.lastPlayback.paused=!sgQA.lastPlayback.paused;notify();}},
 addToPlaylist:async(url,t)=>{sgQA.added.push(t.spotifyTrackId);await new Promise(r=>setTimeout(r,80));if(sgQA.failPlaylist)throw Error('Synthetic playlist rejection');},
 api:async()=>{throw Error('Unexpected online catalog call');}
};
"""
HTML=html.replace("</body>", '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/sound-garden.css">'
 '<style>#mobileCloudGate,.view:not(.active),.hidden{display:none!important}.life-rpg-hydrating body{visibility:visible!important}</style>'
 '<script src="/data/quests.js"></script><script src="/pako.min.js"></script><script src="/app.js"></script>'
 '<script src="/training-focus.js"></script><script src="/data/nonogram-levels.js"></script><script src="/data/nonogram-levels-chapter2.js"></script><script src="/nonogram.js"></script>'
 '<script>'+MOCK+'</script><script src="/sound-garden.js"></script></body>')

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
    def do_GET(self):
        if self.path=="/":
            body=HTML.encode();self.send_response(200);self.send_header("Content-Type","text/html");self.end_headers();self.wfile.write(body);return
        super().do_GET()

class MiniPlayerTest(unittest.TestCase):
    def test_puzzle_and_multiple_discoveries(self):
        server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Handler,directory=ROOT))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.server_close);self.addCleanup(server.shutdown)
        origin=f"http://127.0.0.1:{server.server_port}/"
        with sync_playwright() as pw:
            browser=pw.chromium.launch()
            p=browser.new_page(viewport={"width":390,"height":844})
            errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
            p.route("**/*",lambda r:r.continue_() if r.request.url.startswith(origin) or r.request.url.startswith("about:") else r.abort())
            p.goto(origin)
            p.evaluate("""() => {
              const m=LifeRPGSoundGarden.getData(), artistId='A'.repeat(22);
              const track=(i,id)=>({key:'fixture::song '+i,title:'Fixture '+i,artist:'Fixture',artistKey:'fixture',spotifyArtistId:artistId,spotifyTrackId:id,album:'Synthetic'});
              window.t0=track(0,'0'.repeat(22));
              m.artists=[{key:'fixture',name:'Fixture',spotifyArtistId:artistId}];
              m.current=t0; m.catalog.fixture=[t0,track(1,'1'.repeat(22)),track(2,'2'.repeat(22)),track(3,'3'.repeat(22)),track(4,'4'.repeat(22)),track(5,'X'.repeat(22))];
              m.tracks['old-key']={status:'known',spotifyTrackId:'X'.repeat(22)};
              LifeRPGApp.saveState();LifeRPGNonogram.startNext();
            }""")
            p.wait_for_function("LifeRPGTrainingFocus.isActive('nonogram')")
            p.locator('[data-nonogram-cell="0"]').click()
            puzzle=p.evaluate("structuredClone(LifeRPGApp.getState().nonogram)")
            rewards0=p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='sound-garden-reflection').length")
            p.locator("#sgMiniToggle").click()
            self.assertTrue(p.locator("#sgMiniChoices").is_visible())
            self.assertTrue(p.locator("#sgMiniPlay").is_visible())
            p.locator("#sgMiniPlay").click()
            p.wait_for_function("sgQA.played.length===1")
            p.locator("#sgMiniPause").click()
            p.wait_for_function("sgQA.lastPlayback.paused===true")
            p.locator("#sgMiniPause").click()
            p.wait_for_function("sgQA.lastPlayback.paused===false")
            self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='sound-garden-reflection').length"),rewards0)
            p.locator('[data-sg-mini="rate"][data-value="liked"]').click()
            self.assertFalse(p.locator("#sgMiniChoices").is_visible())
            self.assertTrue(p.locator("#sgMiniPlaylist").is_visible())
            p.locator("#sgMiniPlaylist").click()
            p.wait_for_function("LifeRPGSoundGarden.getData().savedToPlaylist['0'.repeat(22)]")
            self.assertTrue(p.locator("#sgMiniPlaylist").is_disabled())
            self.assertEqual(p.evaluate("sgQA.added"),["0"*22])
            p.evaluate("sgQA.needsGesture=true")
            p.locator("#sgMiniNext").click()
            p.wait_for_function("!document.querySelector('#sgMiniNext').disabled && LifeRPGSoundGarden.getData().current")
            current=p.evaluate("LifeRPGSoundGarden.getData().current")
            self.assertNotIn(current["spotifyTrackId"],["0"*22,"X"*22])
            self.assertIn(current["title"],p.locator("#sgMiniNow").inner_text())
            self.assertIn("noch einmal",p.locator("#sgMiniHint").inner_text())
            p.locator("#sgMiniPlay").click()
            p.wait_for_function("sgQA.activeTrack.id===LifeRPGSoundGarden.getData().current.spotifyTrackId")
            p.locator('[data-sg-mini="rate"][data-value="maybe"]').click()
            p.locator("#sgMiniNext").click()
            p.wait_for_function("!document.querySelector('#sgMiniNext').disabled && LifeRPGSoundGarden.getData().current")
            nextid=p.evaluate("LifeRPGSoundGarden.getData().current.spotifyTrackId")
            self.assertNotEqual(nextid,current["spotifyTrackId"])
            p.locator('[data-sg-mini="rate"][data-value="known"]').click()
            p.wait_for_function("!document.querySelector('#sgMiniNext').disabled && LifeRPGSoundGarden.getData().current")
            self.assertNotEqual(p.evaluate("LifeRPGSoundGarden.getData().current.spotifyTrackId"),nextid)
            p.locator("#sgMiniNext").click()
            p.wait_for_function("!document.querySelector('#sgMiniNext').disabled && LifeRPGSoundGarden.getData().current")
            self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='sound-garden-reflection').length"),rewards0+2)
            self.assertEqual(p.evaluate("LifeRPGApp.getState().nonogram"),puzzle)
            self.assertTrue(p.evaluate("LifeRPGTrainingFocus.isActive('nonogram')"))
            self.assertFalse(p.locator("#sgDialog").is_visible())
            p.locator("#sgMiniToggle").click()
            p.locator('[data-nonogram-cell="1"]').click()
            self.assertEqual(p.evaluate("LifeRPGApp.getState().nonogram.journey.active.marks.slice(0,2)"),[1,1])
            p.locator("#trainingFocusBack").click()
            p.wait_for_function("document.querySelector('#nonogramDialog').open && document.querySelector('#sgMiniPlayer').parentElement.id==='nonogramDialog'")
            p.locator("#sgMiniToggle").click()
            self.assertTrue(p.locator("#sgMiniNext").is_visible())
            self.assertEqual(errors,[])
            browser.close()
