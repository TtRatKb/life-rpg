"use strict";
// Synthetic fixtures only: never load a personal save or contact external services.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");
const root = path.resolve(__dirname, "..");
const librarySource = fs.readFileSync(path.join(root, "library.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const worker = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");
const shopSource = fs.readFileSync(path.join(root, "shop.js"), "utf8");
const dailySource = fs.readFileSync(path.join(root, "daily.js"), "utf8");

const items = [
  { id: "legacy", title: "Old Book", status: "reading", role: "fun", source: "kindle", currentPage: 42, totalPages: 100 },
  { id: "wip", title: "Ongoing Fic", kind: "fanfiction", status: "reading", role: "fun", source: "online", publicationStatus: "ongoing", currentChapter: 3, totalChapters: 4, externalUrl: "https://archiveofourown.org/works/123" },
  { id: "complete", title: "Complete Fic", kind: "fanfiction", status: "reading", role: "fun", source: "online", publicationStatus: "complete", currentChapter: 3, totalChapters: 4 },
  { id: "manga", title: "Printed Manga", kind: "manga", status: "reading", role: "fun", source: "physical", publicationStatus: "ongoing", progressUnit: "volumes", currentVolume: 1, totalVolumes: 3 }
];
const state = { bookLibrary: { schemaVersion: 3, items, logs: [] } };
const rewards = [];
let saves = 0;
const app = {
  getState: () => state,
  saveState: () => { saves++; return true; },
  awardActivity: spec => { rewards.push(spec); return { eventId: `event-${rewards.length}`, xp: spec.xp, coins: spec.coins, storyEnergy: 0 }; },
  renderAll() {}
};
const window = {
  LifeRPGApp: app, addEventListener() {}, dispatchEvent() {}, setTimeout() {}, clearTimeout() {},
  pako: { inflateRaw: bytes => zlib.inflateRawSync(Buffer.from(bytes)) }
};
const document = { getElementById() { return null; }, addEventListener() {} };
const storage = { getItem: () => null, setItem() {}, removeItem() {} };
const injected = librarySource.replace(/\n\}\)\(\);\s*$/, `
  window.__readingTest = { spineTemplate,spineLayer,spineTemplateRef,spineDesignMarkup,spineResolvedText,spineImage,spineBackground,shelfState,shelfDefault,shelfOrder,shelfAllocate,shelfLook,shelfContext,shelfMove,shelfColors,shelfReadColor,shelfSeriesId,shelfContrast, beginReread, archiveReread, logBook, validReadingLogDate, bookProgress, progressUnitFor, safeExternalUrl, bookCardMarkup, epubMetadata,
    captureAo3Bookmarklet, makeAo3BookmarkletUrl, parseAo3ImportHash, ao3WorkId, mapMangaResult, mapGoogleBook, mapLookupDoc, mergeCatalogResults, mapSeriesMembers, exactPageMatch, normalizeIsbn, safeCoverUrl, exactCoverMatch, coverReviewMatch, coverCounts, coverKey, sameCatalogWork, authorMatches, relevance:relevantMatch, extractBookSeries, parseBulkText, applyClassification, classificationGroups, fillMissingBookDetails, shelfMarkup, galleryMarkup, duplicateCandidates, importOwnership, dnfSeries, groupedDnfMarkup, compareBooks, overviewBookMarkup, overviewSummaryMarkup, bookSpreadMarkup, shelfSpineSpec, editionCoverCandidate, applyReadingDates, metadataCandidates,metadataApplyPatch,metadataEdition,metadataIdentity,metadataEligible,metadataAIResults,researchBatch,applyResearchRow,providerFailure,providerSummary,verifiedResearchIsbn,safeResearchPageCount };
})();`);
assert.notEqual(injected, librarySource, "test-only exports inserted");
class FakeXmlParser {
  parseFromString(xml) {
    return {
      getElementsByTagNameNS(_ns, name) {
        const pattern = new RegExp(`<((?:[\\w-]+:)?${name})(?=[\\s/>])([^>]*?)(?:\\/\\s*>|>([\\s\\S]*?)<\\/\\1\\s*>)`, "gi");
        return [...xml.matchAll(pattern)].map(match => ({
          textContent: (match[3] || "").replace(/<[^>]+>/g, "").trim(),
          getAttribute(key) {
            return match[2].match(new RegExp(`\\b${key}=["']([^"']+)["']`))?.[1] || null;
          }
        }));
      }
    };
  }
}
vm.runInNewContext(injected, { window, document, localStorage: storage, URL, URLSearchParams, TextDecoder, DataView, DOMParser: FakeXmlParser, console, Date }, { filename: "library.js" });
const api = window.__readingTest;
const coverCandidate={title:"Synthetic Book",author:"Example Writer",coverUrl:"https://covers.openlibrary.org/b/id/123-M.jpg"};
assert.equal(api.exactCoverMatch({title:"Synthetic Book",author:"Other Writer"},[coverCandidate]),null);
assert.equal(api.exactCoverMatch({title:"Synthetic Book",author:"Example Writer"},[coverCandidate]),coverCandidate);
assert.equal(api.exactCoverMatch({title:"Synthetic Book",author:"Example Writer",isbn:"9781234567890"},[coverCandidate]),null);


