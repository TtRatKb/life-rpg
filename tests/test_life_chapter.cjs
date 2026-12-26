'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const state = {breakPlannerV1:{schemaVersion:1,breaks:[{id:'winter',title:'Vor den Weihnachtsferien',start:'2026-11-01',end:'2026-12-22',goals:[]}],activeId:'winter'},bookLibrary:{items:[]}};
let saves = 0;
const document = {
  addEventListener(){},
  getElementById(){return null;},
  querySelector(){return null;}
};
const window = {
  LifeRPGApp:{getState:()=>state,saveState:()=>{saves++;return true;},showView(){},showToast(){},escapeHtml:v=>String(v)},
  addEventListener(){},
  dispatchEvent(){},
  localStorage:{getItem(){return null;},setItem(){}}
};
const context = vm.createContext({window,document,localStorage:window.localStorage,console,Date,Math,JSON,Set,CustomEvent:function(){}});
vm.runInContext(fs.readFileSync(path.join(root,'holiday-planner.js'),'utf8'),context,{filename:'holiday-planner.js'});
const test = window.LifeRPGHoliday._test;

const backup = {
  schemaVersion:8,
  projects:[
    {id:'before-break',name:'Vor den Weihnachtsferien',color:'#abc',createdAt:'2026-11-28T10:00:00Z'},
    {id:'private-other',name:'Anderes Projekt',color:'#def',createdAt:'2026-11-28T10:00:00Z'}
  ],
  tasks:[
    {id:'exam-1',title:'Klausurstapel korrigieren',description:'private detail',projectId:'before-break',priority:4,scheduledDate:'2026-11-28',deadlineDate:'2026-12-10',eventDate:null,recurrence:null,completedAt:null,createdAt:'2026-11-01T10:00:00Z',updatedAt:'2026-11-28T10:00:00Z',estimatedMinutes:90},
    {id:'replacement-1',title:'Ersatzleistung bewerten',description:'must not cross into Life RPG',projectId:'before-break',priority:3,scheduledDate:'2026-12-05',deadlineDate:'2026-12-18',eventDate:null,recurrence:null,completedAt:null,createdAt:'2026-11-01T10:00:00Z',updatedAt:'2026-11-28T10:00:00Z',estimatedMinutes:45},
    {id:'done-1',title:'Schon erledigt',description:'',projectId:'before-break',priority:2,scheduledDate:null,deadlineDate:null,eventDate:null,recurrence:null,completedAt:'2026-11-27T10:00:00Z',createdAt:'2026-11-01T10:00:00Z',updatedAt:'2026-11-27T10:00:00Z'},
    {id:'other-1',title:'Nicht ausgewählt',description:'secret',projectId:'private-other',priority:4,scheduledDate:null,deadlineDate:null,eventDate:null,recurrence:null,completedAt:null,createdAt:'2026-11-01T10:00:00Z',updatedAt:'2026-11-28T10:00:00Z'}
  ],
  completionEvents:[],templates:[],weeklyBudgetMinutes:[null,null,null,null,null,null,null]
};

const parsed = test.parseTaskCompanionBackup(JSON.stringify(backup));
assert.equal(parsed.projects.length,2);
assert.equal(parsed.tasks.length,4);
assert.equal(Object.hasOwn(parsed.tasks[0],'description'),false,'private descriptions must not enter the parsed projection');

const snapshot = test.projectSnapshot(parsed,'before-break');
assert.equal(snapshot.projectId,'before-break');
assert.equal(snapshot.tasks.length,3,'only the selected project is copied');
assert.equal(snapshot.tasks.some(task=>task.title==='Nicht ausgewählt'),false);
assert.equal(snapshot.tasks[0].id,'tc:before-break:exam-1','stable source identity is preserved');
assert.equal(snapshot.tasks[0].sourceId,'exam-1');
assert.equal(snapshot.tasks[0].priority,'must');
assert.equal(snapshot.tasks[0].effort,'high');
assert.equal(test.taskAvailableToday(snapshot.tasks[0],'2026-11-28'),true);
assert.equal(test.taskAvailableToday(snapshot.tasks[1],'2026-11-28'),false,'future scheduled work must wait');
assert.equal(test.taskAvailableToday(snapshot.tasks[2],'2026-11-28'),false,'completed work is not a next step');
assert.equal(saves,0,'reading and projecting a backup must not reward or save by itself');

assert.throws(()=>test.parseTaskCompanionBackup('{bad json'),/gültiger Task-Companion-Export/);
assert.throws(()=>test.parseTaskCompanionBackup(JSON.stringify({...backup,schemaVersion:7})),/Schema 8/);
assert.throws(()=>test.projectSnapshot(parsed,'missing'),/gültiges Task-Companion-Projekt/);

const original=state.breakPlannerV1.breaks[0];
original.goals.push({id:'historic-goal',doneAt:'2026-11-12'});
original.lifeChapter=snapshot;
assert.equal(window.LifeRPGHoliday.createBreak({title:'Invalid',start:'2026-02-31',end:'2026-03-04'}),false);
assert.equal(window.LifeRPGHoliday.createBreak({title:'Winter break',start:'2026-12-23',end:'2027-01-03'},{select:false}),true);
assert.equal(state.breakPlannerV1.activeId,'winter');
assert.equal(state.breakPlannerV1.breaks[0].goals[0].id,'historic-goal');
assert.equal(window.LifeRPGHoliday.createBreak({title:'Winter break',start:'2026-12-23',end:'2027-01-03'},{select:false}),false);
const replacement=test.projectSnapshot(parsed,'private-other');
test.archiveReplacedProject(original,replacement);
test.archiveReplacedProject(original,replacement);
assert.equal(original.lifeChapterHistory.length,1);
assert.equal(original.lifeChapterHistory[0].tasks[2].id,'tc:before-break:done-1');
assert.equal(original.lifeChapterHistory[0].tasks[2].doneAt,'2026-11-27T10:00:00Z');

console.log('Life Chapter: Task Companion project selection is minimal, stable, read-only and future-aware.');
