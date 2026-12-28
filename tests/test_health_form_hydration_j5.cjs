"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const makeForm=keys=>{const fields=Object.fromEntries(keys.map(k=>[k,{value:"",checked:false}]));return {dataset:{},elements:{namedItem:k=>fields[k]},fields};};
const manual=makeForm(["periodActive","periodCramps","mood","consent"]),nutrition=makeForm(["proteinG","waterMl"]);
const window={LifeRPGHealthImportCore:{},dispatchEvent(){}},document={getElementById:id=>({healthWellbeingForm:manual,healthNutritionForm:nutrition}[id]||null)};
const src=fs.readFileSync("health-bridge-dz44.js","utf8").replace(/^import .*;\s*$/gm,"");
const context={window,document,navigator:{onLine:false},getApps:()=>[],initializeApp:()=>({}),getAuth:()=>({}),getFirestore:()=>({}),Event:class{},console};
vm.runInNewContext(src+`\nwindow.test={render,load:()=>{days.set(activeDate,{wellbeing:{mood:"good",periodActive:true},nutrition:{proteinG:25,waterMl:300}});render();},change:()=>{days.set(activeDate,{wellbeing:{mood:"low"},nutrition:{proteinG:12}});render();}};`,context);
window.test.render(); // first paint before IndexedDB has loaded
window.test.load(); // loading the saved day must populate the forms, not only the summary
assert.equal(manual.fields.mood.value,"good");assert.equal(manual.fields.periodActive.value,"true");
assert.equal(nutrition.fields.proteinG.value,25);assert.equal(nutrition.fields.waterMl.value,300);
manual.dataset.dirty="true";manual.fields.mood.value="neutral";
window.test.change();
assert.equal(manual.fields.mood.value,"neutral");assert.equal(nutrition.fields.proteinG.value,12);
console.log("Health form hydration preserves loaded values and in-progress edits.");