assert.equal(api.coverReviewMatch({title:"The Synthetic Book: A Novel",author:"Example Writer"},[coverCandidate]),coverCandidate);
assert.equal(api.coverReviewMatch({title:"Synthetic Book",author:"Other Writer"},[coverCandidate]),null);
const noCover={id:"miss",title:"Missing",author:"Writer",kind:"book"};
noCover.coverLookup={key:api.coverKey(noCover),status:"no-match"};
assert.equal(api.coverCounts([noCover]).noMatch,1);
assert.equal(api.coverCounts([{...noCover,title:"Changed"}]).untried,1);
// Bookshelf phases 1–2: migration, independent settings, missing values and ordering.
const fixture = [
 {id:"b2",title:"Book 2",series:"Cycle",seriesNumber:"2",author:"Writer",kind:"book",totalPages:120,status:"want"},
 {id:"b10",title:"Book 10",series:"Cycle",seriesNumber:"10",author:"Writer",kind:"book",totalPages:150,status:"finished"},
 {id:"b1",title:"Book 1",series:"Cycle",seriesNumber:"1",author:"Writer",kind:"book",totalPages:100,status:"reading"},
 {id:"unknown",title:"Unknown",status:"want",kind:"book"},
 {id:"solo",title:"Solo",author:"Another",totalPages:200,status:"want",kind:"book"}
];
const plain=x=>JSON.parse(JSON.stringify(x));
const config=api.shelfDefault();
assert.equal(config.activeTheme,"legacy");
assert.deepEqual(plain(api.shelfState(api.shelfState(config))),plain(api.shelfState(config)));
assert.deepEqual(plain(api.shelfColors("#abcdef, #123456\n#000000")),["#ABCDEF","#123456","#000000"]);
assert.equal(api.shelfColors("#1234 #000000"),null);
assert.equal(api.shelfReadColor("255, 0, 128"),"#FF0080");
const automatic={mode:"automatic",sort:{field:"pages",direction:"desc",keepSeriesTogether:true}};
assert.deepEqual(plain(api.shelfOrder(fixture,automatic).map(b=>b.id)),["b1","b2","b10","solo","unknown"]);
automatic.sort.direction="asc";
assert.equal(api.shelfOrder(fixture,automatic).at(-1).id,"unknown");
const manual={mode:"manual",orderedBookIds:["b10","missing","b10","solo"]};
assert.deepEqual(plain(api.shelfOrder(fixture,manual).map(b=>b.id)),["b10","solo","b2","b1","unknown"]);
api.shelfMove(manual,0,1,false,fixture);
assert.deepEqual(plain(manual.orderedBookIds),["solo","b10","b2","b1","unknown"]);
api.shelfMove(manual,2,0,true,fixture);
assert.deepEqual(plain(manual.orderedBookIds),["b2","solo","b10","b1","unknown"]);
config.activeTheme="pastels";
config.themes[1].distribution="alternating";api.shelfAllocate(config,fixture);
const originalAllocation=plain(config.themes[1].allocations);api.shelfAllocate(config,[...fixture,{id:"new",title:"New"}]);
assert.deepEqual(plain(config.themes[1].allocations.slice(0,5)),originalAllocation);
const seriesId=api.shelfSeriesId(fixture[0]);
config.seriesOverrides.push({id:seriesId,style:{finish:"gradient",gradientColors:["#FFFFFF","#112233"],showAuthor:false}});
config.bookOverrides.push({id:"b2",style:{fill:"#FF0000"},displayTitle:""});
let look=api.shelfLook(config,fixture[0],api.shelfSpineSpec(fixture[0]),api.shelfContext(config,fixture));
assert.equal(look.style.finish,"plain");assert.equal(look.style.showAuthor,false);assert.equal(look.fill,"#FF0000");assert.equal(look.display.displayTitle,"");
config.bookOverrides[0]={id:"b2",style:{},bypassSeries:true};
look=api.shelfLook(config,fixture[0],api.shelfSpineSpec(fixture[0]),api.shelfContext(config,fixture));
assert.equal(look.style.showAuthor,undefined);
assert.equal(config.activeArrangement,"default");
const many=Array.from({length:930},(_,i)=>({id:"large-"+i,title:"Title "+i,kind:"book",totalPages:i}));
assert.equal(api.shelfOrder(many,automatic).length,930);
assert.equal(new Set(api.shelfOrder(many,automatic).map(b=>b.id)).size,930);
// Spine Design Studio: template inheritance, data roundtrip, placeholder escaping and graphic sanitation.
const design=api.spineTemplate({id:"template-1",name:"Botanical",background:{mode:"pattern",color:"#AABBCC",color2:"#C0FFEE",pattern:"dots"},border:{kind:"ornament",color:"#FFFFFF"},layers:[
 {id:"text",type:"text",text:"{{title}} / {{author}} / {{series}} / {{volume}}",x:2,y:-1,rotation:90,fontSize:.2},
 {id:"sticker",type:"sticker",ornament:"moon"},{id:"graphic",type:"image",image:"data:image/svg+xml;base64,AAAA"}]});
assert.equal(design.layers[0].x,1);assert.equal(design.layers[0].y,0);assert.equal(design.layers[2].image,null);
assert.equal(api.spineImage("javascript:alert(1)"),null);
assert.equal(api.spineImage("data:image/png;base64,AAAA"),"data:image/png;base64,AAAA");
const styled=api.shelfDefault();styled.templates=[design];styled.activeTheme="pastels";styled.themes[1].templateId=design.id;
const book=fixture[0], context=api.shelfContext(styled,fixture);
assert.equal(api.spineTemplateRef(styled,book,context).id,design.id);
styled.seriesOverrides.push({id:api.shelfSeriesId(book),style:{},templateId:""});
assert.equal(api.spineTemplateRef(styled,book,api.shelfContext(styled,fixture)),null);
styled.bookOverrides.push({id:book.id,style:{},templateId:design.id,displayTitle:"<Short>"});
const roundtrip=api.shelfState(JSON.parse(JSON.stringify(styled)));
assert.equal(roundtrip.templates[0].name,"Botanical");
assert.equal(roundtrip.bookOverrides[0].templateId,design.id);
assert.equal(roundtrip.seriesOverrides[0].templateId,"");
const rendered=api.spineDesignMarkup(design,book,{display:{displayTitle:"<Short>"},style:{showAuthor:false},lettering:"#FFFFFF"});
assert.match(rendered,/&lt;Short&gt;/);assert.match(rendered,/Cycle/);assert.doesNotMatch(rendered,/Writer/);assert.match(rendered,/radial-gradient/);assert.match(rendered,/rotate\(90deg\)/);
assert.equal(api.spineResolvedText("{{title}} {{author}}",book,{displayTitle:"Abbrev"},{showAuthor:false}),"Abbrev ");
assert.equal(api.shelfState({}).templates.length,0);
assert.deepEqual(plain(api.shelfState(roundtrip)),plain(roundtrip));
// Shared asset migration de-duplicates inline legacy graphics without changing placements.
const creativeRoot={bookLibrary:{shelfCustomization:{templates:[{id:"old",name:"Legacy",layers:[{id:"one",image:"data:image/png;base64,AAAA"},{id:"two",image:"data:image/png;base64,AAAA"}]}]}}};
const creativeWindow={LifeRPGApp:{getState:()=>creativeRoot,saveState:()=>true}};
vm.runInNewContext(fs.readFileSync(path.join(root,"creative-assets.js"),"utf8"),{window:creativeWindow,console,Date,Map,Set});
const ca=creativeWindow.LifeRPGCreativeAssets;
assert.equal(ca.migrateSpines(creativeRoot,creativeRoot.bookLibrary.shelfCustomization),true);
assert.equal(creativeRoot.creativeAssetsV1.assets.length,1);
const [first,second]=creativeRoot.bookLibrary.shelfCustomization.templates[0].layers;
assert.equal(first.assetId,second.assetId);assert.equal(first.image,undefined);
assert.equal(ca.used(creativeRoot,first.assetId),true);assert.equal(ca.migrateSpines(creativeRoot,creativeRoot.bookLibrary.shelfCustomization),false);
assert.equal(ca.validImage("data:image/svg+xml;base64,AAAA"),false);
creativeRoot.bookLibrary.shelfCustomization.templates=[];
creativeRoot.bookJournalV1={entries:[{decorations:[{assetId:first.assetId}]}]};
assert.equal(ca.used(creativeRoot,first.assetId),true);
creativeRoot.bookJournalV1={moodBoards:[{items:[{assetId:first.assetId}]}]};
assert.equal(ca.used(creativeRoot,first.assetId),true);
creativeRoot.bookJournalV1={};creativeRoot.journalAtelierV1={daily:{day:[{assetKey:first.assetId}]}};
assert.equal(ca.used(creativeRoot,first.assetId),true);
assert.ok(html.includes("creative-assets.js?v=3")&&worker.includes("creative-assets.js?v=3"));
// Decor placements are arrangement-local, normalized and responsive to filtered book identities.
const decorated=api.shelfDefault();
decorated.arrangements[0].decorations=[
  {id:"plant",kind:"plant",before:"a",width:999,scale:9,rotation:-999},
  {id:"plant",kind:"gap"}, {id:"bad",kind:"script"},
  {id:"sticker",kind:"shared",assetId:first.assetId,before:"missing"},
  {id:"gap",kind:"gap",before:"b",width:48}
];
const decorState=api.shelfState(decorated);
assert.deepEqual(plain(decorState),plain(api.shelfState(decorState)));
assert.equal(decorState.arrangements[0].decorations.length,3);
assert.equal(decorState.arrangements[0].decorations[0].width,160);
assert.equal(decorState.arrangements[0].decorations[0].rotation,-180);
const decorBooks=[{id:"a",title:"A",status:"reading"},{id:"b",title:"B",status:"finished"}];
const fullDecor=api.shelfMarkup(decorBooks,"all",new Map(),decorState);
assert.ok(fullDecor.indexOf("shelf-prop-plant")<fullDecor.indexOf('data-library-detail="a"'));
assert.equal((fullDecor.match(/shelf-decor-gap/g)||[]).length,1);
assert.equal((fullDecor.match(/shelf-decor-slot/g)||[]).length,3);
const filteredDecor=api.shelfMarkup([decorBooks[1]],"all",new Map(),decorState,false,decorBooks);
assert.ok(!filteredDecor.includes("shelf-prop-plant"));
assert.equal((filteredDecor.match(/shelf-decor-slot/g)||[]).length,2);
creativeRoot.journalAtelierV1={};
creativeRoot.bookLibrary.shelfCustomization.arrangements=decorState.arrangements;
assert.equal(ca.used(creativeRoot,first.assetId),true);
creativeRoot.bookLibrary.shelfCustomization.arrangements=[];
assert.equal(ca.used(creativeRoot,first.assetId),false);

