"""Actual app/shop with fake cloud status; no personal save or Firebase."""
import functools
import http.server
import json
from pathlib import Path
import re
import threading
import unittest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
html = (ROOT / "index.html").read_text()
html = re.sub(r"<script\b[^>]*>.*?</script>", "", html, flags=re.S)
html = re.sub(r"<link\b[^>]*>", "", html)
HTML = html.replace("</body>",
    '<link rel="stylesheet" href="/styles.css"><style>.view:not(.active),.hidden{display:none!important}.life-rpg-hydrating body{visibility:visible!important}</style>'
    '<script src="/data/quests.js"></script><script src="/pako.min.js"></script>'
    '<script src="/app.js"></script><script src="/shop.js"></script>'
    '<script>window.LifeRPGCloudStatus={snapshot:()=>({uid:"test-account",settled:true,ready:true})};'
    'window.LifeRPGCoinResetSync={prepare:async()=>({uid:"test-account"})};</script></body>')

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        if self.path == "/":
            body = HTML.encode()
            self.send_response(200); self.send_header("Content-Type","text/html"); self.end_headers(); self.wfile.write(body)
            return
        super().do_GET()

class CoinResetTest(unittest.TestCase):
    def test_confirm_backup_reload_and_new_earnings(self):
        server = http.server.ThreadingHTTPServer(("127.0.0.1",0), functools.partial(Handler,directory=ROOT))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.server_close); self.addCleanup(server.shutdown)
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            p = browser.new_page(accept_downloads=True,viewport={"width":1000,"height":800})
            errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
            p.route("**/*",lambda r:r.continue_() if r.request.url.startswith(f"http://127.0.0.1:{server.server_port}/") else r.abort())
            p.goto(f"http://127.0.0.1:{server.server_port}/")
            p.evaluate("""() => {
              const s=LifeRPGApp.getState();s.coins=2317;s.storyEnergy=26;s.characterXP=456;
              s.flags.P1D_TEST=true;s.rewardLedger.events.push({id:'old-reward',coins:90,source:'test'});
              s.shop.transactions.push({id:'old-purchase',type:'purchase',itemName:'Old wish',coins:0,at:'2026-01-01'});
              s.shop.currentWishId=s.shop.items.find(i=>i.status==='wishlist').id;
              LifeRPGApp.saveState();LifeRPGApp.showView('shop');LifeRPGShop.render();
              window.prior=structuredClone(s);
              window.savedSources=[];window.addEventListener('life-rpg:state-persisted',e=>savedSources.push(e.detail.source));
            }""")
            p.locator('#shopCoinReset').evaluate("e=>e.closest('details').open=true")
            p.once("dialog",lambda d:d.dismiss())
            p.locator('#shopCoinReset').click()
            self.assertEqual(p.evaluate("LifeRPGApp.getState().coins"),2317)
            self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.coinBalanceAdjustment??null"),None)
            p.once("dialog",lambda d:d.accept())
            with p.expect_download() as downloaded:
                p.locator('#shopCoinReset').click()
            backup=json.loads(Path(downloaded.value.path()).read_text())
            self.assertEqual(backup["state"]["coins"],2317)
            self.assertEqual(backup["state"]["storyEnergy"],26)
            p.wait_for_function("LifeRPGApp.getState().coins===0")
            self.assertTrue(p.evaluate("""() => {
              const s=LifeRPGApp.getState();const receipt=s.rewardLedger.coinBalanceAdjustment;
              const copy=structuredClone(s);delete copy.rewardLedger.coinBalanceAdjustment;copy.coins=prior.coins;
              return receipt.before===2317&&receipt.after===0&&receipt.delta===-2317&&
                JSON.stringify(copy)===JSON.stringify(prior)&&savedSources.includes('shop-coin-reset-p1d');
            }"""))
            self.assertEqual(p.evaluate("LifeRPGApp.resetCoinsOnce({uid:'test-account',coins:0}).status"),"already-applied")
            self.assertTrue(p.locator('#shopCoinReset').is_hidden())
            p.reload();p.wait_for_function("LifeRPGApp.getState().rewardLedger.coinBalanceAdjustment?.id")
            self.assertEqual(p.evaluate("LifeRPGApp.getState().coins"),0)
            p.evaluate("LifeRPGApp.getState().coins+=35;LifeRPGApp.saveState()")
            p.reload()
            self.assertEqual(p.evaluate("LifeRPGApp.getState().coins"),35)
            self.assertEqual(p.evaluate("LifeRPGApp.resetCoinsOnce({uid:'test-account',coins:35}).status"),"already-applied")
            self.assertEqual(p.evaluate("LifeRPGApp.getState().coins"),35)
            self.assertEqual(errors,[])
            browser.close()
