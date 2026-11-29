"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const source = read("shop.js");
const injected = source.replace(/\n\}\)\(\);\s*$/, `
  window.__wallet = {openPriceReview, confirmPriceAction, refund, walletPricePreview};
})();`);
assert.notEqual(injected, source);
let saved;
const state = {coins: 3500, shop:{schemaVersion:3,seededNotionV306:true,currentWishId:"boots",transactions:[],items:[
  {id:"boots",name:"Synthetic boots",coinCost:7999,realPriceCents:7999,status:"wishlist",mode:"one-time"},
  {id:"pen",name:"Synthetic pen",coinCost:1000,realPriceCents:1000,status:"wishlist",mode:"repeatable"},
  {id:"book",name:"Synthetic book",coinCost:1200,redemptionCoins:1200,status:"redeemed",mode:"one-time"}
]}};
const ids = ["shopPriceDialog","shopPriceTitle","shopPriceOriginal","shopPriceCurrent","shopPriceActual","shopPriceBalance","shopPriceError","shopPriceSubmit","shopWalletCoins","shopWalletMoney"];
const nodes = Object.fromEntries(ids.map(id=>[id,{value:"",textContent:"",addEventListener(){},showModal(){this.open=true},close(){this.open=false}}]));
const document = {getElementById:id=>nodes[id]||null};
const app = {getState:()=>state,saveState:()=>{saved=JSON.parse(JSON.stringify(state));return true},renderAll(){}};
const window = {LifeRPGApp:app,addEventListener(){},dispatchEvent(){},confirm:()=>true};
vm.runInNewContext(injected,{window,document,console,CustomEvent:class{},Date,Intl});
const api=window.__wallet, submit=()=>api.confirmPriceAction({preventDefault(){}});
api.openPriceReview("boots","redeem");
assert.equal(nodes.shopPriceSubmit.disabled,true);
submit();
assert.equal(state.coins,3500);
api.openPriceReview("boots","purchase-direct");
assert.equal(nodes.shopPriceSubmit.disabled,false);
assert.match(nodes.shopPriceError.textContent,/negative/);
submit(); submit();
assert.equal(state.coins,-4499);
assert.equal(state.shop.items.find(x=>x.id==="boots").status,"purchased");
assert.equal(state.shop.transactions.length,1);
assert.equal(state.shop.transactions[0].coins,-7999);
assert.equal(saved.coins,-4499);
assert.match(nodes.shopWalletMoney.textContent,/-44/);
assert.equal(state.shop.currentWishId,null);
// Rewards repay the signed balance. Redemption still cannot overdraw.
state.coins+=500;
api.openPriceReview("pen","redeem");submit();
assert.equal(state.coins,-3999);
api.openPriceReview("pen","purchase-direct");submit();submit();
assert.equal(state.coins,-4999);
assert.equal(state.shop.items.find(x=>x.id==="pen").status,"wishlist");
// Reconcile a previously reserved item while in debt: cheaper gives a credit.
api.openPriceReview("book","purchase");
nodes.shopPriceActual.value="10,00";
submit();
assert.equal(state.coins,-4799);
assert.equal(state.shop.transactions.filter(t=>t.itemId==="book").reduce((n,t)=>n+t.coins,0),200);
// Refund a reservation against debt, not against a fictitious zero.
state.shop.items.push({id:"reserved",name:"Reserved",coinCost:800,redemptionCoins:800,status:"redeemed"});
api.refund("reserved");
assert.equal(state.coins,-3999);
assert.equal(saved.coins,-3999);
const appSrc=read("app.js"), talent=read("talent-v2.js");
assert.match(appSrc,/state\.coins = signedCoinBalance\(state\.coins\);/);
assert.match(appSrc,/state\.coins = signedCoinBalance\(state\.coins\) - Math\.max/);
assert.doesNotMatch(appSrc,/state\.coins = Math\.max\(0, Number\(state\.coins/);
assert.doesNotMatch(talent,/root\.coins = Math\.max\(0, Number\(root\.coins/);
console.log("Signed wallet, direct purchase, reconciliation, refund, duplicate submit and save snapshot passed.");