const sortingFixture=[
 {title:"Zebra",author:"Adams",series:"Cycle",seriesNumber:"2.5"},
 {title:"Alpha",author:"Adams",series:"Cycle",seriesNumber:"0"},
 {title:"Moon",author:"Baker",series:""},
 {title:"No author",author:""}
];
assert.equal([...sortingFixture].sort((a,b)=>api.compareBooks(a,b,"title"))[0].title,"Alpha");
assert.equal([...sortingFixture].sort((a,b)=>api.compareBooks(a,b,"title-desc"))[0].title,"Zebra");
assert.equal([...sortingFixture].sort((a,b)=>api.compareBooks(a,b,"author")).at(-1).title,"No author");
assert.equal([...sortingFixture].sort((a,b)=>api.compareBooks(a,b,"series"))[0].title,"Alpha","series prequel 0 sorts first");
const mapFixture={id:"test-map",title:"<Example>",author:"Writer",status:"dnf"};
const mapStats={overall:4.5,ratingCount:2,ratings:[],characters:600,notes:2,reflections:1,quotes:0};
const mapHtml=api.overviewBookMarkup(mapFixture,mapStats);
assert.match(mapHtml,/map-status-dnf/);
assert.match(mapHtml,/4.5\/5/);
assert.match(mapHtml,/600 chars/);
assert.match(mapHtml,/&lt;Example&gt;/);
assert.equal((mapHtml.match(/ink-filled/g)||[]).length,4);
assert.match(api.overviewSummaryMarkup([mapFixture],new Map([["test-map",mapStats]]),1),/1<\/strong> rated/);
const google = api.mapGoogleBook({ id:"g1", volumeInfo:{ title:"Café Moon", authors:["A. Writer"], pageCount:320, industryIdentifiers:[{type:"ISBN_13",identifier:"9781234567890"}], imageLinks:{thumbnail:"http://books.google.com/books?id=g1"} } });
const open = api.mapLookupDoc({ key:"/works/OL1W", title:"Cafe Moon", author_name:["A Writer"], number_of_pages_median:300, series:["Moon Cycle #2"] });
assert.equal(google.totalPages,320);
assert.equal(google.coverUrl,"https://books.google.com/books?id=g1");
assert.equal(open.isbn,"","do not pair work medians with an unrelated edition ISBN");
assert.equal(open.pageCountApprox,true);
const merged = api.mergeCatalogResults([open,google],"Cafe Moon");
assert.equal(merged.length,1);
assert.equal(merged[0].totalPages,320);
assert.equal(merged[0].series,"Moon Cycle");
assert.equal(merged[0].seriesNumber,"2");
assert.equal(api.normalizeIsbn("a book 1234567890"),"");
// Bulk metadata is additive, edition-safe, and works on large synthetic libraries.
const metadataBook={id:"target",kind:"book",title:"A Glass Forest",author:"Writer",currentPage:120,totalPages:0,description:"Manual premise",series:"Saga"};
const candidate={provider:"googlebooks",title:metadataBook.title,author:"Writer",isbn:"9781234567890",totalPages:300,description:"Provider premise",series:"Saga",seriesNumber:"2",publisher:"Publisher"};
let metadata=api.metadataCandidates(metadataBook,[candidate]);
assert.equal(metadata.status,"ready");
assert.equal(metadata.options[0].patch.seriesNumber,"2");
assert.equal(metadata.options[0].patch.totalPages,undefined,"no known edition");
assert.equal(metadata.options[0].patch.description,undefined,"manual premise preserved");
assert.equal(metadata.options[1].patch.totalPages,300,"explicit edition review");
assert.equal(api.metadataCandidates({...metadataBook,isbn:candidate.isbn},[candidate]).options[0].patch.totalPages,300);
assert.equal(api.metadataCandidates(metadataBook,[{...candidate,author:"Different"}]).status,"review");
assert.equal(api.metadataCandidates(metadataBook,[]).status,"unmatched");
const conflicting=api.metadataCandidates({...metadataBook,isbn:candidate.isbn},[candidate,{...candidate,totalPages:350}]);
assert.equal(conflicting.status,"review");assert.equal(conflicting.selected,false);
const bookCopy={...metadataBook,ratings:{overall:5},readingHistory:[{id:"old"}]};
assert.equal(api.metadataApplyPatch(bookCopy,{description:"New",totalPages:100,seriesNumber:"2",rating:0}),true);
assert.equal(bookCopy.description,"Manual premise");assert.equal(bookCopy.totalPages,0);assert.equal(bookCopy.ratings.overall,5);
assert.equal(bookCopy.readingHistory[0].id,"old");
assert.equal(api.metadataEligible({...metadataBook,kind:"manga"}),false);
assert.equal(api.metadataEligible({...metadataBook,kind:"fanfiction"}),false);
assert.equal(Array.from({length:1016},(_,i)=>api.metadataCandidates({...metadataBook,id:"m"+i},[candidate])).filter(r=>r.status==="ready").length,1016);
const ao3Metadata=api.parseAo3ImportHash("#lr-ao3-import="+encodeURIComponent(JSON.stringify({version:1,source:"ao3",externalUrl:"https://archiveofourown.org/works/123",title:"Fic",description:"A <b>summary</b>",sourceTags:["Tag","Tag","Other"]})));
assert.equal(ao3Metadata.description,"A summary");assert.deepEqual(Array.from(ao3Metadata.sourceTags),["Tag","Other"]);
assert.equal(api.safeCoverUrl("https://books.google.com.evil.example/a"),"");
assert.equal(api.sameCatalogWork({title:"Café Moon",author:"A Writer"},{title:"Cafe Moon",author:"A. Writer"}),true);
assert.equal(api.exactPageMatch({title:"Cafe Moon",author:"Different Writer"},[google]),null);
const members = api.mapSeriesMembers([
  {work:{value:"http://www.wikidata.org/entity/Q2"},workLabel:{value:"Second"},ordinal:{value:"2"},authorLabel:{value:"Writer"}},
  {work:{value:"http://www.wikidata.org/entity/Q1"},workLabel:{value:"First"},ordinal:{value:"1"},authorLabel:{value:"Writer"},pages:{value:"300"}},
  {work:{value:"http://www.wikidata.org/entity/Q1"},workLabel:{value:"First"},ordinal:{value:"1"},authorLabel:{value:"Writer"},pages:{value:"320"}}
],{name:"Moon Cycle"});
assert.equal(members.length,2);
assert.equal(members[0].title,"First");
assert.equal(members[0].totalPages,null,"conflicting metadata stays unknown");
assert.equal(members[1].seriesNumber,"2");
assert.match(html,/id="bookCatalogEnrich"/);
assert.ok(worker.includes("book-catalog.css?v=19"));

assert.ok(api.authorMatches("Kathryn Moon","Catherine Moon"));
assert.ok(!api.authorMatches("Kathryn Jones","Catherine Moon"));
assert.ok(api.relevance({title:"The Alpha of Bleake Isle",author:"Kathryn Moon"},"The Alpha of Bleak Isle"));
const seriesMeta=api.extractBookSeries("The Alpha of Bleake Isle (Dragonkin Book One)","","");
assert.equal(seriesMeta.title,"The Alpha of Bleake Isle");
assert.equal(seriesMeta.name,"Dragonkin");
assert.equal(seriesMeta.number,"1");
assert.equal(api.extractBookSeries("An example","A novel about a book","").name,"");
const pasted=api.parseBulkText("| Title | Author | Pages | Series | Volume | ISBN |\n| --- | --- | --- | --- | --- | --- |\n| Moon One | Example Writer | 315 | Moon Cycle | 1 | 9781234567890 |");
assert.equal(pasted.length,1);
assert.equal(pasted[0].totalPages,315);
assert.equal(pasted[0].series,"Moon Cycle");
assert.equal(pasted[0].seriesNumber,"1");
const importRow=api.parseBulkText("Title\tAuthor\tPages\tSeries\tVolume\tISBN\tOwnership\tFormat\nA Novel\tAn Author\t300\tCycle\t1\t\towned\tkindle")[0];
assert.equal(importRow.ownership,"owned");
assert.equal(importRow.source,"kindle");
assert.equal(importRow.pageCountApprox,true);
const recorded={id:"unchanged", title:"A Novel", author:"An Author", status:"finished", source:"physical", currentPage:300, ownership:"unknown", bookJournal:{text:"keep"}};
assert.equal(api.importOwnership(recorded,importRow),true);
assert.equal(recorded.ownership,"owned");
assert.equal(recorded.ownedSource,"kindle");
assert.equal(recorded.status,"finished");
assert.equal(recorded.source,"physical");
assert.equal(recorded.bookJournal.text,"keep");
assert.equal(api.importOwnership(recorded,{ownership:"unowned",source:"kindle"}),false);
assert.equal(api.duplicateCandidates(importRow,[recorded]).exact.id,"unchanged");
const near={id:"near",title:"A Novele",author:"An Author",status:"reading"};
const nearResult=api.duplicateCandidates({...importRow,title:"The Long Novel"},[{...near,title:"The Long Novele"}]);
assert.equal(nearResult.exact,null);
assert.equal(nearResult.candidates[0].id,"near");
assert.equal(api.duplicateCandidates(importRow,[recorded,{...recorded,id:"other"}]).candidates.length,2);
const seriesA={id:"a",series:"Cycle",author:"An Author",status:"dnf",continueSeries:true};
const seriesB={id:"b",series:"Cycle",author:"An Author",status:"want",currentPage:15};
const seriesC={id:"c",series:"Cycle",author:"An Author",status:"finished",currentPage:300};
const otherSeries={id:"d",series:"Cycle",author:"Other Author",status:"want"};
api.dnfSeries(seriesA,[seriesA,seriesB,seriesC,otherSeries]);
assert.equal(seriesB.status,"dnf");
assert.equal(seriesB.currentPage,15);
assert.equal(seriesC.status,"finished");
assert.equal(otherSeries.status,"want");
assert.equal(seriesA.continueSeries,false);
const existing={id:"stable",currentPage:25,status:"reading",title:"A Book",author:"Example Writer",bookJournal:{notes:"keep"}};
assert.equal(api.fillMissingBookDetails(existing,{totalPages:300,series:"Moon Cycle",seriesNumber:"1"}),true);
assert.equal(existing.currentPage,25);
assert.equal(existing.bookJournal.notes,"keep");
assert.equal(existing.id,"stable");
assert.equal(existing.totalPages,300);
assert.equal(api.fillMissingBookDetails(existing,{totalPages:500,series:"Wrong series",seriesNumber:"2"}),false);
assert.equal(existing.totalPages,300);
assert.equal(existing.series,"Moon Cycle");
assert.match(api.shelfMarkup([{id:"shelf-fixture",title:"A Book",status:"finished"}],"all"),/Finished/);
assert.match(api.galleryMarkup({id:"cover-fixture",title:"<Title>",status:"want"}),/&lt;Title&gt;/);
assert.ok(api.sameCatalogWork({title:"The Alpha",author:"Writer"},{title:"Alpha",author:"Writer"}));

const sampleManga = api.mapMangaResult({ mal_id: 42, title: "Test Manhwa", type:"Manhwa", authors:[{name:"Writer"}], chapters:55, volumes:null, status:"Publishing", images:{jpg:{image_url:"https://cdn.myanimelist.net/images/manga/1/123.jpg"}}, url:"https://myanimelist.net/manga/42" });
assert.equal(sampleManga.kind,"manhwa");
assert.equal(sampleManga.totalChapters,55);
assert.equal(sampleManga.totalVolumes,null);
assert.equal(sampleManga.publicationStatus,"ongoing");
assert.equal(sampleManga.author,"Writer");
assert.equal(state.bookLibrary.schemaVersion, 4);
assert.equal(items[0].kind, "book");
assert.equal(items[0].currentPage, 42);
assert.equal(items[0].id, "legacy");
assert.ok(saves > 0);
api.logBook(items[1], { chapters: 1 });
assert.equal(items[1].currentChapter, 4);
assert.equal(items[1].status, "reading", "caught up WIP is not Finished");
assert.equal(state.bookLibrary.logs.at(-1).chapters, 1);
assert.equal(rewards.length, 1);
api.logBook(items[1], { chapters: 1 });
assert.equal(items[1].currentChapter, 4);
assert.equal(rewards.length, 1, "no reward for no-op");

api.logBook(items[2], { chapters: 1 });
assert.equal(items[2].status, "finished", "only complete works auto-finish");
assert.equal(rewards.length, 3, "reading plus finish reward once");
assert.ok(items[2].finishRewardEventId);
api.logBook(items[2], { chapters: 1 });
assert.equal(rewards.length, 3);
api.logBook(items[3], { volumes: 1 });
assert.equal(items[3].currentVolume, 2);
assert.equal(items[3].currentChapter, 0);
assert.equal(state.bookLibrary.logs.at(-1).volumes, 1);
assert.equal(items[3].status, "reading");
assert.equal(api.safeExternalUrl("javascript:alert(1)"), "");
assert.equal(api.safeExternalUrl("http://example.com"), "");
assert.equal(api.safeExternalUrl("https://archiveofourown.org/works/1"), "https://archiveofourown.org/works/1");
assert.equal(api.ao3WorkId("https://archiveofourown.org/works/123/chapters/456"), "123");
assert.equal(api.ao3WorkId("https://attacker.example/works/123"), "");
assert.equal(api.parseAo3ImportHash("#lr-ao3-import=%7Bbad"), null);
assert.equal(api.parseAo3ImportHash(`#lr-ao3-import=${encodeURIComponent(JSON.stringify({
  version: 1, source: "ao3", title: "Fake", externalUrl: "javascript:alert(1)"
}))}`), null, "an untrusted fragment cannot inject a URL");

// Recreate a public AO3 work page. This is DOM-only: no network, logins or story text.
window.location = { hostname: "archiveofourown.org", origin: "https://archiveofourown.org", pathname: "/works/123/chapters/456" };
document.querySelector = selector => ({
  "h2.title.heading": { textContent: "  A Cozy Fic  " },
  "dd.chapters": { textContent: "4/?" }
})[selector] || null;
document.querySelectorAll = selector => selector.includes("byline") ? [{ textContent: "ExampleWriter" }]
  : selector.includes("fandom") ? [{ textContent: "My Hero Academia" }] : [];
let bookmarkletTarget = "";
window.open = (url, target) => { bookmarkletTarget = url; assert.equal(target, "_blank"); return { opener: window }; };
api.captureAo3Bookmarklet("https://ttratkb.github.io/life-rpg/");
const incoming = api.parseAo3ImportHash(new URL(bookmarkletTarget).hash);
assert.equal(incoming.title, "A Cozy Fic");
assert.equal(incoming.author, "ExampleWriter");
assert.equal(incoming.fandom, "My Hero Academia");
assert.equal(incoming.totalChapters, 4);
assert.equal(incoming.publicationStatus, "ongoing");
assert.equal(incoming.externalUrl, "https://archiveofourown.org/works/123");
document.querySelector = selector => ({
  "h2.title.heading": { textContent: "Finished Fic" },
  "dd.chapters": { textContent: "12/12" }
})[selector] || null;
api.captureAo3Bookmarklet("https://ttratkb.github.io/life-rpg/");
assert.equal(api.parseAo3ImportHash(new URL(bookmarkletTarget).hash).publicationStatus, "complete");
// Regression: provided AO3 adult-view chapter URL shape with nested work stats.
window.location.pathname = "/works/38106442/chapters/95190004";
document.querySelector = selector => ({
  "#workskin .preface h2.title": { textContent: "Chapter-link example" },
  "dl.work.meta.group dd.stats dd.chapters": { textContent: "8/?" }
})[selector] || null;
document.querySelectorAll = selector => selector.includes("byline") ? [{ textContent: "ChapterAuthor" }]
  : selector.includes("fandom") ? [{ textContent: "My Hero Academia" }] : [];
api.captureAo3Bookmarklet("https://ttratkb.github.io/life-rpg/");
const chapterImported = api.parseAo3ImportHash(new URL(bookmarkletTarget).hash);
assert.equal(chapterImported.author, "ChapterAuthor");
assert.equal(chapterImported.fandom, "My Hero Academia");
assert.equal(chapterImported.totalChapters, 8);
assert.equal(chapterImported.externalUrl, "https://archiveofourown.org/works/38106442");
// Incomplete metadata must not silently save a title/URL-only entry.
let missingMessage = "";
window.alert = message => { missingMessage = message; };
window.location.assign = url => { assert.equal(url, "https://archiveofourown.org/works/38106442"); };
document.querySelectorAll = () => [];
bookmarkletTarget = "";
api.captureAo3Bookmarklet("https://ttratkb.github.io/life-rpg/");
assert.match(missingMessage, /incomplete work metadata/);
assert.equal(bookmarkletTarget, "");
assert.match(api.makeAo3BookmarkletUrl(), /^javascript:void\(/);
assert.match(html, /id="libraryAo3Bookmarklet"/);
assert.match(html, /id="libraryAo3Copy"/);
assert.match(api.bookCardMarkup(items[1]), /Caught up/);
assert.match(api.bookCardMarkup(items[1]), /Continue reading/);
assert.doesNotMatch(api.bookCardMarkup(items[1]), /data-book-quick-log=/);
api.logBook(items[0], { pages: 12 });
assert.equal(items[0].currentPage, 54, "legacy page tracking unchanged");
assert.equal(state.bookLibrary.logs.at(-1).pages, 12);

const priorFinish=new Date(2025,5,12).getTime(),readStart=new Date(2026,11,1).getTime();
const rereadBook={id:"reread",title:"A favourite",kind:"book",role:"fun",source:"kindle",status:"finished",totalPages:100,currentPage:100,finishedAt:priorFinish,startedAt:priorFinish-86400000,sessions:4,finishRewardEventId:"prior-finish"};
state.bookLibrary.items.push(rereadBook);
const originalLogCount=state.bookLibrary.logs.length,originalRewardCount=rewards.length;
assert.ok(api.beginReread(rereadBook,readStart));
assert.equal(api.beginReread(rereadBook,readStart),false);
assert.equal(rereadBook.currentPage,0);
assert.equal(rereadBook.readingHistory[0].finishedAt,priorFinish);
assert.equal(rereadBook.readingHistory[0].currentPage,100);
assert.equal(rereadBook.finishRewardEventId,"prior-finish");
const readId=rereadBook.activeReread.id;
api.logBook(rereadBook,{pages:100});
assert.equal(rereadBook.status,"finished");
assert.equal(rereadBook.readingHistory.length,2);
assert.equal(rereadBook.readingHistory[1].id,readId);
assert.equal(rereadBook.activeReread,undefined);
assert.equal(state.bookLibrary.logs.length,originalLogCount+1);
assert.equal(state.bookLibrary.logs.at(-1).readId,readId);
assert.equal(rewards.length,originalRewardCount+1,"only the actual reading activity is rewarded");
assert.equal(api.archiveReread(rereadBook),false);
assert.ok(api.beginReread(rereadBook));
assert.equal(rereadBook.readingHistory.length,2);
const imported={id:"imported-finished",title:"Imported favourite",kind:"book",role:"fun",source:"kindle",status:"finished",totalPages:10,currentPage:10,finishedAt:priorFinish};
state.bookLibrary.items.push(imported);
assert.ok(api.beginReread(imported));
const beforeImported=rewards.length;
api.logBook(imported,{pages:10});
assert.equal(rewards.length,beforeImported+1,"historical import cannot get first-finish bonus from reread");
assert.equal(imported.readingHistory.length,2);
const needsShopSource = shopSource.match(/function bookNeedsShop\(book = \{\}\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(needsShopSource);
const needsShop = vm.runInNewContext(`(${needsShopSource})`);
assert.equal(needsShop({ kind: "fanfiction", status: "want", source: "online" }), false);
assert.equal(needsShop({ kind: "manga", status: "want", source: "online" }), false);
assert.equal(needsShop({ kind: "manga", status: "want", source: "physical" }), true);
assert.equal(needsShop({ status: "want", source: "physical" }), true);
assert.equal(needsShop({ status: "want", source: "kindle", ownership: "owned" }), false);
assert.equal(needsShop({ status: "want", source: "kindle", ownership: "unowned" }), true);
for (const id of ["bookKind", "libraryKindFilters", "bookCurrentChapter", "bookTotalChapters", "bookCurrentVolume", "bookTotalVolumes", "bookExternalUrl", "bookEpubFile", "bookLogChapterDetails", "bookLogVolumeDetails"]) {
  assert.match(html, new RegExp(`id="${id}"`));
}
for (const name of ["library.js", "daily.js", "shop.js"]) {
  const version = name==="library.js"?"0.31.4-daily-life3":name==="daily.js"?"0.31.4-daily-life4":"0.31.4-reading-duplicates1";
  assert.ok(html.includes(`${name}?v=${version}`));
  assert.ok(worker.includes(`${name}?v=${version}`));
}
const pwaVersion = fs.readFileSync(path.join(root, "pwa.js"), "utf8").match(/const VERSION = "([^"]+)"/)?.[1];
assert.ok(pwaVersion, "PWA version is declared");
assert.ok(html.includes(`pwa.js?v=${pwaVersion}`));
assert.ok(worker.includes(`pwa.js?v=${pwaVersion}`));
assert.match(dailySource, /available > 0 && current >= available/);
assert.match(shopSource, /book\.kind === "fanfiction"/);

function testEpub() {
  const parts = [];
  const directory = [];
  let offset = 0;
  const files = {
    "META-INF/container.xml": '<container><rootfile full-path="OEBPS/content.opf"/></container>',
    "OEBPS/content.opf": '<package><metadata><dc:title>Cozy Fic</dc:title><dc:creator>ExampleWriter</dc:creator><dc:identifier>https://archiveofourown.org/works/123</dc:identifier></metadata><manifest><item id="c1" href="chapter1.xhtml"/><item id="c2" href="chapter2.xhtml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>'
  };
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const compressed = zlib.deflateRawSync(Buffer.from(content));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(Buffer.byteLength(content), 22);
    local.writeUInt16LE(nameBytes.length, 26);
    parts.push(local, nameBytes, compressed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(compressed.length, 20);
    entry.writeUInt32LE(Buffer.byteLength(content), 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, nameBytes);
    offset += local.length + nameBytes.length + compressed.length;
  }
  const directorySize = directory.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directorySize, 12);
  end.writeUInt32LE(offset, 16);
  const zip = Buffer.concat([...parts, ...directory, end]);
  return api.epubMetadata({ size: zip.length, arrayBuffer: async () => zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) });
}

testEpub().then(info => {
  assert.equal(info.title, "Cozy Fic");
  assert.equal(info.author, "ExampleWriter");
  assert.equal(info.chapters, 2);
  assert.equal(info.url, "https://archiveofourown.org/works/123");
  console.log("Reading Library synthetic regression passed: legacy, WIP, complete, volumes, shop, URL, EPUB and PWA.");
}).catch(error => { console.error(error); process.exitCode = 1; });

// New format is backwards compatible and classifies each row independently.
const mixed=api.parseBulkText("Black Example 1 | Writer | 190 | Black Example | 1 | | owned | physical | Manga | | | | | manga | finished\nNovel | Writer | 300 | | | | owned | physical | Romance | | | | | book | want\nOld manga | Writer | 190 | | | | | physical | Manga");
assert.deepEqual(Array.from(mixed,r=>[r.kind,r.status,r.ownership]),[["manga","finished","owned"],["book","want","owned"],["manga","",""]]);
assert.equal(api.duplicateCandidates(mixed[0],[{id:"old",kind:"book",title:"Black Example 1",author:"Writer"}]).exact.id,"old");
const preserved={id:"stable",kind:"book",status:"want",ownership:"owned",source:"physical",currentPage:32,totalPages:190,notes:"Keep",readingHistory:[{id:"past"}],finishedAt:null};
assert.ok(api.applyClassification(preserved,{kind:"manga",status:"finished"},123));
assert.deepEqual([preserved.id,preserved.kind,preserved.status,preserved.currentPage,preserved.notes,preserved.finishedAt,preserved.readingHistory[0].id],["stable","manga","finished",32,"Keep",null,"past"]);
assert.equal(api.coverCounts([preserved]).untried,0); // No author or ISBN.
assert.equal(api.coverCounts([{...preserved,title:"Black Example 1",author:"Writer"}]).untried,1);

const seriesFixture=[
  {id:"a1",title:"Example Cycle 1",author:"Writer",kind:"book"},
  {id:"a2",title:"Example Cycle 2",author:"Writer",kind:"book"},
  {id:"a10",title:"Example Cycle 10",author:"Writer",kind:"book"},
  {id:"other",title:"Example Cycle 3",author:"Other Writer",kind:"book"},
  {id:"s1",title:"Novel One",series:"Novel Series",seriesNumber:"1",author:"Author"},
  {id:"s2",title:"Novel Two",series:"Novel Series",seriesNumber:"2",author:"Author"},
  {id:"n1",title:"Unrelated",author:"Writer"},
  {id:"j1",title:"日本語 1",author:"作者"},{id:"j2",title:"日本語 2",author:"作者"}
];
const grouped=api.classificationGroups(seriesFixture);
assert.equal(grouped.groups.length,3);
const guessed=grouped.groups.find(g=>g.name==="Example Cycle");
assert.equal(guessed.explicit,false);
assert.deepEqual(Array.from(guessed.members,m=>m.book.id),["a1","a2","a10"]);
assert.deepEqual(Array.from(grouped.singles,b=>b.id).sort(),["n1","other"]);
assert.equal(seriesFixture[0].series,undefined,"inference does not mutate books");
assert.ok(api.applyClassification(preserved,{role:"knowledge",series:"Example Cycle",seriesNumber:"1",reviewed:true},456));
assert.equal(preserved.role,"knowledge");assert.equal(preserved.series,"Example Cycle");assert.equal(preserved.classificationReviewedAt,456);
api.applyClassification(preserved,{series:"Other",seriesNumber:"9"},789);
assert.equal(preserved.series,"Example Cycle");assert.equal(preserved.seriesNumber,"1");

const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);
const key=[yesterday.getFullYear(),String(yesterday.getMonth()+1).padStart(2,"0"),String(yesterday.getDate()).padStart(2,"0")].join("-");
assert.equal(api.validReadingLogDate(key),true);
assert.equal(api.validReadingLogDate("2026-02-30"),false);
assert.equal(api.validReadingLogDate("2999-01-01"),false);
const dated={id:"dated",title:"Dated read",kind:"book",role:"fun",source:"physical",status:"reading",currentPage:0,totalPages:200,startedAt:Date.now(),lastReadAt:Date.now()};
items.push(dated);
const last=dated.lastReadAt,oldRewards=rewards.length;
api.logBook(dated,{pages:25,date:key});
assert.equal(state.bookLibrary.logs.at(-1).date,key);
assert.equal(state.bookLibrary.logs.at(-1).pages,25);
assert.equal(dated.currentPage,25);
assert.equal(dated.lastReadAt,last);
assert.equal(rewards.length,oldRewards+1);
const beforeInvalid=state.bookLibrary.logs.length;
assert.ok(api.logBook(dated,{pages:5,date:"2999-01-01"}).skipped);
assert.equal(state.bookLibrary.logs.length,beforeInvalid);

const manga1=api.shelfSpineSpec({id:"a",kind:"manga",title:"Ouran High School Host Club 1",series:"Ouran High School Host Club",seriesNumber:"1",author:"Bisco Hatori"});
const manga2=api.shelfSpineSpec({id:"b",kind:"manga",title:"Ouran High School Host Club 2",series:"Ouran High School Host Club",seriesNumber:"2",author:"Bisco Hatori"});
assert.equal(manga1.height,manga2.height);
assert.equal(manga1.width,manga2.width);
assert.equal(manga1.color,manga2.color);
assert.notEqual(manga1.cloth,manga2.cloth);
const haven=api.shelfSpineSpec({kind:"book",title:"Haven",series:"Kindled",seriesNumber:"1",author:"Claire Kent"});
const hero=api.shelfSpineSpec({kind:"book",title:"Hero",series:"Kindled",seriesNumber:"2",author:"Claire Kent"});
const mist=api.shelfSpineSpec({kind:"book",title:"A Court of Mist and Fury",series:"A Court of Thorns and Roses",seriesNumber:"2",author:"Sarah J. Maas"});
assert.equal(haven.lines.join(" "),"Haven");
assert.equal(haven.subtitle,"Kindled");
assert.equal(haven.width,hero.width);assert.equal(haven.height,hero.height);
assert.notEqual(haven.cloth,hero.cloth);
assert.equal(mist.lines.join(" "),"A Court of Mist and Fury");
assert.notDeepEqual([haven.width,haven.height],[mist.width,mist.height]);
assert.equal(manga1.lines[0],"OHSHC");
assert.equal(manga2.number,"2");
assert.ok(api.shelfSpineSpec({kind:"book",title:"Example"}).height>manga1.height);
assert.equal(api.shelfSpineSpec({kind:"webtoon",title:"Example"}).kind,"webtoon");
assert.equal(api.editionCoverCandidate({isbn_13:["9780140328721"],covers:[-1,123]},"9780140328721")[0].coverUrl,"https://covers.openlibrary.org/b/id/123-M.jpg");
assert.equal(api.editionCoverCandidate({isbn_13:["9780140328721"],covers:[123]},"9781234567890").length,0);
assert.equal(api.coverReviewMatch({title:"Example 2",author:"Writer",series:"Example",seriesNumber:"2"},[{title:"Example 1",author:"Writer",series:"Example",seriesNumber:"1",coverUrl:"https://covers.openlibrary.org/b/id/123-M.jpg"}]),null);
const completed={status:"finished",startedAt:1,finishedAt:2,readingHistory:[{id:"old",finishedAt:1},{id:"recent",finishedAt:2}]};
api.applyReadingDates(completed,"2025-02-01","2025-02-03",new Date(2026,0,1).getTime());
assert.equal(completed.readingHistory[0].finishedAt,1);
assert.equal(completed.readingHistory[1].finishedAt,completed.finishedAt);
assert.throws(()=>api.applyReadingDates(completed,"2025-02-30","2025-03-01",new Date(2026,0,1).getTime()),/real date/);
assert.throws(()=>api.applyReadingDates(completed,"2025-02-03","2025-02-01",new Date(2026,0,1).getTime()),/before/);


// C3: stable aliases, distinct editions/runs, both journal receipts, rollback and undo.
{
  const w={};vm.runInNewContext(fs.readFileSync(path.join(root,"library-duplicates.js"),"utf8"),{window:w});
  const c=w.LifeRPGLibraryDuplicates, clone=x=>JSON.parse(JSON.stringify(x));
  window.LifeRPGLibraryDuplicates=c;
  assert.equal(api.duplicateCandidates({title:"Same Book",author:"Writer"},[{id:"same",title:"Same Book",author:"Writer"}]).exact.id,"same");
  assert.equal(api.duplicateCandidates({title:"Same Book",author:"Writer",isbn:"123"},[{id:"same",title:"Same Book",author:"Writer",isbn:"456"}]).exact,null);
  const left={id:"a",title:"A Long Story",author:"",totalPages:300,status:"finished",finishedAt:100,readingHistory:[{id:"run",finishedAt:100}],currentPage:300,role:"fun"};
  const right={id:"b",title:"A Long Story: A Tale",author:"Writer",totalPages:300,status:"finished",finishedAt:200,readingHistory:[{id:"run",finishedAt:200}],currentPage:300,role:"knowledge",coverUrl:"https://example.com/cover.jpg"};
  assert.ok(c.match(left,right));assert.equal(c.match({...left,author:"Other"},right),null);
  assert.equal(c.match({...left,seriesNumber:"1"},{...right,seriesNumber:"2"}),null);
  assert.equal(c.match({...left,isbn:"123",author:"Writer"},{...right,title:left.title,isbn:"456"}).exact,false);
  const a={bookId:"a",ratings:{overall:4},notes:[{id:"n",text:"A"}],receipts:{writing50:{eventId:"e1"}},quotes:[{id:"q",text:"A"}]};
  const b={bookId:"b",ratings:{overall:5},notes:[{id:"n",text:"B",readId:"run"}],receipts:{writing50:{eventId:"e2"}},quotes:[{id:"q",text:"B"}]};
  const data={bookLibrary:{items:[left,right],logs:[{id:"logA",bookId:"a",readId:"run"},{id:"logB",bookId:"b",readId:"run"}],shelfCustomization:{arrangements:[{orderedBookIds:["b","a"]}],bookOverrides:[{id:"a",color:"red"},{id:"b",color:"blue"}]}},bookJournalV1:{entries:[a,b],personalFavorites:{books:[{bookId:"b"}]},readingAdventure2027:{completed:{challenge:{bookId:"b"}}}},shop:{items:[{id:"shop",linkedType:"book",linkedId:"b"}]},dailyPlanner:{picks:[{sourceType:"book",sourceId:"b"}]},rewardLedger:{events:[{id:"reward",source:"book-finish",sourceId:"b"}]}};
  const before=clone(data),preview=c.mergePreview(data,"a","b");
  assert.throws(()=>c.merge(data,"a","b",{},preview.guard),/Choose/);
  const choices=Object.fromEntries(preview.fields.map(f=>[f.path,f.path==="journal.ratings.overall"||f.path==="shelf"?"source":"target"]));
  const next=c.merge(data,"a","b",choices,preview.guard,{milestones:()=>[{key:"writing150",earned:true}]});
  const api2={getState:()=>data,saveState:()=>true};
  assert.throws(()=>c.commit(data,next,"test",{...api2,saveState:()=>false}),/Save failed/);
  assert.deepEqual(clone(data),before);
  c.commit(data,next,"test",api2);
  assert.equal(data.bookLibrary.items.length,1);assert.equal(c.resolve(data,"b"),"a");
  assert.equal(data.bookLibrary.items[0].author,"Writer");assert.equal(data.bookLibrary.items[0].readingHistory.length,2);
  assert.equal(data.bookLibrary.logs[1].originalBookId,"b");assert.notEqual(data.bookLibrary.logs[1].readId,"run");
  const journal=data.bookJournalV1.entries[0];assert.equal(journal.ratings.overall,5);assert.equal(journal.notes.length,2);assert.equal(journal.quotes.length,2);
  assert.equal(journal.mergedReceiptHistory[0].receipt.eventId,"e2");assert.ok(journal.mergeSuppressedMilestones.includes("writing150"));
  assert.equal(data.bookJournalV1.personalFavorites.books[0].bookId,"a");assert.equal(data.bookJournalV1.readingAdventure2027.completed.challenge.bookId,"a");
  assert.equal(data.shop.items[0].linkedId,"a");assert.equal(data.dailyPlanner.picks[0].sourceId,"a");assert.deepEqual(data.rewardLedger,before.rewardLedger);
  assert.equal(data.bookLibrary.shelfCustomization.bookOverrides[0].color,"blue");
  const persisted=clone(data);Object.assign(data,persisted);c.undo(data,api2);
  assert.deepEqual(clone(data),before);
  c.commit(data,c.removal(data,"b","deleted"),"trash",api2);assert.equal(c.active(data,"b"),undefined);assert.equal(c.historical(data,"b").title,right.title);
  assert.equal(data.bookLibrary.logs.length,2);assert.equal(data.bookJournalV1.entries.length,2);
  data.bookLibrary.items[0].title="Changed";assert.throws(()=>c.undo(data,api2),/changed/);
  c.commit(data,c.restore(data,"b"),"restore",api2);assert.equal(c.active(data,"b").id,"b");
  console.log("C3 synthetic merge, receipts, failed save, undo and recoverable trash passed.");
}

// C4: exact-ID external research is independent of provider availability.
{
  const prior=window.LifeRPGBookJournal;
  const vocabulary={general:["Romance"],character:["Golden Retriever"],relationship:["Forced Proximity"],setting:["Academy"],experience:["Cozy"]};
  window.LifeRPGBookJournal={tagPool:(_r,k)=>vocabulary[k],mergeCatalogTags:(root,book,incoming)=>{
    let record=root.bookJournalV1.entries.find(r=>r.bookId===book.id);
    if(!record){record={bookId:book.id,tags:[],tagGroups:{}};root.bookJournalV1.entries.push(record);}
    record.tags=[...new Set([...record.tags,...incoming.tags])];for(const [k,v] of Object.entries(incoming.tagGroups))record.tagGroups[k]=[...new Set([...(record.tagGroups[k]||[]),...v])];return true;
  }};
  const books=Array.from({length:110},(_,i)=>({id:"r"+i,title:"Title "+i,author:"Author",kind:"book",status:i%2?"want":"finished",description:i===0?"Manual":""}));
  books.push({id:"m",title:"Manga",kind:"manga",status:"want"},{id:"f",title:"Fic",kind:"fanfiction",status:"want",externalUrl:"https://archiveofourown.org/works/123"});
  const root={bookLibrary:{items:books,metadataEnrichmentV1:{rows:{"book:r1":{status:"failed"}}}},bookJournalV1:{entries:[{bookId:"r0",tags:[],tagGroups:{},notes:[{text:"PRIVATE"}],ratings:{overall:5}}]},coins:500,rewardLedger:{events:[{id:"old"}]}};
  assert.equal(api.researchBatch(root,{scope:"all",limit:25}).batch.length,25);
  assert.equal(api.researchBatch(root,{scope:"all",limit:50}).batch.length,50);
  assert.equal(api.researchBatch(root,{scope:"all",limit:100}).batch.length,100);
  assert.equal(api.researchBatch(root,{scope:"all",limit:"all"}).batch.length,110);
  assert.equal(api.researchBatch(root,{scope:"all",media:"fanfiction",limit:"all"}).batch[0].id,"f");
  assert.equal(api.researchBatch(root,{scope:"unread",limit:"all"}).batch.length,55);
  assert.equal(api.researchBatch(root,{scope:"failed"}).batch[0].id,"r1");
  const selection=api.researchBatch(root,{scope:"selection",selected:["r0","r1"],limit:25}).batch;
  assert.equal(selection.length,2);assert.ok(!JSON.stringify(selection).includes("PRIVATE"));assert.ok(!JSON.stringify(selection).includes("ratings"));
  const source="https://publisher.example/book";
  const row={id:"r0",title:"Title 0",author:"Author",description:"Unwanted change",source,tags:["Romance","Unknown"],tagGroups:{character:["Golden Retriever"],relationship:["Forced Proximity"],setting:["Academy"],experience:["Cozy"]},totalPages:300,isbn:"9780306406157",edition:{isbn:"9780306406157",source},status:"want"};
  let out=api.metadataAIResults(JSON.stringify([row,{...row,id:"unknown"}]),selection,root);
  assert.equal(out.rows.length,1);assert.match(out.error,/1 unknown/);
  const review=out.rows[0];assert.equal(review.fields.find(f=>f.key==="description").selected,false);
  assert.equal(review.fields.find(f=>f.key==="totalPages").selected,false);
  assert.ok(api.applyResearchRow(root,books[0],review));
  assert.equal(books[0].description,"Manual");assert.equal(books[0].totalPages,undefined);
  assert.equal(root.bookJournalV1.entries[0].notes[0].text,"PRIVATE");assert.equal(root.bookJournalV1.entries[0].ratings.overall,5);
  assert.equal(root.bookJournalV1.entries[0].tagGroups.experience[0],"Cozy");
  assert.equal(root.coins,500);assert.equal(root.rewardLedger.events.length,1);assert.equal(books.length,112);
  const second={...row,id:"r1",title:"Title 1",description:"New premise",isbn:"",totalPages:null,edition:{}};
  out=api.metadataAIResults(JSON.stringify([second]),[],root);assert.ok(api.applyResearchRow(root,books[1],out.rows[0]));assert.equal(books[1].description,"New premise");
  assert.equal(api.metadataAIResults(JSON.stringify([second,second]),[],root).rows.length,0);
  assert.equal(api.metadataAIResults("{",[],root).rows.length,0);
  const repeat=api.metadataAIResults(JSON.stringify([second]),[],root).rows[0];assert.ok(!repeat.fields.some(f=>f.key==="description"||f.key==="general"));
  books[1].isbn="9780306406157";
  const wrong=api.metadataAIResults(JSON.stringify([{...second,isbn:"9780140328721",totalPages:250,edition:{isbn:"9780140328721",source}}]),[],root).rows[0];
  assert.ok(!wrong.fields.some(f=>["isbn","totalPages"].includes(f.key)));assert.match(wrong.warning,/different edition/);
  assert.equal(api.verifiedResearchIsbn("9780306406157"),"9780306406157");
  assert.equal(api.safeResearchPageCount({currentPage:120,status:"reading"},120),false);
  assert.equal(api.safeResearchPageCount({currentPage:120,status:"reading"},121),true);
  const stale={id:"r-stale",title:"Stale",author:"Author",kind:"book",isbn:"9780306406157",currentPage:10,status:"reading"};books.push(stale);
  const preview=api.metadataAIResults(JSON.stringify([{id:stale.id,title:stale.title,author:stale.author,totalPages:20,edition:{isbn:stale.isbn,source}}]),[],root).rows[0];
  stale.currentPage=30;
  assert.equal(api.applyResearchRow(root,stale,preview),false);assert.equal(stale.totalPages,undefined);assert.equal(api.verifiedResearchIsbn("9780306406158"),"");
  assert.equal(api.providerFailure({httpStatus:429}),"quota");assert.equal(api.providerFailure({httpStatus:403}),"auth");assert.equal(api.providerFailure({httpStatus:502}),"server");assert.equal(api.providerFailure(new TypeError()),"network");assert.equal(api.providerFailure({code:"parsing"}),"parsing");
  assert.equal(api.metadataCandidates({title:"Known",author:"Author"},[{title:"Known",author:"Author",provider:"googlebooks"}]).status,"missing-fields");
  assert.equal(api.metadataCandidates({title:"Known",author:"Author"},[]).status,"unmatched");
  window.LifeRPGBookJournal=prior;
  console.log("C4 research export filters, protected fields, exact-ID roundtrip, edition safety and diagnostics passed.");
}

// D4: physical and digital reading time is independent from page progress;
// a combined reading session creates exactly one canonical reading payout.
const timeBook={id:"d4-time",title:"Dense nonfiction",kind:"book",role:"knowledge",status:"reading",source:"physical",currentPage:40,totalPages:300};
state.bookLibrary.items.push(timeBook);
let beforeD4Rewards=rewards.length;
const beforeD4Logs=state.bookLibrary.logs.length;
api.logBook(timeBook,{minutes:15});
assert.equal(timeBook.currentPage,40);
assert.equal(state.bookLibrary.logs.at(-1).minutes,15);
assert.equal(state.bookLibrary.logs.at(-1).pages,0);
assert.equal(rewards.length,beforeD4Rewards+1);
api.logBook(timeBook,{pages:3,minutes:12});
assert.equal(timeBook.currentPage,43);
assert.equal(state.bookLibrary.logs.at(-1).minutes,12);
assert.equal(state.bookLibrary.logs.length,beforeD4Logs+2);
assert.equal(rewards.length,beforeD4Rewards+2);
const d4Serial={id:"d4-serial",title:"Study manga",kind:"manga",role:"japanese",status:"reading",source:"physical",progressUnit:"volumes",currentVolume:2,totalVolumes:10};
state.bookLibrary.items.push(d4Serial);beforeD4Rewards=rewards.length;
api.logBook(d4Serial,{minutes:15});assert.equal(d4Serial.currentVolume,2);
assert.equal(state.bookLibrary.logs.at(-1).minutes,15);assert.equal(rewards.length,beforeD4Rewards+1);
api.logBook(d4Serial,{volumes:1,minutes:25});assert.equal(d4Serial.currentVolume,3);
assert.equal(state.bookLibrary.logs.at(-1).volumes,1);assert.equal(rewards.length,beforeD4Rewards+2);
console.log("D4 reading time logs and canonical single payout.");
