(() => {
  "use strict";

  const app = window.LifeRPGApp;
  if (!app?.getState || !app?.saveState) {
    console.error("Life RPG Library could not initialize because LifeRPGApp is unavailable.");
    return;
  }

  const SCHEMA = 4;
  const LOOKUP_CACHE_KEY = "life-rpg-book-lookup-cache-v2";
  const LOOKUP_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
  const LOOKUP_LIMIT = 6; // Jikan only
  const BOOK_SEARCH_LIMIT = 40;
  const BOOK_SEARCH_CACHE_PREFIX = "books-v4:";
  let bulkMode = "catalog", bulkRows = [], bulkSeriesMatches = [], bulkController = null;
  const SHADOW_KEY = "life-rpg-book-library-shadow-v1";
  const MAX_LOGS = 1200;

  const TASTE_GROUPS = {character:"libraryTagCharacter",relationship:"libraryTagRelationship",setting:"libraryTagSetting",experience:"libraryTagExperience"};
  const TASTE_FIELDS = [...Object.values(TASTE_GROUPS), "libraryTagInclude", "libraryTagExclude", "libraryLengthFilter", "librarySeriesFilter"];

  const DISCOVERY_GROUPS = {general:"Genres & tropes",character:"Character types",relationship:"Relationship dynamics",setting:"World & setting",experience:"Reading experience"};
  let discoveryTags = [], discoveryMode = "all", discoveryVocabulary = {};
  const METADATA_FIELDS=["description","author","series","seriesNumber","isbn","totalPages","publisher","publishYear","language"];
  const METADATA_GROUPS=["general","character","relationship","setting","experience"];
  const providerLabels={quota:"HTTP 429 / quota",auth:"HTTP 401/403 / access denied",server:"server error",network:"network / CORS (browser cannot distinguish)",timeout:"request timed out",parsing:"invalid response / parsing",http:"HTTP error",paused:"provider paused",canceled:"canceled"};
  const scanResponseCache=new Map(),providerCooldown=new Map();
  const RESEARCH_FIELDS=["description",...METADATA_GROUPS,"totalPages","isbn","series","seriesNumber","publisher","publishYear","language"];
  const RESEARCH_EDITION=["totalPages","isbn","publisher","publishYear","language"];
  const RESEARCH_LABELS={description:"Spoiler-free description",...DISCOVERY_GROUPS,totalPages:"Page count",isbn:"ISBN",series:"Series",seriesNumber:"Volume / book number",publisher:"Publisher",publishYear:"Publication year",language:"Language"};
  const METADATA_AI_SIZE=25, METADATA_PAGE=20;
  let metadataController=null, metadataPage=0, metadataAIBatch=[], metadataAIPreview=[], metadataMode="catalog", metadataAIroot=null,metadataAISeen=new Set();
  let metadataScan=newProviderScan();
  const OWNERSHIP = { unknown: "Ownership unknown", owned: "Owned", unowned: "Not owned" };
  const bulkDecisions = new Map();

  const STATUSES = {
    reading: { label: "Reading", icon: "📖" },
    want: { label: "Want to Read", icon: "✦" },
    owned: { label: "Owned / Unread", icon: "⌂" },
    paused: { label: "Paused", icon: "◷" },
    finished: { label: "Finished", icon: "✓" },
    dnf: { label: "DNF", icon: "×" }
  };

  const KINDS = {
    book: { label: "Book", icon: "📚" },
    fanfiction: { label: "Fanfiction", icon: "✍️" },
    manga: { label: "Manga", icon: "🌸" },
    manhwa: { label: "Manhwa", icon: "💜" },
    webtoon: { label: "Webtoon", icon: "📱" }
  };

  const ROLES = {
    fun: { label: "For Fun", icon: "🌸", realm: "Hobbies", description: "Fiction, comfort reads, romance, fantasy — because you want to read it." },
    knowledge: { label: "Knowledge", icon: "📚", realm: "Knowledge", description: "Nonfiction you want to learn from or think with." },
    growth: { label: "Personal Growth", icon: "✨", realm: "Knowledge", description: "Self-development, reflection, life skills, perspective." },
    japanese: { label: "Japanese", icon: "あ", realm: "Japanese", description: "Reading that supports Japanese study or immersion." },
    work: { label: "Work", icon: "📎", realm: "Work", description: "Books you are reading mainly for school or professional reasons." }
  };

  const SOURCES = {
    physical: { label: "Physical", icon: "📕" },
    kindle: { label: "Kindle", icon: "▣" },
    ku: { label: "Kindle Unlimited", icon: "∞" },
    borrowed: { label: "Borrowed", icon: "↗" },
    audio: { label: "Audiobook", icon: "🎧" },
    online: { label: "Read online", icon: "↗" },
    other: { label: "Other", icon: "✦" }
  };

  const els = {
    add: byId("addBookButton"),
    addSecondary: byId("addBookButtonSecondary"),
    emptyAdd: byId("libraryEmptyCreate"),
    bulk: byId("bulkAddBooksButton"),
    board: byId("libraryBoard"),
    empty: byId("libraryEmpty"),
    search: byId("librarySearch"),
    status: byId("libraryStatusFilter"),
    sort: byId("librarySort"),
    viewToggle: byId("libraryViewToggle"),
    mobileAdd: byId("libraryMobileAdd"),
    mobileBulk: byId("libraryMobileBulk"),
    roleFilters: byId("libraryRoleFilters"),
    kindFilters: byId("libraryKindFilters"),
    readingSummary: byId("librarySummaryReading"),
    wantSummary: byId("librarySummaryWant"),
    finishedSummary: byId("librarySummaryFinished"),
    ao3Bookmarklet: byId("libraryAo3Bookmarklet"),
    ao3Copy: byId("libraryAo3Copy"),
    ao3InstallStatus: byId("libraryAo3InstallStatus"),

    dialog: byId("bookDialog"),
    form: byId("bookForm"),
    editId: byId("bookEditId"),
    dialogTitle: byId("bookDialogTitle"),
    close: byId("bookDialogClose"),
    cancel: byId("cancelBookButton"),
    deleteButton: byId("deleteBookButton"),
    saveAnother: byId("saveBookAnotherButton"),
    title: byId("bookTitle"),
    author: byId("bookAuthor"),
    kind: byId("bookKind"),
    kindDetails: byId("bookKindDetails"),
    bookLookupPanel: byId("bookLookupPanel"),
    bookPageDetails: byId("bookPageDetails"),
    externalUrl: byId("bookExternalUrl"),
    fandom: byId("bookFandom"),
    publicationStatus: byId("bookPublicationStatus"),
    currentChapter: byId("bookCurrentChapter"),
    totalChapters: byId("bookTotalChapters"),
    chapterDetails: byId("bookChapterDetails"),
    volumeDetails: byId("bookVolumeDetails"),
    currentVolume: byId("bookCurrentVolume"),
    totalVolumes: byId("bookTotalVolumes"),
    progressUnit: byId("bookProgressUnit"),
    epubFile: byId("bookEpubFile"),
    epubStatus: byId("bookEpubStatus"),
    source: byId("bookSource"),
    totalPages: byId("bookTotalPages"),
    currentPage: byId("bookCurrentPage"),
    series: byId("bookSeries"),
    seriesNumber: byId("bookSeriesNumber"),
    seriesTotal: byId("bookSeriesTotal"),
    seriesDatalist: byId("bookSeriesDatalist"),
    seriesSuggestions: byId("bookSeriesSuggestions"),
    continueSeries: byId("bookContinueSeries"),
    preferredGoal: byId("bookPreferredGoal"),
    notes: byId("bookNotes"),
    advanced: byId("bookAdvancedDetails"),
    preview: byId("bookQuickPreview"),
    lookupPanel: byId("bookLookupPanel"),
    lookupHeading: byId("bookLookupHeading"), lookupProvider: byId("bookLookupProvider"), lookupFootnote: byId("bookLookupFootnote"),
    lookupQuery: byId("bookLookupQuery"),
    lookupSearch: byId("bookLookupSearch"),
    lookupStatus: byId("bookLookupStatus"),
    lookupSelection: byId("bookLookupSelection"),
    lookupResults: byId("bookLookupResults"),

    bulkDialog: byId("bookBulkDialog"),
    bulkForm: byId("bookBulkForm"),
    bulkClose: byId("bookBulkClose"),
    bulkCancel: byId("bookBulkCancel"),
    bulkText: byId("bookBulkText"),
    bulkStatus: byId("bookBulkStatus"),
    bulkRole: byId("bookBulkRole"),
    bulkSource: byId("bookBulkSource"),
    bulkPreview: byId("bookBulkPreview"),
    rewardHint: byId("bookRewardHint"),

    logDialog: byId("bookLogDialog"),
    logForm: byId("bookLogForm"),
    logId: byId("bookLogId"),
    logTitle: byId("bookLogTitle"),
    logPicker: byId("bookLogPicker"),
    logChainStatus: byId("bookLogChainStatus"),
    logClose: byId("bookLogClose"),
    logCancel: byId("bookLogCancel"),
    logPosition: byId("bookLogPosition"),
    logPagesWrap: byId("bookLogPagesWrap"),
    logPages: byId("bookLogPages"),
    logEndPage: byId("bookLogEndPage"),
    logMinutesWrap: byId("bookLogMinutesWrap"),
    logMinutes: byId("bookLogMinutes"),
    logChapter: byId("bookLogChapter"),
    logChapterCheck: byId("bookLogChapterCheck"),
    logChapterDetails: byId("bookLogChapterDetails"),
    logChapterCount: byId("bookLogChapterCount"),
    logChapterEnd: byId("bookLogChapterEnd"),
    logVolumeDetails: byId("bookLogVolumeDetails"),
    logVolumeCount: byId("bookLogVolumeCount"),
    logVolumeEnd: byId("bookLogVolumeEnd"),
    logPreview: byId("bookLogPreview"),
    finishButton: byId("bookFinishButton"),
    finishHint: byId("bookFinishHint"),

    toast: byId("libraryToast"),
    toastTitle: byId("libraryToastTitle"),
    toastDetail: byId("libraryToastDetail")
  };

  const OVERVIEW_STATUSES = ["finished", "dnf", "reading", "paused", "want", "owned"];
  let initialized = false;
  let selectedRole = "all";
  let selectedKind = "all";
  let selectedSort = safeStorageGet("life-rpg-library-sort-v291") || "smart";
  let viewMode = ["grid", "list", "shelf", "overview"].includes(safeStorageGet("life-rpg-library-view-v291")) ? safeStorageGet("life-rpg-library-view-v291") : "grid";
  let detailBookId = "";
  let detailTrigger = null;
  let previousBoardMarkup = null;
  let previousDetailMarkup = null;
  let previousOverviewMarkup = null;
  function showLibraryDialog(dialog) {
    if (!dialog || dialog.open) return;
    if (window.LifeRPGModalManager?.show) window.LifeRPGModalManager.show(dialog);
    else dialog.showModal();
  }
  let toastTimer = null;
  let logSuggestion = null;
  let logEntryMode = "pages";
  let lookupResults = [];
  let selectedLookup = null;
  let lookupCleared = false;
  let lookupController = null;
  let lookupDetailController = null;
  let lookupResultsCollapsed = false;

  const quickCoverPending=new Set(),quickCoverMessages=new Map();
  let recoveryRoot=null,recoveryRows=[],recoveryController=null;

  // Customization belongs to the canonical bookLibrary save, not to book records.
  let shelfDecorId="", shelfDecorDrag=null;
  let shelfDraft = null, shelfEditor = null, shelfTab = "colors", shelfTarget = null, shelfDrag = null;
  const SHELF_SORTS = {smart:"Smart shelf",title:"Title",author:"Author",series:"Series",genre:"Genre / first tag",rating:"Overall rating",status:"Reading status",lastRead:"Last read",added:"Date added",pages:"Pages",kind:"Media type",updated:"Recently updated",progress:"Progress"};
  const SHELF_FONTS = ["inherit","Georgia","serif","sans-serif","monospace"];
  const SHELF_PRESETS = [
    ["Dreamy Pastels","#D8C8EF #EAC4D5 #C5DCCB #F5E5B8 #B5CEDF"],["Muted Harvest","#EED9C4 #DDA28A #B47A7A #8F9B6E #785E4A"],
    ["Sweater Weather","#F8D2C3 #D8A7B1 #B5838D #7D8CA3 #555B66"],["Enchanted Forest","#DDE3C4 #A6B58B #778C70 #526B59 #C3A782"],
    ["Midnight Library","#34394F #565477 #897DA8 #B6A1C5 #D9C5A0"],["Strawberry Milk","#F9E8E3 #F3CBD2 #DCA6B5 #BD839B #E8D6C9"]
  ];
  function shelfHex(v){return typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v)?v.toUpperCase():null;}
  function shelfColors(v){const parts=String(v||"").trim().split(/[\s,]+/);return parts.length&&parts.every(shelfHex)?parts.map(shelfHex):null;}
  function shelfCopy(v){return JSON.parse(JSON.stringify(v));}
  // Spine templates are optional, scoped to the library, and reference only template-local artwork.
  const SPINE_ORNAMENTS={star:"✦",moon:"☾",flower:"✿",leaf:"❧",diamond:"◇",sparkle:"✧",heart:"♡",flourish:"❦"};
  const SPINE_PATTERNS=["dots","stripes","crosshatch"];
  const SPINE_ASSET_LIMIT=180000,SPINE_TOTAL_LIMIT=1200000;
  let spineTemplateId="",spineLayerId="",spineSampleId="",spineDrag=null,spineUploadToken=0;
  const spineImageUrls=new Map();
  function spineNumber(v,def,min,max){return typeof v==="number"&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):def;}
  function spineImage(v){return typeof v==="string"&&v.length<=SPINE_ASSET_LIMIT&&/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:null;}
  function spineImageUrl(data){
    if(!spineImage(data))return "";
    if(!window.URL?.createObjectURL||typeof window.atob!=="function")return data;
    if(!spineImageUrls.has(data)){
      const [prefix,encoded]=data.split(","),bytes=Uint8Array.from(window.atob(encoded),c=>c.charCodeAt(0));
      spineImageUrls.set(data,window.URL.createObjectURL(new Blob([bytes],{type:prefix.slice(5,-7)})));
    }
    return spineImageUrls.get(data);
  }
  function spinePruneImages(){
    if(!spineImageUrls.size)return;
    const saved=model().shelfCustomization?.templates,templates=[...(Array.isArray(saved)?saved:[]),...(shelfDraft?.templates||[])];
    const keep=new Set(templates.flatMap(t=>(Array.isArray(t?.layers)?t.layers:[]).map(l=>l?.image).filter(Boolean)));
    for(const [data,url] of spineImageUrls)if(!keep.has(data)){window.URL.revokeObjectURL(url);spineImageUrls.delete(data);}
  }
  function spineLayer(raw){
    if(!raw||typeof raw.id!=="string"||!["text","sticker","shape","image"].includes(raw.type))return null;
    const type=raw.type,l={id:raw.id,type,x:spineNumber(raw.x,.5,0,1),y:spineNumber(raw.y,.5,0,1),width:spineNumber(raw.width,.8,.05,1.5),height:spineNumber(raw.height,.18,.025,1.5),rotation:spineNumber(raw.rotation,0,-180,180),opacity:spineNumber(raw.opacity,1,0,1),visible:raw.visible!==false};
    if(shelfHex(raw.color))l.color=shelfHex(raw.color);
    if(type==="text"){l.text=typeof raw.text==="string"?raw.text.slice(0,500):"";l.font=SHELF_FONTS.includes(raw.font)?raw.font:"Georgia";l.fontSize=spineNumber(raw.fontSize,.25,.06,1);l.align=["left","center","right"].includes(raw.align)?raw.align:"center";l.bold=raw.bold===true;}
    if(type==="sticker")l.ornament=Object.hasOwn(SPINE_ORNAMENTS,raw.ornament)?raw.ornament:"star";
    if(type==="shape")l.shape=["line","rectangle","oval","outline"].includes(raw.shape)?raw.shape:"line";
    if(type==="image"){if(typeof raw.assetId==="string"&&raw.assetId)l.assetId=raw.assetId;if(raw.image!==undefined)l.image=spineImage(raw.image);}
    if(raw.mirror===true)l.mirror=true;
    return l;
  }
  function spineTemplate(raw){
    if(!raw||typeof raw.id!=="string"||!raw.id||typeof raw.name!=="string")return null;
    const b=raw.background||{},border=raw.border||{},seen=new Set();
    return {id:raw.id,name:raw.name.slice(0,100),background:{mode:["inherit","solid","gradient","pattern"].includes(b.mode)?b.mode:"inherit",color:shelfHex(b.color)||"#D8C8EF",color2:shelfHex(b.color2)||"#F5E8B8",pattern:SPINE_PATTERNS.includes(b.pattern)?b.pattern:"dots"},
      border:{kind:["none","solid","double","dashed","ornament"].includes(border.kind)?border.kind:"none",color:shelfHex(border.color)||"#B99883",width:spineNumber(border.width,2,1,6)},
      layers:(Array.isArray(raw.layers)?raw.layers:[]).slice(0,40).map(spineLayer).filter(l=>l&&!seen.has(l.id)&&seen.add(l.id))};
  }
  function spineNewTemplate(){return spineTemplate({id:makeId("spine"),name:"New spine",background:{mode:"inherit"},border:{kind:"double",color:"#B99883",width:2},layers:[
    {id:makeId("layer"),type:"sticker",ornament:"star",x:.5,y:.12,width:.6,height:.12},
    {id:makeId("layer"),type:"text",text:"{{title}}",x:.5,y:.5,width:1.45,height:.24,rotation:90,fontSize:.26,bold:true},
    {id:makeId("layer"),type:"text",text:"{{author}}",x:.5,y:.84,width:.85,height:.1,fontSize:.17},
    {id:makeId("layer"),type:"text",text:"{{volume}}",x:.5,y:.94,width:.8,height:.07,fontSize:.18}]});}
  function spineTemplateRef(s,book,context){
    const t=shelfTheme(s),o=context.books.get(String(book.id)),series=o?.bypassSeries?null:context.series.get(shelfSeriesId(book));
    const id=o?.templateId??series?.templateId??t.templateId;
    return context.templates.get(id)||null;
  }
  function spineResolvedText(text,book,display={},style={}){
    const values={title:style.showTitle===false?"":display.displayTitle??book.title,author:style.showAuthor===false?"":display.displayAuthor??book.author,series:book.series,volume:style.showVolume===false?"":display.displayVolume??book.seriesNumber};
    return text.replace(/\{\{(title|author|series|volume)\}\}/g,(_,k)=>String(values[k]??""));
  }
  function spineBackground(t){
    const b=t.background;
    if(b.mode==="solid")return b.color;
    if(b.mode==="gradient")return `linear-gradient(180deg,${b.color},${b.color2})`;
    if(b.mode==="pattern"){
      if(b.pattern==="stripes")return `repeating-linear-gradient(45deg,${b.color} 0 5px,${b.color2} 5px 7px)`;
      if(b.pattern==="crosshatch")return `repeating-linear-gradient(45deg,transparent 0 6px,${b.color2} 6px 7px),repeating-linear-gradient(-45deg,${b.color} 0 6px,${b.color2} 6px 7px)`;
      return `radial-gradient(circle,${b.color2} 1px,transparent 1.5px) 0 0/7px 7px,${b.color}`;
    }
    return "";
  }
  function spineLayerMarkup(l,book,look,selected="",interactive=false){
    if(!l.visible&&!interactive)return "";
    const color=l.color||look.lettering||"#171717";
    // A rotated text layer is sized relative to the spine's long axis; normal orientation uses the short axis.
    const rotated=l.type==="text"&&Math.abs(l.rotation)%180>45&&Math.abs(l.rotation)%180<135;
    const w=rotated?`calc(var(--spine-h) * ${l.width})`:`${l.width*100}%`;
    const h=rotated?`calc(var(--spine-w) * ${Math.min(l.height*3,1.5)})`:`${l.height*100}%`;
    const css=`left:${l.x*100}%;top:${l.y*100}%;width:${w};height:${h};transform:translate(-50%,-50%) rotate(${l.rotation}deg) scaleX(${l.mirror?-1:1});opacity:${l.visible?l.opacity:0.25};color:${color};`;
    let inside="";
    if(l.type==="text")inside=`<span style="font-family:${escAttr(l.font)};font-size:calc(var(--spine-w) * ${l.fontSize});font-weight:${l.bold?700:400};text-align:${l.align}">${esc(spineResolvedText(l.text,book,look.display,look.style))}</span>`;
    if(l.type==="sticker")inside=`<span class="spine-ornament" style="font-size:calc(var(--spine-w) * ${Math.min(l.width,l.height*3)})">${SPINE_ORNAMENTS[l.ornament]}</span>`;
    if(l.type==="shape")inside=`<span class="spine-shape spine-shape-${l.shape}"></span>`;
    if(l.type==="image"){const src=window.LifeRPGCreativeAssets?.src(l.assetId)||(l.image?spineImageUrl(l.image):"");if(src)inside=`<img alt="" draggable="false" src="${escAttr(src)}">`;}
    return `<span class="spine-design-layer ${l.id===selected?"spine-layer-selected":""}" style="${escAttr(css)}" ${interactive?`data-spine-layer="${escAttr(l.id)}"`:""}>${inside}</span>`;
  }
  function spineDesignMarkup(t,book,look,{interactive=false,selected=""}={}){
    const b=t.border,background=spineBackground(t);
    const border=b.kind==="ornament"?"double":b.kind;
    const borderHtml=b.kind==="none"?"":`<span class="spine-design-border" style="border:${b.width}px ${border} ${b.color}">${b.kind==="ornament"?'<span>❧</span><span>❦</span>':""}</span>`;
    const letter=background?shelfContrast(t.background.color):look.lettering;
    return `<span class="spine-design" style="${background?"background:"+escAttr(background):""}">${borderHtml}${t.layers.map(l=>spineLayerMarkup(l,book,{...look,lettering:letter},selected,interactive)).join("")}</span>`;
  }
  function spineSelection(s){
    const t=s.templates.find(x=>x.id===spineTemplateId)||s.templates[0];spineTemplateId=t?.id||"";
    const l=t?.layers.find(x=>x.id===spineLayerId)||t?.layers[0];spineLayerId=l?.id||"";return {t,l};
  }
  function spineOptions(s,inherit=false){return [...(inherit?[["","No template"],["inherit","Inherit"]]:[["","No template"]]),...s.templates.map(t=>[t.id,t.name])];}
  function spineControl(key,label,value,min,max,step=1){return `<label class="spine-number-field">${esc(label)} <input type="range" min="${min}" max="${max}" step="${step}" data-shelf-field="spine.${key}" value="${value}"><output>${Number(value).toFixed(step<1?2:0)}</output></label>`;}
  function spineStudioMarkup(s){
    const {t,l}=spineSelection(s),books=model().items;
    let html=`<div class="spine-studio-heading">${shelfSelect("spine.selection",s.templates.map(t=>[t.id,t.name]),t?.id||"","Template")}${shelfButton("spine-new","New template")}${shelfButton("spine-duplicate","Duplicate",!t)}${shelfButton("spine-delete","Delete",!t)}</div>`;
    if(!t)return html+'<p>Create a template to design a book spine.</p>';
    const sample=books.find(b=>String(b.id)===spineSampleId)||books[0];spineSampleId=String(sample?.id||"");
    const current=shelfTheme(s);
    html+=`<div class="spine-studio-heading"><label>Name<input data-shelf-field="spine.name" maxlength="100" value="${escAttr(t.name)}"></label>${shelfButton("spine-apply-theme","Use for active theme",current.id==="legacy")}${current.templateId===t.id?"<small>Used by active theme</small>":current.id==="legacy"?"<small>Choose a custom theme to apply globally, or assign to a book or series.</small>":""}</div>
    <div class="spine-studio-grid"><div class="spine-studio-preview"><label>Preview book<select data-shelf-field="spine.sample">${shelfOptions(books.map(b=>[String(b.id),b.title]),spineSampleId)}</select></label><div id="spineDesignCanvas" aria-label="Spine design preview"></div><small>Drag a layer to position it, or use the controls.</small></div>
    <div class="spine-studio-controls"><details open><summary>Background &amp; border</summary>
      ${shelfSelect("spine.bgMode",[["inherit","Theme color"],["solid","Solid"],["gradient","Gradient"],["pattern","Pattern"]],t.background.mode,"Background")}
      ${t.background.mode!=="inherit"?shelfColorInput("spine.bgColor",t.background.color,"Color"):""}
      ${["gradient","pattern"].includes(t.background.mode)?shelfColorInput("spine.bgColor2",t.background.color2,"Accent"):""}
      ${t.background.mode==="pattern"?shelfSelect("spine.pattern",SPINE_PATTERNS.map(x=>[x,x]),t.background.pattern,"Pattern"):""}
      ${shelfSelect("spine.border",[["none","None"],["solid","Solid"],["double","Double"],["dashed","Dashed"],["ornament","Ornamental"]],t.border.kind,"Border")}
      ${t.border.kind!=="none"?shelfColorInput("spine.borderColor",t.border.color,"Border color")+spineControl("borderWidth","Width",t.border.width,1,6):""}</details>
      <details open><summary>Layers</summary><div class="spine-add-layer">${["text","sticker","shape","image"].map(x=>shelfButton("spine-add:"+x,"+ "+x,t.layers.length>=40)).join("")}</div>
      <div class="spine-layer-list">${t.layers.map((x,i)=>`<div class="spine-layer-row"><button type="button" class="secondary-button" data-shelf-action="spine-layer:${i}" aria-pressed="${x.id===l?.id}">${esc(x.type==="text"?x.text||"Text":x.type==="sticker"?SPINE_ORNAMENTS[x.ornament]+" Sticker":x.type)}</button>${shelfButton("spine-up:"+i,"↑",i===0)}${shelfButton("spine-down:"+i,"↓",i===t.layers.length-1)}${shelfButton("spine-remove:"+i,"×")}</div>`).join("")}</div>
      ${l?spineLayerControls(l):"<p>Add a layer to start.</p>"}</details></div></div>`;
    return html;
  }
  function spineLayerControls(l){
    let h=`<div class="spine-layer-properties"><label><input type="checkbox" data-shelf-field="spine.visible" ${l.visible?"checked":""}> Visible</label>`;
    if(l.type==="text")h+=`<label>Text<textarea maxlength="500" data-shelf-field="spine.text">${esc(l.text)}</textarea></label><div class="spine-add-layer">${["title","author","series","volume"].map(k=>shelfButton("spine-token:"+k,k)).join("")}</div>`+shelfSelect("spine.font",SHELF_FONTS.map(f=>[f,f]),l.font,"Font")+shelfSelect("spine.align",[["left","Left"],["center","Center"],["right","Right"]],l.align,"Alignment")+spineControl("fontSize","Text size",l.fontSize,.06,1,.01)+`<label><input type="checkbox" data-shelf-field="spine.bold" ${l.bold?"checked":""}> Bold</label>`;
    if(l.type==="sticker")h+=shelfSelect("spine.ornament",Object.entries(SPINE_ORNAMENTS).map(([v,g])=>[v,g+" "+v]),l.ornament,"Sticker");
    if(l.type==="shape")h+=shelfSelect("spine.shape",["line","rectangle","oval","outline"].map(x=>[x,x]),l.shape,"Shape");
    if(l.type==="image")h+=shelfButton("spine-choose-asset","Choose shared sticker")+`<label>Custom graphic (PNG, WebP, JPG or SVG)<input type="file" id="spineImageInput" accept="image/png,image/webp,image/jpeg,image/svg+xml"></label><small>Graphics are stored once in Creative Assets when you save.</small><span id="spineUploadStatus" role="status">${l.image||l.assetId?"Graphic loaded":"No graphic selected"}</span>`;
    else h+=shelfColorInput("spine.layerColor",l.color,"Color")+shelfButton("spine-auto-color","Automatic color");
    return h+`<label><input type="checkbox" data-shelf-field="spine.mirror" ${l.mirror?"checked":""}> Mirror horizontally</label>`+spineControl("x","Horizontal position",l.x,0,1,.01)+spineControl("y","Vertical position",l.y,0,1,.01)+spineControl("width","Width",l.width,.05,1.5,.01)+spineControl("height","Height",l.height,.025,1.5,.005)+spineControl("rotation","Rotation",l.rotation,-180,180)+spineControl("opacity","Opacity",l.opacity,0,1,.01)+"</div>";
  }
  function spineRefresh(){
    const node=byId("spineDesignCanvas");if(!node||!shelfDraft)return;
    const {t,l}=spineSelection(shelfDraft);if(!t){node.innerHTML="";return;}
    const b=model().items.find(x=>String(x.id)===spineSampleId)||{id:"sample",title:"A Cozy Story",author:"Your Author",series:"A New Series",seriesNumber:"1",kind:"book"};
    const spec=shelfSpineSpec(b),look=shelfLook(shelfDraft,b,spec,shelfContext(shelfDraft,[b]));
    const ratio=look.size==="uniform"?160/49:spec.height/spec.width,width=Math.min(100,Math.round(440/ratio)),height=Math.round(width*ratio);
    node.innerHTML=`<div class="spine-design-canvas" style="--spine-w:${width}px;--spine-h:${height}px;background:${escAttr(look.fill)};color:${look.lettering}">${spineDesignMarkup(t,b,look,{interactive:true,selected:l?.id})}</div>`;
  }
  function spineEditField(key,value){
    const s=shelfDraft,{t,l}=spineSelection(s);
    if(key==="selection"){spineTemplateId=value;spineLayerId="";shelfRenderEditor();return;}
    if(key==="sample"){spineSampleId=value;spineRefresh();return;}
    if(!t)return;
    if(key==="name")t.name=value.trim().slice(0,100)||t.name;
    else if(key==="bgMode"){t.background.mode=value;shelfRenderEditor();return;}
    else if(key==="bgColor")t.background.color=value;
    else if(key==="bgColor2")t.background.color2=value;
    else if(key==="pattern")t.background.pattern=value;
    else if(key==="border"){t.border.kind=value;shelfRenderEditor();return;}
    else if(key==="borderColor")t.border.color=value;
    else if(key==="borderWidth")t.border.width=Number(value);
    else if(l){if(key==="layerColor")l.color=value;else if(["x","y","width","height","rotation","opacity","fontSize"].includes(key))l[key]=Number(value);else if(["text","font","align","ornament","shape","visible","bold","mirror"].includes(key))l[key]=value;}
    spineRefresh();
  }
  function spineAction(cmd,arg){
    const s=shelfDraft,{t,l}=spineSelection(s),i=Number(arg);
    if(cmd==="spine-new"){const n=spineNewTemplate();s.templates.push(n);spineTemplateId=n.id;spineLayerId="";}
    else if(cmd==="spine-duplicate"&&t){if(spineImageTotal(s)+spineImageTotal({templates:[t]})>SPINE_TOTAL_LIMIT){window.alert("Artwork storage limit reached. Remove graphics before duplicating.");return;}const n=shelfCopy(t);n.id=makeId("spine");n.name=t.name+" copy";n.layers.forEach(l=>l.id=makeId("layer"));s.templates.push(n);spineTemplateId=n.id;spineLayerId="";}
    else if(cmd==="spine-delete"&&t){if(!window.confirm("Delete this template? Books using it will return to their inherited appearance."))return;s.templates=s.templates.filter(x=>x.id!==t.id);for(const x of [...s.themes,...s.seriesOverrides,...s.bookOverrides])if(x.templateId===t.id)delete x.templateId;spineTemplateId="";}
    else if(cmd==="spine-apply-theme"&&t&&shelfTheme(s).id!=="legacy")shelfTheme(s).templateId=t.id;
    else if(cmd==="spine-add"&&t&&t.layers.length<40){const n=spineLayer({id:makeId("layer"),type:arg,text:"{{title}}",x:.5,y:.5,opacity:1});if(n){t.layers.push(n);spineLayerId=n.id;}}
    else if(cmd==="spine-layer"&&t?.layers[i])spineLayerId=t.layers[i].id;
    else if(cmd==="spine-remove"&&t?.layers[i])t.layers.splice(i,1);
    else if(["spine-up","spine-down"].includes(cmd)&&t?.layers[i]){const j=i+(cmd==="spine-up"?-1:1);if(t.layers[j])[t.layers[i],t.layers[j]]=[t.layers[j],t.layers[i]];}
    else if(cmd==="spine-token"&&l?.type==="text")l.text=(l.text+" {{"+arg+"}}").trim().slice(0,500);
    else if(cmd==="spine-auto-color"&&l)delete l.color;
    else if(cmd==="spine-choose-asset"&&l?.type==="image"){window.LifeRPGCreativeAssets?.open({protect:s.templates.flatMap(t=>t.layers.map(l=>l.assetId).filter(Boolean)),onSelect:id=>{if(shelfDraft===s&&t.layers.includes(l)){l.assetId=id;delete l.image;shelfRenderEditor();}}});return;}
    else return;
    shelfRenderEditor();
  }
  function spineImageTotal(s){return s.templates.reduce((sum,t)=>sum+t.layers.reduce((n,l)=>n+(l.image?.length||0),0),0);}
  async function spineUpload(file){
    const s=shelfDraft,{t,l}=spineSelection(s),status=byId("spineUploadStatus"),token=++spineUploadToken;
    if(!file||!l||l.type!=="image")return;
    if(!["image/png","image/webp","image/jpeg","image/svg+xml"].includes(file.type)||file.size>12*1024*1024){if(status)status.textContent="Choose a PNG, WebP or JPG below 12 MB.";return;}
    try{
      const image=(await window.LifeRPGCreativeAssets.prepare(file)).data;
      if(s!==shelfDraft||token!==spineUploadToken||!s.templates.includes(t)||!t.layers.includes(l))return;
      if(!spineImage(image)||spineImageTotal(s)-(l.image?.length||0)+image.length>SPINE_TOTAL_LIMIT)throw Error("Graphic is too large for template storage.");
      const previous=l.image,previousId=l.assetId;l.image=image;delete l.assetId;
      if(window.LifeRPGCreativeAssets?.fitsSpines(s)===false){if(previous===undefined)delete l.image;else l.image=previous;if(previousId!==undefined)l.assetId=previousId;throw Error("Shared artwork storage is full. Remove unused graphics first.");}
      shelfRenderEditor();
    }catch(error){if(status&&s===shelfDraft&&token===spineUploadToken)status.textContent=error.message||"Graphic could not be opened.";}
  }

  const SHELF_DECOR={plant:"Potted plant",window:"Moon window",lights:"Fairy lights",candle:"Candle",mushroom:"Mushrooms",crystal:"Crystals",ladder:"Ladder",frame:"Picture frame",flowers:"Flower teacup",gap:"Empty space",shared:"Shared sticker"};
  function shelfDecorations(raw){
    const seen=new Set();
    return (Array.isArray(raw)?raw:[]).filter(d=>d&&typeof d.id==="string"&&d.id&&!seen.has(d.id)&&seen.add(d.id)&&Object.hasOwn(SHELF_DECOR,d.kind)&&(d.kind!=="shared"||typeof d.assetId==="string"&&d.assetId)).map(d=>({
      id:d.id,kind:d.kind,...(d.kind==="shared"?{assetId:d.assetId}:{}),before:typeof d.before==="string"?d.before:"",
      width:spineNumber(d.width,86,24,160),scale:spineNumber(d.scale,1,.25,1.5),x:spineNumber(d.x,.5,0,1),y:spineNumber(d.y,0,0,1),
      rotation:spineNumber(d.rotation,0,-180,180),opacity:spineNumber(d.opacity,1,0,1),mirror:d.mirror===true
    }));
  }
  function shelfDecorName(d){return d.kind==="shared"?(window.LifeRPGCreativeAssets?.get(d.assetId)?.name||"Shared sticker"):SHELF_DECOR[d.kind];}
  function shelfDecorMarkup(d,edit=false){
    const src=d.kind==="shared"?window.LifeRPGCreativeAssets?.src(d.assetId):d.kind==="window"?"assets/journal/illustrations/moon-window-v2.webp":d.kind==="flowers"?"assets/journal/illustrations/flower-teacup-v2.webp":"";
    const graphic=src?`<img src="${escAttr(src)}" alt="" draggable="false">`:d.kind==="shared"?"<span>?</span>":d.kind==="gap"?"":`<span class="shelf-prop-art shelf-prop-${d.kind}"><i></i><i></i><i></i><i></i><i></i></span>`;
    const css=`--decor-w:${d.width}px;--decor-scale:${d.scale};--decor-x:${d.x*100}%;--decor-y:${d.y*100}%;--decor-rotation:${d.rotation}deg;--decor-opacity:${d.opacity};--decor-mirror:${d.mirror?-1:1}`;
    return `<div class="library-shelf-slot shelf-decor-slot ${edit?"shelf-decor-edit":""} ${d.kind==="gap"?"shelf-decor-gap":""} ${edit&&d.id===shelfDecorId?"shelf-decor-selected":""}" style="${css}" ${edit?`data-shelf-action="decor-select:${escAttr(d.id)}" data-shelf-decor-id="${escAttr(d.id)}" role="button" tabindex="0" aria-label="Select ${escAttr(shelfDecorName(d))}"`:'aria-hidden="true"'}><span class="shelf-decor-area"><span class="shelf-decor-graphic">${graphic}</span></span></div>`;
  }
  function shelfDecorEditor(s){
    const a=shelfArrangement(s),ds=a.decorations||[],d=ds.find(x=>x.id===shelfDecorId);
    const order=a.legacyLayout?[...model().items].sort(compareBooks):shelfOrder(model().items,a,shelfJournals());
    const controls=d?shelfSelect("decor.before",[["","End of shelf"],...order.map(b=>[String(b.id),"Before "+b.title]),...(d.before&&!order.some(b=>String(b.id)===d.before)?[[d.before,"Missing book (at end)"]]:[])],d.before,"Position")+
      spineControl("decor.width","Reserved space",d.width,24,160,1).replace('spine.decor.','decor.')+ (d.kind==="gap"?"": [
      ["scale","Size",.25,1.5,.05],["x","Horizontal position",0,1,.01],["y","Height above shelf",0,1,.01],["rotation","Rotation",-180,180,1],["opacity","Opacity",0,1,.01]
      ].map(([k,label,min,max,step])=>spineControl("decor."+k,label,d[k],min,max,step).replace('spine.decor.','decor.')).join("")+`<label><input type="checkbox" data-shelf-field="decor.mirror" ${d.mirror?"checked":""}> Mirror horizontally</label>`)+
      shelfButton("decor-earlier","Move earlier")+shelfButton("decor-later","Move later")+shelfButton("decor-duplicate","Duplicate")+shelfButton("decor-remove","Remove"):"";
    return `<div class="shelf-decor-editor"><h3>Decorate ${esc(a.name)}</h3><div class="shelf-prop-picker">${Object.entries(SHELF_DECOR).map(([k,label])=>shelfButton(k==="shared"?"decor-shared":"decor-add:"+k,label)).join("")}</div><p>Choose an object, then drag it before a book or choose its position. Books reflow around the objects.</p><div class="shelf-decor-list">${ds.map(x=>`<button type="button" class="secondary-button" data-shelf-action="decor-select:${escAttr(x.id)}" aria-pressed="${x.id===shelfDecorId}">${esc(shelfDecorName(x))}</button>`).join("")}</div><div class="shelf-decor-controls">${controls}</div></div>`;
  }
  function shelfDecorAction(cmd,arg,s,a){
    const ds=a.decorations||(a.decorations=[]),d=ds.find(x=>x.id===shelfDecorId);
    const add=(kind,assetId)=>{const item=shelfDecorations([{id:makeId("decor"),kind,assetId,before:d?.before||"",width:kind==="gap"?48:86}])[0];if(item){ds.push(item);shelfDecorId=item.id;shelfRenderEditor();revealShelfDecor();}};
    if(cmd==="decor-shared"){window.LifeRPGCreativeAssets?.open({protect:s.arrangements.flatMap(a=>(a.decorations||[]).map(d=>d.assetId).filter(Boolean)),onSelect:id=>{if(shelfDraft===s)add("shared",id);}});return;}
    if(cmd==="decor-add"){add(arg);return;}
    if(cmd==="decor-select")shelfDecorId=arg;
    else if(d&&cmd==="decor-remove"){ds.splice(ds.indexOf(d),1);shelfDecorId=ds.at(-1)?.id||"";}
    else if(d&&cmd==="decor-duplicate"){const copy={...d,id:makeId("decor")};ds.splice(ds.indexOf(d)+1,0,copy);shelfDecorId=copy.id;}
    else if(d&&(cmd==="decor-earlier"||cmd==="decor-later")){
      const order=(a.legacyLayout?[...model().items].sort(compareBooks):shelfOrder(model().items,a,shelfJournals())).map(b=>String(b.id));order.push("");
      const i=ds.indexOf(d),step=cmd==="decor-earlier"?-1:1,neighbor=ds[i+step];
      if(neighbor?.before===d.before){ds[i]=neighbor;ds[i+step]=d;}
      else {const at=order.indexOf(d.before);d.before=order[Math.max(0,Math.min(order.length-1,(at<0?order.length-1:at)+step))];}
    }
    shelfRenderEditor();revealShelfDecor();
  }
  function revealShelfDecor(){byId("shelfPreview")?.querySelector(".shelf-decor-selected")?.scrollIntoView?.({block:"nearest",inline:"nearest"});}

  function shelfDefault(){
    const palettes=SHELF_PRESETS.map(([name,colors],i)=>({id:"preset-"+i,name,colors:shelfColors(colors),isPreset:true}));
    return {templates:[],palettes,themes:[{id:"legacy",name:"Legacy",paletteId:palettes[0].id,distribution:"series",sizeMode:"varied",style:{finish:"legacy"},legacyLayout:true},
      {id:"pastels",name:"Dreamy Pastels",paletteId:palettes[0].id,distribution:"series",sizeMode:"varied",shelfColor:"#B99883",backgroundColor:"#F5E8E1",style:{finish:"plain",cornerRadius:4}}],
      arrangements:[{id:"default",name:"Default",mode:"automatic",sort:{field:"smart",direction:"asc",keepSeriesTogether:true},legacyLayout:true,decorations:[]}],
      activeTheme:"legacy",activeArrangement:"default",bookOverrides:[],seriesOverrides:[]};
  }
  function shelfStyle(v){
    const s={}; if(!v||typeof v!=="object")return s;
    for(const k of ["fill","borderColor","textColor"])if(shelfHex(v[k]))s[k]=shelfHex(v[k]);
    if(["plain","outline","gradient","legacy"].includes(v.finish))s.finish=v.finish;
    if(Array.isArray(v.gradientColors)&&v.gradientColors.length>=2&&v.gradientColors.every(shelfHex))s.gradientColors=v.gradientColors.map(shelfHex);
    for(const k of ["borderWidth","cornerRadius"])if(typeof v[k]==="number"&&Number.isFinite(v[k]))s[k]=Math.max(0,Math.min(k==="borderWidth"?6:20,v[k]));
    for(const k of ["showTitle","showAuthor","showVolume"])if(typeof v[k]==="boolean")s[k]=v[k];
    if(SHELF_FONTS.includes(v.fontFamily))s.fontFamily=v.fontFamily;
    return s;
  }
  function shelfState(raw){
    const d=shelfDefault();if(!raw||typeof raw!=="object")return d;
    const valid=(rows,fn)=>{const seen=new Set();return (Array.isArray(rows)?rows:[]).filter(r=>r&&typeof r.id==="string"&&r.id&&typeof r.name==="string"&&!seen.has(r.id)&&seen.add(r.id)).map(fn).filter(Boolean);};
    d.templates=valid(raw.templates,spineTemplate);
    const templateRef=id=>id===""||d.templates.some(t=>t.id===id)?id:undefined;
    const palettes=valid(raw.palettes,p=>Array.isArray(p.colors)&&p.colors.length&&p.colors.every(shelfHex)?{id:p.id,name:p.name,colors:p.colors.map(shelfHex),isPreset:p.isPreset===true}:null);
    d.palettes=[...d.palettes,...palettes.filter(p=>!d.palettes.some(x=>x.id===p.id))];
    const paletteId=id=>d.palettes.some(p=>p.id===id)?id:d.palettes[0].id;
    const themes=valid(raw.themes,t=>({id:t.id,name:t.name,templateId:templateRef(t.templateId),paletteId:paletteId(t.paletteId),distribution:["series","alternating","mixed","gradient"].includes(t.distribution)?t.distribution:"series",sizeMode:["varied","uniform","compact"].includes(t.sizeMode)?t.sizeMode:"varied",shelfColor:shelfHex(t.shelfColor),backgroundColor:shelfHex(t.backgroundColor),style:shelfStyle(t.style),legacyLayout:t.legacyLayout===true,allocations:Array.isArray(t.allocations)?t.allocations.filter(a=>Array.isArray(a)&&typeof a[0]==="string"&&Number.isSafeInteger(a[1])&&a[1]>=0):[]}));
    d.themes=[d.themes[0],...themes.filter(t=>t.id!=="legacy")]; if(!themes.length)d.themes.push(shelfDefault().themes[1]);
    const arr=valid(raw.arrangements,a=>({id:a.id,name:a.name,mode:a.mode==="manual"?"manual":"automatic",sort:{field:Object.hasOwn(SHELF_SORTS,a.sort?.field)?a.sort.field:"smart",direction:a.sort?.direction==="desc"?"desc":"asc",keepSeriesTogether:a.sort?.keepSeriesTogether!==false},legacyLayout:a.legacyLayout===true,orderedBookIds:Array.isArray(a.orderedBookIds)?[...new Set(a.orderedBookIds.filter(x=>typeof x==="string"))]:[],filters:a.filters&&typeof a.filters==="object"?a.filters:undefined,decorations:shelfDecorations(a.decorations)}));
    d.arrangements=arr.length?arr:d.arrangements;
    if(!d.arrangements.some(a=>a.id==="default"))d.arrangements.unshift(shelfDefault().arrangements[0]);
    d.activeTheme=d.themes.some(t=>t.id===raw.activeTheme)?raw.activeTheme:"legacy";
    d.activeArrangement=d.arrangements.some(a=>a.id===raw.activeArrangement)?raw.activeArrangement:"default";
    for(const field of ["bookOverrides","seriesOverrides"])d[field]=(Array.isArray(raw[field])?raw[field]:[]).filter(o=>o&&typeof o.id==="string").map(o=>{
      const r={id:o.id,style:shelfStyle(o.style)};if(templateRef(o.templateId)!==undefined)r.templateId=o.templateId;if(o.bypassSeries===true)r.bypassSeries=true;
      if(d.palettes.some(p=>p.id===o.paletteId))r.paletteId=o.paletteId;
      for(const k of ["displayTitle","displayAuthor","displayVolume"])if(typeof o[k]==="string")r[k]=o[k];return r;
    });
    return d;
  }
  function shelfSeriesId(b){return b.series?JSON.stringify([seriesKey(b.series),catalogNorm(b.author),b.kind||"book"]):null;}
  function shelfGroupKey(b){return shelfSeriesId(b)||"book:"+b.id;}
  function shelfTheme(s){return s.themes.find(t=>t.id===s.activeTheme)||s.themes[0];}
  function shelfArrangement(s){return s.arrangements.find(a=>a.id===s.activeArrangement)||s.arrangements[0];}
  function shelfPalette(s,id){return s.palettes.find(p=>p.id===id)||s.palettes[0];}
  function shelfOrder(items,a,journals=new Map()){
    const tie=(x,y)=>compareBookText(x.title,y.title)||String(x.id).localeCompare(String(y.id));
    if(a.mode==="manual"){const by=new Map(items.map(b=>[String(b.id),b]));const out=[];for(const id of a.orderedBookIds||[]){if(by.has(id)){out.push(by.get(id));by.delete(id);}}return [...out,...by.values()];}
    const sort=a.sort||{},field=sort.field||"smart",dir=sort.direction==="desc"?-1:1;
    const groups=new Map();
    for(const b of items){const key=sort.keepSeriesTogether?shelfGroupKey(b):"book:"+b.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(b);}
    const number=v=>v==null||String(v).trim()===""||!Number.isFinite(Number(v))?null:Number(v);
    const cmp=(x,y,d=dir)=>x==null?(y==null?0:1):y==null?-1:d*(typeof x==="number"&&typeof y==="number"?x-y:compareBookText(x,y));
    const volume=(x,y)=>cmp(number(x.seriesNumber),number(y.seriesNumber),1)||tie(x,y);
    const scalar=b=>{const r=journals.get(String(b.id));switch(field){
      case "title":return b.title||null;case "author":return b.author||null;case "series":return b.series||null;
      case "genre":return (Array.isArray(r?.tags)?r.tags.filter(Boolean).slice().sort(compareBookText)[0]:null)||null;
      case "rating":return number(r?.ratings?.overall)||null;case "status":return ({reading:0,owned:1,want:2,paused:3,finished:4,dnf:5})[b.status]??null;
      case "lastRead":return number(b.lastReadAt)||null;case "added":return number(b.createdAt)||null;case "updated":return number(b.updatedAt)||null;
      case "pages":return number(b.totalPages)||null;case "kind":return b.kind||"book";case "progress":return bookProgress(b);default:return null;}};
    const rows=[...groups.values()].map(g=>{g.sort(volume);const vals=g.map(scalar).filter(x=>x!=null);
      const key=!vals.length?null:field==="rating"?vals.reduce((x,y)=>x+y,0)/vals.length:["lastRead","added","updated"].includes(field)?Math.max(...vals):field==="pages"?vals.reduce((x,y)=>x+y,0):scalar(g[0]);return {g,key};});
    rows.sort((a,b)=>(field==="smart"?dir*compareBooks(a.g[0],b.g[0],"smart"):cmp(a.key,b.key))|| (field==="series"?compareBookText(a.g[0].author,b.g[0].author)||volume(a.g[0],b.g[0]):0)||tie(a.g[0],b.g[0]));
    return rows.flatMap(r=>r.g);
  }
  function shelfJournals(){const rows=app.getState().bookJournalV1?.entries;return new Map((Array.isArray(rows)?rows:[]).filter(r=>r?.bookId!=null).map(r=>[String(r.bookId),r]));}
  function shelfAllocate(s,items,reapply=false){
    for(const t of s.themes){if(!["alternating","gradient"].includes(t.distribution))continue;
      const p=shelfPalette(s,t.paletteId),m=new Map(reapply?[]:t.allocations||[]),ids=items.map(b=>String(b.id));
      const live=new Set([...ids,...(window.LifeRPGLibraryDuplicates?.retired(app.getState())||[]).filter(r=>!r.targetId).map(r=>r.book.id)]);for(const id of m.keys())if(!live.has(id))m.delete(id);
      let next=m.size?Math.max(...m.values())+1:0;const fresh=!m.size;
      ids.forEach((id,i)=>{if(!m.has(id))m.set(id,t.distribution==="gradient"&&fresh?Math.floor(i*p.colors.length/Math.max(1,ids.length)):next++);});
      t.allocations=[...m];}
  }
  function shelfCommit(s,{reapply=false}={}){
    const items=model().items,order=shelfOrder(items,shelfArrangement(s),shelfJournals());
    shelfAllocate(s,order,reapply);const custom=shelfState(s);window.LifeRPGCreativeAssets?.migrateSpines(app.getState(),custom);model().shelfCustomization=custom;persist("bookshelf-customization");
  }
  function shelfContrast(hex){
    const c=shelfHex(hex);if(!c)return "#201a18";
    const lum=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return lum[0]*.2126+lum[1]*.7152+lum[2]*.0722>.179?"#171717":"#FFFFFF";
  }
  function shelfLook(s,b,legacy,context){
    const t=shelfTheme(s),p=shelfPalette(s,t.paletteId),id=String(b.id);
    const o=context.books.get(id),series=o?.bypassSeries?null:context.series.get(shelfSeriesId(b));
    let style={...t.style},fill=t.id==="legacy"?legacy.cloth:p.colors[(t.distribution==="series"?spineHash(shelfGroupKey(b)):t.distribution==="mixed"?spineHash(id):context.alloc.get(id)??context.order.get(id)??0)%p.colors.length];
    const merge=x=>{if(!x)return;if(x.paletteId){const colors=shelfPalette(s,x.paletteId).colors;fill=colors[spineHash(id)%colors.length];style.finish=x.style?.finish||"plain";}
      if(x.style?.fill){fill=x.style.fill;if(!x.style.finish)style.finish="plain";}style={...style,...x.style};};
    if(style.fill)fill=style.fill;merge(series);merge(o);
    const gradient=style.finish==="gradient"?style.gradientColors:null;
    const midpoint=gradient&&shelfHex(gradient[0])&&shelfHex(gradient[1])?"#"+[1,3,5].map(i=>Math.round((parseInt(gradient[0].slice(i,i+2),16)+parseInt(gradient[1].slice(i,i+2),16))/2).toString(16).padStart(2,"0")).join(""):fill;
    return {style,fill,display:{...series,...o},lettering:style.textColor||(!shelfHex(midpoint)?legacy.lettering:shelfContrast(midpoint)),size:t.sizeMode};
  }
  function shelfContext(s,items){const t=shelfTheme(s);return {templates:new Map((s.templates||[]).map(t=>[t.id,t])),books:new Map(s.bookOverrides.map(o=>[o.id,o])),series:new Map(s.seriesOverrides.map(o=>[o.id,o])),alloc:new Map(t.allocations||[]),order:new Map(items.map((b,i)=>[String(b.id),i]))};}

  function shelfOptions(rows,current){return rows.map(([v,label])=>`<option value="${escAttr(v)}" ${v===current?"selected":""}>${esc(label)}</option>`).join("");}
  function shelfSelect(key,rows,current,label){return `<label>${esc(label)}<select data-shelf-field="${key}">${shelfOptions(rows,current)}</select></label>`;}
  function shelfButton(action,label,disabled=false){return `<button type="button" class="secondary-button" data-shelf-action="${action}" ${disabled?"disabled":""}>${esc(label)}</button>`;}
  function shelfColorInput(key,value,label){const color=shelfHex(value)||"#B99883";const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)).join(", ");
    return `<label class="shelf-color-control">${esc(label)} <input type="color" aria-label="${escAttr(label)} picker" data-shelf-field="${key}" value="${color}"><input aria-label="${escAttr(label)} HEX or RGB" data-shelf-color="${key}" value="${shelfHex(value)||""}" placeholder="HEX / R,G,B"><small>${rgb}</small></label>`;}
  function shelfReadColor(value){const hex=shelfHex(value.trim());if(hex)return hex;const rgb=value.trim().split(/[,\s]+/);return rgb.length===3&&rgb.every(x=>/^\d+$/.test(x)&&+x<=255)?"#"+rgb.map(x=>(+x).toString(16).padStart(2,"0")).join("").toUpperCase():null;}
  function shelfFields(style,inherit=false){
    const choices=(rows)=>inherit?[["","Inherit"],...rows]:rows;
    const sel=(k,rows,defaultValue,label)=>shelfSelect("style."+k,choices(rows),String(style[k]??(inherit?"":defaultValue)),label);
    const color=(k,label)=>shelfColorInput("style."+k,style[k],label)+(inherit?shelfButton("reset:"+k,"Inherit"): "");
    const num=(k,label,max,def)=>`<label>${label}<input type="number" min="0" max="${max}" data-shelf-field="style.${k}" value="${style[k]??(inherit?"":def)}"></label>`;
    return sel("finish",[["plain","Flat"],["outline","Outline"],["gradient","Gradient"],["legacy","Legacy"]],"plain","Finish")+
      (inherit?color("fill","Solid color"):"")+color("borderColor","Outline color")+num("borderWidth","Outline width",6,1)+num("cornerRadius","Corner radius",20,4)+
      shelfColorInput("gradient.0",style.gradientColors?.[0]||"#EAC4D5","Gradient start")+shelfColorInput("gradient.1",style.gradientColors?.[1]||"#B5CEDF","Gradient end")+(inherit?shelfButton("reset:gradientColors","Inherit gradient"):"")+
      color("textColor","Text color")+shelfButton("reset:textColor",inherit?"Inherit text color":"Automatic contrast")+
      sel("fontFamily",SHELF_FONTS.map(f=>[f,f]),"inherit","Font")+
      ["Title","Author","Volume"].map(k=>sel("show"+k,[["true","Show"],["false","Hide"]],"true",k)).join("");
  }
  function shelfFilterSnapshot(){return {values:Object.fromEntries(["librarySearch","libraryStatusFilter","libraryOwnershipFilter",...TASTE_FIELDS].map(id=>[id,byId(id)?.value||""])),missing:!!byId("libraryMissingCovers")?.checked,role:selectedRole,kind:selectedKind,discoveryTags:discoveryTags.map(t=>({...t})),discoveryMode};}
  function shelfApplyFilters(f){
    if(!f)return;
    discoveryTags=Array.isArray(f.discoveryTags)?f.discoveryTags.filter(t=>Object.hasOwn(DISCOVERY_GROUPS,t?.group)&&typeof t.tag==="string"&&t.tag.trim()).map(t=>({group:t.group,tag:t.tag,exclude:t.exclude===true})):[];
    discoveryMode=f.discoveryMode==="any"?"any":"all";
    if(byId("libraryDiscoveryMode"))byId("libraryDiscoveryMode").value=discoveryMode;
    for(const id of ["librarySearch","libraryStatusFilter","libraryOwnershipFilter",...TASTE_FIELDS]){const n=byId(id);if(n&&typeof f.values?.[id]==="string"){if(n.tagName==="SELECT"&&![...n.options].some(o=>o.value===f.values[id])){if(TASTE_FIELDS.includes(id)&&f.values[id]){const o=document.createElement("option");o.value=f.values[id];o.textContent=f.values[id];n.append(o);}else continue;}n.value=f.values[id];}}
    if(byId("libraryMissingCovers"))byId("libraryMissingCovers").checked=f.missing===true;
    selectedRole=Object.hasOwn(ROLES,f.role)?f.role:"all";selectedKind=Object.hasOwn(KINDS,f.kind)?f.kind:"all";
    els.roleFilters?.querySelectorAll("[data-library-role]").forEach(n=>n.classList.toggle("active",n.dataset.libraryRole===selectedRole));
    els.kindFilters?.querySelectorAll("[data-library-kind]").forEach(n=>n.classList.toggle("active",n.dataset.libraryKind===selectedKind));
  }
  function shelfToolbar(s){
    const bar=byId("shelfToolbar");if(!bar)return;bar.hidden=viewMode!=="shelf";if(els.sort)els.sort.hidden=viewMode==="shelf";
    if(bar.hidden)return;
    const a=shelfArrangement(s),t=shelfTheme(s);
    const html=`<label>Sort <select data-shelf-toolbar="sort" ${a.mode==="manual"?"disabled":""}>${shelfOptions(Object.entries(SHELF_SORTS),a.sort?.field||"smart")}</select></label>
      <select aria-label="Sort direction" data-shelf-toolbar="direction" ${a.mode==="manual"?"disabled":""}>${shelfOptions([["asc","Ascending"],["desc","Descending"]],a.sort?.direction||"asc")}</select>
      <label><input type="checkbox" data-shelf-toolbar="group" ${a.sort?.keepSeriesTogether!==false?"checked":""} ${a.mode==="manual"?"disabled":""}> Keep series together</label>
      <label>Theme <select data-shelf-toolbar="theme">${shelfOptions(s.themes.map(t=>[t.id,t.name]),t.id)}</select></label>${shelfButton("theme","Edit themes")}${shelfButton("studio","Spine Design Studio")}${shelfButton("creative-assets","Creative Assets")}
      <label>Arrange <select data-shelf-toolbar="arrangement">${shelfOptions(s.arrangements.map(a=>[a.id,a.name]),a.id)}</select></label>${shelfButton("arrange","Edit arrangements")}${shelfButton("decorate","Decorate")}`;
    if(bar.innerHTML!==html)bar.innerHTML=html;
  }
  function shelfOpen(kind,book=null){
    shelfDraft=shelfState(model().shelfCustomization);shelfEditor=kind;shelfDecorId=shelfArrangement(shelfDraft).decorations?.[0]?.id||"";shelfTab="colors";if(kind==="studio"){spineTemplateId=shelfTheme(shelfDraft).templateId||"";spineLayerId="";spineSampleId="";}shelfTarget=book?{type:"book",id:String(book.id),book}:null;
    const dialog=byId("shelfEditor");if(!dialog)return;
    shelfRenderEditor();showLibraryDialog(dialog);
  }
  function shelfEditOverride(){
    const field=shelfTarget.type==="series"?"seriesOverrides":"bookOverrides";let o=shelfDraft[field].find(x=>x.id===shelfTarget.id);
    if(!o){o={id:shelfTarget.id,style:{}};shelfDraft[field].push(o);}return o;
  }
  function shelfRenderEditor(){
    const body=byId("shelfEditorBody");if(!body||!shelfDraft)return;const s=shelfDraft,t=shelfTheme(s),a=shelfArrangement(s),p=shelfPalette(s,t.paletteId);
    let html="";
    if(shelfEditor==="studio"){html=spineStudioMarkup(s);}
    else if(shelfEditor==="decorate"){html=shelfDecorEditor(s);}
    else if(shelfEditor==="theme"){
      html=shelfSelect("theme",s.themes.map(x=>[x.id,x.name]),t.id,"Theme")+shelfButton("new-theme","New")+shelfButton("duplicate-theme","Duplicate")+shelfButton("delete-theme","Delete",t.id==="legacy")+
        `<label>Name<input data-shelf-field="themeName" value="${escAttr(t.name)}" ${t.id==="legacy"?"disabled":""}></label><div class="shelf-editor-tabs">${["colors","spines","shelf"].map(k=>shelfButton("tab:"+k,k[0].toUpperCase()+k.slice(1))).join("")}</div>`;
      if(t.id==="legacy")html+="<p>Legacy preserves the original bookshelf. Duplicate it to customize.</p>";
      else if(shelfTab==="colors"){
        html+=shelfSelect("palette",s.palettes.map(x=>[x.id,x.name]),p.id,"Palette")+shelfSelect("distribution",[["series","By series"],["alternating","Alternating"],["mixed","Mixed"],["gradient","Gradient order"]],t.distribution,"Distribution")+shelfButton("rebalance","Reapply colors")+
          shelfButton("new-palette","New palette")+shelfButton("duplicate-palette","Duplicate palette")+shelfButton("delete-palette","Delete palette",p.isPreset||s.themes.some(x=>x.paletteId===p.id)||s.seriesOverrides.some(x=>x.paletteId===p.id))+
          `<label>Palette name<input data-shelf-field="paletteName" value="${escAttr(p.name)}" ${p.isPreset?"disabled":""}></label>`;
        html+=p.colors.map((c,i)=>`<div class="shelf-palette-row">${p.isPreset?`<span class="shelf-swatch" style="background:${c}"></span>${c}`:shelfColorInput("palette."+i,c,"Color "+(i+1))+shelfButton("palette-up:"+i,"↑",i===0)+shelfButton("palette-down:"+i,"↓",i===p.colors.length-1)+shelfButton("palette-remove:"+i,"Remove",p.colors.length===1)}</div>`).join("");
        if(!p.isPreset)html+=shelfButton("palette-add","Add color")+`<label>Paste HEX colors<textarea id="shelfBulkHex" placeholder="#D8C8EF, #EAC4D5"></textarea></label>`+shelfButton("palette-paste","Replace colors");
        if(!p.isPreset)html+=shelfSelect("replacementPalette",s.palettes.filter(x=>x.id!==p.id).map(x=>[x.id,x.name]),"","Replacement for linked themes / series")+shelfButton("replace-delete-palette","Replace references and delete");
      }else if(shelfTab==="spines")html+=shelfSelect("templateId",spineOptions(s),t.templateId||"","Spine template")+shelfFields(t.style)+shelfSelect("sizeMode",[["varied","Varied"],["uniform","Uniform"],["compact","Compact"]],t.sizeMode,"Size");
      else html+=shelfColorInput("shelfColor",t.shelfColor,"Shelf")+shelfColorInput("backgroundColor",t.backgroundColor,"Background");
    }else if(shelfEditor==="override"){
      const b=shelfTarget.book,o=shelfEditOverride(),isSeries=shelfTarget.type==="series";
      html=`<h3>${esc(isSeries?b.series:b.title)}</h3>`+(shelfSeriesId(b)?shelfButton("target-book","Book")+shelfButton("target-series","Series"):"");
      html+=shelfSelect("templateId",spineOptions(s,true),o.templateId??"inherit","Spine template");
      if(isSeries)html+=shelfSelect("overridePalette",[["","Uniform / inherit"],...s.palettes.map(x=>[x.id,x.name])],o.paletteId||"","Series palette");
      html+=shelfFields(o.style,true)+`<div class="shelf-palette-row">${p.colors.map((c,i)=>`<button type="button" class="shelf-swatch" aria-label="Use ${c}" data-shelf-action="swatch:${i}" style="background:${c}"></button>`).join("")}</div>`;
      for(const k of ["Title","Author","Volume"])html+=`<label>Display ${k}<input data-shelf-field="display${k}" placeholder="Inherited" value="${escAttr(o["display"+k]??"")}"></label>`+shelfButton("reset-display:"+k,"Inherit");
      html+=shelfButton("reset-override",isSeries?"Reset series":"Reset to series / inherited")+(!isSeries?shelfButton("bypass-series","Reset to theme"):"");
    }else{
      html=shelfSelect("arrangement",s.arrangements.map(x=>[x.id,x.name]),a.id,"Arrangement")+
        shelfButton("new-arrangement","New")+shelfButton("duplicate-arrangement","Duplicate")+shelfButton("delete-arrangement","Delete",a.id==="default")+
        `<label>Name<input data-shelf-field="arrangementName" value="${escAttr(a.name)}"></label>`+
        shelfSelect("arrangementMode",[["automatic","Automatic"],["manual","Manual"]],a.mode,"Mode")+
        shelfButton("save-filters","Save current filters")+shelfButton("clear-filters","Detach saved filters",!a.filters);
      if(a.mode==="automatic")html+=shelfSelect("arrangeSort",Object.entries(SHELF_SORTS),a.sort.field,"Sort")+shelfSelect("arrangeDirection",[["asc","Ascending"],["desc","Descending"]],a.sort.direction,"Direction")+shelfSelect("arrangeGroup",[["true","Together"],["false","Separate"]],String(a.sort.keepSeriesTogether),"Series");
      else{
        const items=shelfOrder(model().items,a,shelfJournals());a.orderedBookIds=items.map(b=>String(b.id));
        html+=`<label><input type="checkbox" id="shelfIndividualMove" ${a.individualMove?"checked":""}> Move individual volumes</label><p>All books are shown here, including filtered books. Drag using the handle or use the arrow buttons.</p><div class="shelf-order-list">${items.map((b,i)=>`<div class="shelf-order-row" data-shelf-order-id="${escAttr(b.id)}"><button type="button" class="shelf-drag-handle" aria-label="Drag ${escAttr(b.title)}">↕</button><span>${esc(b.title)} ${b.seriesNumber?esc("· "+b.seriesNumber):""}</span>${shelfButton("move-up:"+i,"↑",i===0)}${shelfButton("move-down:"+i,"↓",i===items.length-1)}</div>`).join("")}</div>`;
      }
    }
    const previousList=body.querySelector(".shelf-order-list")?.scrollTop||0;body.innerHTML=html;
    const list=body.querySelector(".shelf-order-list");if(list)list.scrollTop=previousList;
    shelfRefreshPreview();
  }
  function shelfRefreshPreview(){
    const preview=byId("shelfPreview");if(!preview||!shelfDraft)return;
    preview.hidden=shelfEditor==="arrange"||shelfEditor==="studio";if(shelfEditor==="studio"){spineRefresh();return;}if(preview.hidden)return;
    const b=shelfTarget?.book,items=b?[b,...model().items.filter(x=>x.id!==b.id&&shelfSeriesId(b)&&shelfSeriesId(x)===shelfSeriesId(b)).slice(0,5)]:model().items.slice(0,7);
    const a=shelfArrangement(shelfDraft),order=shelfEditor==="decorate"&&a.legacyLayout?[...model().items].sort(compareBooks):shelfOrder(model().items,a,shelfJournals());
    shelfAllocate(shelfDraft,order);
    const decorate=shelfEditor==="decorate",scroll=preview.scrollTop;
    preview.classList.toggle("shelf-decor-preview",decorate);
    preview.innerHTML=shelfMarkup(decorate?order:items,"all",new Map(),shelfDraft,true,order,decorate);
    preview.scrollTop=scroll;
  }
  function shelfEditField(key,value){
    if(key.startsWith("spine.")){spineEditField(key.slice(6),value);return;}
    if(key.startsWith("decor.")){const a=shelfArrangement(shelfDraft),d=a.decorations.find(x=>x.id===shelfDecorId),k=key.slice(6);if(!d)return;d[k]=k==="before"||k==="mirror"?value:Number(value);Object.assign(d,shelfDecorations([d])[0]);shelfRefreshPreview();return;}
    const s=shelfDraft,t=shelfTheme(s),a=shelfArrangement(s),p=shelfPalette(s,t.paletteId),o=shelfEditor==="override"?shelfEditOverride():null,style=o?o.style:t.style;
    if(key.startsWith("style.")){const k=key.slice(6);if(value==="")delete style[k];else if(["borderWidth","cornerRadius"].includes(k))style[k]=Number(value);else if(k.startsWith("show"))style[k]=value==="true";else style[k]=value;if(k==="fill"){style.finish="plain";if(o)delete o.paletteId;}}
    else if(key.startsWith("gradient.")){style.gradientColors=[...(style.gradientColors||["#EAC4D5","#B5CEDF"])];style.gradientColors[+key.slice(9)]=value;}
    else if(key.startsWith("palette."))p.colors[+key.slice(8)]=value;
    else if(key==="templateId"){if(value==="inherit")delete (o||t).templateId;else (o||t).templateId=value;}
    else if(key==="theme")s.activeTheme=value;
    else if(key==="themeName")t.name=value.trim()||t.name;
    else if(key==="palette")t.paletteId=value;
    else if(key==="paletteName")p.name=value.trim()||p.name;
    else if(key==="distribution"){t.distribution=value;t.allocations=[];}
    else if(["sizeMode","shelfColor","backgroundColor"].includes(key))t[key]=value;
    else if(key==="overridePalette"){if(value){o.paletteId=value;delete style.fill;style.finish="plain";}else delete o.paletteId;}
    else if(key.startsWith("display"))o[key]=value;
    else if(key==="arrangement")s.activeArrangement=value;
    else if(key==="arrangementName")a.name=value.trim()||a.name;
    else if(key==="arrangementMode"){if(value==="manual")a.orderedBookIds=shelfOrder(model().items,a,shelfJournals()).map(b=>String(b.id));a.mode=value;a.legacyLayout=false;}
    else if(key==="arrangeSort"){a.sort.field=value;a.legacyLayout=false;}
    else if(key==="arrangeDirection"){a.sort.direction=value;a.legacyLayout=false;}
    else if(key==="arrangeGroup"){a.sort.keepSeriesTogether=value==="true";a.legacyLayout=false;}
    else return;
    if(["theme","palette","arrangement","arrangementMode","distribution"].includes(key))shelfRenderEditor();else shelfRefreshPreview();
  }
  function shelfMove(a,from,to,individual,items){
    const ids=shelfOrder(items,a).map(b=>String(b.id)),map=new Map(items.map(b=>[String(b.id),b]));const key=id=>individual?"book:"+id:shelfGroupKey(map.get(id));
    const src=ids[from],dst=ids[to];if(!src||!dst||key(src)===key(dst))return;
    const moving=ids.filter(id=>key(id)===key(src)),rest=ids.filter(id=>key(id)!==key(src));
    const target=rest.indexOf(dst);const end=from<to?rest.reduce((last,id,i)=>key(id)===key(dst)?i:last,target)+1:target;
    rest.splice(end,0,...moving);a.orderedBookIds=rest;
  }
  function shelfAction(action){
    if(action==="creative-assets"){window.LifeRPGCreativeAssets?.open();return;}
    if(action==="studio"||action==="theme"||action==="arrange"||action==="decorate"){shelfOpen(action);return;}
    if(!shelfDraft)return;
    const s=shelfDraft,t=shelfTheme(s),a=shelfArrangement(s),p=shelfPalette(s,t.paletteId);
    const [cmd,...args]=action.split(":");const arg=args.join(":");
    if(cmd.startsWith("spine-")){spineAction(cmd,arg);return;}
    if(cmd.startsWith("decor-")){shelfDecorAction(cmd,arg,s,a);return;}
    if(cmd==="tab")shelfTab=arg;
    else if(cmd==="new-theme"||cmd==="duplicate-theme"){const copy=cmd==="new-theme"?shelfCopy(shelfDefault().themes[1]):shelfCopy(t);copy.id=makeId("theme");copy.name=cmd==="new-theme"?"New theme":t.name+" copy";copy.legacyLayout=false;s.themes.push(copy);s.activeTheme=copy.id;}
    else if(cmd==="delete-theme"&&t.id!=="legacy"){s.themes=s.themes.filter(x=>x.id!==t.id);s.activeTheme="legacy";}
    else if(cmd==="new-palette"||cmd==="duplicate-palette"){const copy={id:makeId("palette"),name:cmd==="new-palette"?"New palette":p.name+" copy",colors:cmd==="new-palette"?["#D8C8EF"]:[...p.colors],isPreset:false};s.palettes.push(copy);t.paletteId=copy.id;}
    else if(cmd==="replace-delete-palette"&&!p.isPreset){const id=byId("shelfEditorBody").querySelector('[data-shelf-field="replacementPalette"]')?.value;if(!id||id===p.id)return;for(const x of [...s.themes,...s.seriesOverrides])if(x.paletteId===p.id)x.paletteId=id;s.palettes=s.palettes.filter(x=>x.id!==p.id);}
    else if(cmd==="palette-add"&&!p.isPreset)p.colors.push("#FFFFFF");
    else if(cmd==="palette-remove"&&!p.isPreset&&p.colors.length>1)p.colors.splice(+arg,1);
    else if((cmd==="palette-up"||cmd==="palette-down")&&!p.isPreset){const i=+arg,j=i+(cmd==="palette-up"?-1:1);if(j>=0&&j<p.colors.length)[p.colors[i],p.colors[j]]=[p.colors[j],p.colors[i]];}
    else if(cmd==="palette-paste"&&!p.isPreset){const n=byId("shelfBulkHex"),colors=shelfColors(n.value);if(!colors){n.setCustomValidity("Use six-digit HEX colors separated by commas or spaces.");n.reportValidity();n.oninput=()=>n.setCustomValidity("");return;}p.colors=colors;}
    else if(cmd==="rebalance"){t.allocations=[];shelfAllocate(s,shelfOrder(model().items,a,shelfJournals()));}
    else if(cmd==="target-book"||cmd==="target-series"){shelfTarget.type=cmd==="target-book"?"book":"series";shelfTarget.id=shelfTarget.type==="book"?String(shelfTarget.book.id):shelfSeriesId(shelfTarget.book);}
    else if(cmd==="reset"){delete (shelfEditor==="override"?shelfEditOverride().style:t.style)[arg];}
    else if(cmd==="swatch"){const o=shelfEditOverride();o.style.fill=p.colors[+arg];o.style.finish="plain";delete o.paletteId;}
    else if(cmd==="reset-display")delete shelfEditOverride()["display"+arg];
    else if(cmd==="reset-override"||cmd==="bypass-series"){const o=shelfEditOverride();for(const k of Object.keys(o))if(k!=="id")delete o[k];o.style={};if(cmd==="bypass-series")o.bypassSeries=true;}
    else if(cmd==="new-arrangement"||cmd==="duplicate-arrangement"){const copy=cmd==="new-arrangement"?shelfCopy(shelfDefault().arrangements[0]):shelfCopy(a);copy.id=makeId("arrangement");copy.name=cmd==="new-arrangement"?"New arrangement":a.name+" copy";copy.legacyLayout=false;copy.decorations=(copy.decorations||[]).map(d=>({...d,id:makeId("decor")}));s.arrangements.push(copy);s.activeArrangement=copy.id;}
    else if(cmd==="delete-arrangement"&&a.id!=="default"){s.arrangements=s.arrangements.filter(x=>x.id!==a.id);s.activeArrangement="default";}
    else if(cmd==="save-filters")a.filters=shelfFilterSnapshot();
    else if(cmd==="clear-filters")delete a.filters;
    else if(cmd==="move-up"||cmd==="move-down"){
      const items=shelfOrder(model().items,a),from=+arg,step=cmd==="move-up"?-1:1,individual=!!byId("shelfIndividualMove")?.checked;
      let to=from+step;while(!individual&&items[to]&&shelfGroupKey(items[to])===shelfGroupKey(items[from]))to+=step;
      a.individualMove=individual;shelfMove(a,from,to,individual,items);
    }else return;
    shelfRenderEditor();
  }
  function shelfBind(){
    const bar=byId("shelfToolbar"),dialog=byId("shelfEditor");
    bar?.addEventListener("change",e=>{const key=e.target.dataset.shelfToolbar;if(!key)return;const s=shelfState(model().shelfCustomization),a=shelfArrangement(s);
      if(key==="theme")s.activeTheme=e.target.value;
      else if(key==="arrangement"){s.activeArrangement=e.target.value;shelfApplyFilters(shelfArrangement(s).filters);}
      else{a.legacyLayout=false;if(key==="group")a.sort.keepSeriesTogether=e.target.checked;else a.sort[key==="sort"?"field":"direction"]=e.target.value;}
      shelfCommit(s,{reapply:["arrangement","sort","direction","group"].includes(key)});});
    bar?.addEventListener("click",e=>{const action=e.target.closest("[data-shelf-action]")?.dataset.shelfAction;if(action)shelfAction(action);});
    els.board?.addEventListener("contextmenu",e=>{const b=e.target.closest(".library-shelf-spine[data-library-detail]");if(b){e.preventDefault();shelfOpen("override",findBook(b.dataset.libraryDetail));}});
    els.board?.addEventListener("click",e=>{const b=e.target.closest("[data-shelf-customize]");if(b){e.stopPropagation();shelfOpen("override",findBook(b.dataset.shelfCustomize));}});
    dialog?.addEventListener("click",e=>{const action=e.target.closest("[data-shelf-action]")?.dataset.shelfAction;if(action)shelfAction(action);});
    dialog?.addEventListener("change",e=>{const n=e.target;if(n.id==="spineImageInput"){spineUpload(n.files?.[0]);return;}if(n.id==="shelfIndividualMove"){shelfArrangement(shelfDraft).individualMove=n.checked;return;}if(n.dataset.shelfColor){const v=shelfReadColor(n.value);if(!v){n.setCustomValidity("Enter a six-digit HEX or RGB values 0–255.");n.reportValidity();return;}n.setCustomValidity("");shelfEditField(n.dataset.shelfColor,v);shelfRenderEditor();}else if(n.dataset.shelfField){shelfEditField(n.dataset.shelfField,n.type==="checkbox"?n.checked:n.value);if(n.type==="color")shelfRenderEditor();}});
    dialog?.addEventListener("input",e=>{if(e.target.dataset.shelfColor)e.target.setCustomValidity("");if(e.target.type==="color"&&e.target.dataset.shelfField)shelfEditField(e.target.dataset.shelfField,e.target.value);if(e.target.dataset.shelfField?.startsWith("decor.")&&e.target.type==="range"){shelfEditField(e.target.dataset.shelfField,e.target.value);e.target.nextElementSibling.textContent=e.target.value;}if(e.target.dataset.shelfField?.startsWith("spine.")&&(e.target.type==="range"||e.target.tagName==="TEXTAREA")){spineEditField(e.target.dataset.shelfField.slice(6),e.target.value);if(e.target.type==="range")e.target.nextElementSibling.textContent=e.target.value;}});
    dialog?.addEventListener("keydown",e=>{const n=e.target.closest("[data-shelf-decor-id]");if(n&&(e.key==="Enter"||e.key===" ")){e.preventDefault();shelfAction(n.dataset.shelfAction);}});
    dialog?.addEventListener("pointerdown",e=>{const decor=e.target.closest("[data-shelf-decor-id]");if(decor&&shelfEditor==="decorate"){shelfDecorDrag={id:decor.dataset.shelfDecorId,x:e.clientX,y:e.clientY};decor.setPointerCapture?.(e.pointerId);return;}const element=e.target.closest("[data-spine-layer]");if(element&&shelfEditor==="studio"){const {t}=spineSelection(shelfDraft),l=t?.layers.find(x=>x.id===element.dataset.spineLayer);if(!l)return;e.preventDefault();spineLayerId=l.id;const rect=element.closest(".spine-design-canvas").getBoundingClientRect();spineDrag={l,x:l.x,y:l.y,startX:e.clientX,startY:e.clientY,w:rect.width,h:rect.height};dialog.setPointerCapture?.(e.pointerId);return;}const handle=e.target.closest(".shelf-drag-handle");if(!handle)return;e.preventDefault();shelfDrag=handle.closest("[data-shelf-order-id]").dataset.shelfOrderId;handle.setPointerCapture?.(e.pointerId);});
    dialog?.addEventListener("pointermove",e=>{if(!spineDrag)return;const d=spineDrag;d.l.x=spineNumber(d.x+(e.clientX-d.startX)/d.w,.5,0,1);d.l.y=spineNumber(d.y+(e.clientY-d.startY)/d.h,.5,0,1);spineRefresh();});
    dialog?.addEventListener("pointerup",e=>{if(shelfDecorDrag){const drag=shelfDecorDrag;shelfDecorDrag=null;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-shelf-decor-anchor],[data-shelf-decor-id]"),a=shelfArrangement(shelfDraft),d=a.decorations.find(x=>x.id===drag.id);if(target&&d){const other=a.decorations.find(x=>x.id===target.dataset.shelfDecorId);d.before=other?.before??target.dataset.shelfDecorAnchor??d.before;shelfDecorId=d.id;if(other&&other!==d){a.decorations.splice(a.decorations.indexOf(d),1);a.decorations.splice(a.decorations.indexOf(other),0,d);}shelfRenderEditor();revealShelfDecor();}return;}if(spineDrag){spineDrag=null;shelfRenderEditor();return;}if(!shelfDrag)return;const dst=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-shelf-order-id]")?.dataset.shelfOrderId;const a=shelfArrangement(shelfDraft),items=shelfOrder(model().items,a);if(dst)shelfMove(a,items.findIndex(b=>String(b.id)===shelfDrag),items.findIndex(b=>String(b.id)===dst),!!byId("shelfIndividualMove")?.checked,items);shelfDrag=null;shelfRenderEditor();});
    dialog?.addEventListener("pointercancel",()=>{shelfDrag=null;spineDrag=null;shelfDecorDrag=null;});
    byId("shelfCancel")?.addEventListener("click",()=>dialog.close());
    byId("shelfSave")?.addEventListener("click",()=>{if(!shelfDraft||dialog.querySelector(":invalid")){dialog.querySelector(":invalid")?.reportValidity();return;}const before=model().shelfCustomization,arr=shelfArrangement(shelfDraft);if(shelfEditor==="arrange"&&arr.id!==before?.activeArrangement)shelfApplyFilters(arr.filters);const previous=shelfArrangement(shelfState(before));
      const orderChanged=shelfEditor==="arrange"&&(previous.id!==arr.id||previous.mode!==arr.mode||JSON.stringify(previous.sort)!==JSON.stringify(arr.sort)||JSON.stringify(previous.orderedBookIds||[])!==JSON.stringify(arr.orderedBookIds||[]));
      shelfCommit(shelfDraft,{reapply:orderChanged});dialog.close();});
    dialog?.addEventListener("close",()=>{shelfDraft=null;shelfEditor=null;shelfTarget=null;spineDrag=null;shelfDecorDrag=null;spineUploadToken++;spinePruneImages();});
  }

  init();

  function init() {
    bindEvents();
    shelfBind();
    if(viewMode==="shelf")shelfApplyFilters(shelfArrangement(shelfState(model().shelfCustomization)).filters);
    const changed = ensureState();
    initialized = true;
    if (changed) persist("book-library-init", { render: false });
    if (viewMode === "overview" && els.status) els.status.value = "all";
    render();
    configureAo3Bookmarklet();
    consumeAo3Import();
    exposeApi();
  }

  function bindEvents() {
    bindBulkEdit();
    bindMetadataEnrichment();
    byId("libraryCoverFind")?.addEventListener("click",()=>findMissingCovers());
    byId("libraryCoverAll")?.addEventListener("click",()=>findMissingCovers(true));
    byId("libraryMissingCovers")?.addEventListener("change",renderBoard);
    byId("libraryCoverCancel")?.addEventListener("click",()=>recoveryController?.abort());
    byId("libraryCoverApply")?.addEventListener("click",applyMissingCovers);
    byId("libraryCoverRetry")?.addEventListener("click",()=>findMissingCovers(true,true));
    els.board?.addEventListener("error",event=>{if(event.target.tagName==="IMG")event.target.hidden=true;},true);
    window.addEventListener("hashchange", consumeAo3Import);
    els.ao3Copy?.addEventListener("click", async () => {
      const code = makeAo3BookmarkletUrl();
      try {
        await navigator.clipboard.writeText(code);
        if (els.ao3InstallStatus) els.ao3InstallStatus.textContent = "Copied! Create a Firefox bookmark and paste the code into its URL field.";
      } catch {
        window.prompt("Copy this into the URL field of a new Firefox bookmark:", code);
      }
    });
    els.ao3Bookmarklet?.addEventListener("click", event => {
      event.preventDefault();
      if (els.ao3InstallStatus) els.ao3InstallStatus.textContent = "Drag the ✦ link into your Firefox bookmarks toolbar, or use Copy bookmarklet.";
    });
    [els.add, els.addSecondary, els.emptyAdd, els.mobileAdd].forEach(button => button?.addEventListener("click", () => openBookDialog()));
    [els.bulk, els.mobileBulk].forEach(button => button?.addEventListener("click", openBulkDialog));
    els.close?.addEventListener("click", closeBookDialog);
    els.cancel?.addEventListener("click", closeBookDialog);
    els.form?.addEventListener("submit", saveBookFromDialog);
    els.deleteButton?.addEventListener("click", deleteCurrentBook);
    els.lookupSearch?.addEventListener("click", runBookLookup);
    els.dialog?.addEventListener("close", () => { if (!els.dialog.open) cancelBookLookup(); });
    byId("bookLookupBulk")?.addEventListener("click", openBulkDialog);
    byId("libraryEveningReadingRoutine")?.addEventListener("change",event=>{
      model().eveningFunRoutine=event.target.checked;
      persist("reading-routine-preference");
      window.LifeRPGDaily?.render?.();
    });
    els.kind?.addEventListener("change", () => {
      cancelBookLookup();
      lookupResults = []; renderLookupResults(); renderLookupStatus("");
      const kind = els.kind.value;
      if (kind !== "book" && els.source?.value === "physical") els.source.value = "online";
      if (kind === "book" && els.source?.value === "online") els.source.value = "physical";
      if (kind !== "book" && els.preferredGoal?.value==="pages") els.preferredGoal.value = "chapter";
      updateKindFields();
      renderQuickPreview();
    });
    els.progressUnit?.addEventListener("change", () => { updateKindFields(); renderQuickPreview(); });
    els.epubFile?.addEventListener("change", importEpubSelection);
    els.lookupQuery?.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      runBookLookup();
    });

    [els.title, els.author, els.source, els.totalPages, els.currentPage, els.series, els.seriesNumber, els.seriesTotal, els.preferredGoal,
      els.externalUrl, els.fandom, els.publicationStatus, els.currentChapter, els.totalChapters, els.currentVolume, els.totalVolumes].forEach(input => {
      input?.addEventListener("input", renderQuickPreview);
      input?.addEventListener("change", renderQuickPreview);
    });
    [els.title, els.author, els.series].forEach(input => {
      input?.addEventListener("input", renderSeriesSuggestions);
      input?.addEventListener("change", renderSeriesSuggestions);
    });
    els.continueSeries?.addEventListener("change", renderQuickPreview);
    els.form?.querySelectorAll('input[name="bookStatus"], input[name="bookRole"]').forEach(input => input.addEventListener("change", renderQuickPreview));

    els.search?.addEventListener("input", renderBoard);
    els.status?.addEventListener("change", renderBoard);
    byId("libraryOwnershipFilter")?.addEventListener("change", renderBoard);
    for(const field of TASTE_FIELDS)byId(field)?.addEventListener(field==="libraryTagInclude"||field==="libraryTagExclude"?"input":"change",renderBoard);
    byId("libraryNextRead")?.addEventListener("click",()=>{
      if(els.status)els.status.value="want";if(byId("libraryOwnershipFilter"))byId("libraryOwnershipFilter").value="owned";
      selectedRole="fun";selectedKind="book";
      els.roleFilters?.querySelectorAll("[data-library-role]").forEach(n=>n.classList.toggle("active",n.dataset.libraryRole==="fun"));
      els.kindFilters?.querySelectorAll("[data-library-kind]").forEach(n=>n.classList.toggle("active",n.dataset.libraryKind==="book"));
      renderBoard();
    });
    byId("libraryTasteReset")?.addEventListener("click",()=>{clearDiscovery();renderBoard();});
    byId("libraryFiltersReset")?.addEventListener("click",()=>{
      clearDiscovery();
      shelfApplyFilters({values:{librarySearch:"",libraryStatusFilter:"all",libraryOwnershipFilter:"all"},role:"all",kind:"all",missing:false});
      renderBoard();
    });
    byId("libraryDiscoveryMode")?.addEventListener("change",event=>{discoveryMode=event.target.value==="any"?"any":"all";renderBoard();});
    byId("libraryDiscoveryGroups")?.addEventListener("toggle",event=>{if(event.target.open){const group=event.target.querySelector("[data-discovery-search]")?.dataset.discoverySearch;if(group){discoveryVocabulary[group]=window.LifeRPGBookJournal?.tagPool?.(app.getState(),group)||[];renderDiscoveryGroup(group);}}},true);
    byId("libraryDiscoveryGroups")?.addEventListener("input",event=>{
      if(event.target.dataset.discoverySearch)renderDiscoveryGroup(event.target.dataset.discoverySearch);
    });
    byId("libraryDiscoveryGroups")?.addEventListener("click",event=>{
      const btn=event.target.closest("[data-discovery-tag]");if(!btn)return;
      const group=btn.dataset.discoveryGroup,tag=btn.dataset.discoveryTag,exclude=btn.dataset.discoveryExclude==="true";
      const index=discoveryTags.findIndex(t=>t.group===group&&tasteKey(t.tag,group)===tasteKey(tag,group));
      if(index<0)discoveryTags.push({group,tag,exclude});
      else if(discoveryTags[index].exclude===exclude)discoveryTags.splice(index,1);
      else discoveryTags[index]={group,tag,exclude};
      renderBoard();
    });
    byId("libraryActiveFilters")?.addEventListener("click",event=>{
      const btn=event.target.closest("[data-discovery-remove],[data-filter-clear]");if(!btn)return;
      if(btn.hasAttribute("data-discovery-remove"))discoveryTags.splice(Number(btn.dataset.discoveryRemove),1);
      else {
        const field=btn.dataset.filterClear;
        if(field==="role"||field==="kind"){
          if(field==="role")selectedRole="all";else selectedKind="all";
          (field==="role"?els.roleFilters:els.kindFilters)?.querySelectorAll("button").forEach(n=>n.classList.toggle("active",n.dataset.libraryRole==="all"||n.dataset.libraryKind==="all"));
        }else {const control=byId(field);if(control){if(control.type==="checkbox")control.checked=false;else control.value=["libraryStatusFilter","libraryOwnershipFilter"].includes(field)?"all":"";}}
      }
      renderBoard();
    });
    els.sort?.addEventListener("change", () => { selectedSort = els.sort.value || "smart"; safeStorageSet("life-rpg-library-sort-v291", selectedSort); renderBoard(); });
    els.viewToggle?.addEventListener("click", event => {
      const button = event.target.closest?.("[data-library-view]");
      if (!button) return;
      viewMode = ["list", "shelf", "overview"].includes(button.dataset.libraryView) ? button.dataset.libraryView : "grid";
      if (viewMode === "overview" && els.status) els.status.value = "all";
      if(viewMode==="shelf")shelfApplyFilters(shelfArrangement(shelfState(model().shelfCustomization)).filters);
      safeStorageSet("life-rpg-library-view-v291", viewMode);
      syncViewControls();
      renderBoard();
    });
    els.roleFilters?.addEventListener("click", event => {
      const button = event.target.closest?.("[data-library-role]");
      if (!button) return;
      selectedRole = button.dataset.libraryRole || "all";
      els.roleFilters.querySelectorAll("[data-library-role]").forEach(node => node.classList.toggle("active", node === button));
      renderBoard();
    });
    els.kindFilters?.addEventListener("click", event => {
      const button = event.target.closest?.("[data-library-kind]");
      if (!button) return;
      selectedKind = KINDS[button.dataset.libraryKind] ? button.dataset.libraryKind : "all";
      els.kindFilters.querySelectorAll("[data-library-kind]").forEach(node => node.classList.toggle("active", node === button));
      renderBoard();
    });

    byId("libraryBookDetailClose")?.addEventListener("click", closeBookDetail);
    byId("libraryBookDetail")?.addEventListener("change",event=>{
      const field=event.target.closest?.("[data-book-cover-upload]");if(field&&field.files?.[0])uploadBookCover(field.files[0],field.dataset.bookCoverUpload);
    });
    byId("libraryBookDetail")?.addEventListener("close", () => {
      if (byId("libraryBookDetail")?.open) return;
      detailBookId = "";
      const trigger = detailTrigger;
      detailTrigger = null;
      if (!document.querySelector("dialog[open]") && trigger) {
        const node = trigger.isConnected ? trigger : [...(els.board?.querySelectorAll("[data-library-detail]") || [])].find(el => el.dataset.libraryDetail === trigger.dataset.libraryDetail);
        node?.focus({ preventScroll: true });
      }
    });
    byId("libraryBookDetail")?.addEventListener("click", event => {
      const findCover=event.target.closest?.("[data-book-find-cover]");if(findCover){const id=findCover.dataset.bookFindCover;closeBookDetail();const panel=byId("libraryCoverRecovery");if(panel){panel.open=true;panel.scrollIntoView({block:"start"});}if(recoveryController||recoveryRows.length){recoveryStatus("Finish the current cover search or review before searching this book.");return;}findMissingCovers(false,false,id);return;}
      if (event.target === byId("libraryBookDetail")) {
        const rect = event.target.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeBookDetail();
      }
    });
    document.addEventListener("error", event=>{if(event.target?.matches?.(".library-gallery-cover img, .library-spread-cover img")) event.target.remove();},true);
    document.addEventListener("click", event => {
      const shelfStatus = event.target.closest?.("[data-library-status]");
      if (shelfStatus && els.status) {
        els.status.value = shelfStatus.dataset.libraryStatus;
        renderBoard();
        return;
      }
      const quickCover = event.target.closest?.("[data-quick-cover]");
      if(quickCover){event.preventDefault();queueQuickCover(quickCover.dataset.quickCover);return;}
      const wrongCover=event.target.closest?.("[data-wrong-cover]");
      if(wrongCover){const book=findBook(wrongCover.dataset.wrongCover);if(book&&confirm("Remove this cover and search again?")){book.rejectedCoverUrl=book.coverUrl;delete book.coverUrl;delete book.coverLookup;persist("book-cover-rejected");closeBookDetail();queueQuickCover(book.id);}return;}
      const detail = event.target.closest?.("[data-library-detail]");
      if (detail) { openBookDetail(detail.dataset.libraryDetail, detail); return; }
      if (event.target.closest?.("#libraryBookDetail [data-open-book-journal]")) closeBookDetail();
      const garden=event.target.closest?.("[data-book-garden]");
      if(garden){closeBookDetail();window.LifeRPGKnowledgeWorkshop?.openBookNotes?.(garden.dataset.bookGarden);return;}
      const note=event.target.closest?.("[data-book-garden-note]");
      if(note){closeBookDetail();window.LifeRPGKnowledgeWorkshop?.openDocument?.(note.dataset.bookGardenNote);return;}
      const lookupUse = event.target.closest?.("[data-book-lookup-use]");
      if (lookupUse) {
        applyLookupResult(Number(lookupUse.dataset.bookLookupUse || -1));
        return;
      }

      const lookupSeries = event.target.closest?.("[data-book-lookup-series]");
      if(lookupSeries && selectedLookup) {
        const name = selectedLookup.series || els.series?.value || "";
        const author = els.author?.value || selectedLookup.author || "";
        openBulkDialog();
        byId("bookCatalogQuery").value=name || selectedLookup.title;
        byId("bookCatalogAuthor").value=author;
        if(!name) byId("bookCatalogQuery").value="";
        runBulkSearch(Boolean(name));
        return;
      }
      const lookupClear = event.target.closest?.("[data-book-lookup-clear]");
      if (lookupClear) {
        clearLookupSelection();
        return;
      }

      const lookupChange = event.target.closest?.("[data-book-lookup-change]");
      if (lookupChange) {
        lookupResultsCollapsed = false;
        renderLookupResults();
        renderLookupStatus(`${lookupResults.length} match${lookupResults.length === 1 ? "" : "es"} available — choose another match.`, "note");
        return;
      }

      const seriesUse = event.target.closest?.("[data-book-series-use]");
      if (seriesUse) {
        applySeriesSuggestion(decodeURIComponent(seriesUse.dataset.bookSeriesUse || ""));
        return;
      }

      const edit = event.target.closest?.("[data-book-edit]");
      if (edit) {
        closeBookDetail();
        openBookDialog(edit.dataset.bookEdit);
        return;
      }

      const reread = event.target.closest?.("[data-book-reread]");
      if (reread) { startReread(reread.dataset.bookReread); return; }
      const finishRound = event.target.closest?.("[data-book-finish-reread]");
      if (finishRound) { finishReread(finishRound.dataset.bookFinishReread); return; }
      const start = event.target.closest?.("[data-book-start]");
      if (start) {
        setBookStatus(start.dataset.bookStart, "reading");
        return;
      }

      const quick = event.target.closest?.("[data-book-quick-log]");
      if (quick) {
        const id = quick.dataset.bookQuickLog;
        const type = quick.dataset.bookLogType || "pages";
        const amount = Number(quick.dataset.bookLogAmount || 0);
        quickLog(id, type, amount);
        return;
      }

      const openLog = event.target.closest?.("[data-book-open-log]");
      if (openLog) {
        closeBookDetail();
        openLogDialog(openLog.dataset.bookOpenLog);
        return;
      }
    });

    els.bulkClose?.addEventListener("click", closeBulkDialog);
    els.bulkCancel?.addEventListener("click", closeBulkDialog);
    els.bulkForm?.addEventListener("submit", saveBulkBooks);
    bindCatalogImport();
    [els.bulkText, els.bulkStatus, els.bulkRole, els.bulkSource, byId("bookBulkKind")].forEach(input => {
      input?.addEventListener("input", renderBulkPreview);
      input?.addEventListener("change", renderBulkPreview);
    });

    els.logClose?.addEventListener("click", closeLogDialog);
    els.logCancel?.addEventListener("click", closeLogDialog);
    els.logForm?.addEventListener("submit", saveLog);
    els.logPicker?.addEventListener("change", () => {
      const book = findBook(els.logPicker.value);
      if (book) configureLogForm(book);
    });
    els.logPages?.addEventListener("input", () => {
      logEntryMode = "pages";
      if (els.logEndPage) els.logEndPage.value = "";
      renderLogPreview();
    });
    els.logEndPage?.addEventListener("input", () => {
      logEntryMode = "position";
      if (els.logPages) els.logPages.value = "";
      renderLogPreview();
    });
    [els.logMinutes, els.logChapter].forEach(input => input?.addEventListener("input", renderLogPreview));
    [els.logChapterCount, els.logChapterEnd, els.logVolumeCount, els.logVolumeEnd].forEach(input => input?.addEventListener("input", event => {
      if (event.target === els.logChapterCount && els.logChapterEnd) els.logChapterEnd.value = "";
      if (event.target === els.logChapterEnd && els.logChapterCount) els.logChapterCount.value = "";
      if (event.target === els.logVolumeCount && els.logVolumeEnd) els.logVolumeEnd.value = "";
      if (event.target === els.logVolumeEnd && els.logVolumeCount) els.logVolumeCount.value = "";
      renderLogPreview();
    }));
    els.finishButton?.addEventListener("click", finishCurrentBook);
    document.addEventListener("click", event => {
      const nudge = event.target.closest?.("[data-book-log-nudge]");
      if (!nudge) return;
      const field = nudge.dataset.bookLogField;
      const amount = Number(nudge.dataset.bookLogNudge || 0);
      const input = field === "minutes" ? els.logMinutes : els.logPages;
      if (!input) return;
      if (field === "pages") {
        logEntryMode = "pages";
        if (els.logEndPage) els.logEndPage.value = "";
      }
      input.value = String(Math.max(0, Number(input.value || 0) + amount));
      renderLogPreview();
    });

    window.addEventListener("life-rpg:book-journal-ready", () => { if (initialized) render(); });
    window.addEventListener("life-rpg:render", () => {
      if (!initialized) return;
      ensureState();
      render();
    });
  }

  function ensureState() {
    const state = app.getState();
    let changed = false;
    if (!state.bookLibrary || typeof state.bookLibrary !== "object" || Array.isArray(state.bookLibrary)) {
      state.bookLibrary = readShadow() || defaultState();
      changed = true;
    }
    const library = state.bookLibrary;
    if (Number(library.schemaVersion || 0) < SCHEMA) { library.schemaVersion = SCHEMA; changed = true; }
    if (!Array.isArray(library.items)) { library.items = []; changed = true; }
    if (!Array.isArray(library.logs)) { library.logs = []; changed = true; }

    library.items.forEach(book => {
      if (!book.id) { book.id = makeId("book"); changed = true; }
      if (!book.title) { book.title = "Untitled book"; changed = true; }
      if (!STATUSES[book.status]) { book.status = "want"; changed = true; }
      if (!ROLES[book.role]) { book.role = "fun"; changed = true; }
      if (!SOURCES[book.source]) { book.source = "physical"; changed = true; }
      if (!Object.hasOwn(OWNERSHIP, book.ownership)) { book.ownership = book.status === "owned" ? "owned" : "unknown"; changed = true; }
      if (book.ownership === "owned" && !book.ownedSource && !["ku","borrowed","online"].includes(book.source)) { book.ownedSource = book.source; changed = true; }
      if (!KINDS[book.kind]) { book.kind = "book"; changed = true; }
      if (typeof book.externalUrl !== "string") { book.externalUrl = ""; changed = true; }
      if (typeof book.fandom !== "string") { book.fandom = ""; changed = true; }
      if (!["unknown", "ongoing", "complete", "hiatus"].includes(book.publicationStatus)) { book.publicationStatus = "unknown"; changed = true; }
      if (!["chapters", "volumes"].includes(book.progressUnit)) { book.progressUnit = "chapters"; changed = true; }
      for (const field of ["currentChapter", "totalChapters", "currentVolume", "totalVolumes"]) {
        const value = field.startsWith("total") ? safePositive(book[field]) : Math.max(0, Math.floor(Number(book[field] || 0)) || 0);
        if (book[field] !== value) { book[field] = value; changed = true; }
      }
      if (book.totalChapters && book.currentChapter > book.totalChapters) { book.currentChapter = book.totalChapters; changed = true; }
      if (book.totalVolumes && book.currentVolume > book.totalVolumes) { book.currentVolume = book.totalVolumes; changed = true; }
      if (!book.preferredGoal || !["auto", "pages", "chapter", "minutes"].includes(book.preferredGoal)) { book.preferredGoal = "auto"; changed = true; }
      if (typeof book.coverUrl !== "string") { book.coverUrl = ""; changed = true; }
      if (typeof book.isbn !== "string") { book.isbn = ""; changed = true; }
      if (typeof book.publisher !== "string") { book.publisher = ""; changed = true; }
      if (typeof book.language !== "string") { book.language = ""; changed = true; }
      if (typeof book.catalogProvider !== "string") { book.catalogProvider = ""; changed = true; }
      if (typeof book.catalogKey !== "string") { book.catalogKey = ""; changed = true; }
      if (!Number.isFinite(Number(book.publishYear || 0))) { book.publishYear = null; changed = true; }
      book.totalPages = safePositive(book.totalPages);
      book.currentPage = Math.max(0, Number(book.currentPage || 0));
      if (book.totalPages) book.currentPage = Math.min(book.currentPage, book.totalPages);
      if (book.kind === "book" && book.totalPages && book.currentPage >= book.totalPages && book.status === "reading" && !book.historicalStatus) {
        book.status = "finished";
        book.finishedAt ||= book.updatedAt || Date.now();
        changed = true;
      }
      if (!book.createdAt) { book.createdAt = Date.now(); changed = true; }
      if (!book.updatedAt) { book.updatedAt = book.createdAt; changed = true; }
      if (book.status === "reading" && !book.startedAt && !book.historicalStatus) { book.startedAt = book.updatedAt; changed = true; }
      if (book.status === "finished" && !book.finishedAt && !book.historicalStatus) { book.finishedAt = book.updatedAt; changed = true; }
      if (archiveReread(book)) changed = true;
      if (typeof book.continueSeries !== "boolean") { book.continueSeries = false; changed = true; }
      const normalizedSeriesTotal = safePositive(book.seriesTotal);
      if (book.seriesTotal !== normalizedSeriesTotal) { book.seriesTotal = normalizedSeriesTotal; changed = true; }
    });

    if (library.logs.length > MAX_LOGS) { app.archiveSkillRows?.("book",library.logs.slice(0,-MAX_LOGS)); library.logs = library.logs.slice(-MAX_LOGS); }
    writeShadow(library);
    return changed;
  }

  function defaultState() {
    return { schemaVersion: SCHEMA, items: [], logs: [] };
  }

  function model() {
    ensureState();
    return app.getState().bookLibrary;
  }

  function persist(source, { render: shouldRender = true } = {}) {
    const current = model();
    if (current.logs.length > MAX_LOGS) { app.archiveSkillRows?.("book",current.logs.slice(0,-MAX_LOGS)); current.logs = current.logs.slice(-MAX_LOGS); }
    if(current.shelfCustomization){
      const s=shelfState(current.shelfCustomization);
      for(const a of s.arrangements)if(a.mode==="manual"){const activeIds=new Set(current.items.map(b=>String(b.id)));const historicalIds=(a.orderedBookIds||[]).filter(id=>!activeIds.has(id));a.orderedBookIds=[...shelfOrder(current.items,a).map(b=>String(b.id)),...historicalIds];}
      shelfAllocate(s,shelfOrder(current.items,shelfArrangement(s),shelfJournals()));
      current.shelfCustomization=s;
    }
    writeShadow(current);
    const saved = app.saveState({ source });
    if (shouldRender) render();
    dispatchChange(source);
    return saved;
  }

  function readShadow() {
    try {
      const raw = localStorage.getItem(SHADOW_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw);
      return value && typeof value === "object" ? value : null;
    } catch { return null; }
  }

  function writeShadow(_value) {
    // V0.31.4ag: the canonical Life RPG save is now quota-safe. Older releases
    // duplicated this entire subsystem into localStorage, which could exhaust
    // Safari's small per-origin quota. Keep readShadow() for one-way recovery
    // from an old install, but retire the duplicate after the canonical save exists.
    try { localStorage.removeItem(SHADOW_KEY); } catch { /* best-effort cleanup */ }
  }

  function dispatchChange(source) {
    try {
      window.dispatchEvent(new CustomEvent("life-rpg:library-change", { detail: { source } }));
    } catch { /* no-op */ }
  }

  function render() {
    if (els.sort && els.sort.value !== selectedSort) els.sort.value = selectedSort;
    syncViewControls();
    renderSummary();
    if(byId("libraryEveningReadingRoutine"))byId("libraryEveningReadingRoutine").checked=model().eveningFunRoutine===true;
    renderBoard();
    renderRecoveryCounts();
    if(byId("libraryMetadataEnrichment")?.open)renderMetadataEnrichment();
  }

  function renderSummary() {
    const items = model().items;
    if (els.readingSummary) els.readingSummary.textContent = items.filter(book => book.status === "reading").length;
    if (els.wantSummary) els.wantSummary.textContent = items.filter(book => ["want","owned"].includes(book.status)).length;
    if (els.finishedSummary) els.finishedSummary.textContent = items.filter(book => book.status === "finished").length;
    if (byId("librarySummaryAll")) byId("librarySummaryAll").textContent = items.length;
    if (byId("librarySummaryDnf")) byId("librarySummaryDnf").textContent = items.filter(book => book.status === "dnf").length;
  }

  function tasteKey(value,group="general") {
    return String(window.LifeRPGBookJournal?.canonicalTag?.(value,group)||value||"").normalize("NFKC").toLowerCase().replace(/[-_]+/g," ").replace(/\s+/g," ").trim();
  }
  function tasteTokens(value) { return String(value || "").split(",").map(t=>tasteKey(t)).filter(Boolean); }
  function clearDiscovery(){
    discoveryTags=[];discoveryMode="all";
    for(const field of TASTE_FIELDS){const control=byId(field);if(control)control.value="";}
    if(byId("libraryDiscoveryMode"))byId("libraryDiscoveryMode").value="all";
    byId("libraryDiscoveryGroups")?.querySelectorAll("[data-discovery-search]").forEach(n=>n.value="");
  }
  function renderDiscoveryGroup(group){
    const container=byId("libraryDiscoveryGroups")?.querySelector('[data-discovery-options="'+group+'"]');
    if(!container)return;
    const search=byId("libraryDiscoveryGroups").querySelector('[data-discovery-search="'+group+'"]');
    const query=tasteKey(search?.value,group);
    const list=(discoveryVocabulary[group]||[]).filter(t=>tasteKey(t,group).includes(query));
    const selected=new Map(discoveryTags.filter(t=>t.group===group).map(t=>[tasteKey(t.tag,group),t.exclude]));
    const html=list.slice(0,12).map(tag=>{
      const state=selected.get(tasteKey(tag,group));
      const button=(exclude,label)=>'<button type="button" class="secondary-button" data-discovery-group="'+group+'" data-discovery-tag="'+escAttr(tag)+'" data-discovery-exclude="'+exclude+'" aria-label="'+escAttr(label+" "+tag)+'" aria-pressed="'+(state===exclude)+'">'+label+'</button>';
      return '<div class="library-discovery-option"><span>'+esc(tag)+'</span>'+button(false,"Include")+button(true,"Exclude")+'</div>';
    }).join("")+(list.length>12?'<small>'+list.length+' matching tags · type to narrow the list</small>':list.length?"":"<small>No matching tags</small>");
    if(container.innerHTML!==html)container.innerHTML=html;
  }
  function renderDiscoveryControls(root){
    // Use the journal's shared saved vocabulary plus starter tags.
    const host=byId("libraryDiscoveryGroups");
    if(host){
      if(!host.children.length)host.innerHTML=Object.entries(DISCOVERY_GROUPS).map(([group,label])=>'<details class="library-discovery-group"><summary>'+esc(label)+'</summary><input type="search" data-discovery-search="'+group+'" aria-label="'+escAttr("Search "+label)+'" placeholder="Search tags…"><div data-discovery-options="'+group+'"></div></details>').join("");
      for(const group of Object.keys(DISCOVERY_GROUPS))if(host.querySelector('[data-discovery-options="'+group+'"]')?.closest("details")?.open){
        discoveryVocabulary[group]=window.LifeRPGBookJournal?.tagPool?.(root,group)||[];renderDiscoveryGroup(group);
      }
    }
    const active=byId("libraryActiveFilters");
    if(active){
      const chips=discoveryTags.map((t,i)=>'<button type="button" class="secondary-button" data-discovery-remove="'+i+'" title="'+escAttr(DISCOVERY_GROUPS[t.group])+'">'+(t.exclude?"− ":"+ ")+esc(t.tag)+' ×</button>');
      const fieldChip=(field,label)=>chips.push('<button type="button" class="secondary-button" data-filter-clear="'+field+'">'+esc(label)+' ×</button>');
      for(const field of ["librarySearch","libraryStatusFilter","libraryOwnershipFilter",...TASTE_FIELDS]){
        const n=byId(field),value=n?.value;
        if(!value||value==="all"&&["libraryStatusFilter","libraryOwnershipFilter"].includes(field))continue;
        const label=n.tagName==="SELECT"?n.selectedOptions[0]?.textContent:value;
        fieldChip(field,(field==="libraryTagExclude"?"Exclude: ":field==="libraryTagInclude"?"Include: ":field==="librarySearch"?"Search: ":"")+(label||value));
      }
      if(selectedKind!=="all")fieldChip("kind",KINDS[selectedKind]?.label||selectedKind);
      if(selectedRole!=="all")fieldChip("role",ROLES[selectedRole]?.label||selectedRole);
      if(byId("libraryMissingCovers")?.checked)fieldChip("libraryMissingCovers","Missing covers");
      const html=chips.join("");if(active.innerHTML!==html)active.innerHTML=html;
    }
    const count=TASTE_FIELDS.filter(field=>String(byId(field)?.value||"").trim()).length+discoveryTags.length;
    const countLabel=byId("libraryTasteCount");if(countLabel)countLabel.textContent=count?" · "+count+" active":"";
  }
  function applyTasteFilters(items, allBooks, journalById) {
    const groupFilters=Object.entries(TASTE_GROUPS).map(([group,field])=>[group,byId(field)?.value]).filter(([,value])=>value);
    const include=tasteTokens(byId("libraryTagInclude")?.value),exclude=tasteTokens(byId("libraryTagExclude")?.value);
    const length=byId("libraryLengthFilter")?.value,series=byId("librarySeriesFilter")?.value;
    const chosen=discoveryTags.map(t=>({...t,key:tasteKey(t.tag,t.group)}));
    const positives=[...chosen.filter(t=>!t.exclude),...groupFilters.map(([group,tag])=>({group,key:tasteKey(tag,group)})),...include.map(key=>({group:null,key}))];
    const negatives=[...chosen.filter(t=>t.exclude),...exclude.map(key=>({group:null,key}))];
    const started=new Set();
    if(series==="continue"||series==="new")for(const b of allBooks)if(b.series&&b.author&&["reading","paused","finished","dnf"].includes(b.status))started.add(JSON.stringify([seriesKey(b.series),catalogNorm(b.author)]));
    if(!positives.length&&!negatives.length&&!length&&!series)return items;
    return items.filter(book=>{
      const pages=Number(book.totalPages);
      if(length&&(!(pages>0)||(length==="short"&&pages>300)||(length==="medium"&&(pages<=300||pages>=450))||(length==="long"&&pages<450)))return false;
      if(series==="standalone"&&String(book.series||"").trim())return false;
      if(series==="series"&&!String(book.series||"").trim())return false;
      if(series==="continue"||series==="new"){
        if(!book.series)return false;
        const hasStarted=["reading","paused","finished","dnf"].includes(book.status)||Boolean(book.author&&started.has(JSON.stringify([seriesKey(book.series),catalogNorm(book.author)])));
        if((series==="continue")!==hasStarted)return false;
      }
      if(!positives.length&&!negatives.length)return true;
      const record=journalById.get(String(book.id)),groups=new Map();
      const keys=group=>{
        if(!groups.has(group)){
          const tags=group==="general"?record?.tags:record?.tagGroups?.[group];
          groups.set(group,new Set((Array.isArray(tags)?tags:[]).map(t=>tasteKey(t,group)).filter(Boolean)));
        }return groups.get(group);
      };
      const matches=t=>t.group?keys(t.group).has(t.key):Object.keys(DISCOVERY_GROUPS).some(g=>keys(g).has(t.key));
      return !negatives.some(matches)&&(!positives.length||(discoveryMode==="any"?positives.some(matches):positives.every(matches)));
    });
  }

  function renderBoard() {
    if (!els.board || !els.empty) return;
    const query = String(els.search?.value || "").trim().toLowerCase();
    const status = els.status?.value || "reading";
    const allBooks = model().items;
    let items = [...allBooks];

    if (status !== "all") items = items.filter(book => book.status === status || status === "want" && book.status === "owned");
    if(byId("libraryMissingCovers")?.checked) items=items.filter(book=>!safeCoverUrl(book.coverUrl));
    const ownershipFilter = byId("libraryOwnershipFilter")?.value;
    if (ownershipFilter && ownershipFilter !== "all") items = items.filter(book => ownershipFilter === "kindle" ? book.ownership === "owned" && book.ownedSource === "kindle" : book.ownership === ownershipFilter);
    if (selectedRole !== "all") items = items.filter(book => book.role === selectedRole);
    if (selectedKind !== "all") items = items.filter(book => (book.kind || "book") === selectedKind);
    const journalRows=app.getState().bookJournalV1?.entries;
    const journalById = new Map((Array.isArray(journalRows)?journalRows:[]).filter(record=>record?.bookId!=null).map(record=>[String(record.bookId),record]));
    items=applyTasteFilters(items,allBooks,journalById);
    renderDiscoveryControls(app.getState());
    if (query) {
      items = items.filter(book => [book.title, book.author, book.series, book.fandom, book.description, ...(Array.isArray(book.sourceTags)?book.sourceTags:[]), KINDS[book.kind || "book"]?.label, ROLES[book.role]?.label, SOURCES[book.source]?.label, ...(window.LifeRPGBookJournal?.allTags?.(journalById.get(String(book.id))) || [])]
        .some(value => String(value || "").toLowerCase().includes(query)));
    }

    const resultCount=byId("libraryResultCount");if(resultCount)resultCount.textContent=items.length+" of "+allBooks.length+" reads";
    const shelf = shelfState(model().shelfCustomization);
    spinePruneImages();
    shelfToolbar(shelf);
    const arrangement = shelfArrangement(shelf);
    const fullShelfOrder = viewMode === "shelf" ? (arrangement.legacyLayout ? [...allBooks].sort(compareBooks) : shelfOrder(allBooks,arrangement,journalById)) : [];
    if(viewMode==="shelf"){
      shelfAllocate(shelf,fullShelfOrder);
      const visible=new Set(items.map(b=>b.id));items=fullShelfOrder.filter(b=>visible.has(b.id));
    }else items.sort(compareBooks);
    els.board.classList.toggle("collection-list-mode-v291", viewMode === "list");
    els.board.classList.toggle("collection-grid-mode-v291", viewMode === "grid");
    els.board.classList.toggle("library-shelf-mode", viewMode === "shelf");
    els.board.classList.toggle("library-overview-mode", viewMode === "overview");
    const stats = journalStatsById(items);
    const markup = viewMode === "shelf" ? (books,key)=>shelfMarkup(books,key,stats,shelf,false,fullShelfOrder) : books => books.map(book => viewMode === "grid" ? galleryMarkup(book,stats.get(String(book.id))) : viewMode === "overview" ? overviewBookMarkup(book, stats.get(String(book.id))) : bookCardMarkup(book,stats.get(String(book.id)))).join("");
    // Do not destroy all of the clickable books on unrelated app renders.
    // Keeping their DOM nodes preserves native dialog return focus and scroll.
    const html = status === "dnf" && viewMode !== "overview" && (viewMode !== "shelf" || arrangement.legacyLayout&&!arrangement.decorations?.length) ? groupedDnfMarkup(items, markup) : markup(items, status);
    if (html !== previousBoardMarkup) { els.board.innerHTML = html; previousBoardMarkup = html; }
    const overview = byId("libraryOverviewSummary");
    if (overview) {
      overview.classList.toggle("hidden", viewMode !== "overview");
      if (viewMode === "overview") {
        const next = overviewSummaryMarkup(items, stats, model().items.length);
        if (next !== previousOverviewMarkup) { overview.innerHTML = next; previousOverviewMarkup = next; }
      }
    }
    if (detailBookId && byId("libraryBookDetail")?.open) renderBookDetail();
    document.querySelectorAll("[data-library-status]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.libraryStatus === status)));
    els.empty.classList.toggle("hidden", items.length > 0 || viewMode==="shelf"&&!allBooks.length&&!!arrangement.decorations?.length);
    if (!items.length) {
      const hasAny = model().items.length > 0;
      els.empty.querySelector("h3").textContent = hasAny ? "Nothing matches this shelf." : "Your Library is empty.";
      els.empty.querySelector("p").textContent = hasAny
        ? "Try removing a filter or clearing all filters. Books without matching tags are still in your Library."
        : "Add a book, fanfiction, manga or manhwa in a few taps. Details can wait.";
    }
  }

  function journalStatsById(items) {
    const records = app.getState().bookJournalV1?.entries;
    const byId = new Map((Array.isArray(records) ? records : []).filter(record => record?.bookId != null).map(record => [String(record.bookId), record]));
    return new Map(items.map(book => [String(book.id), journalStats(book, byId.get(String(book.id)))]));
  }

  function journalStats(book, record) {
    return window.LifeRPGBookJournal?.summary?.(record, book) || { overall:null, ratingCount:0, ratings:[], characters:0, notes:0, reflections:0, quotes:0 };
  }

  function overviewSummaryMarkup(items, stats, total) {
    const counts = Object.fromEntries(OVERVIEW_STATUSES.map(key => [key, items.filter(book => book.status === key).length]));
    const allStats = [...stats.values()];
    const rated = allStats.filter(x => x.ratingCount > 0).length;
    const written = allStats.filter(x => x.characters > 0).length;
    const characters = allStats.reduce((n,x) => n+x.characters,0);
    const notes = allStats.reduce((n,x) => n+x.notes,0);
    return `<header class="library-map-heading"><div><h3>Reading map</h3><span>${items.length === total ? total + " reads" : items.length + " of " + total + " reads"}</span></div><div class="library-map-totals"><span><strong>${rated}</strong> rated</span><span><strong>${written}</strong> with writing</span><span><strong>${notes}</strong> diary notes</span><span><strong>${characters.toLocaleString("en")}</strong> written characters</span></div></header>
      ${items.length ? `<div class="library-map-bar" aria-label="Reading status distribution">${OVERVIEW_STATUSES.filter(key=>counts[key]).map(key=>`<span class="map-status-${key}" style="flex:${counts[key]}" title="${escAttr(STATUSES[key].label)}: ${counts[key]}"></span>`).join("")}</div>` : ""}
      <div class="library-map-legend">${OVERVIEW_STATUSES.map(key=>`<span><i class="map-status-${key}"></i>${esc(STATUSES[key].label)} <b>${counts[key]}</b></span>`).join("")}</div>`;
  }

  function bookAwardBadges(book) {
    const awards=window.LifeRPGBookJournal?.awardsForBook?.(app.getState(),book)||[];
    return awards.length ? `<span class="library-award-badges">${awards.map(a=>`<span>✦ ${esc(a.year)} · ${esc(a.label)}</span>`).join("")}</span>` : "";
  }

  function overviewBookMarkup(book, stats) {
    stats ||= journalStats(book,null);
    const status = STATUSES[book.status] || STATUSES.want;
    const overall = stats.overall !== null ? "★ " + stats.overall + "/5" : stats.ratingCount ? stats.ratingCount + " ratings" : "No rating";
    const noteText = stats.characters ? stats.characters.toLocaleString("en") + " chars" : "No writing";
    // Existing journal writing milestones provide a familiar visual scale.
    // These are only display marks, never rewards or new completion targets.
    const ink = [50,150,300,600,1000,2000].filter(n => stats.characters >= n).length;
    const tooltip = [book.title,book.author,status.label,overall,stats.notes+" diary "+(stats.notes===1?"note":"notes"),stats.characters+" written characters"].filter(Boolean).join(" · ");
    return `<button type="button" class="library-map-book map-status-${escAttr(book.status)}" data-library-detail="${escAttr(book.id)}" title="${escAttr(tooltip)}" aria-label="${escAttr(tooltip)}">
      ${coverFace(book,stats)}<span class="library-map-book-status">${status.icon} ${esc(status.label)}</span>
      <strong>${esc(book.title)}</strong><small>${esc(book.author || "Unknown author")}</small>
      <span class="library-map-book-rating">${esc(overall)}</span>
      ${bookAwardBadges(book)}
      <span class="library-map-ink" aria-hidden="true">${Array.from({length:6},(_,i)=>`<i class="${i<ink?"ink-filled":""}"></i>`).join("")}</span>
      <small>${esc(noteText)}${stats.notes ? " · "+stats.notes+(stats.notes===1?" note":" notes") : ""}</small>
    </button>`;
  }

  function ownershipLabel(book) {
    return book.ownership === "owned" && book.ownedSource ? "Owned · " + (SOURCES[book.ownedSource]?.label || "Other") : OWNERSHIP[book.ownership] || OWNERSHIP.unknown;
  }

  function sameSeries(a, b) {
    return Boolean(a.series && b.series && seriesKey(a.series) === seriesKey(b.series) &&
      a.author && b.author && catalogNorm(a.author) === catalogNorm(b.author));
  }

  function dnfSeries(book, items) {
    let count = 0;
    for (const other of items) {
      if (!sameSeries(book, other) || other.status === "finished") continue;
      if (other.status !== "dnf" || other.continueSeries) {
        other.status = "dnf"; other.continueSeries = false; other.updatedAt = Date.now(); count++;
      }
    }
    return count;
  }

  function groupedDnfMarkup(items, markup) {
    const groups = new Map(), standalone = [];
    for (const book of items) {
      if (!book.series || !book.author) { standalone.push(book); continue; }
      const key = seriesKey(book.series) + "|" + catalogNorm(book.author);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(book);
    }
    return [...groups.values()].map(books => `<h3 class="library-dnf-group">${esc(books[0].series)} · ${books.length} DNF</h3>${markup(books, "dnf")}`).join("") + (standalone.length ? markup(standalone, "dnf") : "");
  }

  function bookColorIndex(book) {
    return [...String(book.id || book.title || "")].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 0) % 8;
  }

  function bookMarks(book,stats){
    stats ||= journalStats(book,null);
    const marks=[];
    if(book.status==="finished")marks.push(["finished","✓","Finished"]);
    if(stats.ratingCount)marks.push(["rated","★",stats.overall!==null?"Rated "+stats.overall+"/5":"Rated"]);
    if(stats.characters||stats.notes||stats.reflections)marks.push(["journal","✎","Written journal"]);
    if(stats.quotes)marks.push(["quotes","❞","Highlights saved"]);
    return marks.map(([key,symbol,label])=>`<span class="library-book-sticker sticker-${key}" title="${escAttr(label)}" aria-label="${escAttr(label)}">${symbol}</span>`).join("");
  }
  function coverFace(book,stats){
    const cover=safeCoverUrl(book.coverUrl),status=STATUSES[book.status]||STATUSES.want;
    return `<span class="library-gallery-cover book-color-${bookColorIndex(book)} map-status-${escAttr(book.status)}">
      <span class="library-cover-placeholder"><span>${bookSpineMark(book)}</span><strong>${esc(book.title)}</strong><small>${esc(book.author||"")}</small></span>
      ${cover?`<img src="${escAttr(cover)}" alt="" loading="lazy" decoding="async">`:""}
      <span class="library-gallery-status" title="${escAttr(status.label)}">${status.icon}</span>
      <span class="library-cover-stickers">${bookMarks(book,stats)}</span></span>`;
  }
  function galleryMarkup(book,stats) {
    const progress = bookProgress(book);
    const title = esc(book.title);
    return `<div class="library-gallery-slot"><button type="button" class="library-gallery-book" data-library-detail="${escAttr(book.id)}" aria-label="Open ${escAttr(book.title)}">
      ${coverFace(book,stats)}
      <span class="library-gallery-title">${title}</span>
      ${bookAwardBadges(book)}
      <small>${esc(book.author || "Author not added")}</small>
      ${book.series?`<small>${esc(book.series)}${book.seriesNumber?" · #"+esc(book.seriesNumber):""}</small>`:""}
      ${book.description?`<span class="library-discovery-premise">${esc(book.description)}</span>`:""}
      ${book.ownership && book.ownership !== "unknown" ? `<small class="library-ownership-label">${esc(ownershipLabel(book))}</small>` : ""}
      ${book.status === "reading" && progress !== null && book.totalPages ? `<span class="library-gallery-progress" aria-label="${progress}% read"><span style="width:${progress}%"></span></span>` : ""}
    </button>${coverEligible(book)?`<button type="button" class="secondary-button" data-quick-cover="${escAttr(book.id)}" ${quickCoverPending.has(String(book.id))?"disabled":""}>${esc(quickCoverPending.has(String(book.id))?"Searching…":quickCoverMessages.get(String(book.id))||"Find cover")}</button>`:""}</div>`;
  }


  // Stable series identity, independent of status, ordering or filtering.
  function spineHash(value){
    let h=2166136261;
    for(const ch of String(value)){h=Math.imul(h^ch.codePointAt(0),16777619);}
    h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
    return (h^(h>>>16))>>>0;
  }
  function spineTextWidth(text,font){
    // Conservative serif/sans estimate; reserve breathing room for the actual glyphs.
    return [...text].reduce((sum,ch)=>sum+(/[MW@%]/.test(ch)?.95:/[ilI.,'!|:]/.test(ch)?.31:/\s/.test(ch)?.31:/[A-Z]/.test(ch)?.73:/[\u2e80-\uffff]/.test(ch)?1:.59),0)*font;
  }
  function spineWrap(text,font,length){
    const lines=[];let line="";
    for(const word of text.split(/\s+/)){
      if(spineTextWidth(word,font)>length)return null;
      const next=line?line+" "+word:word;
      if(spineTextWidth(next,font)>length){lines.push(line);line=word;}else line=next;
    }
    if(line)lines.push(line);
    return lines;
  }
  function shelfSpineSpec(book){
    const kind=KINDS[book.kind]?book.kind:"book",serial=["manga","manhwa","webtoon"].includes(kind);
    const original=String(book.title||"Untitled").trim();
    const tail=original.match(/^(.+?)\s+(?:(?:vol(?:ume)?\.?|band|bd\.?|#)\s*)?\(?(\d{1,3})\)?$/i);
    const tailBase=tail?.[1].replace(/\s*[-–—:,]\s*$/,"");
    const series=String(book.series||((serial&&tail)?tailBase:"")).trim();
    const number=String(book.seriesNumber||((serial&&tail)?tail[2]:"")).trim();
    const identity=series?JSON.stringify([seriesKey(series),catalogNorm(book.author),kind]):String(book.id||original);
    const hash=spineHash(identity),color=hash%8,variation=(hash>>>9)%100;
    const width=kind==="manga"?30+variation%7:kind==="manhwa"?34+variation%7:kind==="webtoon"?31+variation%8:kind==="fanfiction"?36+variation%10:series?41+variation%17:Math.max(39,Math.min(65,35+Math.floor((Number(book.totalPages)||240)/32)+variation%8));
    const height=kind==="manga"?125+variation%23:kind==="manhwa"?134+variation%22:kind==="webtoon"?119+variation%18:kind==="fanfiction"?143+variation%20:153+variation%29;
    const ordinal=Number(number);
    const progress=series&&ordinal>=1?(ordinal-1)/(ordinal+3):0;
    const hue=(hash%360+Math.round(progress*24))%360;
    const saturation=28+(hash>>>19)%16,lightness=32+(hash>>>24)%7+Math.round(progress*15);
    const cloth="hsl("+hue+" "+saturation+"% "+lightness+"%)";
    const channel=n=>{const k=(n+hue/30)%12,a=saturation/100*Math.min(lightness/100,1-lightness/100);const v=lightness/100-a*Math.max(-1,Math.min(k-3,9-k,1));return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
    const lettering=.2126*channel(0)+.7152*channel(8)+.0722*channel(4)>.18?"#201a18":"#fff8ee";
    let title=serial&&tail&&seriesKey(tailBase)===seriesKey(series)&&tail[2]===number?tailBase:original;
    const known={"ouran high school host club":"OHSHC","my hero academia":"MHA","boku no hero academia":"MHA"};
    title=serial?(known[catalogNorm(title)]||title):title;
    const length=height-45, breadth=width-9;
    let subtitle=series&&seriesKey(series)!==seriesKey(original)&&!(serial&&tail&&seriesKey(tailBase)===seriesKey(series))?series:"";
    let subFont=8;
    while(subtitle&&subFont>7&&spineTextWidth(subtitle,subFont)>length)subFont--;
    if(subtitle&&spineTextWidth(subtitle,subFont)>length)subtitle="";
    let lines=null,font=serial?12:14;
    const fit=(label,f,sub)=>{const wrapped=spineWrap(label,f,length);return wrapped&&wrapped.length*f*1.12+(sub?subFont*1.15+2:0)<=breadth?wrapped:null;};
    for(;font>=8;font--){lines=fit(title,font,subtitle);if(lines)break;}
    if(!lines&&subtitle){subtitle="";for(font=serial?12:14;font>=8;font--){lines=fit(title,font,"");if(lines)break;}}
    if(!lines){
      font=8;const words=title.split(/\s+/);
      while(words.length&&!lines){words.pop();lines=fit(words.join(" ")+"…",font,"");}
      // A single exceptionally long word still keeps its complete title in the tooltip.
      if(!lines)lines=["…"];
    }
    const author=String(book.author||"").trim().split(/\s+/).filter(Boolean).at(-1)||"";
    return {kind,color,cloth,lettering,width,height,number,lines,font,subtitle,subFont,author:author.length<=9?author:""};
  }

  function shelfMarkup(items, status, stats=new Map(), custom=shelfDefault(),preview=false,all=items,decorate=false) {
    const decorations=(!preview||decorate)?shelfArrangement(custom).decorations||[]:[];
    if (!items.length&&(!decorations.length||all.length)) return "";
    const theme=shelfTheme(custom),arrangement=shelfArrangement(custom),context=shelfContext(custom,all);
    const grouped=arrangement.legacyLayout&&(!preview||decorate)&&items.length>0;
    const keys=grouped?(status==="all"?["reading","want","owned","paused","finished","dnf"]:[status]):["all"];
    const groups=keys.map(key=>({key,books:grouped?items.filter(book=>book.status===key||status==="want"&&book.status==="owned"):items})).filter(g=>g.books.length||!items.length);
    const allIds=new Set(all.map(b=>String(b.id))),byBook=new Map(),end=[];
    for(const d of decorations){if(d.before&&allIds.has(d.before)){if(!byBook.has(d.before))byBook.set(d.before,[]);byBook.get(d.before).push(d);}else end.push(d);}
    return groups.map(({key,books},groupIndex)=>{
      const spines=books.map(book=>{
        const spec=shelfSpineSpec(book),look=shelfLook(custom,book,spec,context),st=look.style,d=look.display;
        let {color,width,height,number,lines,font,kind,author,subtitle,subFont}=spec;
        if(look.size==="uniform"){width=49;height=160;}else if(look.size==="compact"){width=Math.round(width*.83);height=Math.round(height*.83);font=Math.max(8,font-2);}
        if(d.displayTitle!==undefined){lines=spineWrap(d.displayTitle,font,height-45)||[d.displayTitle];subtitle="";}
        if(d.displayAuthor!==undefined)author=d.displayAuthor;
        if(d.displayVolume!==undefined)number=d.displayVolume;
        const template=spineTemplateRef(custom,book,context);
        const finish=st.finish||"plain",gradient=st.gradientColors||[look.fill,"#EAC4D5"];
        const background=finish==="gradient"?`linear-gradient(180deg,${gradient[0]},${gradient[1]})`:look.fill;
        const legacy=finish==="legacy"&&!template;
        const css=`--spine-w:${width}px;--spine-h:${height}px;--spine-font:${font}px;--spine-sub-font:${subFont}px;--book-cloth:${look.fill};--book-lettering:${look.lettering}`+
          (legacy?"":`;background:${background};box-shadow:none;border:${finish==="outline"?(st.borderWidth??1):0}px solid ${st.borderColor||look.lettering};border-radius:${st.cornerRadius??4}px;font-family:${st.fontFamily||"inherit"}`);
        return (byBook.get(String(book.id))||[]).map(d=>shelfDecorMarkup(d,decorate)).join("")+`<div class="library-shelf-slot ${preview?"shelf-preview-slot":""}" ${decorate?`data-shelf-decor-anchor="${escAttr(book.id)}"`:""}><button class="library-shelf-spine book-color-${color} ${legacy?"":"shelf-custom-spine"}" data-spine-kind="${kind}" type="button" style="${escAttr(css)}" ${preview?'tabindex="-1" disabled':`data-library-detail="${escAttr(book.id)}"`} title="${escAttr(book.title+(book.author?" — "+book.author:"")+" · "+ownershipLabel(book))}" aria-label="Open ${escAttr(book.title)}">${template?spineDesignMarkup(template,book,look):`<span class="shelf-spine-decoration" aria-hidden="true">${kind==="fanfiction"?"✎":kind==="webtoon"?"▣":kind==="manga"||kind==="manhwa"?"◇":["✦","❧","◇","☾","✿","✧","◆","❈"][color]}</span><span class="shelf-spine-body"><span class="shelf-spine-textblock">${st.showTitle!==false?`<span class="shelf-spine-title">${lines.map(line=>"<span>"+esc(line)+"</span>").join(" ")}</span>`:""}${subtitle&&st.showTitle!==false?'<span class="shelf-spine-subtitle">'+esc(subtitle)+'</span>':""}</span></span><span class="shelf-spine-label">${number&&st.showVolume!==false?'<strong class="shelf-spine-number">'+esc(number)+'</strong>':""}${(!number||!legacy||st.showAuthor===true||d.displayAuthor!==undefined)&&st.showAuthor!==false?'<span class="shelf-spine-author">'+esc(author)+'</span>':""}</span>`}<span class="shelf-spine-marks">${bookMarks(book,stats.get(String(book.id)))}</span></button>${preview?"":`<button class="shelf-customize" type="button" data-shelf-customize="${escAttr(book.id)}" aria-label="Customize ${escAttr(book.title)}" title="Customize spine">⋯</button>`}</div>`;
      }).join("");
      const label=grouped?STATUSES[key]?.label||key:"Bookshelf",color=theme.shelfColor,bg=theme.backgroundColor;
      const sectionStyle=color?`style="--shelf-color:${color};--shelf-bg:${bg||"#F5E8E1"};--shelf-text:${shelfContrast(color)}"`:"";
      return `<section class="library-shelf-section ${color?"shelf-themed":""}" ${sectionStyle} aria-label="${escAttr(label)}"><header><h3>${grouped?STATUSES[key]?.icon||"":""} ${esc(label)}</h3><span>${books.length} ${books.length===1?"book":"books"}</span></header><div class="library-shelf-wood">${spines}${groupIndex===groups.length-1?end.map(d=>shelfDecorMarkup(d,decorate)).join("")+(decorate?'<div class="library-shelf-slot shelf-decor-end" data-shelf-decor-anchor="">End</div>':""):""}</div></section>`;
    }).join("");
  }

  function renderBookDetail() {
    const book = findBook(detailBookId), body = byId("libraryBookDetailBody");
    if (!body || !book) { closeBookDetail(); return; }
    const markup = bookSpreadMarkup(book);
    if (previousDetailMarkup !== markup) {
      const scroll = body.scrollTop;
      body.innerHTML = markup;
      previousDetailMarkup = markup;
      body.scrollTop = scroll;
    }
  }

  function openBookDetail(id, trigger = null) {
    const dialog = byId("libraryBookDetail");
    if (!dialog || !findBook(id)) return;
    detailTrigger = trigger;
    detailBookId = id; renderBookDetail();
    const body = byId("libraryBookDetailBody");
    if (body) body.scrollTop = 0;
    showLibraryDialog(dialog);
  }

  function closeBookDetail() {
    detailBookId = "";
    const dialog = byId("libraryBookDetail");
    if (dialog?.open) dialog.close();
  }

  function compareBookText(a, b) {
    return String(a || "").localeCompare(String(b || ""), undefined, { sensitivity:"base", numeric:true });
  }

  function compareBooks(a, b, sort = selectedSort) {
    // Array.sort passes only two parameters; explicit sort is useful in tests.
    const title = compareBookText(a.title,b.title);
    if (sort === "title") return title;
    if (sort === "title-desc") return -title;
    if (sort === "author") return Number(!a.author)-Number(!b.author) || compareBookText(a.author,b.author) || title;
    if (sort === "updated") return Number(b.updatedAt || 0) - Number(a.updatedAt || 0);
    if (sort === "progress") return Number(bookProgress(b) || 0) - Number(bookProgress(a) || 0) || String(a.title || "").localeCompare(String(b.title || ""));
    if (sort === "series") {
      const standalone = Number(!a.series) - Number(!b.series);
      if (standalone) return standalone;
      if (!a.series && !b.series) return title;
      const series = compareBookText(a.series,b.series) || compareBookText(a.author,b.author);
      if (series) return series;
      const ordinal = value => String(value ?? "").trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : Infinity;
      const nA = ordinal(a.seriesNumber), nB = ordinal(b.seriesNumber);
      return (nA === nB ? 0 : nA < nB ? -1 : 1) || title;
    }
    const statusOrder = { reading: 0, owned: 1, want: 2, paused: 3, finished: 4, dnf: 5 };
    const statusDiff = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
    if (statusDiff) return statusDiff;
    if (a.status === "reading") {
      const aTime = Number(a.lastReadAt || a.startedAt || a.createdAt || 0);
      const bTime = Number(b.lastReadAt || b.startedAt || b.createdAt || 0);
      return aTime - bTime;
    }
    return Number(b.updatedAt || 0) - Number(a.updatedAt || 0);
  }

  function bookCardMarkup(book,stats) {
    const status = STATUSES[book.status] || STATUSES.want;
    const role = ROLES[book.role] || ROLES.fun;
    const source = SOURCES[book.source] || SOURCES.other;
    const kind = KINDS[book.kind || "book"] || KINDS.book;
    const progress = bookProgress(book);
    const last = book.lastReadAt ? humanAgo(book.lastReadAt) : book.status === "reading" ? "not logged yet" : "—";
    const seriesText = book.series ? `${esc(book.series)}${book.seriesNumber ? ` · #${esc(book.seriesNumber)}` : ""}` : "";
    const reasonBits = [];
    if (book.continueSeries && book.series) reasonBits.push("continue series");
    if (book.status === "reading" && daysSinceTimestamp(book.lastReadAt || book.startedAt || book.createdAt) >= 14) reasonBits.push("waiting for you");
    const cover = safeCoverUrl(book.coverUrl);
    const catalogBits = [book.publishYear, book.publisher].filter(Boolean).slice(0, 2).join(" · ");
    const seriesInfo = seriesProgressText(book);

    return `
      <article class="library-book-card-v16 status-${escAttr(book.status)}${cover ? " has-cover-v161" : ""}">
        ${cover ? `<div class="library-book-cover-v161"><img src="${escAttr(cover)}" alt="Cover of ${escAttr(book.title)}" loading="lazy" /><span aria-hidden="true">${bookSpineMark(book)}</span></div>` : `<div class="library-book-spine-v16" aria-hidden="true"><span>${bookSpineMark(book)}</span></div>`}
        <div class="library-book-body-v16">
          <div class="library-book-top-v16">
            <div class="library-book-tags-v16">
              <span class="library-status-pill-v16">${status.icon} ${status.label}</span>
              <span>${kind.icon} ${kind.label}</span>
              <span>${role.icon} ${role.label}</span>
              <span>${source.icon} ${source.label}</span>
              <span>${esc(ownershipLabel(book))}</span>
            </div>
            <button class="library-edit-button-v16" data-book-edit="${escAttr(book.id)}" type="button" aria-label="Edit ${escAttr(book.title)}">•••</button>
          </div>
          <div class="library-book-copy-v16">
            <h3><button type="button" class="library-title-open" data-library-detail="${escAttr(book.id)}">${esc(book.title)}</button></h3>
            <p class="library-author-v16">${book.author ? esc(book.author) : "Author not added"}</p>
            ${bookAwardBadges(book)}<span class="library-list-stickers">${bookMarks(book,stats)}</span>
            ${seriesText ? `<p class="library-series-v16">✦ ${seriesText}</p>` : ""}
            ${book.fandom ? `<p class="library-series-v16">♡ ${esc(book.fandom)}</p>` : ""}
            ${seriesInfo ? `<p class="library-series-progress-v291">${esc(seriesInfo)}</p>` : ""}
            ${book.description?`<p class="library-discovery-premise">${esc(book.description)}</p>`:""}
            ${catalogBits ? `<p class="library-catalog-line-v161">${esc(catalogBits)}</p>` : ""}
          </div>
          ${progressMarkup(book, progress)}
          <div class="library-book-meta-v16">
            <span><small>LAST READ</small><strong>${esc(last)}</strong></span>
            <span><small>ROLE</small><strong>${role.realm}</strong></span>
            ${reasonBits.length ? `<span><small>NOTE</small><strong>${esc(reasonBits.join(" · "))}</strong></span>` : ""}
          </div>
          ${bookActionsMarkup(book)}
        </div>
      </article>`;
  }

  function bookActionsMarkup(book, {journal = true, viewEdit = true} = {}) {
    const serial = isSerial(book);
    const unit = serial ? progressUnitFor(book) : "";
    const position = serial ? Number(unit === "volumes" ? book.currentVolume : book.currentChapter) || 0 : 0;
    const available = serial ? Number(unit === "volumes" ? book.totalVolumes : book.totalChapters) || 0 : 0;
    const caughtUp = Boolean(serial && available && position >= available);
    const readingLink = safeExternalUrl(book.externalUrl);
    const isAudio = book.source === "audio";
    return `          <div class="library-book-actions-v16">
            ${book.status==="finished"&&!book.activeReread?`<button class="secondary-button" type="button" data-book-reread="${escAttr(book.id)}">↻ Start reread</button>`:""}
            ${book.activeReread?`<span class="muted">↻ Rereading</span><button class="text-button" type="button" data-book-finish-reread="${escAttr(book.id)}">Finish reread</button>`:""}
            ${["want", "owned"].includes(book.status) ? `<button class="primary-button" data-book-start="${escAttr(book.id)}" type="button">Start reading</button>` : ""}
            ${book.status === "reading" && serial && !caughtUp ? `
              <button class="primary-button" data-book-quick-log="${escAttr(book.id)}" data-book-log-type="${unit === "volumes" ? "volume" : "chapter"}" data-book-log-amount="1" type="button">+1 ${unit === "volumes" ? "volume" : "chapter"}</button>
              <button class="text-button" data-book-open-log="${escAttr(book.id)}" type="button">Log exact / time →</button>` : ""}
            ${book.status === "reading" && caughtUp ? `<span class="muted">✓ ${book.publicationStatus === "complete" ? "Final chapter/volume reached · mark Finished in Edit" : `Caught up with available ${unit}`}</span>` : ""}
            ${book.status === "reading" && !serial && !isAudio ? `
              <button class="primary-button" data-book-quick-log="${escAttr(book.id)}" data-book-log-type="pages" data-book-log-amount="10" type="button">+10 pages</button>
              <button class="secondary-button" data-book-quick-log="${escAttr(book.id)}" data-book-log-type="pages" data-book-log-amount="25" type="button">+25</button>
              <button class="text-button" data-book-open-log="${escAttr(book.id)}" type="button">Log exact / time →</button>` : ""}
            ${book.status === "reading" && !serial && isAudio ? `
              <button class="primary-button" data-book-quick-log="${escAttr(book.id)}" data-book-log-type="minutes" data-book-log-amount="15" type="button">+15 min</button>
              <button class="secondary-button" data-book-quick-log="${escAttr(book.id)}" data-book-log-type="minutes" data-book-log-amount="30" type="button">+30</button>
              <button class="text-button" data-book-open-log="${escAttr(book.id)}" type="button">Log exact →</button>` : ""}
            ${viewEdit && !["reading", "want"].includes(book.status) ? `<button class="secondary-button" data-book-edit="${escAttr(book.id)}" type="button">View / edit</button>` : ""}
            ${journal ? `<button class="secondary-button" type="button" data-open-book-journal="${escAttr(book.id)}">✦ Book Journal</button><button class="secondary-button" type="button" data-open-book-journal="${escAttr(book.id)}" data-journal-tab="tags">＋ Tags</button>` : ""}
            ${readingLink ? `<a class="secondary-button" href="${escAttr(readingLink)}" target="_blank" rel="noopener noreferrer">↗ Continue reading</a>` : ""}
          </div>`;
  }

  function bookSpreadMarkup(book) {
    const status = STATUSES[book.status] || STATUSES.want;
    const cover = safeCoverUrl(book.coverUrl);
    const stats = journalStatsById([book]).get(String(book.id));
    const series = book.series ? `${book.series}${String(book.seriesNumber ?? "").trim() ? " · #"+book.seriesNumber : ""}` : "";
    const seriesInfo = seriesProgressText(book);
    const ratingMarkup = stats.ratings.length ? `<dl class="library-spread-ratings">${stats.ratings.filter(r=>r.key!=="overall").map(r=>`<div><dt>${esc(r.label)}</dt><dd>${r.value}/5</dd></div>`).join("")}</dl>` : "";
    const gardenNotes=window.LifeRPGKnowledgeWorkshop?.notesForBook?.(book.id)||[];
    const gardenRelevant=book.role!=="fun" || gardenNotes.length>0;
    const meta = [
      ["Media type",KINDS[book.kind||"book"]?.label],
      ["Reading goal",({auto:"Auto",minutes:"Time",pages:"Pages",chapter:"Chapter / section"})[book.preferredGoal||"auto"]+(book.preferredGoal==="pages"&&book.preferredPageGoal?` · ${book.preferredPageGoal} pages`:"")],
      ["Preferred session",book.preferredSessionMinutes?`${book.preferredSessionMinutes} min`:"Auto"],
      ["Reading effort",book.readingEffort&&book.readingEffort!=="auto"?book.readingEffort:"Auto"],
      ["Status",status.icon+" "+status.label],["Format",SOURCES[book.source]?.label],["Ownership",ownershipLabel(book)],
      ["Series",series],["Length",book.totalPages ? (book.catalogPageCountApprox ? "≈ " : "")+formatNumber(book.totalPages)+" pages" : ""],
      ["Last read",book.lastReadAt ? humanAgo(book.lastReadAt) : ""],["Published",book.publishYear],["ISBN",book.isbn],["Purpose",ROLES[book.role]?.label]
    ].filter(x=>x[1]);
    return `<div class="library-open-book">
      <section class="library-book-page library-book-page-left" aria-label="Book information">
        <div class="library-spread-top"><div class="library-spread-cover book-color-${bookColorIndex(book)}"><span>${bookSpineMark(book)}</span><strong>${esc(book.title)}</strong>${cover ? `<img src="${escAttr(cover)}" alt="" loading="lazy">` : ""}</div>
          <div class="library-spread-title"><h2>${esc(book.title)}</h2><p>${esc(book.author || "Author not added")}</p>${book.fandom ? `<p>${esc(book.fandom)}</p>` : ""}</div></div>
        <label class="library-cover-upload"><span>${cover?"Replace cover":"Upload my cover"}</span><input type="file" accept="image/jpeg,image/png,image/webp" data-book-cover-upload="${escAttr(book.id)}"></label>${coverEligible(book)?`<button type="button" class="secondary-button" data-book-find-cover="${escAttr(book.id)}">Find this cover</button>`:""}${cover?`<button type="button" class="secondary-button" data-wrong-cover="${escAttr(book.id)}">Wrong cover</button>`:""}<p class="muted" id="libraryCoverUploadStatus" role="status"></p>
        <dl class="library-spread-meta">${meta.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
        ${book.description?`<h3>Book premise</h3><p class="library-full-premise">${esc(book.description)}</p>`:""}
        ${book.metadataResearchSources&&Object.keys(book.metadataResearchSources).length?`<details class="library-advanced-details-v16"><summary>Research sources</summary>${Object.entries(book.metadataResearchSources).map(([k,v])=>`<p class="library-full-premise"><b>${esc(RESEARCH_LABELS[k]||k)}</b> · ${esc(Array.isArray(v)?v.join(" · "):v)}</p>`).join("")}</details>`:""}
        ${book.kind==="fanfiction"&&book.sourceTags?.length?`<h3>Source tags</h3><p>${esc(book.sourceTags.join(" · "))}</p>`:""}
        ${seriesInfo ? `<p class="library-spread-series">${esc(seriesInfo)}</p>` : ""}
        ${progressMarkup(book,bookProgress(book))}
        ${bookActionsMarkup(book,{journal:false,viewEdit:false})}
        <button class="library-title-open library-spread-edit" type="button" data-book-edit="${escAttr(book.id)}">Edit book details</button> <button class="secondary-button" type="button" data-book-manage="${escAttr(book.id)}">Manage book</button>
      </section>
      <section class="library-book-page library-book-page-right" aria-label="Book Journal summary">
        ${gardenRelevant?`<h3>Knowledge Garden</h3><p class="muted">Optional notes from this book, separate from your personal Reading Journal.</p>${gardenNotes.map(note=>`<button class="secondary-button" type="button" data-book-garden-note="${escAttr(note.id)}">${esc(note.title||"Untitled note")}${note.page?" · "+esc(note.page):""}</button>`).join("")}<button class="primary-button" type="button" data-book-garden="${escAttr(book.id)}">✧ Open book notes</button>`:""}
        ${gardenRelevant?'<details class="library-advanced-details-v16"><summary>Personal Reading Journal / existing entries</summary>':""}
        <h3>My reading journal</h3>
        ${bookAwardBadges(book)}
        <p class="library-spread-overall">${stats.overall !== null ? `<strong>★ ${stats.overall}</strong> / 5` : "No overall rating yet"}</p>
        ${ratingMarkup}
        <dl class="library-spread-journal">
          <div><dt>Ratings</dt><dd>${stats.ratingCount}</dd></div><div><dt>Diary notes</dt><dd>${stats.notes}</dd></div>
          <div><dt>Written reflections</dt><dd>${stats.reflections}</dd></div><div><dt>Own characters</dt><dd>${stats.characters.toLocaleString("en")}</dd></div><div><dt>Saved quotes</dt><dd>${stats.quotes}</dd></div>
        </dl>
        ${book.notes ? `<div class="library-spread-personal"><h4>My library note</h4><p>${esc(book.notes)}</p></div>` : ""}
        <button class="primary-button library-spread-journal-link" type="button" data-open-book-journal="${escAttr(book.id)}">✦ Open Book Journal</button>
        <button class="secondary-button" type="button" data-open-book-journal="${escAttr(book.id)}" data-journal-tab="tags">＋ Quick tags</button>
        ${gardenRelevant?"</details>":""}
      </section>
    </div>`;
  }

  function progressMarkup(book, progress) {
    if (isSerial(book)) {
      const unit = progressUnitFor(book);
      const label = unit === "volumes" ? "Volumes" : "Chapters";
      const current = Number(unit === "volumes" ? book.currentVolume : book.currentChapter) || 0;
      const available = Number(unit === "volumes" ? book.totalVolumes : book.totalChapters) || 0;
      const ongoing = book.publicationStatus !== "complete";
      const text = available ? `${label}: ${current} / ${available} ${ongoing ? "available" : "total"}` : `${label} read: ${current} · total unknown`;
      const ratio = available ? Math.floor(clamp(current / available * 100, 0, 100)) : null;
      const note = ongoing ? (available && current >= available ? "Caught up for now · not marked Finished" : "Ongoing or completion unknown") : "Completed release";
      return `<div class="library-progress-block-v16 ${ratio === null ? "simple" : ""}">
        <div class="row-between"><span>${esc(text)}</span><strong>${ratio === null ? "" : `${ratio}%`}</strong></div>
        ${ratio === null ? "" : `<div class="progress large"><span style="width:${ratio}%"></span></div>`}
        <small>${esc(note)}</small>
      </div>`;
    }
    if (book.source === "audio") {
      const totalMinutes = bookLogs(book.id).reduce((sum, log) => sum + Number(log.minutes || 0), 0);
      return `<div class="library-progress-block-v16 simple"><div class="row-between"><span>Listening logged</span><strong>${formatDuration(totalMinutes)}</strong></div></div>`;
    }
    if (book.totalPages) {
      return `<div class="library-progress-block-v16">
        <div class="row-between"><span>Page ${formatNumber(book.currentPage)} / ${formatNumber(book.totalPages)}</span><strong>${progress}%</strong></div>
        <div class="progress large"><span style="width:${progress}%"></span></div>
      </div>`;
    }
    if (book.currentPage > 0) {
      return `<div class="library-progress-block-v16 simple"><div class="row-between"><span>Current page</span><strong>${formatNumber(book.currentPage)}</strong></div><small>Add total pages later and the percentage appears automatically.</small></div>`;
    }
    return `<div class="library-progress-block-v16 simple"><div class="row-between"><span>Progress</span><strong>Not set</strong></div><small>You can still log reading with one tap.</small></div>`;
  }

  function isSerial(book) { return (book?.kind || "book") !== "book"; }

  function progressUnitFor(book) {
    return book?.kind === "fanfiction" ? "chapters" : book?.progressUnit === "volumes" ? "volumes" : "chapters";
  }

  function safeExternalUrl(value) {
    try {
      const url = new URL(String(value || "").trim());
      return url.protocol === "https:" && url.username === "" && url.password === "" ? url.href.slice(0, 2000) : "";
    } catch { return ""; }
  }

  // Runs as a user-installed bookmark on the AO3 page. No network fetch, accounts,
  // story body, or third-party service is involved: only visible metadata is read.
  // Keep this function self-contained; its source is serialized into the bookmark URL.
  function captureAo3Bookmarklet(destination) {
    const host = window.location.hostname.toLowerCase();
    const workId = window.location.pathname.match(/^\/works\/(\d+)(?:\/|$)/)?.[1];
    if (!["archiveofourown.org", "www.archiveofourown.org", "secure.ao3.org"].includes(host) || !workId) {
      window.alert("Open an AO3 fanfiction first, then use Add to Life RPG.");
      return;
    }
    const clean = value => String(value || "").replace(/\s+/g, " ").trim();
    const pick = selectors => {
      for (const selector of selectors) {
        const value = clean(document.querySelector(selector)?.textContent);
        if (value) return value;
      }
      return "";
    };
    const textList = selectors => [...new Set(Array.from(document.querySelectorAll(selectors))
      .map(node => clean(node.textContent)).filter(Boolean))];
    const title = pick(["#workskin .preface h2.title", ".work .preface h2.title", "h2.title.heading", "h2.title"]).slice(0, 180);
    if (!title) {
      window.alert("AO3 work title is not visible. Open the main work page and try again.");
      return;
    }
    const author = textList("h3.byline a[rel='author'], .work .byline a[rel='author'], .byline a[rel='author']");
    const fandom = textList("dd.fandom.tags a.tag, dd.fandom a.tag, h5.fandom.heading a.tag, h5.fandom.tags a.tag, h5.fandom a");
    let chapterText = pick(["dl.work.meta.group dd.stats dd.chapters", "dd.stats dd.chapters", "dd.chapters"]);
    if (!chapterText) chapterText = clean(document.querySelector("dt.chapters")?.nextElementSibling?.textContent);
    const chapterMatch = chapterText.match(/([\d,]+)\s*\/\s*([\d,]+|\?)/);
    const chapters = chapterMatch ? Number(chapterMatch[1].replace(/,/g, "")) : 0;
    const expected = chapterMatch && chapterMatch[2] !== "?" ? Number(chapterMatch[2].replace(/,/g, "")) : null;
    const complete = expected !== null && chapters > 0 && expected === chapters;
    const payload = {
      version: 1,
      source: "ao3",
      externalUrl: `https://archiveofourown.org/works/${workId}`,
      title,
      author: author.join(", ").slice(0, 120),
      fandom: fandom.join(" · ").slice(0, 160),
      totalChapters: chapters,
      description: pick(["#workskin .summary .userstuff", ".preface .summary .userstuff"]).slice(0,600),
      sourceTags: textList("dd.freeform.tags a.tag, dd.relationship.tags a.tag, dd.character.tags a.tag").slice(0,12).map(t=>t.slice(0,80)),
      publicationStatus: chapterMatch ? (complete ? "complete" : "ongoing") : "unknown"
    };
    if (!payload.author || !payload.fandom || !payload.totalChapters) {
      window.alert("This AO3 chapter page has incomplete work metadata. Opening the main work page; please click Add to Life RPG there.");
      window.location.assign("https://archiveofourown.org/works/" + workId);
      return;
    }
    const target = `${destination}#lr-ao3-import=${encodeURIComponent(JSON.stringify(payload))}`;
    const tab = window.open(target, "_blank");
    if (tab) { try { tab.opener = null; } catch { /* cross-window protection */ } }
    else window.location.assign(target);
  }

  function makeAo3BookmarkletUrl() {
    // Use the current installation's root (also works for local smoke tests).
    const destination = `${window.location.origin}${window.location.pathname}`;
    return `javascript:void((${captureAo3Bookmarklet.toString()})(${JSON.stringify(destination)}))`;
  }

  function configureAo3Bookmarklet() {
    if (els.ao3Bookmarklet) els.ao3Bookmarklet.href = makeAo3BookmarkletUrl();
  }

  function ao3WorkId(url) {
    const normalized = safeExternalUrl(url);
    if (!normalized) return "";
    const parsed = new URL(normalized);
    if (!["archiveofourown.org", "www.archiveofourown.org", "secure.ao3.org"].includes(parsed.hostname.toLowerCase())) return "";
    return parsed.pathname.match(/^\/works\/(\d+)(?:\/|$)/)?.[1] || "";
  }

  function parseAo3ImportHash(hash) {
    const prefix = "#lr-ao3-import=";
    if (!String(hash || "").startsWith(prefix) || hash.length > 12000) return null;
    try {
      const entry = JSON.parse(decodeURIComponent(hash.slice(prefix.length)));
      if (entry?.version !== 1 || entry.source !== "ao3" || typeof entry.title !== "string") return null;
      const id = ao3WorkId(entry.externalUrl);
      const title = entry.title.trim().slice(0, 180);
      if (!id || !title) return null;
      return {
        id,
        title,
        author: String(entry.author || "").trim().slice(0, 120),
        fandom: String(entry.fandom || "").trim().slice(0, 160),
        totalChapters: safePositive(entry.totalChapters),
        description: metadataDescription(entry.description), sourceTags: metadataSourceTags(entry.sourceTags),
        publicationStatus: ["ongoing", "complete", "unknown"].includes(entry.publicationStatus) ? entry.publicationStatus : "unknown",
        externalUrl: `https://archiveofourown.org/works/${id}`
      };
    } catch { return null; }
  }

  function consumeAo3Import() {
    const hash = window.location?.hash || "";
    if (!hash?.startsWith("#lr-ao3-import=")) return;
    // Remove potentially personal fandom/title details from the address bar first;
    // the fragment is never sent to the host or to Firebase.
    try { window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search); }
    catch { /* Continue with an ephemeral, unpersisted form. */ }
    const entry = parseAo3ImportHash(hash);
    if (!entry) {
      showToast("AO3 import needs another try", "Open the work page and use the bookmarklet again.");
      return;
    }
    app.showView?.("library");
    const existing = model().items.find(book => ao3WorkId(book.externalUrl) === entry.id);
    if (existing) {
      openBookDialog(existing.id);
      if(!existing.description&&entry.description&&byId("bookDescription"))byId("bookDescription").value=entry.description;
      if(!existing.sourceTags?.length&&byId("bookSourceTags"))byId("bookSourceTags").value=entry.sourceTags.join("\n");
      showToast("Already in your Library", "Review any new source metadata before saving. Your existing reading progress is untouched.");
      return;
    }
    openBookDialog();
    if (els.kind) els.kind.value = "fanfiction";
    if (els.source) els.source.value = "online";
    if (els.title) els.title.value = entry.title;
    if (els.author) els.author.value = entry.author;
    if (els.fandom) els.fandom.value = entry.fandom;
    if(byId("bookDescription"))byId("bookDescription").value=entry.description;
    if(byId("bookSourceTags"))byId("bookSourceTags").value=entry.sourceTags.join("\n");
    if (els.externalUrl) els.externalUrl.value = entry.externalUrl;
    if (els.totalChapters) els.totalChapters.value = entry.totalChapters || "";
    if (els.publicationStatus) els.publicationStatus.value = entry.publicationStatus;
    if (els.preferredGoal) els.preferredGoal.value = "chapter";
    setRadio("bookStatus", "want");
    updateKindFields();
    renderQuickPreview();
  }

  function cancelBookLookup() {
    lookupController?.abort();
    lookupDetailController?.abort(); lookupDetailController = null;
    lookupController = null;
    setLookupBusy(false);
  }

  async function runBookLookup() {
    const query = String(els.lookupQuery?.value || "").trim();
    if (query.length < 2) {
      renderLookupStatus("Type a title, author, or ISBN first.", "note");
      return;
    }
    cancelBookLookup();
    const controller = new AbortController();
    lookupController = controller;
    lookupResults = [];
    lookupResultsCollapsed = false;
    renderLookupResults();
    setLookupBusy(true);
    const manga = ["manga", "manhwa", "webtoon"].includes(els.kind?.value);
    renderLookupStatus(manga ? "Searching manga catalog…" : "Searching Open Library and Google Books…", "loading");
    try {
      const result = manga ? { items: await lookupManga(query, controller.signal), failed: [] } : await searchBookCatalogs(query, controller.signal);
      if (lookupController !== controller) return;
      lookupResults = result.items;
      const note = result.failed.length ? " Some catalogs are temporarily unavailable; try again for more results." : "";
      renderLookupStatus(lookupResults.length
        ? `${lookupResults.length} matches found — choose the edition/work that looks right.${note}`
        : "No matches found. Try the title alone, author, original-language title or ISBN." + note, lookupResults.length ? "success" : "empty");
      renderLookupResults();
    } catch (error) {
      if (lookupController !== controller || controller.signal.aborted) return;
      renderLookupStatus(error?.message || "Catalog search unavailable. Manual entry still works.", "error");
    } finally {
      if (lookupController === controller) cancelBookLookup();
    }
  }

  async function lookupBooks(query, signal) {
    if (!String(query || "").trim()) return [];
    if (["manga", "manhwa", "webtoon"].includes(els.kind?.value)) return lookupManga(query, signal);
    return (await searchBookCatalogs(query, signal)).items;
  }

  // Bounded requests; distinguish transport, quota, authorization, server and
  // malformed responses without recording request URLs, headers or response bodies.
  function providerError(code,status,retryAfter=0){
    const error=new Error(code);error.code=code;error.httpStatus=status;error.retryAfter=retryAfter;return error;
  }
  function providerFailure(error){
    if(error?.code)return error.code;
    const status=error?.httpStatus;
    return status===429?"quota":status===401||status===403?"auth":status>=500?"server":status?"http":"network";
  }
  function providerSummary(details=[]){
    return [...new Set(details.filter(d=>d.code!=="success"&&d.code!=="no-hit").map(d=>d.provider+" "+d.stage+": "+(providerLabels[d.code]||d.code)+(d.status?" ("+d.status+")":"")))].join(" · ");
  }
  async function catalogJson(url, signal, timeout = 12000) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener("abort", abort, { once: true });
    let expired=false;
    const timer = setTimeout(()=>{expired=true;abort();}, timeout);
    try {
      let response;
      try{response=await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });}
      catch{throw providerError(signal?.aborted?"canceled":expired?"timeout":"network");}
      if(!response.ok){
        const header=response.headers?.get?.("Retry-After"),seconds=header==null?0:Number(header);
        const retryAfter=header==null?0:Number.isFinite(seconds)?Math.max(0,seconds*1000):Math.max(0,Date.parse(header)-Date.now())||0;
        throw providerError(providerFailure({httpStatus:response.status}),response.status,retryAfter);
      }
      try{return await response.json();}catch{throw providerError(signal?.aborted?"canceled":expired?"timeout":"parsing");}
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }
  function newProviderScan(){return {blocked:new Set(),last:{},errors:{},reasons:{},details:[]};}
  function waitForProvider(ms,signal){
    if(signal?.aborted)return Promise.reject(providerError("canceled"));
    if(!ms)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const abort=()=>{clearTimeout(timer);signal?.removeEventListener("abort",abort);reject(providerError("canceled"));};
      const timer=setTimeout(()=>{signal?.removeEventListener("abort",abort);resolve();},ms);
      signal?.addEventListener("abort",abort,{once:true});
    });
  }
  async function scanRequest(scan,provider,stage,url,signal,validate,allow404=false){
    scan.details||=[];const note=(code,status)=>scan.details.push({provider,stage,code,...(status?{status}:{})});
    if(signal?.aborted)throw providerError("canceled");
    const now=Date.now(),cached=scanResponseCache.get(url);
    if(cached&&now-cached.at<10*60*1000){note(cached.value===null?"no-hit":"success");return JSON.parse(JSON.stringify(cached.value));}
    if(scan.blocked.has(provider)||now<(providerCooldown.get(provider)||0)){
      scan.blocked.add(provider);note("paused");throw providerError("paused");
    }
    for(let attempt=0;attempt<2;attempt++){
      try{
        await waitForProvider(Math.max(0,1200-(Date.now()-(scan.last[provider]||0))),signal);
        scan.last[provider]=Date.now();
        let data,notFound=false;
        try{data=await catalogJson(url,signal,8000);}
        catch(error){if(allow404&&error.httpStatus===404){data=null;notFound=true;}else throw error;}
        if(!notFound&&!validate(data))throw providerError("parsing");
        scan.errors[provider]=0;note(data===null?"no-hit":"success");
        if(scanResponseCache.size>=96)scanResponseCache.delete(scanResponseCache.keys().next().value);
        scanResponseCache.set(url,{at:Date.now(),value:JSON.parse(JSON.stringify(data))});return data;
      }catch(error){
        const code=providerFailure(error);if(code==="canceled"||signal?.aborted)throw error;
        note(code,error.httpStatus);scan.reasons[provider]=(providerLabels[code]||code)+(error.httpStatus?" ("+error.httpStatus+")":"");
        if(attempt===0&&(["network","timeout","server"].includes(code)||code==="quota"&&error.retryAfter>0&&error.retryAfter<=2000)){
          await waitForProvider(Math.max(1200,error.retryAfter||0),signal);continue;
        }
        scan.errors[provider]=(scan.errors[provider]||0)+1;
        if(["quota","auth"].includes(code)||scan.errors[provider]>=3){
          scan.blocked.add(provider);providerCooldown.set(provider,Date.now()+Math.max(60000,error.retryAfter||0));
        }
        throw error;
      }
    }
  }

  const CATALOG_FIELDS = "key,title,subtitle,author_name,cover_i,first_publish_year,number_of_pages_median,isbn,publisher,language,edition_count,edition_key,series";

  function searchTokens(value) {
    return catalogNorm(value).split(" ").filter(word => word && !["the","a","an","of","and","der","die","das","ein","eine","von"].includes(word)).slice(0, 12);
  }

  function editDistance(a,b) {
    let prev = Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++) {
      let row=[i];
      for(let j=1;j<=b.length;j++) row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+Number(a[i-1]!==b[j-1]));
      prev=row;
    }
    return prev[b.length];
  }

  function nameSound(value) { return catalogNorm(value).replace(/[c]/g,"k").replace(/[aeiouyh]/g,"").replace(/(.)\1+/g,"$1"); }
  function closeToken(a,b) {
    return a===b || (a.length>=4 && b.length>=4 && Math.abs(a.length-b.length)<=1 && editDistance(a,b)<=1) ||
      (a.length>=5 && b.length>=5 && nameSound(a).length>=3 && nameSound(a)===nameSound(b));
  }
  function authorMatches(actual, requested) {
    const wanted=searchTokens(requested), present=searchTokens(actual);
    return !wanted.length || wanted.every(word=>present.some(token=>closeToken(word,token)));
  }
  function titleIdentity(value) {
    return catalogNorm(value).replace(/^(?:the|a|an|der|die|das) /,"");
  }
  function relevantMatch(item, query) {
    const tokens = searchTokens(query), actual=searchTokens([item.title,item.author,item.series].filter(Boolean).join(" "));
    return tokens.length && tokens.every(word=>actual.some(token=>closeToken(word,token)));
  }

  async function searchBookCatalogs(query, signal, detail = null) {
    query = String(query || "").trim();
    if (!query) return { items: [], failed: [] };
    const author = String(detail?.author || "").trim();
    const seriesSearch = Boolean(detail?.seriesSearch);
    const cacheKey = BOOK_SEARCH_CACHE_PREFIX + normalizeLookupCacheKey(JSON.stringify([query,detail?.title||"",author,seriesSearch,Boolean(detail?.authorOnly)]));
    const cached = readLookupCache(cacheKey);
    if (!detail?.coverScan&&!detail?.metadataScan&&!detail?.bypassCache && cached?.length) return { items: cached, failed: [] };
    const isbn = normalizeIsbn(query);
    const quote = value => String(value || "").replace(/["\\]/g, " ");
    const baseTitle = detail?.title || query;
    const tokens = searchTokens(baseTitle);
    const clean = tokens.join(" ") || baseTitle;
    const failed = new Set(), succeeded = new Set();
    const collected = [];
    async function request(provider, olQuery, googleQuery, authorTerm = "") {
      let url;
      if (provider === "Open Library") {
        const params = new URLSearchParams({fields:CATALOG_FIELDS,limit:String(BOOK_SEARCH_LIMIT)});
        if (isbn) params.set("isbn",isbn);
        else { if (olQuery) params.set("q",olQuery); if(authorTerm) params.set("author",authorTerm); }
        url="https://openlibrary.org/search.json?"+params;
      } else {
        const params=new URLSearchParams({q:isbn?"isbn:"+isbn:googleQuery,maxResults:String(BOOK_SEARCH_LIMIT),printType:"books",projection:"full"});
        url="https://www.googleapis.com/books/v1/volumes?"+params;
      }
      try {
        const scan=detail?.coverScan||detail?.metadataScan;
        // A cover ISBN endpoint returns an edition, not the work/author data
        // needed for enrichment. Metadata always searches the work index first.
        const editionSearch=provider==="Open Library"&&isbn&&detail?.coverScan;
        let data;
        if(editionSearch){
          data=await scanRequest(scan,provider,"ISBN cover","https://openlibrary.org/isbn/"+encodeURIComponent(isbn)+".json",signal,d=>!!d&&typeof d==="object"&&!Array.isArray(d),true);
        }else if(scan){
          data=await scanRequest(scan,provider,"search",url,signal,d=>provider==="Open Library"?Array.isArray(d?.docs):Array.isArray(d?.items)||d?.totalItems===0);
        }else data=await catalogJson(url,signal);
        data||={};
        succeeded.add(provider);
        const items=editionSearch?(editionCoverCandidate(data,isbn).length?editionCoverCandidate(data,isbn):[...(Array.isArray(data.isbn_10)?data.isbn_10:[]),...(Array.isArray(data.isbn_13)?data.isbn_13:[])].some(id=>isbnEqual(id,isbn))?[{title:data.title||"",author:"",isbn,coverUrl:"",provider:"openlibrary"}]:[]):provider==="Open Library"?(Array.isArray(data.docs)?data.docs:[]).map(doc=>mapLookupDoc(doc,isbn)):(Array.isArray(data.items)?data.items:[]).map(mapGoogleBook);
        collected.push(...items);
        return items;
      } catch(error) {
        failed.add(provider);
        return [];
      }
    }
    const primaryGoogle=isbn?"isbn:"+isbn:detail?.authorOnly?`inauthor:"${quote(author)}"`:detail?.title&&!seriesSearch?`intitle:"${quote(baseTitle)}"${author?` inauthor:"${quote(author)}"`:""}`:[clean,author].filter(Boolean).join(" ");
    await Promise.all([request("Open Library",detail?.authorOnly?"":clean,primaryGoogle, author),request("Google Books",clean,primaryGoogle)]);
    if(signal?.aborted) throw new Error("Search canceled.");
    // Series author searches need a second route: many volumes don't index a series name.
    // Fuzzy Solr tokens are escaped by normalization above. Retry successful providers only.
    const likely=collected.some(item=>relevantMatch(item,baseTitle)&&authorMatches(item.author,author)&&(!detail?.coverScan||safeCoverUrl(item.coverUrl)));
    if(!detail?.metadataScan&&!isbn && (seriesSearch && author || !likely)) {
      const tasks=[];
      const authorTokens=searchTokens(author);
      const last=authorTokens.at(-1);
      const fuzzy=tokens.map(t=>t.length>=4?t+"~1":t).join(" AND ");
      if(succeeded.has("Open Library")) {
        if((seriesSearch||detail?.authorOnly) && last) tasks.push(request("Open Library","", "",last));
        else if(fuzzy) tasks.push(request("Open Library",fuzzy,"",last||""));
      }
      if(succeeded.has("Google Books")) {
        const relaxed=(seriesSearch||detail?.authorOnly)&&last?`inauthor:${quote(last)}`:tokens.length>2?tokens.filter((_,i)=>i!==Math.floor(tokens.length/2)).join(" "):tokens.length===2?`${tokens[1]} ${tokens[0]}`:clean;
        if(relaxed&&relaxed!==primaryGoogle) tasks.push(request("Google Books","",relaxed));
      }
      await Promise.all(tasks);
    }
    if(signal?.aborted) throw new Error("Search canceled.");
    if(!succeeded.size){const scan=detail?.coverScan||detail?.metadataScan;throw new Error(scan?providerSummary(scan.details)||"Providers unavailable":"Book catalogs are unavailable right now. Use Paste a list for a researched import.");}
    const relevant=collected.filter(item=>detail?.metadataScan?true:isbn&&detail?.coverScan?isbnEqual(item.isbn,isbn)||!author||authorMatches(item.author,author):!author||authorMatches(item.author,author));
    const items = (detail?.coverScan||detail?.metadataScan?relevant:mergeCatalogResults(relevant,query)).slice(0, BOOK_SEARCH_LIMIT* (detail?.coverScan||detail?.metadataScan?4:1));
    if (!detail?.coverScan&&!detail?.metadataScan&&!failed.size && items.length) writeLookupCache(cacheKey, items);
    return { items, failed:[...failed] };
  }

  function mapGoogleBook(item) {
    const info = item?.volumeInfo || {};
    const identifiers = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : [];
    const isbn = normalizeIsbn(identifiers.find(id => id.type === "ISBN_13")?.identifier || identifiers.find(id => id.type === "ISBN_10")?.identifier);
    const meta = extractBookSeries(info.title, info.subtitle, info.seriesInfo?.seriesName || "");
    const seriesId = String(info.seriesInfo?.volumeSeries?.[0]?.seriesId || "").slice(0,200);
    const order = info.seriesInfo?.bookDisplayNumber || info.seriesInfo?.volumeSeries?.[0]?.orderNumber || "";
    // A series title/ordinal is only used when explicitly supplied, not guessed from a subtitle.
    return {
      provider: "googlebooks", key: String(item?.id || ""), title: meta.title,
      author: Array.isArray(info.authors) ? info.authors.filter(Boolean).join(", ") : "",
      totalPages: safePositive(info.pageCount || info.printedPageCount), pageCountApprox: false,
      series: meta.name, seriesNumber: meta.number || (seriesId ? String(order) : ""), seriesId,
      isbn, publishYear: safePositive(String(info.publishedDate || "").match(/^\d{4}/)?.[0]),
      publisher: String(info.publisher || ""), language: String(info.language || ""),
      description: metadataDescription(info.description), editionCount: 0, coverUrl: safeCoverUrl(info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail)
    };
  }

  function catalogNorm(value) {
    return String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }

  function sameCatalogWork(a, b) {
    const ai = normalizeIsbn(a.isbn), bi = normalizeIsbn(b.isbn);
    if (ai && bi && ai === bi) return true;
    const ap = a.provider || a.catalogProvider, bp = b.provider || b.catalogProvider;
    const ak = a.key || a.catalogKey, bk = b.key || b.catalogKey;
    if (ap && ap === bp && ak && ak === bk) return true;
    const authorA = catalogNorm(a.author), authorB = catalogNorm(b.author);
    return Boolean(authorA && authorB && authorA === authorB && titleIdentity(a.title) === titleIdentity(b.title));
  }

  function mergeCatalogResults(items, query) {
    // Keep distinct editions when known page counts differ. Collapse exact matches,
    // preferring exact edition pages over Open Library's work-level median.
    const merged = [];
    for (const candidate of items.filter(item => item.title)) {
      const i = merged.findIndex(old => sameCatalogWork(old, candidate) &&
        (old.isbn && old.isbn === candidate.isbn || !old.totalPages || !candidate.totalPages ||
         old.totalPages === candidate.totalPages || old.pageCountApprox || candidate.pageCountApprox));
      if (i < 0) { merged.push(candidate); continue; }
      const old = merged[i];
      const preferred = candidate.totalPages && (!old.totalPages || old.pageCountApprox && !candidate.pageCountApprox) ? candidate : old;
      const other = preferred === old ? candidate : old;
      merged[i] = { ...preferred, author: preferred.author || other.author, coverUrl: preferred.coverUrl || other.coverUrl,
        series: preferred.series || other.series, seriesId:preferred.seriesId||other.seriesId, editionKeys:preferred.editionKeys||other.editionKeys, seriesNumber: preferred.seriesNumber || (preferred.series && other.series && catalogNorm(preferred.series) !== catalogNorm(other.series) ? "" : other.seriesNumber) };
    }
    const normalized = titleIdentity(query), tokens = searchTokens(query);
    const score = item => {
      const title = titleIdentity(item.title), author = catalogNorm(item.author), series = catalogNorm(item.series);
      const full = title + " " + author + " " + series;
      return (normalizeIsbn(query) && item.isbn === normalizeIsbn(query) ? 100 : 0) +
        (title === normalized ? 50 : title.includes(normalized) ? 25 : 0) +
        (author === normalized ? 25 : 0) + tokens.reduce((n,token)=>n+(full.split(" ").includes(token)?9:full.split(" ").some(t=>closeToken(t,token))?5:0),0) + (item.totalPages ? 2 : 0);
    };
    return merged.sort((a, b) => score(b) - score(a));
  }

  async function lookupManga(query, signal) {
    const kind = els.kind?.value || "manga";
    const key = "jikan:" + kind + ":" + normalizeLookupCacheKey(query);
    const cached = readLookupCache(key);
    if (cached) return cached;
    const params = new URLSearchParams({ q: query, limit: String(LOOKUP_LIMIT), order_by: "score", sort: "desc" });
    const response = await fetch("https://api.jikan.moe/v4/manga?" + params, {
      headers: { Accept: "application/json" }, signal
    });
    if (response.status === 429) throw new Error("Manga catalog is busy. Please try again shortly.");
    if (!response.ok) throw new Error("Manga search unavailable (" + response.status + "). You can still enter it manually.");
    const data = await response.json();
    const results = (Array.isArray(data?.data) ? data.data : []).map(mapMangaResult)
      .filter(item => item.title && (!["manhwa", "webtoon"].includes(kind) || item.kind === kind || (kind === "webtoon" && item.kind === "manhwa")))
      .slice(0, LOOKUP_LIMIT);
    writeLookupCache(key, results);
    return results;
  }

  function mapMangaResult(item) {
    const type = String(item?.type || "").toLowerCase();
    const kind = type === "manhwa" ? "manhwa" : type === "webtoon" ? "webtoon" : "manga";
    const title = String(item?.title_english || item?.title || item?.title_japanese || "").trim().slice(0, 180);
    const status = String(item?.status || "").toLowerCase();
    return {
      provider: "jikan", key: String(item?.mal_id || ""), title, kind,
      author: (Array.isArray(item?.authors) ? item.authors : []).map(author => String(author?.name || "").trim()).filter(Boolean).join(", ").slice(0, 120),
      totalChapters: safePositive(item?.chapters), totalVolumes: safePositive(item?.volumes),
      publicationStatus: status.includes("finished") ? "complete" : status.includes("publishing") ? "ongoing" : "unknown",
      coverUrl: String(item?.images?.jpg?.image_url || item?.images?.webp?.image_url || ""),
      externalUrl: String(item?.url || ""), totalPages: 0, isbn: "", series: "",
      publishYear: safePositive(item?.published?.prop?.from?.year), publisher: "", language: "",
      editionCount: 0
    };
  }

  function mapLookupDoc(doc, searchedIsbn = "") {
    const isbnList = Array.isArray(doc?.isbn) ? doc.isbn.map(normalizeIsbn).filter(Boolean) : [];
    const isbn = searchedIsbn && isbnList.some(value=>isbnEqual(value,searchedIsbn)) ? searchedIsbn : "";
    const coverId = Number(doc?.cover_i || 0) || null;
    const coverUrl = coverId
      ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg`
      : isbn ? `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-M.jpg` : "";
    const rawSeries = Array.isArray(doc?.series) ? String(doc.series[0] || "") : String(doc?.series || "");
    const parsedSeries = extractBookSeries(doc?.title, doc?.subtitle, rawSeries);
    const publisher = Array.isArray(doc?.publisher) ? String(doc.publisher[0] || "") : String(doc?.publisher || "");
    const languages = Array.isArray(doc?.language) ? doc.language.filter(Boolean) : [];
    return {
      provider: "openlibrary",
      key: String(doc?.key || ""),
      title: parsedSeries.title,
      author: Array.isArray(doc?.author_name) ? doc.author_name.filter(Boolean).join(", ") : "",
      totalPages: safePositive(doc?.number_of_pages_median),
      pageCountApprox: Boolean(safePositive(doc?.number_of_pages_median)),
      series: parsedSeries.name,
      seriesNumber: parsedSeries.number,
      isbn,
      publishYear: safePositive(doc?.first_publish_year),
      publisher: publisher.trim(),
      language: languages.slice(0, 3).join(", "),
      editionCount: Math.max(0, Number(doc?.edition_count || 0)),
      coverUrl,
      coverId,
      editionKeys: Array.isArray(doc?.edition_key) ? doc.edition_key.slice(0, 8) : []
    };
  }

  function renderLookupResults() {
    if (!els.lookupResults) return;
    els.lookupResults.classList.toggle("hidden", lookupResultsCollapsed || !lookupResults.length);
    els.lookupResults.innerHTML = lookupResults.map((book, index) => {
      const meta = [book.kind ? book.kind.toUpperCase() : book.publishYear, book.totalChapters ? `${book.totalChapters} chapters` : "", book.totalVolumes ? `${book.totalVolumes} volumes` : "", book.totalPages ? `${book.pageCountApprox ? "~" : ""}${formatNumber(book.totalPages)} pages` : "Pages not listed", book.editionCount ? `${book.editionCount} editions` : "", book.series ? `${book.series}${book.seriesNumber ? " #" + book.seriesNumber : ""}` : "", catalogLabel(book.provider)]
        .filter(Boolean).join(" · ");
      const cover = safeCoverUrl(book.coverUrl);
      return `<article class="library-lookup-result-v161">
        <div class="library-lookup-cover-v161">${cover ? `<img src="${escAttr(cover)}" alt="" loading="lazy" />` : `<span>📖</span>`}</div>
        <div class="library-lookup-copy-v161">
          <strong>${esc(book.title)}</strong>
          <span>${book.author ? esc(book.author) : "Author not listed"}</span>
          <small>${meta ? esc(meta) : "Catalog match"}${book.publisher ? ` · ${esc(book.publisher)}` : ""}</small>
        </div>
        <button class="secondary-button" type="button" data-book-lookup-use="${index}">Use this book</button>
      </article>`;
    }).join("");
  }

  function applyLookupResult(index) {
    const book = lookupResults[index];
    if (!book) return;
    lookupDetailController?.abort();lookupDetailController=null;
    selectedLookup = { ...book };
    lookupCleared = false;
    if (book.provider === "jikan" && book.key) {
      const matching = model().items.find(item => item.catalogProvider === "jikan" && item.catalogKey === book.key);
      if (matching && matching.id !== els.editId?.value) {
        openBookDialog(matching.id);
        // The dialog reset clears the selected catalog object: restore it without touching progress.
        selectedLookup = { ...book };
      }
      // Keep the user's chosen category, e.g. webtoon for a Korean series.
      if (els.source && !els.editId?.value) els.source.value = "online";
      if (els.totalChapters && book.totalChapters && !els.totalChapters.value) els.totalChapters.value = String(book.totalChapters);
      if (els.totalVolumes && book.totalVolumes && !els.totalVolumes.value) els.totalVolumes.value = String(book.totalVolumes);
      if (els.publicationStatus && book.publicationStatus !== "unknown" && els.publicationStatus.value === "unknown") els.publicationStatus.value = book.publicationStatus;
      if (els.externalUrl && book.externalUrl && !els.externalUrl.value) els.externalUrl.value = book.externalUrl;
    }
    if (els.title) els.title.value = book.title || els.title.value;
    if (els.author) els.author.value = book.author || els.author.value;
    if (els.totalPages && book.totalPages) { els.totalPages.value = String(book.totalPages); if (els.advanced) els.advanced.open = true; }
    if (book.series) {
      const existingSeries = findSeriesByName(book.series);
      const canonicalName = existingSeries?.name || book.series;
      if (els.series) els.series.value = canonicalName;
      if (els.seriesNumber && !els.seriesNumber.value) els.seriesNumber.value = book.seriesNumber || "";
      if (els.seriesTotal && !els.seriesTotal.value && existingSeries?.total) els.seriesTotal.value = String(existingSeries.total);
      if (els.advanced) els.advanced.open = true;
    }
    lookupResultsCollapsed = true;
    renderLookupResults();
    renderLookupSelection();
    renderSeriesSuggestions();
    updateKindFields();
    renderQuickPreview();
    renderLookupStatus("Match applied. Details stay editable.", "success");
    if (book.provider !== "jikan" && (!book.totalPages || !book.series)) enrichLookupSelection();
  }

  const ORDINAL_WORDS = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen","twenty"];
  function parseSeriesMetadata(value) {
    const raw = String(value || "").trim().replace(/\s+/g," ");
    if(!raw) return {name:"",number:""};
    const patterns=[
      /^(.*?)[\s,;:\-–—]+(?:book|vol(?:ume)?|band|#)\s*(\d+(?:\.\d+)?|[a-z]+)\s*$/i,
      /^(.*?)\s*[#№]\s*(\d+(?:\.\d+)?)\s*$/i,
      /^(.*?)\s*(?:,\s*|\()(\d+(?:\.\d+)?)\)?\s*$/i
    ];
    for(const pattern of patterns) {
      const m=raw.match(pattern);
      if(!m||!m[1].trim()) continue;
      const word=m[2].toLowerCase(), ordinal=ORDINAL_WORDS.indexOf(word);
      if(!/^\d+(?:\.\d+)?$/.test(word)&&ordinal<1) continue;
      return {name:m[1].trim(),number:ordinal>0?String(ordinal):word};
    }
    return {name:raw,number:""};
  }

  function extractBookSeries(title, subtitle, explicit) {
    const raw=String(title||"").trim();
    const direct=parseSeriesMetadata(explicit);
    const sub=parseSeriesMetadata(subtitle);
    const tail=raw.match(/^(.*?)\s*(?:\(([^()]+)\)|\[([^\[\]]+)\]|:\s*(.+))$/);
    const embedded=tail?parseSeriesMetadata(tail[2]||tail[3]||tail[4]):{name:"",number:""};
    const numbered=embedded.number?embedded:sub.number?sub:{name:"",number:""};
    return {title:embedded.number?tail[1].trim():raw,name:direct.name||numbered.name,number:direct.number||(direct.name&&catalogNorm(direct.name)!==catalogNorm(numbered.name)?"":numbered.number)};
  }

  async function enrichCatalogMetadata(book, signal) {
    let result={...book};
    // Search results sometimes omit edition metadata. Fetch the selected publication
    // itself; never assign an ISBN or exact page count from a different edition.
    if((book.provider==="openlibrary" || book.editionKeys?.length) && (!book.totalPages||!book.series||book.pageCountApprox&&book.isbn)) {
      const keys=(book.editionKeys||[]).filter(key=>/^OL\d+M$/.test(key)).slice(0,2);
      const urls=book.isbn?["https://openlibrary.org/isbn/"+book.isbn+".json"]:keys.map(key=>"https://openlibrary.org/books/"+key+".json");
      for(const url of urls) {
        try {
          const edition=await catalogJson(url,signal,7000);
          if(signal?.aborted) return result;
          if(!book.isbn && titleIdentity(edition.title)!==titleIdentity(book.title)) {
            const normalized=extractBookSeries(edition.title,edition.subtitle,"");
            if(titleIdentity(normalized.title)!==titleIdentity(book.title)) continue;
          }
          const series=extractBookSeries(edition.title,edition.subtitle,Array.isArray(edition.series)?edition.series[0]:edition.series);
          if((!result.totalPages||result.pageCountApprox&&book.isbn)&&safePositive(edition.number_of_pages)) {result.totalPages=safePositive(edition.number_of_pages);result.pageCountApprox=!book.isbn;}
          if(!result.series&&series.name) { result.series=series.name;result.seriesNumber=series.number; }
          if(result.totalPages&&result.series) break;
        } catch { /* Missing edition remains unknown. */ }
      }
    }
    if(book.provider==="googlebooks" && (!result.totalPages||!result.series) && book.key) {
      try {
        const volume=mapGoogleBook(await catalogJson("https://www.googleapis.com/books/v1/volumes/"+encodeURIComponent(book.key),signal,7000));
        if(!result.totalPages&&volume.totalPages) result.totalPages=volume.totalPages;
        if(!result.series&&volume.series) {result.series=volume.series;result.seriesNumber=volume.seriesNumber;}
        result.seriesId ||= volume.seriesId;
        result.seriesNumber ||= volume.seriesNumber;
      } catch {}
    }
    if(result.seriesId&&!result.series) {
      try {
        const data=await catalogJson("https://www.googleapis.com/books/v1/series/get?"+new URLSearchParams({series_id:result.seriesId}),signal,7000);
        const found=data.series?.find(item=>item.seriesId===result.seriesId);
        if(found?.title) result.series=String(found.title);
      } catch {}
    }
    return result;
  }

  async function enrichLookupSelection() {
    lookupDetailController?.abort();
    const controller=new AbortController();lookupDetailController=controller;
    const original=selectedLookup;
    if(!original) return;
    renderLookupStatus("Checking edition details for pages and series…","loading");
    try {
      const result=await enrichCatalogMetadata(original,controller.signal);
      if(lookupDetailController!==controller||selectedLookup!==original||!els.dialog?.open||controller.signal.aborted) return;
      selectedLookup=result;
      if(els.totalPages&&!els.totalPages.value&&result.totalPages) els.totalPages.value=String(result.totalPages);
      if(els.series&&!els.series.value&&result.series) {
        els.series.value=findSeriesByName(result.series)?.name||result.series;
        if(els.seriesNumber&&!els.seriesNumber.value) els.seriesNumber.value=result.seriesNumber||"";
      }
      if(els.advanced&&(result.totalPages||result.series)) els.advanced.open=true;
      renderLookupSelection();renderSeriesSuggestions();renderQuickPreview();
      renderLookupStatus(result.totalPages&&result.series?"Edition details applied.":"Available details applied. Missing pages or series can be added later.","success");
    } finally { if(lookupDetailController===controller) lookupDetailController=null; }
  }

  function seriesKey(value) {
    return String(value || "").trim().toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9À-ž]+/gi, " ").replace(/\s+/g, " ").trim();
  }

  function allSeriesInfo() {
    const map = new Map();
    model().items.forEach(book => {
      const name = String(book.series || "").trim();
      if (!name) return;
      const key = seriesKey(name);
      if (!key) return;
      const current = map.get(key) || { name, key, count: 0, numbers: [], total: 0, authors: new Set(), updatedAt: 0 };
      current.count += 1;
      const n = Number.parseFloat(String(book.seriesNumber || "").replace(",", "."));
      if (Number.isFinite(n) && n > 0) current.numbers.push(n);
      current.total = Math.max(current.total, Number(book.seriesTotal || 0));
      if (book.author) current.authors.add(String(book.author).trim().toLowerCase());
      current.updatedAt = Math.max(current.updatedAt, Number(book.updatedAt || book.createdAt || 0));
      map.set(key, current);
    });
    return [...map.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
  }

  function findSeriesByName(name) {
    const key = seriesKey(name);
    return allSeriesInfo().find(item => item.key === key) || null;
  }

  function suggestedNextSeriesNumber(name) {
    const info = findSeriesByName(name);
    if (!info?.numbers?.length) return info?.count ? String(info.count + 1) : "";
    const integers = info.numbers.filter(Number.isInteger);
    if (!integers.length) return "";
    return String(Math.max(...integers) + 1);
  }

  function matchingSeriesSuggestions() {
    const all = allSeriesInfo();
    const author = String(els.author?.value || selectedLookup?.author || "").trim().toLowerCase();
    const imported = String(selectedLookup?.series || "").trim();
    const importedKey = seriesKey(imported);
    const matches = [];
    if (imported) {
      const existing = all.find(item => item.key === importedKey);
      matches.push({ name: existing?.name || imported, reason: existing ? "Open Library match · already in your Library" : "Open Library series", priority: 0 });
    }
    if (author) {
      all.filter(item => item.authors.has(author)).forEach(item => {
        if (!matches.some(match => seriesKey(match.name) === item.key)) matches.push({ name: item.name, reason: `${item.count} book${item.count === 1 ? "" : "s"} by this author already linked`, priority: 1 });
      });
    }
    return matches.sort((a, b) => a.priority - b.priority).slice(0, 4);
  }

  function renderSeriesSuggestions() {
    const all = allSeriesInfo();
    if (els.seriesDatalist) els.seriesDatalist.innerHTML = all.map(item => `<option value="${escAttr(item.name)}"></option>`).join("");
    if (!els.seriesSuggestions) return;
    const suggestions = matchingSeriesSuggestions();
    const current = String(els.series?.value || "").trim();
    const exact = current ? findSeriesByName(current) : null;
    if (exact && current !== exact.name && els.series) els.series.value = exact.name;
    if (!suggestions.length) {
      els.seriesSuggestions.classList.add("hidden");
      els.seriesSuggestions.innerHTML = "";
      return;
    }
    els.seriesSuggestions.innerHTML = `<small>SERIES SUGGESTIONS</small><div>${suggestions.map(item => {
      const info = findSeriesByName(item.name);
      const next = suggestedNextSeriesNumber(item.name);
      const suffix = info ? ` · next likely #${esc(next || "?")}` : "";
      return `<button type="button" class="library-series-chip-v303a" data-book-series-use="${encodeURIComponent(item.name)}"><strong>${esc(item.name)}</strong><span>${esc(item.reason + suffix)}</span></button>`;
    }).join("")}</div>`;
    els.seriesSuggestions.classList.remove("hidden");
  }

  function applySeriesSuggestion(name) {
    const cleaned = String(name || "").trim();
    if (!cleaned) return;
    const info = findSeriesByName(cleaned);
    if (els.series) els.series.value = info?.name || cleaned;
    if (els.seriesNumber && !String(els.seriesNumber.value || "").trim()) els.seriesNumber.value = suggestedNextSeriesNumber(cleaned);
    if (els.seriesTotal && !String(els.seriesTotal.value || "").trim() && info?.total) els.seriesTotal.value = String(info.total);
    if (els.advanced) els.advanced.open = true;
    renderSeriesSuggestions();
    renderQuickPreview();
  }

  function clearLookupSelection() {
    lookupDetailController?.abort(); lookupDetailController=null;
    selectedLookup = null;
    lookupCleared = true;
    lookupResultsCollapsed = false;
    renderLookupResults();
    renderLookupSelection();
    renderQuickPreview();
    renderLookupStatus("Imported catalog link removed. Your typed fields stay as they are.", "note");
  }

  function renderLookupSelection() {
    if (!els.lookupSelection) return;
    if (!selectedLookup) {
      els.lookupSelection.classList.add("hidden");
      els.lookupSelection.innerHTML = "";
      return;
    }
    const meta = [selectedLookup.totalChapters ? `${selectedLookup.totalChapters} chapters` : "", selectedLookup.totalVolumes ? `${selectedLookup.totalVolumes} volumes` : "", selectedLookup.publishYear, selectedLookup.totalPages ? `${selectedLookup.pageCountApprox ? "~" : ""}${formatNumber(selectedLookup.totalPages)} pages` : "", selectedLookup.series ? selectedLookup.series + (selectedLookup.seriesNumber ? " #" + selectedLookup.seriesNumber : "") : "", selectedLookup.isbn ? `ISBN ${selectedLookup.isbn}` : ""]
      .filter(Boolean).join(" · ");
    const cover = safeCoverUrl(selectedLookup.coverUrl);
    els.lookupSelection.innerHTML = `${cover ? `<img src="${escAttr(cover)}" alt="" />` : `<span class="library-lookup-selected-mark-v161">✓</span>`}
      <div><small>CATALOG MATCH SELECTED</small><strong>${esc(selectedLookup.title || "Reading item")}</strong><span>${esc(meta || (catalogLabel(selectedLookup.provider)))}</span></div>
      <div class="library-lookup-selection-actions-v303a">${lookupResults.length > 1 ? `<button class="text-button" type="button" data-book-lookup-change>Change match</button>` : ""}${selectedLookup.provider !== "jikan" ? `<button class="text-button" type="button" data-book-lookup-series>Find series / author books</button>` : ""}<button class="text-button" type="button" data-book-lookup-clear>Remove match</button></div>`;
    els.lookupSelection.classList.remove("hidden");
  }

  function renderLookupStatus(message = "", kind = "") {
    if (!els.lookupStatus) return;
    els.lookupStatus.textContent = message;
    els.lookupStatus.dataset.kind = kind;
    els.lookupStatus.classList.toggle("hidden", !message);
  }

  function setLookupBusy(busy) {
    if (els.lookupSearch) {
      els.lookupSearch.disabled = busy;
      els.lookupSearch.textContent = busy ? "Searching…" : "Find book";
    }
    if (els.lookupSearch && !busy) els.lookupSearch.textContent = ["manga", "manhwa", "webtoon"].includes(els.kind?.value) ? "Find manga" : "Find book";
    if (els.lookupQuery) els.lookupQuery.setAttribute("aria-busy", busy ? "true" : "false");
  }

  function lookupFromBook(book) {
    if (!book || !book.catalogProvider) return null;
    return {
      provider: book.catalogProvider,
      key: book.catalogKey || "",
      title: book.title || "",
      author: book.author || "",
      totalPages: safePositive(book.totalPages),
      totalChapters: safePositive(book.totalChapters), totalVolumes: safePositive(book.totalVolumes),
      pageCountApprox: Boolean(book.catalogPageCountApprox),
      series: book.series || "",
      seriesNumber: book.seriesNumber || "",
      isbn: book.isbn || "",
      publishYear: safePositive(book.publishYear),
      publisher: book.publisher || "",
      language: book.language || "",
      editionCount: 0,
      coverUrl: safeCoverUrl(book.coverUrl)
    };
  }

  function catalogFieldsForSave(existing, totalPages) {
    if (lookupCleared) {
      return { coverUrl: "", isbn: "", publishYear: null, publisher: "", language: "", catalogProvider: "", catalogKey: "", catalogUpdatedAt: null, catalogPageCountApprox: false };
    }
    const source = selectedLookup || (existing?.catalogProvider ? lookupFromBook(existing) : null);
    if (!source) {
      return { coverUrl: existing?.coverUrl || "", isbn: existing?.isbn || "", publishYear: existing?.publishYear || null, publisher: existing?.publisher || "", language: existing?.language || "", catalogProvider: existing?.catalogProvider || "", catalogKey: existing?.catalogKey || "", catalogUpdatedAt: existing?.catalogUpdatedAt || null, catalogPageCountApprox: Boolean(existing?.catalogPageCountApprox) };
    }
    const importedPages = safePositive(source.totalPages);
    return {
      coverUrl: safeCoverUrl(source.coverUrl),
      isbn: String(source.isbn || ""),
      publishYear: safePositive(source.publishYear),
      publisher: String(source.publisher || ""),
      language: String(source.language || ""),
      catalogProvider: String(source.provider || "openlibrary"),
      catalogKey: String(source.key || ""),
      catalogUpdatedAt: Date.now(),
      catalogPageCountApprox: Boolean(source.pageCountApprox && importedPages && totalPages === importedPages)
    };
  }

  function normalizeIsbn(value) {
    const raw = String(value || "").trim().replace(/^ISBN(?:-1[03])?:?\s*/i, "");
    if (!/^[0-9Xx\s-]+$/.test(raw)) return "";
    const clean = raw.toUpperCase().replace(/[\s-]/g, "");
    return /^(?:\d{9}[\dX]|\d{13})$/.test(clean) ? clean : "";
  }

  function normalizeLookupCacheKey(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 220);
  }

  function readLookupCache(key) {
    try {
      const cache = JSON.parse(localStorage.getItem(LOOKUP_CACHE_KEY) || "{}");
      const entry = cache?.[key];
      if (!entry || Date.now() - Number(entry.at || 0) > LOOKUP_CACHE_TTL || !Array.isArray(entry.results)) return null;
      return entry.results;
    } catch { return null; }
  }

  function writeLookupCache(key, results) {
    try {
      const now = Date.now();
      const cache = JSON.parse(localStorage.getItem(LOOKUP_CACHE_KEY) || "{}");
      Object.keys(cache).forEach(cacheKey => {
        if (now - Number(cache[cacheKey]?.at || 0) > LOOKUP_CACHE_TTL) delete cache[cacheKey];
      });
      cache[key] = { at: now, results };
      const keys = Object.keys(cache).sort((a, b) => Number(cache[b]?.at || 0) - Number(cache[a]?.at || 0)).slice(0, 30);
      const trimmed = {};
      keys.forEach(cacheKey => { trimmed[cacheKey] = cache[cacheKey]; });
      localStorage.setItem(LOOKUP_CACHE_KEY, JSON.stringify(trimmed));
    } catch { /* cache is optional */ }
  }

  function safeCoverUrl(value) {
    const url = String(value || "").trim().replace(/^http:\/\/(books\.google(?:usercontent)?\.com)\//i, "https://$1/");
    if(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(url)&&url.length<=36000)return url;
    return /^https:\/\/(?:covers\.openlibrary\.org|cdn\.myanimelist\.net|books\.google\.com|books\.googleusercontent\.com)\//i.test(url) ? url : "";
  }

  // Search outcomes belong to the book identity, and survive reloads.

  function isbnIdentity(value){
    const isbn=normalizeIsbn(value);
    if(isbn.length!==10)return isbn;
    const base="978"+isbn.slice(0,9),sum=[...base].reduce((n,c,i)=>n+Number(c)*(i%2?3:1),0);
    return base+((10-sum%10)%10);
  }
  function isbnEqual(a,b){return !!isbnIdentity(a)&&isbnIdentity(a)===isbnIdentity(b);}
  function editionCoverCandidate(data,isbn){
    const ids=[...(Array.isArray(data?.isbn_10)?data.isbn_10:[]),...(Array.isArray(data?.isbn_13)?data.isbn_13:[])];
    const cover=Array.isArray(data?.covers)?data.covers.find(x=>Number.isSafeInteger(x)&&x>0):null;
    if(!cover||!ids.some(x=>isbnEqual(x,isbn)))return [];
    return [{title:String(data.title||""),author:"",isbn,coverUrl:"https://covers.openlibrary.org/b/id/"+cover+"-M.jpg",provider:"openlibrary"}];
  }
  function coverVolume(book){
    const title=String(book.title||""),explicit=String(book.seriesNumber||"").trim();
    const tail=title.match(/(?:\b(?:vol(?:ume)?\.?|band|bd\.?|book|#)\s*|[,(:\s]+)(\d{1,3})\)?$/i);
    const number=explicit||(tail?tail[1]:"");
    const stem=tail?title.slice(0,tail.index).trim().replace(/[,(:\s]+$/,""):title;
    return {number: number&&Number.isFinite(Number(number))?String(Number(number)):number,stem:titleIdentity(book.series||stem)};
  }
  function exactCoverMatch(book, candidates) {
    const isbn=normalizeIsbn(book.isbn), title=catalogNorm(book.title), author=catalogNorm(book.author);
    return candidates.find(candidate=>safeCoverUrl(candidate.coverUrl) &&
      (isbn ? isbnEqual(candidate.isbn,isbn) :
        title && author && catalogNorm(candidate.title)===title && catalogNorm(candidate.author)===author && (!book.seriesNumber||!candidate.seriesNumber||String(book.seriesNumber)===String(candidate.seriesNumber)))) || null;
  }
  function coverKey(book){return JSON.stringify([book.id,book.title,book.author,book.isbn]);}
  function coverCatalogKind(book){return ["book","manga","manhwa","webtoon"].includes(book.kind||"book");}
  function coverEligible(book){return coverCatalogKind(book)&&!safeCoverUrl(book.coverUrl)&&(normalizeIsbn(book.isbn)||catalogNorm(book.title)&&catalogNorm(book.author));}
  function coverOutcome(book){return book.coverLookup?.key===coverKey(book)?book.coverLookup.status:"";}
  function coverReviewMatch(book,candidates){
    const author=catalogNorm(book.author),title=titleIdentity(book.title),volume=coverVolume(book);
    if(!author||!title)return null;
    // Allow a leading article or an advertised subtitle to differ, but never a fuzzy author.
    const short=value=>titleIdentity(String(value||"").split(/\s*[:–—]\s*/)[0]);
    return candidates.find(c=>{
      if(!safeCoverUrl(c.coverUrl)||catalogNorm(c.author)!==author)return false;
      const cv=coverVolume(c);
      if(volume.number||cv.number)return !!volume.number&&volume.number===cv.number&&volume.stem===cv.stem;
      return titleIdentity(c.title)===title || short(c.title)===title || titleIdentity(c.title)===short(book.title);
    })||null;
  }
  function syncRecoveryRoot(){
    const root=app.getState();
    if(root!==recoveryRoot){
      recoveryController?.abort();recoveryRoot=root;
      recoveryRows=(root.bookLibrary?.items||[]).filter(b=>coverEligible(b)&&coverOutcome(b)==="pending"&&safeCoverUrl(b.coverLookup?.candidate?.url)).map(b=>({id:b.id,key:coverKey(b),title:b.title,author:b.author,url:safeCoverUrl(b.coverLookup.candidate.url),review:!!b.coverLookup.candidate.review,warning:b.coverLookup.warning||""}));
    }
    return root;
  }
  function coverCounts(items,rows=[]){
    const books=items.filter(coverCatalogKind), missing=books.filter(b=>!safeCoverUrl(b.coverUrl));
    const pending=new Set(rows.map(r=>r.key));
    const eligible=missing.filter(coverEligible);
    return {total:books.length,covered:books.length-missing.length,unknown:missing.length-eligible.length,
      untried:eligible.filter(b=>!coverOutcome(b)&&!pending.has(coverKey(b))).length,
      noMatch:eligible.filter(b=>coverOutcome(b)==="no-match").length,
      unavailable:eligible.filter(b=>coverOutcome(b)==="unavailable").length,partial:eligible.filter(b=>coverOutcome(b)==="partial").length,
      missingField:eligible.filter(b=>coverOutcome(b)==="missing-field").length,matching:eligible.filter(b=>coverOutcome(b)==="matching").length,
      declined:eligible.filter(b=>coverOutcome(b)==="declined").length,pending:eligible.filter(b=>pending.has(coverKey(b))).length};
  }
  function renderRecoveryCounts(){
    const target=byId("libraryCoverCounts");if(!target)return;
    if(recoveryRoot!==app.getState()){syncRecoveryRoot();renderRecovery();return;}
    const c=coverCounts(model().items,recoveryRows);
    const details=model().items.filter(b=>coverEligible(b)&&coverOutcome(b)).flatMap(b=>b.coverLookup?.diagnostics||[]);
    target.innerHTML=`<div class="library-cover-counts"><strong>${c.covered} / ${c.total} with covers</strong><progress max="${Math.max(c.total,1)}" value="${c.covered}"></progress><span>${c.untried} not searched · ${c.noMatch} no hit · ${c.matching} uncertain match · ${c.missingField} match without cover · ${c.unavailable} provider unavailable · ${c.partial} partial search · ${c.declined} skipped by you · ${c.unknown} missing title/author or ISBN${c.pending?" · "+c.pending+" ready to review":""}</span>${c.untried===0&&!c.pending&&!recoveryController?'<b>Scan complete. Unmatched books can be retried separately.</b>':""}</div>${details.length?'<small>Provider diagnostics: '+esc(providerSummary(details)||"No provider failures recorded")+'</small>':""}`;
    for(const id of ["libraryCoverFind","libraryCoverAll"])byId(id).disabled=!!recoveryController||c.untried===0||!!recoveryRows.length;
    byId("libraryCoverRetry").disabled=!!recoveryController||!!recoveryRows.length||!(c.noMatch+c.matching+c.missingField+c.unavailable+c.partial);
  }
  function renderRecovery(){
    const target=byId("libraryCoverResults");if(!target)return;
    target.innerHTML=recoveryRows.map((r,i)=>`<label class="library-cover-option"><input type="checkbox" data-cover-row="${i}" ${r.review?"":"checked"}><img src="${escAttr(r.url)}" alt="" loading="lazy" decoding="async"><span><strong>${esc(r.title)}</strong><small>${esc(r.author)}</small>${r.review?'<small>Possible edition / subtitle match — check first</small>':""}${r.warning?'<small>'+esc(r.warning)+'</small>':""}</span></label>`).join("");
    byId("libraryCoverApply").hidden=!recoveryRows.length;
    renderRecoveryCounts();
  }
  function recoveryStatus(message){byId("libraryCoverStatus").textContent=message;}
  
  let quickCoverChain=Promise.resolve();
  const quickCoverScan=newProviderScan();
  async function lookupCover(book,signal,scan){
    scan.details=[];
    const detail={title:book.title,author:book.author,bypassCache:true,coverScan:scan};
    let failed=false,anySuccess=false,items=[];
    for(const query of [...new Set([normalizeIsbn(book.isbn),book.title].filter(Boolean))]){
      try{const result=await searchBookCatalogs(query,signal,detail);anySuccess=true;failed=failed||!!result.failed?.length;items.push(...result.items);}catch{failed=true;}
      const eligible=items.filter(c=>!book.rejectedCoverUrl||safeCoverUrl(c.coverUrl)!==book.rejectedCoverUrl);
      const exact=exactCoverMatch(book,eligible);if(exact)return {candidate:exact,review:false,failed,anySuccess,diagnostics:scan.details.slice()};
    }
    const candidate=coverReviewMatch(book,items.filter(c=>!book.rejectedCoverUrl||safeCoverUrl(c.coverUrl)!==book.rejectedCoverUrl));
    const matching=items.some(c=>isbnEqual(c.isbn,book.isbn)||catalogNorm(c.title)===catalogNorm(book.title)&&catalogNorm(c.author)===catalogNorm(book.author));
    return {candidate,review:!!candidate,failed,anySuccess,outcome:matching?"missing-field":items.length?"matching":"no-match",diagnostics:scan.details.slice()};
  }
  function queueQuickCover(id){
    id=String(id);if(quickCoverPending.has(id)||recoveryController||metadataController)return;
    const book=findBook(id);if(!book||!coverEligible(book))return;
    const root=app.getState(),snapshot={...book};quickCoverPending.add(id);renderBoard();
    quickCoverChain=quickCoverChain.catch(()=>{}).then(async()=>{
      try{
        if(root!==app.getState())return;
        quickCoverScan.blocked.clear();
        const found=await lookupCover(snapshot,new AbortController().signal,quickCoverScan);
        const live=findBook(id);
        if(root!==app.getState()||!live||!coverEligible(live)||coverKey(live)!==coverKey(snapshot))return;
        if(found.candidate && found.review){
          syncRecoveryRoot();
          if(!recoveryRows.some(row=>String(row.id)===id)) recoveryRows.push({id:live.id,key:coverKey(live),title:live.title,author:live.author,url:safeCoverUrl(found.candidate.coverUrl),review:true});
          live.coverLookup={key:coverKey(live),status:"pending",checkedAt:Date.now(),candidate:{url:safeCoverUrl(found.candidate.coverUrl),review:true},diagnostics:found.diagnostics||[],warning:providerSummary(found.diagnostics)};
          persist("book-cover-quick-review",{render:false});renderRecovery();
          recoveryStatus("Possible cover found. Check and select it below before saving.");
          quickCoverMessages.set(id,"Review in cover search");
          byId("libraryCoverResults")?.scrollIntoView({behavior:"smooth",block:"center"});
        }else if(found.candidate){
          live.coverUrl=safeCoverUrl(found.candidate.coverUrl);delete live.coverLookup;
          const saved=persist("book-cover-quick",{render:false});quickCoverMessages.delete(id);
          if(saved===false) alert("Cover applied in memory, but saving failed. Resolve the save issue before reloading.");
        }else {live.coverLookup={key:coverKey(live),status:found.failed?(found.anySuccess?"partial":"unavailable"):found.outcome,diagnostics:found.diagnostics||[],checkedAt:Date.now()};persist("book-cover-quick-diagnostic",{render:false});quickCoverMessages.set(id,found.failed?"Retry cover":found.outcome==="missing-field"?"Match without cover":"No match · retry");}
      }catch{quickCoverMessages.set(id,"Retry cover");}
      finally{quickCoverPending.delete(id);renderBoard();}
    });
  }
  async function findMissingCovers(all=false,retry=false,onlyId=""){
    const root=syncRecoveryRoot();if(recoveryController||recoveryRows.length||quickCoverPending.size||metadataController)return;
    const candidates=model().items.filter(b=>coverEligible(b)&&(onlyId?String(b.id)===onlyId:retry?["no-match","missing-field","matching","unavailable","partial"].includes(coverOutcome(b)):!coverOutcome(b))).sort((a,b)=>retry?(Number(a.coverLookup?.checkedAt)||0)-(Number(b.coverLookup?.checkedAt)||0):0);
    const batch=(all?candidates:candidates.slice(0,12)).map(b=>({...b}));
    if(!batch.length){recoveryStatus("No untried books remaining.");renderRecoveryCounts();return;}
    const controller=new AbortController();recoveryController=controller;
    byId("libraryCoverCancel").hidden=false;renderRecoveryCounts();
    let done=0,miss=0,unavailable=0,partial=0;const scan=newProviderScan();
    recoveryStatus("Searching 0/"+batch.length+" books…");
    try{
      for(let i=0;i<batch.length&&!controller.signal.aborted&&scan.blocked.size<2;i++){
        await Promise.all(batch.slice(i,i+1).map(async book=>{
          let candidate=null,review=false,failed=false,anySuccess=false,outcome="no-match",diagnostics=[];
          try{
            const found=await lookupCover(book,controller.signal,scan);
            ({candidate,review,failed,anySuccess,outcome,diagnostics}=found);
          }catch{failed=true;}
          if(controller.signal.aborted||root!==app.getState())return;
          const live=findBook(book.id);
          if(!live||!coverEligible(live)||coverKey(live)!==coverKey(book))return;
          if(candidate){
            const url=safeCoverUrl(candidate.coverUrl),warning=providerSummary(diagnostics);
            recoveryRows.push({id:book.id,key:coverKey(book),title:book.title,author:book.author,url,review,warning});
            live.coverLookup={key:coverKey(book),status:"pending",checkedAt:Date.now(),candidate:{url,review},diagnostics,warning};
          }
          else{const status=failed?(anySuccess?"partial":"unavailable"):outcome;live.coverLookup={key:coverKey(book),status,checkedAt:Date.now(),diagnostics,warning:providerSummary(diagnostics)};if(status==="unavailable")unavailable++;else if(status==="partial")partial++;else miss++;}
          done++;recoveryStatus("Searching "+done+"/"+batch.length+" books…");
        }));
        if(root===app.getState()){renderRecoveryCounts();if((i+1)%12===0)persist("book-library-cover-scan",{render:false});}
      }
      if(root!==app.getState()){syncRecoveryRoot();recoveryStatus("Library changed. Start another search.");}
      else{
        const saved=persist("book-library-cover-scan",{render:false});
        recoveryStatus(`${recoveryRows.length} matching covers found · ${miss} without a clear match · ${unavailable} provider unavailable · ${partial} partial search. ${Object.entries(scan.reasons).map(([name,reason])=>name+": "+reason).join(" · ")}. ${scan.blocked.size===2?"Both catalogs paused; remaining books were not searched. Retry later. ":""}${controller.signal.aborted?"Search stopped. ":""}${recoveryRows.length?"Review and save selected covers.":""}${saved===false?" Progress could not be saved locally.":""}`);
      }
    }finally{
      if(recoveryController===controller)recoveryController=null;
      byId("libraryCoverCancel").hidden=true;renderRecovery();
    }
  }
  function applyMissingCovers(){
    const root=app.getState();if(root!==recoveryRoot){syncRecoveryRoot();renderRecovery();recoveryStatus("Library changed. Search again.");return;}
    const chosen=new Set([...byId("libraryCoverResults").querySelectorAll("[data-cover-row]:checked")].map(e=>Number(e.dataset.coverRow)));
    let count=0;
    recoveryRows.forEach((row,i)=>{const book=findBook(row.id);if(book&&coverEligible(book)&&coverKey(book)===row.key){
      if(chosen.has(i)){book.coverUrl=row.url;delete book.coverLookup;count++;}
      else book.coverLookup={key:row.key,status:"declined"};
    }});
    recoveryRows=[];renderRecovery();
    const saved=persist("book-library-cover-recovery");
    recoveryStatus(saved===false?"Covers applied in memory; save failed. Resolve the save issue before reloading.":count+" covers saved. "+(coverCounts(model().items).untried?"Continue with unsearched books.":"Scan complete."));
  }

  async function uploadBookCover(file,id){
    const original=app.getState(),book=findBook(id);if(!book)return;
    const message=text=>{const el=byId("libraryCoverUploadStatus");if(el&&detailBookId===id)el.textContent=text;};
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024){message("Choose a JPEG, PNG or WebP under 12 MB.");return;}
    try{
      const bitmap=await createImageBitmap(file);
      let url="";
      try{
        const canvas=document.createElement("canvas"),ratio=Math.min(1,240/bitmap.width,360/bitmap.height);
        canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
        const context=canvas.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
        for(const quality of [.8,.65,.5,.35,.2]){url=canvas.toDataURL("image/jpeg",quality);if(url.length<=36000)break;}
      }finally{bitmap.close();}
      if(!safeCoverUrl(url)){message("This image is too large after compression. Try a smaller cover.");return;}
      if(original!==app.getState()||book!==findBook(id)||detailBookId!==id){message("The book changed. Choose the file again.");return;}
      const total=model().items.filter(b=>b.id!==id&&String(b.coverUrl||"").startsWith("data:image/")).reduce((n,b)=>n+b.coverUrl.length,0);
      if(total+url.length>800000){message("Custom cover storage limit reached. Use catalog covers or replace an existing upload.");return;}
      book.coverUrl=url;delete book.coverLookup;
      const saved=persist("book-library-cover-upload");message(saved===false?"Cover applied, but save failed. Resolve the save issue before reloading.":"Cover saved.");
    }catch{message("Could not read this image. Try another file.");}
  }

  function renderDnfFeedback(book) {
    const reason = byId("bookDnfReason"), holder = byId("bookDnfTags");
    if (reason) reason.value = book?.dnfFeedback?.reason || "";
    if (!holder) return;
    const record = shelfJournals().get(String(book?.id));
    const saved = Array.isArray(book?.dnfFeedback?.tags) ? book.dnfFeedback.tags : [];
    const tags = [...new Set([...(window.LifeRPGBookJournal?.allTags?.(record) || []), ...saved])].filter(tag => typeof tag === "string" && tag.trim());
    holder.innerHTML = tags.map(tag => `<label class="library-check-v16"><input type="checkbox" name="bookDnfTag" value="${escAttr(tag)}" ${saved.includes(tag) ? "checked" : ""}/><span>${esc(tag)}</span></label>`).join("");
  }

  function openBookDialog(id = "") {
    if (!els.dialog || !els.form) return;
    cancelBookLookup();
    const book = id ? findBook(id) : null;
    els.form.reset();
    if (els.editId) els.editId.value = book?.id || "";
    if (els.dialogTitle) els.dialogTitle.textContent = book ? "Edit reading entry" : "Add a read";
    if (els.deleteButton) els.deleteButton.classList.toggle("hidden", !book);
    els.saveAnother?.classList.toggle("hidden", Boolean(book));
    if (els.title) els.title.value = book?.title || "";
    if (els.author) els.author.value = book?.author || "";
    if (els.kind) els.kind.value = KINDS[book?.kind] ? book.kind : "book";
    if (els.source) els.source.value = book?.source || "physical";
    if (byId("bookOwnership")) byId("bookOwnership").value = book?.ownership === "owned" && book.ownedSource === "kindle" ? "kindle" : book?.ownership || "unknown";
    if (els.externalUrl) els.externalUrl.value = book?.externalUrl || "";
    if (els.fandom) els.fandom.value = book?.fandom || "";
    if (els.publicationStatus) els.publicationStatus.value = book?.publicationStatus || "unknown";
    if (els.progressUnit) els.progressUnit.value = book?.progressUnit || "chapters";
    if (els.currentChapter) els.currentChapter.value = book?.currentChapter || "";
    if (els.totalChapters) els.totalChapters.value = book?.totalChapters || "";
    if (els.currentVolume) els.currentVolume.value = book?.currentVolume || "";
    if (els.totalVolumes) els.totalVolumes.value = book?.totalVolumes || "";
    if (els.epubFile) els.epubFile.value = "";
    if (els.epubStatus) els.epubStatus.textContent = "Only metadata is read on this device; story text is never stored.";
    if (els.totalPages) els.totalPages.value = book?.totalPages || "";
    if (els.currentPage) els.currentPage.value = book?.currentPage || "";
    if (els.series) els.series.value = book?.series || "";
    if (els.seriesNumber) els.seriesNumber.value = book?.seriesNumber || "";
    if (els.seriesTotal) els.seriesTotal.value = book?.seriesTotal || "";
    if (els.continueSeries) els.continueSeries.checked = Boolean(book?.continueSeries);
    if (els.preferredGoal) els.preferredGoal.value = book?.preferredGoal || "auto";
    if(byId("bookPreferredSessionMinutes"))byId("bookPreferredSessionMinutes").value=book?.preferredSessionMinutes||"";
    if(byId("bookPreferredPageGoal"))byId("bookPreferredPageGoal").value=book?.preferredPageGoal||"";
    if(byId("bookReadingEffort"))byId("bookReadingEffort").value=book?.readingEffort||"auto";
    if (els.notes) els.notes.value = book?.notes || "";
    if(byId("bookDescription"))byId("bookDescription").value=typeof book?.description==="string"?book.description:"";
    if(byId("bookSourceTags"))byId("bookSourceTags").value=Array.isArray(book?.sourceTags)?book.sourceTags.join("\n"):"";
    lookupResults = [];
    lookupResultsCollapsed = false;
    lookupCleared = false;
    selectedLookup = book ? lookupFromBook(book) : null;
    if (els.lookupQuery) els.lookupQuery.value = book ? [book.title, book.author].filter(Boolean).join(" ") : "";
    renderLookupStatus("");
    renderLookupResults();
    renderLookupSelection();
    renderSeriesSuggestions();
    setRadio("bookStatus", book?.status || "want");
    renderDnfFeedback(book);
    setRadio("bookRole", book?.role || "fun");
    if (els.advanced) els.advanced.open = Boolean(book && (book.totalPages || book.currentPage || book.series || book.seriesTotal || book.notes || book.preferredGoal !== "auto" || book.preferredSessionMinutes || book.preferredPageGoal || (book.readingEffort&&book.readingEffort!=="auto")));
    updateKindFields();
    renderQuickPreview();
    showLibraryDialog(els.dialog);
    const initialFocus=document.activeElement;
    window.setTimeout(()=>{if(els.dialog?.open&&document.activeElement===initialFocus)els.title?.focus();},20);
  }

  function closeBookDialog() {
    cancelBookLookup();
    els.dialog?.close();
  }

  function saveBookFromDialog(event,duplicateDecision=null) {
    event.preventDefault();
    const title = String(els.title?.value || "").trim();
    if (!title) return;

    const now = Date.now();
    const id = String(els.editId?.value || "");
    const existing = id ? findBook(id) : null;
    const status = radioValue("bookStatus") || "want";
    const role = radioValue("bookRole") || "fun";
    const kind = KINDS[els.kind?.value] ? els.kind.value : "book";
    const totalPages = safePositive(els.totalPages?.value);
    const currentPage = Math.min(Math.max(0, Number(els.currentPage?.value || 0)), totalPages || Number.MAX_SAFE_INTEGER);

    const next = {
      ...(existing || {}),
      id: existing?.id || makeId("book"),
      title,
      author: String(els.author?.value || "").trim(),
      kind,
      externalUrl: safeExternalUrl(els.externalUrl?.value),
      fandom: String(els.fandom?.value || "").trim().slice(0, 160),
      publicationStatus: ["unknown", "ongoing", "complete", "hiatus"].includes(els.publicationStatus?.value) ? els.publicationStatus.value : "unknown",
      progressUnit: kind === "fanfiction" ? "chapters" : els.progressUnit?.value === "volumes" ? "volumes" : "chapters",
      currentChapter: Math.min(Math.max(0, Math.floor(Number(els.currentChapter?.value || 0))), safePositive(els.totalChapters?.value) || Number.MAX_SAFE_INTEGER),
      totalChapters: safePositive(els.totalChapters?.value),
      currentVolume: Math.min(Math.max(0, Math.floor(Number(els.currentVolume?.value || 0))), safePositive(els.totalVolumes?.value) || Number.MAX_SAFE_INTEGER),
      totalVolumes: safePositive(els.totalVolumes?.value),
      status,
      role,
       source: SOURCES[els.source?.value] ? els.source.value : "physical",
      totalPages,
      currentPage,
      series: String(els.series?.value || "").trim(),
      seriesNumber: String(els.seriesNumber?.value || "").trim(),
      seriesTotal: safePositive(els.seriesTotal?.value),
      continueSeries: Boolean(els.continueSeries?.checked),
      preferredGoal: ["auto", "pages", "chapter", "minutes"].includes(els.preferredGoal?.value) ? els.preferredGoal.value : "auto",
      preferredSessionMinutes: byId("bookPreferredSessionMinutes") ? boundedReadingPreference(byId("bookPreferredSessionMinutes").value,180) : existing?.preferredSessionMinutes||null,
      preferredPageGoal: byId("bookPreferredPageGoal") ? boundedReadingPreference(byId("bookPreferredPageGoal").value,500) : existing?.preferredPageGoal||null,
      readingEffort: ["low","medium","high"].includes(byId("bookReadingEffort")?.value) ? byId("bookReadingEffort").value : "auto",
      notes: String(els.notes?.value || "").trim(),
      description: byId("bookDescription")?byId("bookDescription").value.trim():existing?.description||"",
      ...(kind==="fanfiction"&&byId("bookSourceTags")?{sourceTags:metadataSourceTags(byId("bookSourceTags").value.split("\n"))}:{}),
      ...catalogFieldsForSave(existing, totalPages),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      startedAt: status === "reading" ? (existing?.startedAt || (existing?.historicalStatus&&existing.status===status?null:now)) : existing?.startedAt || null,
      finishedAt: status === "finished" ? (existing?.finishedAt || (existing?.historicalStatus&&existing.status===status?null:now)) : status !== "finished" ? null : existing?.finishedAt
    };

    if (status === "dnf" && byId("bookDnfReason")) {
      const reason = byId("bookDnfReason").value;
      const tags = [...els.form.querySelectorAll("input[name='bookDnfTag']:checked")].map(input => input.value);
      if (reason || tags.length) {
        const previous = existing?.dnfFeedback;
        next.dnfFeedback = {reason, tags, at: previous?.reason === reason && JSON.stringify(previous?.tags) === JSON.stringify(tags) ? previous.at : now};
      } else delete next.dnfFeedback;
    }
    archiveReread(next);
    const possession = byId("bookOwnership")?.value || "unknown";
    next.ownership = possession === "kindle" || status === "owned" && possession === "unknown" ? "owned" : Object.hasOwn(OWNERSHIP, possession) ? possession : "unknown";
    if (next.status === "owned" && next.ownership === "unowned") next.status = "want";
    next.ownedSource = next.ownership === "owned" ? possession === "kindle" ? "kindle" : next.source : "";
    const items = model().items;
    if(!existing&&window.LifeRPGLibraryDuplicates&&window.LifeRPGLibraryMaintenance){
      const matches=window.LifeRPGLibraryDuplicates.candidates(next,items);
      if(matches.length&&duplicateDecision===null){window.LifeRPGLibraryMaintenance.chooseImport(next,choice=>saveBookFromDialog(event,choice));return;}
      if(duplicateDecision==="skip"){closeBookDialog();return;}
      if(duplicateDecision&&duplicateDecision!=="new"){
        const target=matches.find(m=>m.book.id===duplicateDecision)?.book;if(!target){showToast("Book changed","Review the import again.");return;}
        fillMissingBookDetails(target,next);importOwnership(target,next);
        if(!target.description&&next.description)target.description=next.description;
        if(!target.notes&&next.notes)target.notes=next.notes;
        persist("book-library-fill-missing");closeBookDialog();return;
      }
    }
    if (existing) {
      const index = items.findIndex(book => book.id === existing.id);
      if (index >= 0) items[index] = next;
    } else {
      items.unshift(next);
    }

    if (status === "dnf" && byId("bookDnfSeries")?.checked) dnfSeries(next, items);

    const stewardshipReward = existing ? null : window.LifeRPGStewardship?.rewardCreation?.({
      type: "book",
      id: next.id,
      label: next.title,
      fields: [next.title, next.author]
    });

    const addAnother = !existing && event.submitter?.dataset.saveAnother === "true";
    persist(existing ? "book-library-edit" : "book-library-create");
    if (Number(stewardshipReward?.xp || 0) > 0 || Number(stewardshipReward?.storyEnergy || 0) > 0) app.renderAll?.();
    const upkeepText = window.LifeRPGStewardship?.statusText?.(stewardshipReward) || "";
    showToast(existing ? "Reading entry updated" : "Added to Library", [title, upkeepText].filter(Boolean).join(" · "));
    if (addAnother) {
      const defaults = { status, role, source: next.source, kind, possession };
      resetBookDialogForAnother(defaults);
    } else {
      closeBookDialog();
    }
  }

  function resetBookDialogForAnother(defaults = {}) {
    els.form?.reset();
    if (els.editId) els.editId.value = "";
    if (els.dialogTitle) els.dialogTitle.textContent = "Add a read";
    els.deleteButton?.classList.add("hidden");
    els.saveAnother?.classList.remove("hidden");
    selectedLookup = null;
    lookupCleared = false;
    lookupResults = [];
    lookupResultsCollapsed = false;
    if (els.lookupQuery) els.lookupQuery.value = "";
    renderLookupStatus("");
    renderLookupResults();
    renderLookupSelection();
    renderSeriesSuggestions();
    setRadio("bookStatus", defaults.status || "want");
    renderDnfFeedback(null);
    setRadio("bookRole", defaults.role || "fun");
    if (els.source) els.source.value = defaults.source || "physical";
    if (byId("bookOwnership")) byId("bookOwnership").value = defaults.possession || "unknown";
    if (els.kind) els.kind.value = defaults.kind || "book";
    if (els.epubStatus) els.epubStatus.textContent = "Only metadata is read on this device; story text is never stored.";
    if (els.advanced) els.advanced.open = false;
    updateKindFields();
    renderQuickPreview();
    window.setTimeout(() => {
      if (els.lookupQuery) els.lookupQuery.focus();
      else els.title?.focus();
    }, 20);
  }

  function deleteCurrentBook() {
    const id=String(els.editId?.value||"");
    const book=findBook(id);if(!book)return;
    if(window.LifeRPGLibraryMaintenance){closeBookDialog();window.LifeRPGLibraryMaintenance.open("menu",id);}
    else showToast("Book maintenance unavailable","Reload the application before archiving or deleting a book.");
  }

  // Preserve the completed run when the user explicitly starts a reread.
  // Existing book IDs, lifetime session count, reward receipt and logs remain.
  function completedRun(book,id,reread,startedAt,baseline=0) {
    return {id,reread,startedAt:startedAt||null,finishedAt:book.finishedAt||null,lastReadAt:book.lastReadAt||null,
      currentPage:Number(book.currentPage)||0,currentChapter:Number(book.currentChapter)||0,currentVolume:Number(book.currentVolume)||0,
      sessions:Math.max(0,(Number(book.sessions)||0)-baseline),source:book.source,progressUnit:book.progressUnit};
  }
  function archiveReread(book) {
    const run=book.activeReread;
    if(!run?.id||book.status!=="finished")return false;
    const history=Array.isArray(book.readingHistory)?book.readingHistory:[];
    if(!history.some(row=>row?.id===run.id))book.readingHistory=[...history,completedRun(book,run.id,true,run.startedAt,Number(run.sessionBaseline)||0)];
    delete book.activeReread;
    return true;
  }
  function beginReread(book,now=Date.now()) {
    if(!book||book.status!=="finished"||book.activeReread)return false;
    const history=Array.isArray(book.readingHistory)?book.readingHistory:[];
    // The existing finish date is the only evidence for a legacy completion.
    // Do not guess additional historical reads.
    if(!history.length)book.readingHistory=[completedRun(book,makeId("read-run"),false,book.startedAt)];
    book.activeReread={id:makeId("read-run"),startedAt:now,sessionBaseline:Number(book.sessions)||0};
    delete book.historicalStatus;book.status="reading";book.startedAt=now;book.finishedAt=null;book.updatedAt=now;
    book.currentPage=0;book.currentChapter=0;book.currentVolume=0;
    return true;
  }
  function startReread(id) {
    const book=findBook(id);
    if(!book||book.status!=="finished"||book.activeReread)return false;
    if(!window.confirm("Start a new reading round? Your earlier read, journal and highlights will be preserved. Only the current reading position starts at zero."))return false;
    if(!beginReread(book))return false;
    const saved=persist("book-library-reread");
    showToast(saved===false?"Local save failed":"Reread started",saved===false?"Your progress is still in memory. Retry saving or export it.":book.title);
    return saved!==false;
  }
  function finishReread(id) {
    const book=findBook(id);
    if(!book?.activeReread)return false;
    if(!window.confirm("Mark this reread as complete? No additional pages, minutes or completion bonus will be logged."))return false;
    setBookStatus(id,"finished");
    return true;
  }

  function correctedDate(value,now=Date.now()){
    if(value==="")return null;
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error("Enter a valid date.");
    const d=new Date(value+"T12:00:00");
    if(!Number.isFinite(d.getTime())||dateKey(d)!==value||value>dateKey(new Date(now)))throw Error("Choose a real date, not in the future.");
    return d.getTime();
  }
  function applyReadingDates(book,startValue,endValue,now=Date.now()){
    const start=correctedDate(startValue,now),finish=correctedDate(endValue,now);
    if(start&&finish&&start>finish)throw Error("The finish date cannot be before the start date.");
    if((book.status!=="finished"||book.activeReread)&&finish)throw Error("Only a finished reading round can have a finish date.");
    book.startedAt=start;book.finishedAt=finish;
    if(!start||book.status==="finished"&&!finish)book.historicalStatus=true;
    if(book.activeReread)book.activeReread={...book.activeReread,startedAt:start};
    else if(book.status==="finished"&&Array.isArray(book.readingHistory)&&book.readingHistory.length){
      const history=book.readingHistory,latest=history.length-1;
      book.readingHistory=history.map((run,i)=>i===latest?{...run,startedAt:start,finishedAt:finish}:run);
    }
    return book;
  }
  function correctReadingDates(id,start,end){
    const book=findBook(id);if(!book)throw Error("Book not found.");
    applyReadingDates(book,start,end);return persist("book-library-date-correction");
  }
  function setBookStatus(id, status) {
    const book = findBook(id);
    if (!book || !STATUSES[status]) return;
    const now = Date.now();
    book.status = status;
    delete book.historicalStatus;
    book.updatedAt = now;
    if (status === "reading" && !book.startedAt) book.startedAt = now;
    if (status === "finished") book.finishedAt = now;
    archiveReread(book);
    const saved=persist("book-library-status");
    showToast(saved===false?"Local save failed":status === "reading" ? "Now reading" : "Book updated",saved===false?"Retry saving or export your progress.":book.title);
  }

  function renderQuickPreview() {
    byId("bookDnfFeedback")?.classList.toggle("hidden", radioValue("bookStatus") !== "dnf");
    const dnfOption = byId("bookDnfSeriesOption");
    if (dnfOption) {
      const visible = radioValue("bookStatus") === "dnf" && Boolean(els.series?.value?.trim() && els.author?.value?.trim());
      dnfOption.classList.toggle("hidden", !visible);
      if (!visible) byId("bookDnfSeries").checked = false;
    }
    if (!els.preview) return;
    const title = String(els.title?.value || "Untitled book").trim() || "Untitled book";
    const status = STATUSES[radioValue("bookStatus") || "want"] || STATUSES.want;
    const role = ROLES[radioValue("bookRole") || "fun"] || ROLES.fun;
    const source = SOURCES[els.source?.value] || SOURCES.physical;
    const kind = KINDS[els.kind?.value] || KINDS.book;
    const pages = safePositive(els.totalPages?.value);
    const current = Math.max(0, Number(els.currentPage?.value || 0));
    const pct = pages ? Math.floor(Math.min(100, current / pages * 100)) : null;
    const cover = safeCoverUrl(lookupCleared ? "" : (selectedLookup?.coverUrl || findBook(els.editId?.value)?.coverUrl || ""));
    els.preview.innerHTML = `
      ${cover ? `<img class="library-preview-cover-v161" src="${escAttr(cover)}" alt="" />` : `<div class="library-preview-mark-v16">${role.icon}</div>`}
      <div><small>${kind.icon} ${kind.label} · ${status.icon} ${status.label} · ${source.icon} ${source.label}</small><strong>${esc(title)}</strong><span>${role.label}${els.kind?.value === "book" && pct !== null ? ` · ${pct}%` : ""}${selectedLookup && els.kind?.value === "book" ? " · catalog match selected" : ""}</span></div>`;
  }

  function updateKindFields() {
    const kind = KINDS[els.kind?.value] ? els.kind.value : "book";
    if (els.lookupPanel) els.lookupPanel.dataset.catalog = ["manga", "manhwa", "webtoon"].includes(kind) ? "manga" : "book";
    if (els.lookupHeading) els.lookupHeading.textContent = kind === "book" ? "Find it instead of typing it." : "Find a manga, manhwa or webtoon.";
    if (els.lookupProvider) els.lookupProvider.textContent = kind === "book" ? "Open Library · Google Books" : "Jikan · MyAnimeList";
    if (els.lookupQuery) els.lookupQuery.placeholder = kind === "book" ? "Title, author or ISBN" : "Manga / manhwa / webtoon title";
    if (els.lookupSearch) els.lookupSearch.textContent = kind === "book" ? "Find book" : "Find manga";
    if (els.lookupFootnote) els.lookupFootnote.textContent = kind === "book" ? "Open Library and Google Books. Page counts depend on the edition; all details stay editable." : "Manga metadata by the unofficial Jikan / MyAnimeList API. Chapter and volume totals may be unavailable.";
    const serial = kind !== "book";
    const pagesOption=els.preferredGoal?.querySelector?.('option[value="pages"]');
    if(pagesOption)pagesOption.disabled=serial;
    const unit = kind === "fanfiction" ? "chapters" : els.progressUnit?.value || "chapters";
    els.kindDetails?.classList.toggle("hidden", !serial);
    els.bookLookupPanel?.classList.toggle("hidden", serial);
    els.bookPageDetails?.classList.toggle("hidden", serial);
    els.chapterDetails?.classList.toggle("hidden", !serial || unit === "volumes");
    els.volumeDetails?.classList.toggle("hidden", !serial || unit !== "volumes");
    byId("bookProgressUnitRow")?.classList.toggle("hidden", !serial || kind === "fanfiction");
    byId("bookFandomRow")?.classList.toggle("hidden", kind !== "fanfiction");
    byId("bookEpubRow")?.classList.toggle("hidden", kind !== "fanfiction");
  }

  async function importEpubSelection() {
    const file = els.epubFile?.files?.[0];
    if (!file) return;
    if (els.epubStatus) els.epubStatus.textContent = "Reading EPUB metadata locally…";
    try {
      const info = await epubMetadata(file);
      const existing=findBook(String(els.editId?.value||""));
      if(existing&&(catalogNorm(existing.title)!==catalogNorm(info.title)||existing.author&&catalogNorm(existing.author)!==catalogNorm(info.author))){if(els.epubStatus)els.epubStatus.textContent="This EPUB does not match the existing title and author. No changes were made.";return;}
      if (els.kind) els.kind.value = "fanfiction";
      if (els.source?.value === "physical") els.source.value = "online";
      if (els.title && info.title) els.title.value = info.title;
      if (els.author && info.author) els.author.value = info.author;
      if (els.totalChapters && info.chapters && !Number(els.totalChapters.value || 0)) els.totalChapters.value = String(info.chapters);
      if (els.externalUrl && info.url && !els.externalUrl.value) els.externalUrl.value = info.url;
      if(byId("bookDescription")&&!byId("bookDescription").value&&info.description)byId("bookDescription").value=info.description;
      if(byId("bookSourceTags")&&!byId("bookSourceTags").value&&info.sourceTags?.length)byId("bookSourceTags").value=info.sourceTags.join("\n");
      if (els.preferredGoal && !existing) els.preferredGoal.value = "chapter";
      updateKindFields();
      renderQuickPreview();
      if (els.epubStatus) els.epubStatus.textContent = `Imported title/author${info.chapters ? ` and an estimate of ${info.chapters} chapters` : ""}. Please verify the chapter count; prefaces and notes can affect it. Only metadata is kept.`;
    } catch (error) {
      if (els.epubStatus) els.epubStatus.textContent = `Could not read this EPUB (${error?.message || "unsupported file"}). You can still enter the details manually.`;
    } finally {
      if (els.epubFile) els.epubFile.value = "";
    }
  }

  async function epubMetadata(file) {
    if (file.size > 30 * 1024 * 1024) throw new Error("file over 30 MB");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length < 22) throw new Error("not a valid ZIP/EPUB");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw new Error("ZIP directory missing");
    const count = view.getUint16(end + 10, true);
    const entries = new Map();
    let offset = view.getUint32(end + 16, true);
    const decoder = new TextDecoder();
    for (let i = 0; i < count && i < 5000; i++) {
      if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) break;
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const uncompressedSize = view.getUint32(offset + 24, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
      entries.set(name, { method, compressedSize, uncompressedSize, localOffset });
      offset += 46 + nameLength + extraLength + commentLength;
    }
    const read = name => {
      const entry = entries.get(name);
      if (!entry || entry.uncompressedSize > 3 * 1024 * 1024) return "";
      const at = entry.localOffset;
      if (at + 30 > bytes.length || view.getUint32(at, true) !== 0x04034b50) return "";
      const begin = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
      const data = bytes.subarray(begin, begin + entry.compressedSize);
      if (data.length !== entry.compressedSize) return "";
      if (entry.method === 0) return decoder.decode(data);
      if (entry.method !== 8 || !window.pako?.inflateRaw) return "";
      return decoder.decode(window.pako.inflateRaw(data));
    };
    const parseXml = value => new DOMParser().parseFromString(value, "application/xml");
    const container = parseXml(read("META-INF/container.xml"));
    let opfPath = container.getElementsByTagNameNS("*", "rootfile")[0]?.getAttribute("full-path") || "";
    if (!entries.has(opfPath)) opfPath = [...entries.keys()].find(name => /\.opf$/i.test(name)) || "";
    if (!opfPath) throw new Error("EPUB package metadata missing");
    const packageText = read(opfPath);
    if (!packageText) throw new Error("cannot decompress EPUB metadata");
    const opf = parseXml(packageText);
    const tag = name => opf.getElementsByTagNameNS("*", name)[0]?.textContent?.trim() || "";
    const title = tag("title");
    const author = tag("creator");
    if (!title) throw new Error("no title in EPUB");
    const identifier = [...opf.getElementsByTagNameNS("*", "identifier")].map(node => node.textContent?.trim() || "").find(value => /archiveofourown\.org\/works\/\d+/.test(value)) || "";
    const url = identifier.match(/https:\/\/(?:www\.)?archiveofourown\.org\/works\/\d+/)?.[0] || "";
    const items = new Map([...opf.getElementsByTagNameNS("*", "item")].map(node => [node.getAttribute("id"), node.getAttribute("href") || ""]));
    const chapterItems = [...opf.getElementsByTagNameNS("*", "itemref")].map(node => items.get(node.getAttribute("idref")) || "")
      .filter(path => /\.(xhtml|html?)(?:$|#)/i.test(path) && !/(?:cover|titlepage|toc|nav|intro|notes|afterword|preface)/i.test(path));
    const chapters = chapterItems.length > 0 && chapterItems.length <= 3000 ? chapterItems.length : null;
    return { title, author, chapters, url, description:metadataDescription(tag("description")), sourceTags:metadataSourceTags([...opf.getElementsByTagNameNS("*","subject")].map(n=>n.textContent)) };
  }

  // Optional, user-started enrichment. Checkpoints are part of the canonical
  // library save, not a second localStorage copy. No paid API or reading awards.
  function metadataDescription(value){
    const raw=typeof value==="string"?value:"";
    return raw.replace(/<[^>]*>/g," ").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/\s+/g," ").trim().slice(0,600);
  }
  function metadataSourceTags(values){
    return [...new Set((Array.isArray(values)?values:[]).filter(v=>typeof v==="string").map(v=>v.trim().slice(0,120)).filter(Boolean))].slice(0,50);
  }
  const metadataIdentity=book=>JSON.stringify([String(book.id),book.kind||"book",String(book.title||""),String(book.author||""),String(book.isbn||""),String(book.series||""),String(book.seriesNumber||"")]);
  const metadataBook=book=>(book.kind||"book")==="book";
  const metadataUnread=book=>metadataBook(book)&&["want","owned"].includes(book.status);
  const metadataEligible=book=>metadataBook(book)&&METADATA_FIELDS.some(k=>k!=="seriesNumber"&&!book[k])&&Boolean(normalizeIsbn(book.isbn)||book.title&&book.author);
  function metadataState(root=app.getState()){
    const library=root.bookLibrary;
    if(!library.metadataEnrichmentV1||typeof library.metadataEnrichmentV1!=="object")library.metadataEnrichmentV1={rows:{},aiDone:{},aiCursor:0};
    const m=library.metadataEnrichmentV1;
    if(!m.rows||typeof m.rows!=="object")m.rows={};
    if(!m.aiDone||typeof m.aiDone!=="object")m.aiDone={};
    return m;
  }
  const metadataKey=id=>"book:"+String(id);
  function metadataPatch(book, candidate, edition=false){
    const patch={};
    const put=(key,value)=>{if(!book[key]&&value)patch[key]=value;};
    put("description",metadataDescription(candidate.description));
    put("author",String(candidate.author||"").trim().slice(0,120));
    put("series",String(candidate.series||"").trim().slice(0,180));
    if((book.series||patch.series)&&candidate.series&&seriesKey(book.series||patch.series)===seriesKey(candidate.series))put("seriesNumber",String(candidate.seriesNumber||"").slice(0,30));
    if(edition&&!candidate.pageCountApprox){
      if(!book.isbn)put("isbn",normalizeIsbn(candidate.isbn));
      if(safePositive(candidate.totalPages)>=Number(book.currentPage||0))put("totalPages",safePositive(candidate.totalPages));
      put("publisher",String(candidate.publisher||"").trim().slice(0,180));
      put("publishYear",safePositive(candidate.publishYear));
      put("language",String(candidate.language||"").trim().slice(0,60));
    }
    return patch;
  }
  function metadataCandidates(book,candidates){
    const exact=[], review=[];let matched=false;
    for(const c of candidates){
      const title=Boolean(book.title&&catalogNorm(book.title)===catalogNorm(c.title)), author=Boolean(book.author&&catalogNorm(book.author)===catalogNorm(c.author));
      const isbn=Boolean(book.isbn&&isbnEqual(book.isbn,c.isbn));
      const compatible=window.LifeRPGLibraryDuplicates?.match(book,c);
      const workMatch=(title&&(author||isbn&&!book.author)||Boolean(compatible?.exact))&&(!book.seriesNumber||!c.seriesNumber||String(book.seriesNumber)===String(c.seriesNumber));
      const editionMatch=workMatch&&isbn&&(c.provider==="googlebooks"||c.verifiedEdition===true)&&!c.pageCountApprox;
      const source=c.provider==="googlebooks"?"Google Books":"Open Library";
      const label=[source,c.title,c.author,c.isbn?"ISBN "+c.isbn:"",c.totalPages&&!c.pageCountApprox?c.totalPages+" pages":""].filter(Boolean).join(" · ");
      if(workMatch){
        matched=true;
        const patch=metadataPatch(book,c,editionMatch);
        if(Object.keys(patch).length)exact.push({label,patch});
        // Without an identified edition, page count/ISBN/publisher require an
        // explicit edition choice. Never use a work-level median as exact.
        if(!book.isbn&&c.provider==="googlebooks"&&!c.pageCountApprox&&c.isbn&&(!book.totalPages||!c.totalPages||Number(book.totalPages)===Number(c.totalPages))&&(!book.publisher||!c.publisher||catalogNorm(book.publisher)===catalogNorm(c.publisher))){
          const full=metadataPatch(book,c,true);
          if(JSON.stringify(full)!==JSON.stringify(patch))review.push({label:label+" · confirm edition",patch:full});
        }
      }else if(title||isbn||window.LifeRPGLibraryDuplicates?.match(book,c)){
        const patch=metadataPatch(book,c,false);
        if(Object.keys(patch).length)review.push({label:label+" · identity uncertain",patch});
      }
    }
    const unique=list=>[...new Map(list.map(o=>[JSON.stringify(o.patch),o])).values()];
    const options=unique(exact), alternatives=unique(review);
    const consensus={},conflicts=new Set();
    for(const o of options)for(const [k,v] of Object.entries(o.patch)){
      if(Object.hasOwn(consensus,k)&&consensus[k]!==v){if(k!=="description")conflicts.add(k);}
      else consensus[k]=v;
    }
    if(options.length&&!conflicts.size)return {status:"ready",choice:0,selected:true,options:[{label:"Verified work / edition match ("+[...new Set(options.map(o=>o.label.split(" · ")[0]))].join(", ")+")",patch:consensus},...alternatives.slice(0,4)]};
    if(options.length||alternatives.length)return {status:"review",choice:-1,selected:false,options:unique([...options,...alternatives]).slice(0,8)};
    return {status:matched?"missing-fields":"unmatched",outcome:matched?"Matched work; requested fields not listed":candidates.length?"Results found but no reliable match":"No catalog hit",choice:-1,selected:false,options:[]};
  }
  async function metadataOpenLibraryJson(path,signal){
    return scanRequest(metadataScan,"Open Library",path.startsWith("/isbn/")?"edition":"work description","https://openlibrary.org"+path,signal,d=>!!d&&typeof d==="object"&&!Array.isArray(d),true);
  }
  async function metadataWorkDescription(candidate,signal){
    if(candidate.provider!=="openlibrary"||!/^\/works\/OL\d+W$/.test(candidate.key))return "";
    const data=await metadataOpenLibraryJson(candidate.key+".json",signal);
    return metadataDescription(typeof data?.description==="string"?data.description:data?.description?.value);
  }
  function metadataEdition(book,work,data){
    if(!data||!book.isbn||!isbnEqual(book.isbn,work.isbn)||!work.key||!Array.isArray(data.works)||!data.works.some(w=>w.key===work.key))return null;
    if(![...(Array.isArray(data.isbn_10)?data.isbn_10:[]),...(Array.isArray(data.isbn_13)?data.isbn_13:[])].some(id=>isbnEqual(id,book.isbn)))return null;
    const series=extractBookSeries(data.title,data.subtitle,Array.isArray(data.series)?data.series[0]:data.series);
    if(catalogNorm(series.title)!==catalogNorm(book.title))return null;
    return {...work,verifiedEdition:true,pageCountApprox:false,totalPages:safePositive(data.number_of_pages),
      publisher:Array.isArray(data.publishers)?data.publishers.join(", "):"",publishYear:safePositive(String(data.publish_date||"").match(/\b\d{4}\b/)?.[0]),
      language:Array.isArray(data.languages)?data.languages.map(l=>String(l.key||"").replace("/languages/","")).join(", "):"",
      series:series.name||work.series,seriesNumber:series.number||work.seriesNumber};
  }
  async function lookupMetadata(book,signal){
    metadataScan.details=[];
    const query=normalizeIsbn(book.isbn)||book.title,detail={title:book.title,author:book.author,metadataScan,bypassCache:true};
    let result=await searchBookCatalogs(query,signal,detail);
    if(normalizeIsbn(book.isbn)&&!result.items.some(c=>catalogNorm(c.title)===catalogNorm(book.title)&&isbnEqual(book.isbn,c.isbn))&&!signal.aborted){
      try{const fallback=await searchBookCatalogs(book.title,signal,detail);result={items:[...result.items,...fallback.items],failed:[...new Set([...result.failed,...fallback.failed])]};}catch{result.failed.push("title fallback");}
    }
    const candidates=result.items.filter(c=>catalogNorm(c.title)===catalogNorm(book.title)||isbnEqual(book.isbn,c.isbn)||window.LifeRPGLibraryDuplicates?.match(book,c));
    const ol=candidates.find(c=>c.provider==="openlibrary"&&catalogNorm(c.title)===catalogNorm(book.title)&&((book.author&&catalogNorm(c.author)===catalogNorm(book.author))||!book.author&&isbnEqual(book.isbn,c.isbn)));
    if(ol){
      if(!book.description&&!candidates.some(c=>c.description&&catalogNorm(c.author)===catalogNorm(book.author)&&catalogNorm(c.title)===catalogNorm(book.title))){
        try{ol.description=await metadataWorkDescription(ol,signal);}catch{if(!signal.aborted)result.failed.push("Open Library work description");}
      }
      if(book.isbn&&isbnEqual(book.isbn,ol.isbn)&&(!book.totalPages||!book.publisher||!book.publishYear||!book.language)){
        try{const data=await metadataOpenLibraryJson("/isbn/"+encodeURIComponent(normalizeIsbn(book.isbn))+".json",signal);
          const edition=metadataEdition(book,ol,data);if(edition)candidates.push(edition);
        }catch{if(!signal.aborted)result.failed.push("Open Library edition");}
      }
    }
    const row=metadataCandidates(book,candidates);
    if(["unmatched","missing-fields"].includes(row.status)&&result.failed.length){row.status="failed";row.outcome="Incomplete provider search; missing information not established";}
    const diagnostics=metadataScan.details.slice();
    return {...row,identity:metadataIdentity(book),diagnostics,failedProviders:result.failed.length>0,warning:providerSummary(diagnostics)};
  }
  function metadataStatus(message){const n=byId("libraryMetadataStatus");if(n)n.textContent=message;}
  function metadataSave(source="book-metadata-checkpoint"){return app.saveState({source,suppressUiRefresh:true})!==false;}
  function metadataRows(root=app.getState()){
    const m=metadataState(root),items=root.bookLibrary.items;
    return items.map(book=>({book,row:m.rows[metadataKey(book.id)]})).filter(x=>metadataBook(x.book)&&x.row);
  }
  function renderMetadataEnrichment(){
    const host=byId("libraryMetadataRows");if(!host)return;
    const root=app.getState(),m=metadataState(root),items=root.bookLibrary.items;
    const all=metadataRows(root),pending=items.filter(b=>metadataEligible(b)&&(!m.rows[metadataKey(b.id)]||m.rows[metadataKey(b.id)].identity!==metadataIdentity(b))).length;
    const counts=Object.fromEntries(["ready","review","unmatched","missing-fields","failed","done"].map(k=>[k,all.filter(x=>x.row.status===k).length]));
    byId("libraryMetadataCounts").textContent=pending+" unscanned · "+counts.ready+" ready · "+counts.review+" review · "+counts.unmatched+" unmatched · "+counts["missing-fields"]+" match without fields · "+counts.failed+" unavailable · "+counts.done+" applied";
    const busy=Boolean(metadataController);
    byId("libraryMetadataStart").disabled=busy||!pending;byId("libraryMetadataRetry").disabled=busy||!all.some(x=>(["failed","unmatched","missing-fields","review","done"].includes(x.row.status)||x.row.failedProviders)&&metadataEligible(x.book));
    byId("libraryMetadataStop").hidden=!busy;
    const filter=byId("libraryMetadataFilter").value;
    const rows=metadataMode==="ai"?metadataAIPreview.map(row=>({book:items.find(b=>String(b.id)===row.id),row})).filter(x=>x.book):all.filter(x=>filter==="all"||x.row.status===filter);
    const pageCount=Math.max(1,Math.ceil(rows.length/METADATA_PAGE));metadataPage=Math.max(0,Math.min(metadataPage,pageCount-1));
    byId("libraryMetadataPage").textContent=(metadataPage+1)+" / "+pageCount+" · "+rows.length+" results";
    byId("libraryMetadataPrev").disabled=metadataPage===0;byId("libraryMetadataNext").disabled=metadataPage+1>=pageCount;
    const html=rows.slice(metadataPage*METADATA_PAGE,(metadataPage+1)*METADATA_PAGE).map(({book,row})=>{
      const choice=row.options?.[row.choice],patch=choice?.patch||{};
      const tags=choice?.tags;
      const fields=metadataMode==="ai"?(row.fields||[]).map((f,i)=>'<label class="library-research-field"><input type="checkbox" data-meta-field="'+escAttr(book.id)+'" data-meta-field-index="'+i+'" '+(f.selected?"checked ":"")+(row.status==="done"?"disabled":"")+'> <span><b>'+esc(RESEARCH_LABELS[f.key]||f.key)+'</b>'+ (f.conflict?" · explicit confirmation":"")+'<br>Existing: '+esc(Array.isArray(f.before)?f.before.join(", "):f.before||"—")+'<br>Proposed: '+esc(Array.isArray(f.value)?f.value.join(", "):f.value)+'<br><small>'+esc(f.source)+'</small></span></label>').join(""):Object.entries(patch).map(([k,v])=>'<p><b>'+esc(k)+'</b>: '+esc(v)+'</p>').join("");
      const tagText=tags?Object.entries(tags).filter(([,v])=>v.length).map(([k,v])=>'<p><b>'+esc(k)+'</b>: '+esc(v.join(", "))+'</p>').join(""):"";
      return '<article class="library-metadata-row"><label><input type="checkbox" data-meta-select="'+escAttr(book.id)+'" '+(row.selected?"checked ":"")+(busy||!choice||row.status==="done"?"disabled":"")+'> <strong>'+esc(book.title)+'</strong> · '+esc(book.author||"")+'</label><small>'+esc(row.status+(row.outcome?" · "+row.outcome:"")+(row.warning?" · "+row.warning:""))+'</small>'+
      (row.options?.length>1||row.status==="review"?'<label>Match<select data-meta-choice="'+escAttr(book.id)+'" '+(busy||row.status==="done"?"disabled":"")+'><option value="-1">Choose after verifying</option>'+row.options.map((o,i)=>'<option value="'+i+'" '+(i===row.choice?"selected":"")+'>'+esc(o.label)+'</option>').join("")+'</select></label>':choice?'<small>'+esc(choice.label)+'</small>':"")+fields+tagText+'</article>';
    }).join("");
    if(host.dataset.markup!==html){host.innerHTML=html;host.dataset.markup=html;}
    const selected=(metadataMode==="ai"?metadataAIPreview:all.map(x=>x.row)).filter(r=>r.selected&&r.options?.[r.choice]&&r.status!=="done").length;
    byId("libraryMetadataApply").disabled=busy||!selected;
    byId("libraryMetadataApply").textContent=selected?"Save "+selected+" selected changes":"Save selected changes";
    byId("libraryMetadataSelect").disabled=busy;byId("libraryMetadataClear").disabled=busy;
    byId("libraryMetadataMode").value=metadataMode;byId("libraryMetadataMode").disabled=busy;
    byId("libraryMetadataAI").hidden=metadataMode!=="ai";
    byId("libraryMetadataFilter").disabled=metadataMode==="ai";
  }
  async function scanMetadata(retry=false){
    if(metadataController||recoveryController||quickCoverPending.size||bulkController){metadataStatus("Wait for the other catalog operation to finish.");return;}
    const root=app.getState(),m=metadataState(root);
    const queue=root.bookLibrary.items.filter(b=>metadataEligible(b)&&(retry?(["failed","unmatched","missing-fields","review","done"].includes(m.rows[metadataKey(b.id)]?.status)||m.rows[metadataKey(b.id)]?.failedProviders):!m.rows[metadataKey(b.id)]||m.rows[metadataKey(b.id)].identity!==metadataIdentity(b))).map(b=>({...b}));
    if(!queue.length)return;
    const ctrl=new AbortController();metadataController=ctrl;metadataMode="catalog";metadataPage=0;
    let completed=0,failures=0;metadataScan=newProviderScan();
    renderMetadataEnrichment();
    try{
      for(const book of queue){
        if(ctrl.signal.aborted||app.getState()!==root)break;
        const live=root.bookLibrary.items.find(b=>b.id===book.id);
        if(!live||metadataIdentity(live)!==metadataIdentity(book))continue;
        let row;
        try{row=await lookupMetadata(book,ctrl.signal);}
        catch(error){row={status:"failed",identity:metadataIdentity(book),selected:false,choice:-1,options:[],diagnostics:metadataScan.details.slice(),failedProviders:true,warning:providerSummary(metadataScan.details)||"Provider unavailable"};}
        if(ctrl.signal.aborted||app.getState()!==root)break;
        m.rows[metadataKey(book.id)]=row;completed++;if(row.status==="failed")failures++;
        metadataStatus(completed+" / "+queue.length+" checked · "+failures+" unavailable");
        if(completed%10===0&&!metadataSave()){metadataStatus("Local save failed; stopped. Keep this page open and resolve the save issue.");break;}
        if(completed%5===0)renderMetadataEnrichment();
        if(metadataScan.blocked.size>=2||failures>=5&&completed===failures){metadataStatus("Providers unavailable. Progress retained; retry later.");break;}
      }
    }finally{
      if(metadataController===ctrl)metadataController=null;
      if(app.getState()===root){const saved=metadataSave();metadataStatus((ctrl.signal.aborted?"Stopped. ":"")+completed+" checked; "+failures+" unavailable. "+(saved?"Progress saved. Review results or resume with unscanned books.":"Local save failed; keep this page open."));renderMetadataEnrichment();}
    }
  }
  function safeResearchPageCount(book,value){
    const progress=Math.max(0,Number(book.currentPage)||0),pages=safePositive(value);
    return !!pages&&pages>=progress&&!(book.status==="reading"&&pages===progress&&!book.historicalStatus);
  }
  function metadataApplyPatch(book,patch){
    let changed=false;
    for(const [key,value] of Object.entries(patch||{}))if(METADATA_FIELDS.includes(key)&&!book[key]&&value){
      if(key==="totalPages"&&!safeResearchPageCount(book,value))continue;
      if(key==="seriesNumber"&&(!book.series||patch.series&&seriesKey(book.series)!==seriesKey(patch.series)))continue;
      book[key]=value;changed=true;
      if(key==="totalPages")book.catalogPageCountApprox=false;
    }
    if(changed)book.updatedAt=Date.now();
    return changed;
  }
  function applyMetadataSelections(){
    if(metadataController)return;
    const root=app.getState(),m=metadataState(root);
    if(metadataMode==="ai"&&metadataAIroot!==root){metadataStatus("Save changed; prepare a new AI batch.");return;}
    const rows=metadataMode==="ai"?metadataAIPreview.map(row=>({book:root.bookLibrary.items.find(b=>String(b.id)===row.id),row})):metadataRows(root);
    if(metadataMode==="ai"){
      const beforeBooks=JSON.parse(JSON.stringify(root.bookLibrary)),beforeJournal=root.bookJournalV1===undefined?undefined:JSON.parse(JSON.stringify(root.bookJournalV1));
      let applied=0,skipped=0;const done=[];
      for(const {book,row} of rows){
        if(!row.selected||row.status==="done")continue;
        if(applyResearchRow(root,book,row)){applied++;done.push(row);}else{row.warning=row.warning||"Book or field changed since preview; prepare again.";skipped++;}
      }
      let saved=false;try{saved=app.saveState({source:"book-research-apply",suppressUiRefresh:true,recoverOnFailure:false})!==false;}catch{}
      if(!saved){
        root.bookLibrary=beforeBooks;if(beforeJournal===undefined)delete root.bookJournalV1;else root.bookJournalV1=beforeJournal;
        metadataStatus("Save failed; original data restored. Retry when saving works.");renderMetadataEnrichment();return;
      }
      for(const row of done){row.status="done";row.selected=false;}
      renderBoard();renderMetadataEnrichment();metadataStatus(applied+" updated / reviewed · "+skipped+" stale or incomplete. Saved without reading rewards.");dispatchChange("book-research-apply");return;
    }
    let applied=0,skipped=0;
    for(const {book,row} of rows){
      const option=row.options?.[row.choice];
      if(!row.selected||!option||row.status==="done")continue;
      if(!book||metadataIdentity(book)!==row.identity||!metadataBook(book)){row.selected=false;row.warning="Book changed; retry";row.status="failed";skipped++;continue;}
      const changed=metadataApplyPatch(book,option.patch);
      if(changed)applied++;else skipped++;
      row.selected=false;row.status="done";row.identity=metadataIdentity(book);row.options=[];
    }
    const saved=metadataSave("book-metadata-apply");renderBoard();renderMetadataEnrichment();
    metadataStatus(applied+" updated · "+skipped+" unchanged / stale. "+(saved?"Saved without changing reading progress or rewards.":"Save failed; keep this page open."));
    dispatchChange("book-metadata-apply");
  }
  const researchKind=b=>b.kind||"book";
  function researchTags(root,id,group){
    const row=(root.bookJournalV1?.entries||[]).find(r=>String(r.bookId)===String(id));
    const tags=group==="general"?row?.tags:row?.tagGroups?.[group];
    return Array.isArray(tags)?tags.filter(t=>typeof t==="string"):[];
  }
  function researchValue(root,b,key){return METADATA_GROUPS.includes(key)?researchTags(root,b.id,key):b[key]??"";}
  const researchMissing=v=>Array.isArray(v)?!v.length:v==null||v===""||v===0;
  function researchBatch(root,{scope="missing",media="books",fields=RESEARCH_FIELDS,limit=25,selected=[],omit=[],reviewed=true}={}){
    const chosen=RESEARCH_FIELDS.filter(k=>fields.includes(k)),ids=new Set(selected),skipped=new Set(omit);
    const m=root.bookLibrary?.metadataEnrichmentV1||{},rows=m.rows||{};
    const books=(root.bookLibrary?.items||[]).filter(b=>{
      const kind=researchKind(b);
      if(media==="fanfiction"?kind!=="fanfiction":media==="comics"?!["book","manga","manhwa","webtoon","comic"].includes(kind):kind!=="book")return false;
      if(scope==="unread"&&!["want","owned"].includes(b.status))return false;
      if(scope==="selection"&&!ids.has(String(b.id)))return false;
      if(scope==="failed"&&!((rows[metadataKey(b.id)]?.status==="failed"||rows[metadataKey(b.id)]?.failedProviders)||["unavailable","partial"].includes(coverOutcome(b))))return false;
      if(scope==="missing"&&!chosen.some(k=>researchMissing(researchValue(root,b,k))))return false;
      return true;
    });
    const requested=b=>scope==="missing"?chosen.filter(k=>researchMissing(researchValue(root,b,k))):chosen;
    const remaining=books.filter(b=>{
      if(skipped.has(String(b.id))||!requested(b).length)return false;
      const done=m.aiDone?.[metadataKey(b.id)];
      return !reviewed||done?.identity!==metadataIdentity(b)||!requested(b).every(k=>(done.fields||[]).includes(k));
    });
    const size=[25,50,100].includes(Number(limit))?Number(limit):limit==="all"?remaining.length:25;
    const batch=remaining.slice(0,size).map(b=>({
      id:String(b.id),title:b.title,author:b.author||"",kind:researchKind(b),isbn:b.isbn||"",series:b.series||"",seriesNumber:b.seriesNumber||"",
      identity:metadataIdentity(b),requestedFields:requested(b),existing:Object.fromEntries(RESEARCH_FIELDS.map(k=>[k,researchValue(root,b,k)])),
      ...(researchKind(b)==="fanfiction"&&safeExternalUrl(b.externalUrl)?{workUrl:safeExternalUrl(b.externalUrl)}:{})
    }));
    return {batch,total:books.length,remaining:remaining.length};
  }
  function researchSettings(){
    return {scope:byId("libraryResearchScope").value,media:byId("libraryResearchMedia").value,limit:byId("libraryResearchSize").value,
      selected:[...byId("libraryResearchSelection").selectedOptions].map(o=>o.value),reviewed:!byId("libraryResearchReviewed").checked,
      fields:[...byId("libraryResearchFields").querySelectorAll("input:checked")].map(x=>x.value)};
  }
  function renderResearchSelection(){
    const node=byId("libraryResearchSelection"),mode=byId("libraryResearchScope").value;
    node.closest("label").hidden=mode!=="selection";
    if(mode!=="selection")return;
    const previous=new Set([...node.selectedOptions].map(o=>o.value));
    node.innerHTML=app.getState().bookLibrary.items.map(b=>'<option value="'+escAttr(b.id)+'" '+(previous.has(String(b.id))?"selected":"")+'>'+esc(b.title+" — "+(b.author||"Unknown author"))+'</option>').join("");
  }
  function prepareMetadataAI(next=false){
    const root=app.getState(),settings=researchSettings();
    if(!settings.fields.length){metadataStatus("Select at least one research field.");return;}
    if(!next||metadataAIroot!==root)metadataAISeen=new Set();
    else for(const b of metadataAIBatch)metadataAISeen.add(b.id);
    const result=researchBatch(root,{...settings,omit:[...metadataAISeen]});
    metadataAIBatch=result.batch;metadataAIroot=root;metadataAIPreview=[];metadataPage=0;
    const exportData={schema:"life-rpg-book-research-v2",vocabulary:Object.fromEntries(METADATA_GROUPS.map(k=>[k,window.LifeRPGBookJournal?.tagPool?.(root,k)||[]])),books:metadataAIBatch.map(({identity,...row})=>row)};
    const prompt=[
      "Research only the requestedFields for each exact book ID using reliable publisher, author or catalog sources. Supply original, spoiler-free short descriptions, factual English tags only when supported, and leave uncertain values blank. Reuse the vocabulary supplied in the JSON file. Keep ID/title/author exactly as exported; never create books or opinions/ratings. Fanfiction is researched separately by work URL.",
      'Return one JSON array, each object: {"id":"exact id","title":"exact title","author":"exact author","description":"","source":"https://source.example","sources":{"description":"https://source.example"},"tags":[],"tagGroups":{"character":[],"relationship":[],"setting":[],"experience":[]},"totalPages":null,"isbn":"","series":"","seriesNumber":"","publisher":"","publishYear":null,"language":"","edition":{"isbn":"","source":""}}. Only include requested values. For edition-specific facts use the matching edition ISBN and source URL; omit them if unsure. Include sources for all returned facts. Return each ID once; no Markdown.',
      JSON.stringify(exportData)
    ].join("\n\n");
    byId("libraryMetadataPrompt").value=prompt;byId("libraryMetadataAIInput").value="";
    metadataStatus(result.batch.length+" prepared · "+result.remaining+" not yet reviewed · "+result.total+" in scope. No AI API is called.");renderMetadataEnrichment();
    return exportData;
  }
  function researchSource(value){
    const str=typeof value==="string"?value.trim().slice(0,1200):"";
    return /^https?:\/\/[^/\s<>"'@?#]+(?:[/?#][^\s<>"']*)?$/i.test(str)?str:"";
  }
  function verifiedResearchIsbn(value){
    const n=normalizeIsbn(value);if(!n)return "";
    const sum=[...n].reduce((a,c,i)=>a+(c==="X"?10:Number(c))*(n.length===10?10-i:i%2?3:1),0);
    return sum%(n.length===10?11:10)===0?n:"";
  }
  function researchFieldValue(key,value,book){
    if(value==null||value==="")return "";
    if(key==="description")return typeof value==="string"?metadataDescription(value):null;
    if(key==="totalPages")return typeof value==="number"&&Number.isSafeInteger(value)&&safeResearchPageCount(book,value)&&value<=100000?value:null;
    if(key==="publishYear")return typeof value==="number"&&Number.isSafeInteger(value)&&value>=1&&value<=new Date().getFullYear()+5?value:null;
    if(key==="isbn")return typeof value==="string"&&verifiedResearchIsbn(value)||null;
    if(["series","seriesNumber","publisher","language"].includes(key))return (typeof value==="string"||key==="seriesNumber"&&Number.isFinite(value))&&String(value).trim().length<=180?String(value).trim():null;
    return null;
  }
  function metadataAIResults(raw,batch,root){
    let parsed;try{if(String(raw).length>3000000)throw Error();parsed=JSON.parse(String(raw).trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""));}catch{return {rows:[],error:"Invalid or oversized JSON."};}
    if(!Array.isArray(parsed)||parsed.length>10000)return {rows:[],error:"Expected a JSON array with at most 10,000 rows."};
    const expected=new Map(batch.map(b=>[String(b.id),b])),live=new Map(root.bookLibrary.items.map(b=>[String(b.id),b])),counts=new Map();
    for(const row of parsed)counts.set(row?.id,(counts.get(row?.id)||0)+1);
    const pools=Object.fromEntries(METADATA_GROUPS.map(k=>[k,new Map((window.LifeRPGBookJournal?.tagPool?.(root,k)||[]).map(t=>[tasteKey(t,k),t]))]));
    const rows=[];let rejected=0,unknown=0,invalid=0;
    for(const row of parsed){
      const book=live.get(row?.id),b=expected.get(row?.id);
      if(!book||typeof row.id!=="string"||counts.get(row.id)!==1||row.title!==book.title||String(row.author||"")!==String(book.author||"")||b&&metadataIdentity(book)!==b.identity){rejected++;continue;}
      const allowed=new Set(["id","title","author","source","sources","tags","tagGroups","edition",...RESEARCH_FIELDS]);
      invalid+=Object.keys(row).filter(k=>!allowed.has(k)).length;
      const requested=b?.requestedFields||RESEARCH_FIELDS,source=researchSource(row.source),editionIsbn=verifiedResearchIsbn(row.edition?.isbn),editionSource=researchSource(row.edition?.source),editionOK=!!editionIsbn&&!!editionSource&&(!book.isbn||isbnEqual(book.isbn,editionIsbn))&&(!row.isbn||isbnEqual(row.isbn,editionIsbn));
      const fields=[],warnings=[],invalidKeys=new Set();
      const sourceFor=key=>researchSource(row.sources?.[key])||source;
      const add=(key,value,sourceUrl,force=false)=>{
        const before=researchValue(root,book,key);
        if(Array.isArray(value)?!value.length:researchMissing(value)||String(before)===String(value))return;
        const conflict=!researchMissing(before)||force;
        fields.push({key,before:JSON.parse(JSON.stringify(before)),value,source:sourceUrl,selected:!conflict,conflict});
      };
      for(const key of requested){
        if(METADATA_GROUPS.includes(key)){
          const input=key==="general"?row.tags:row.tagGroups?.[key];
          if(input==null)continue;if(!Array.isArray(input)){invalid++;invalidKeys.add(key);continue;}
          const existing=new Set(researchTags(root,book.id,key).map(t=>tasteKey(t,key)));
          const tags=[...new Set(input.slice(0,80).filter(t=>typeof t==="string").map(t=>pools[key].get(tasteKey(t,key))).filter(Boolean))].filter(t=>!existing.has(tasteKey(t,key)));
          unknown+=input.filter(t=>typeof t!=="string"||!pools[key].has(tasteKey(t,key))).length;
          if(tags.length&&!sourceFor(key)){invalid++;invalidKeys.add(key);warnings.push(key+" — source missing");continue;}add(key,tags,sourceFor(key));continue;
        }
        const value=researchFieldValue(key,row[key],book);
        if(value===null){invalid++;invalidKeys.add(key);warnings.push(key+" invalid");continue;}
        if(!value)continue;
        if(RESEARCH_EDITION.includes(key)){
          if(!editionOK||researchKind(book)==="fanfiction"){invalid++;invalidKeys.add(key);warnings.push(key+" — unverified or different edition");continue;}
          if(key==="isbn"&&book.isbn&&!isbnEqual(book.isbn,value)){invalid++;invalidKeys.add(key);continue;}
          add(key,value,editionSource,!book.isbn);continue;
        }
        if(!sourceFor(key)){invalid++;invalidKeys.add(key);warnings.push(key+" — source missing");continue;}
        if(key==="seriesNumber"&&!(book.series||row.series)){invalid++;invalidKeys.add(key);warnings.push("Volume needs a series");continue;}
        add(key,value,sourceFor(key));
      }
      // A volume from a different series must not silently attach to the old series.
      if(!book.isbn&&editionOK&&fields.some(f=>RESEARCH_EDITION.includes(f.key))&&!fields.some(f=>f.key==="isbn"))add("isbn",editionIsbn,editionSource,true);
      const volume=fields.find(f=>f.key==="seriesNumber");
      if(volume&&row.series&&book.series&&seriesKey(row.series)!==seriesKey(book.series)){volume.selected=false;volume.conflict=true;}
      rows.push({id:row.id,identity:metadataIdentity(book),requested,invalidKeys:[...invalidKeys],editionIsbn,incomingSeries:typeof row.series==="string"?row.series:"",incomingVolume:row.seriesNumber,status:"ready",selected:fields.some(f=>f.selected),choice:0,fields,warning:warnings.join(" · "),options:[{label:source||editionSource||"No verified changes",patch:{}}]});
    }
    return {rows,error:rejected+" unknown, stale or duplicate IDs / identity rows skipped · "+invalid+" invalid or unverified fields ignored · "+unknown+" unknown tags ignored · "+Math.max(0,batch.length-rows.length)+" batch entries not returned."};
  }
  function applyResearchRow(root,book,row){
    if(!book||metadataIdentity(book)!==row.identity)return false;
    const selected=row.fields.filter(f=>f.selected),series=selected.find(f=>f.key==="series"),volume=selected.find(f=>f.key==="seriesNumber");
    // Prevent any stale preview (including a manual edit to a populated field).
    if(selected.some(f=>JSON.stringify(researchValue(root,book,f.key))!==JSON.stringify(f.before)))return false;
    if(selected.some(f=>f.key==="totalPages"&&!safeResearchPageCount(book,f.value))){row.warning="Page count would change reading progress or complete the current read. Correct progress separately.";return false;}
    if(volume&&row.incomingSeries&&seriesKey(series?.value||book.series)!==seriesKey(row.incomingSeries)){row.warning="Select the matching series together with volume.";return false;}
    if(series&&book.series&&seriesKey(series.value)!==seriesKey(book.series)&&book.seriesNumber&&!volume&&String(row.incomingVolume||"")!==String(book.seriesNumber)){row.warning="Changing a series requires its verified volume.";return false;}
    if(volume&&!series&&!book.series)return false;
    const proposedEdition=selected.some(f=>RESEARCH_EDITION.includes(f.key));
    if(proposedEdition&&!book.isbn&&!selected.some(f=>f.key==="isbn"&&isbnEqual(f.value,row.editionIsbn))){
      row.warning="Select the verified ISBN together with edition fields.";return false;
    }
    if(volume&&volume.conflict&&!series&&row.fields.some(f=>f.key==="series"&&f.value!==book.series)){row.warning="Select the matching series together with volume.";return false;}
    const tags={},tagGroups={};let changed=false;
    for(const f of selected){
      if(METADATA_GROUPS.includes(f.key)){if(f.key==="general")tags.general=f.value;else tagGroups[f.key]=f.value;}
      else {book[f.key]=f.value;if(f.key==="totalPages")book.catalogPageCountApprox=false;changed=true;}
      if(f.source){
        if(!book.metadataResearchSources||typeof book.metadataResearchSources!=="object"||Array.isArray(book.metadataResearchSources))book.metadataResearchSources={};
        const existing=book.metadataResearchSources[f.key];
        book.metadataResearchSources[f.key]=METADATA_GROUPS.includes(f.key)?[...new Set([...(Array.isArray(existing)?existing:existing?[existing]:[]),f.source])]:f.source;
      }
    }
    if(Object.keys(tags).length||Object.keys(tagGroups).length){
      const old=(root.bookJournalV1?.entries||[]).find(r=>r.bookId===String(book.id)),updatedAt=old?.updatedAt;
      changed=Boolean(window.LifeRPGBookJournal?.mergeCatalogTags?.(root,book,{tags:tags.general||[],tagGroups},true))||changed;
      if(old){const current=(root.bookJournalV1?.entries||[]).find(r=>r.bookId===String(book.id));if(current){if(updatedAt===undefined)delete current.updatedAt;else current.updatedAt=updatedAt;}}
    }
    if(changed)book.updatedAt=Date.now();
    const m=metadataState(root),previous=m.aiDone[metadataKey(book.id)],accepted=row.requested.filter(k=>!row.invalidKeys?.includes(k)&&!row.fields.some(f=>f.key===k&&!f.selected));
    m.aiDone[metadataKey(book.id)]={identity:metadataIdentity(book),fields:[...new Set([...(previous?.identity===row.identity?previous.fields||[]:[]),...accepted])]};
    return true;
  }
  function bindMetadataEnrichment(){
    const panel=byId("libraryMetadataEnrichment");if(!panel)return;
    panel.addEventListener("toggle",()=>{if(panel.open)renderMetadataEnrichment();});
    byId("libraryMetadataStart").addEventListener("click",()=>scanMetadata());
    byId("libraryMetadataRetry").addEventListener("click",()=>scanMetadata(true));
    byId("libraryMetadataStop").addEventListener("click",()=>metadataController?.abort());
    byId("libraryMetadataMode").addEventListener("change",e=>{metadataMode=e.target.value;metadataPage=0;renderMetadataEnrichment();});
    byId("libraryMetadataFilter").addEventListener("change",()=>{metadataPage=0;renderMetadataEnrichment();});
    byId("libraryMetadataPrev").addEventListener("click",()=>{metadataPage--;renderMetadataEnrichment();});
    byId("libraryMetadataNext").addEventListener("click",()=>{metadataPage++;renderMetadataEnrichment();});
    const activeRows=()=>metadataMode==="ai"?metadataAIPreview:metadataRows().map(x=>x.row);
    for(const [id,value] of [["libraryMetadataSelect",true],["libraryMetadataClear",false]])byId(id).addEventListener("click",()=>{for(const r of activeRows()){r.selected=value&&r.status==="ready"&&!!r.options?.[r.choice]&&(metadataMode!=="ai"||r.fields.some(f=>f.selected));if(metadataMode==="ai"&&!value)for(const f of r.fields)f.selected=false;if(metadataMode==="ai"&&value&&r.status==="ready"){for(const f of r.fields)if(!f.conflict)f.selected=true;r.selected=r.fields.some(f=>f.selected);}}if(metadataMode==="catalog"&&!metadataSave())metadataStatus("Selection could not be saved locally.");renderMetadataEnrichment();});
    byId("libraryMetadataRows").addEventListener("change",e=>{
      const id=e.target.dataset.metaSelect||e.target.dataset.metaChoice||e.target.dataset.metaField;if(!id)return;
      const row=metadataMode==="ai"?metadataAIPreview.find(r=>r.id===id):metadataState().rows[metadataKey(id)];
      if(!row||row.status==="done")return;
      if(e.target.dataset.metaField!==undefined){const f=row.fields?.[Number(e.target.dataset.metaFieldIndex)];if(f){f.selected=e.target.checked;row.selected=row.fields.some(f=>f.selected);}}else if(e.target.dataset.metaChoice!==undefined){row.choice=Number(e.target.value);row.selected=row.choice>=0;}else row.selected=e.target.checked;
      if(metadataMode==="catalog"&&!metadataSave())metadataStatus("Selection could not be saved locally.");
      renderMetadataEnrichment();
    });
    byId("libraryMetadataApply").addEventListener("click",applyMetadataSelections);
    const invalidateExport=()=>{metadataAIBatch=[];metadataAISeen.clear();byId("libraryMetadataPrompt").value="";};
    byId("libraryResearchScope").addEventListener("change",()=>{invalidateExport();renderResearchSelection();});
    for(const id of ["libraryResearchMedia","libraryResearchSize","libraryResearchSelection","libraryResearchFields","libraryResearchReviewed"])byId(id).addEventListener("change",invalidateExport);
    byId("libraryResearchFields").innerHTML=RESEARCH_FIELDS.map(k=>'<label><input type="checkbox" value="'+k+'" '+(k==="description"||METADATA_GROUPS.includes(k)?"checked":"")+'> '+esc(RESEARCH_LABELS[k])+'</label>').join("");
    byId("libraryResearchDownload").addEventListener("click",()=>{
      const data=metadataAIBatch.length&&metadataAIroot===app.getState()?{schema:"life-rpg-book-research-v2",vocabulary:Object.fromEntries(METADATA_GROUPS.map(k=>[k,window.LifeRPGBookJournal?.tagPool?.(app.getState(),k)||[]])),books:metadataAIBatch.map(({identity,...row})=>row)}:prepareMetadataAI(false);
      if(!data?.books.length){metadataStatus("No books in this batch.");return;}
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="life-rpg-book-research.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    byId("libraryResearchFile").addEventListener("change",async e=>{
      const file=e.target.files?.[0];if(!file)return;
      if(file.size>3000000){metadataStatus("JSON file exceeds 3 MB.");e.target.value="";return;}
      try{byId("libraryMetadataAIInput").value=await file.text();byId("libraryMetadataPreviewAI").click();}catch{metadataStatus("Could not read the file.");}finally{e.target.value="";}
    });
    byId("libraryMetadataPrepare").addEventListener("click",()=>prepareMetadataAI(false));
    byId("libraryMetadataNextAI").addEventListener("click",()=>prepareMetadataAI(true));
    byId("libraryMetadataRetryAI").addEventListener("click",()=>{const m=metadataState();if(window.confirm("Reset reviewed research batches? Existing metadata and tags stay untouched.")){m.aiDone={};m.aiCursor=0;metadataSave();prepareMetadataAI(false);}});
    byId("libraryMetadataCopy").addEventListener("click",async()=>{if(!byId("libraryMetadataPrompt").value)prepareMetadataAI(false);try{await navigator.clipboard.writeText(byId("libraryMetadataPrompt").value);metadataStatus("Prompt copied.");}catch{byId("libraryMetadataPrompt").select();metadataStatus("Copy the selected prompt manually.");}});
    byId("libraryMetadataPreviewAI").addEventListener("click",()=>{
      if(metadataAIroot!==app.getState()){metadataAIBatch=[];metadataAIroot=app.getState();}
      const result=metadataAIResults(byId("libraryMetadataAIInput").value,metadataAIBatch,metadataAIroot);
      metadataAIPreview=result.rows;metadataPage=0;metadataStatus(result.error);renderMetadataEnrichment();
    });
  }

  function catalogLabel(provider) {
    return ({ openlibrary: "Open Library", googlebooks: "Google Books", wikidata: "Wikidata", jikan: "Manga catalog" })[provider] || "Catalog";
  }

  function bulkImportPrompt() {
    return [
      "Help me prepare multiple books for my Life RPG Library. I may give you book recommendations, a list, screenshots, ISBNs, or series names. If I ask for a complete series, research all its published volumes in the correct reading order.",
      "Verify title, author, matching edition page count, series name, volume number and ISBN using reliable publisher or author sources and book catalogs. Leave uncertain fields blank. Never invent books, ISBNs or page counts. Preserve each book’s original title. Do not infer ownership: use owned or unowned only when I say so. Use kindle, physical, ku, borrowed, audio, online or other for format only if known.",
      "Add spoiler-free genre/trope tags and character types if reliably supported. Reuse the existing tag vocabulary below instead of inventing synonyms. For character types, use the base tag for unspecified characters or add (MMC) / (FMC) when explicitly known. Use English tags separated by commas. Leave uncertain tags blank.",
      window.LifeRPGBookJournal?.tagVocabulary?.()||"",
      "Return only raw pipe-separated lines, one book per line. No headings, Markdown table, code fences, bullets, citations or explanations. Keep empty columns in place. Use these exact 15 columns:",
      "Title | Author | Pages | Series | Volume | ISBN | Ownership | Format | Tags | Character types | Relationship dynamics | World & setting | Reading experience | Media type | Reading status",
      "Media type: book, manga, manhwa, webtoon or fanfiction. Reading status: want, reading, paused, finished or dnf. Use what I say for each item or group, independently of ownership; owning a book does not mean I have read it. Leave unknown status or media type blank. If I have not supplied the list yet, ask me for it first."
    ].join("\n\n");
  }

  function bindCatalogImport() {
    byId("bookCatalogTab")?.addEventListener("click", () => setBulkMode("catalog"));
    byId("bookPasteTab")?.addEventListener("click", () => setBulkMode("paste"));
    byId("bookCatalogFind")?.addEventListener("click", () => runBulkSearch(false));
    byId("bookSeriesFind")?.addEventListener("click", () => runBulkSearch(true));
    byId("bookCatalogQuery")?.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); runBulkSearch(false); }
    });
    byId("bookCatalogSeries")?.addEventListener("input", renderBulkPreview);
    byId("bookCatalogAuthor")?.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();runBulkSearch(false);}});
    byId("bookBulkFile")?.addEventListener("change", async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      const message = byId("bookPasteStatus");
      try {
        if (file.size > 2_000_000) throw Error("File too large");
        const content = await file.text();
        if (!els.bulkDialog?.open) return;
        els.bulkText.value = content;
        bulkDecisions.clear();
        byId("bookBulkFillMissing").checked = true;
        const formats = new Set(parseBulkText(content).map(entry => entry.source).filter(Boolean));
        if (formats.size === 1) els.bulkSource.value = [...formats][0];
        renderBulkPreview();
        message.textContent = "File loaded. Review any possible duplicates before importing.";
      } catch { message.textContent = "Could not read the file. Use a UTF-8 TSV or text file under 2 MB."; }
      event.target.value = "";
    });
    byId("bookBulkOwnership")?.addEventListener("change", renderBulkPreview);
    byId("bookBulkReview")?.addEventListener("change", event => {
      const choice = event.target.closest("[data-review-key]");
      if (!choice) return;
      bulkDecisions.set(choice.dataset.reviewKey, choice.value);
      renderBulkPreview();
    });
    byId("bookBulkFillMissing")?.addEventListener("change",()=>{renderBulkRows();renderBulkPreview();});
    byId("bookBulkCopyPrompt")?.addEventListener("click", async () => {
      setBulkMode("paste");
      const details=byId("bookBulkPromptDetails"), field=byId("bookBulkPromptText"), message=byId("bookPasteStatus");
      details.open=true;
      field.value=bulkImportPrompt();
      field.focus();
      field.select();
      try {
        await navigator.clipboard.writeText(field.value);
        message.textContent="Prompt copied. Paste it into any ChatGPT chat, then paste the resulting book list here.";
      } catch {
        message.textContent="Select and copy the prompt manually.";
      }
    });
    byId("bookCatalogCopyPrompt")?.addEventListener("click",async()=>{
      const query=String(byId("bookCatalogQuery")?.value||"").trim(),author=String(byId("bookCatalogAuthor")?.value||"").trim();
      const prompt="Research the following books or series using reliable author/publisher sources and edition metadata: "+[query,author].filter(Boolean).join(" by ")+". Find all published volumes of the intended series, not unrelated series. Output ONLY one line per book, with six pipe-separated columns: Title | Author | Pages | Series | Volume number | ISBN. Leave unknown fields blank. Do not invent page counts or volumes; use matching editions.";
      try {await navigator.clipboard.writeText(prompt);byId("bookPasteStatus").textContent="Research prompt copied. Paste the resulting lines here.";}
      catch {byId("bookPasteStatus").textContent="Clipboard unavailable. Use the six-column format shown above.";}
    });
    byId("bookCatalogSeriesMatches")?.addEventListener("click", event => {
      const match = event.target.closest("[data-series-match]");
      if (match) loadSeriesMembers(Number(match.dataset.seriesMatch));
    });
    byId("bookCatalogRows")?.addEventListener("input", event => {
      const input = event.target.closest("[data-catalog-field]");
      if (!input) return;
      const row = bulkRows[Number(input.dataset.row)];
      if (!row) return;
      const field = input.dataset.catalogField;
      if (field === "selected") row.selected = input.checked;
      else if (field === "totalPages") { row.totalPages = safePositive(input.value); row.pageCountApprox = false; }
      else if (["title", "author", "series", "seriesNumber"].includes(field)) row[field] = input.value;
      renderBulkPreview();
    });
    byId("bookCatalogRows")?.addEventListener("keydown", event => {
      if (event.key === "Enter" && event.target.tagName === "INPUT") event.preventDefault();
    });
    byId("bookCatalogSelectAll")?.addEventListener("click", () => {
      bulkRows.forEach(row => { if (!alreadyInLibrary(row)||maySelectExisting()) row.selected = true; });
      renderBulkRows();
    });
    byId("bookCatalogClear")?.addEventListener("click", () => {
      bulkRows.forEach(row => { row.selected = false; });
      renderBulkRows();
    });
    byId("bookCatalogEnrich")?.addEventListener("click", enrichSelectedBooks);
    els.bulkDialog?.addEventListener("close", () => { if (!els.bulkDialog.open) cancelBulkSearch(); });
  }

  function setBulkMode(mode) {
    cancelBulkSearch();
    bulkMode = mode;
    byId("bookCatalogPane")?.classList.toggle("hidden", mode !== "catalog");
    byId("bookPastePane")?.classList.toggle("hidden", mode !== "paste");
    byId("bookCatalogTab")?.setAttribute("aria-pressed", String(mode === "catalog"));
    byId("bookPasteTab")?.setAttribute("aria-pressed", String(mode === "paste"));
    renderBulkPreview();
  }

  function setBulkMessage(message) {
    const status = byId("bookCatalogStatus");
    if (status) status.textContent = message;
  }

  function setBulkBusy(busy) {
    for (const id of ["bookCatalogFind", "bookSeriesFind", "bookCatalogEnrich", "bookCatalogSelectAll", "bookCatalogClear"]) {
      const button = byId(id); if (button) button.disabled = busy;
    }
    byId("bookCatalogRows")?.querySelectorAll("input").forEach(input => { input.disabled = busy || input.dataset.existing === "true"; });
    byId("bookCatalogSeriesMatches")?.querySelectorAll("button").forEach(button => { button.disabled = busy; });
    renderBulkPreview();
  }

  function cancelBulkSearch() {
    bulkController?.abort();
    bulkController = null;
    setBulkBusy(false);
  }

  function startBulkSearch() {
    cancelBulkSearch();
    const controller = new AbortController();
    bulkController = controller;
    setBulkBusy(true);
    return controller;
  }

  function finishBulkSearch(controller) {
    if (bulkController === controller) cancelBulkSearch();
  }

  function existingLibraryBook(row) {
    if(window.LifeRPGLibraryDuplicates)return duplicateCandidates(row,app.getState().bookLibrary?.items||[]).exact;
    return (app.getState().bookLibrary?.items || []).find(book => (book.kind || "book") === "book" &&
      (sameCatalogWork(row, book) || duplicateKey(row.title, row.author) === duplicateKey(book.title, book.author)));
  }
  function alreadyInLibrary(row) { return Boolean(existingLibraryBook(row)); }
  function maySelectExisting() { return Boolean(byId("bookBulkFillMissing")?.checked); }


  function selectedBulkEntries() {
    const shared = String(byId("bookCatalogSeries")?.value || "").trim();
    return bulkRows.filter(row => row.selected && String(row.title || "").trim() && (!alreadyInLibrary(row)||maySelectExisting())).map(row => ({
      ...row, title: String(row.title).trim(), author: String(row.author || "").trim(),
      series: shared || row.series || "", seriesNumber: String(row.seriesNumber || "").trim()
    }));
  }

  function addBulkCandidates(items, selectMembers = false) {
    // Preserve selected rows across repeated searches. New results never replace edits.
    if (!selectMembers) bulkRows = bulkRows.filter(row => row.selected).map(row=>({...row,previous:true}));
    for (const candidate of items) {
      if (!candidate.title) continue;
      const former = bulkRows.find(row => (sameCatalogWork(row, candidate) || duplicateKey(row.title, row.author) === duplicateKey(candidate.title, candidate.author))
        && (selectMembers || !row.totalPages || !candidate.totalPages || row.totalPages === candidate.totalPages));
      if (former) {
        former.previous=false;
        if (selectMembers) {
          former.series ||= candidate.series;
          former.seriesNumber ||= candidate.seriesNumber;
          former.author ||= candidate.author;
          former.selected = !alreadyInLibrary(former)||maySelectExisting();
        }
        continue;
      }
      bulkRows.push({ ...candidate, selected: selectMembers && (!alreadyInLibrary(candidate)||maySelectExisting()) });
    }
    if (selectMembers) bulkRows.sort((a, b) => Number(a.previous||false)-Number(b.previous||false) || Number(b.selected) - Number(a.selected) || (Number(a.seriesNumber) || Infinity) - (Number(b.seriesNumber) || Infinity));
    renderBulkRows();
  }

  function renderBulkRows() {
    const host = byId("bookCatalogRows");
    if (!host) return;
    host.innerHTML = bulkRows.map((row, i) => {
      const existing = alreadyInLibrary(row);
      const locked=existing&&!maySelectExisting();
      const cover = safeCoverUrl(row.coverUrl);
      const field = (name, label, value, type = "text") =>
        `<label>${label}<input type="${type}" ${type === "number" ? 'min="1" step="1"' : ""} data-row="${i}" data-catalog-field="${name}" value="${escAttr(value ?? "")}" ${existing ? 'data-existing="true" disabled' : ""}></label>`;
      return `<article class="book-catalog-row">
        <label class="book-catalog-check"><input type="checkbox" data-row="${i}" data-catalog-field="selected" ${row.selected && !locked ? "checked" : ""} ${locked ? 'data-existing="true" disabled' : ""}><span>${existing ? (locked ? "Already in library" : "Fill missing details only") : row.previous ? "Selected in an earlier search" : "Import"}</span></label>
        <div class="book-catalog-cover">${cover ? `<img src="${escAttr(cover)}" alt="" loading="lazy">` : "📖"}</div>
        <div class="book-catalog-fields">
          ${field("title", "Title", row.title)}
          ${field("author", "Author", row.author)}
          ${field("series", "Series", row.series)}
          <div class="book-catalog-detail-fields">${field("totalPages", row.pageCountApprox ? "Pages (approx.)" : "Pages", row.totalPages, "number")}${field("seriesNumber", "Volume / book no.", row.seriesNumber)}</div>
          <small>${esc([catalogLabel(row.provider), row.language, row.series ? "Series: " + row.series : "", row.isbn ? "ISBN " + row.isbn : ""].filter(Boolean).join(" · "))}</small>
        </div>
      </article>`;
    }).join("");
    setBulkBusy(Boolean(bulkController));
  }

  async function findSeriesEntities(query, signal) {
    const requests = ["en", "de"].map(language => {
      const params = new URLSearchParams({ action: "wbsearchentities", search: query, language, uselang: language, type: "item", limit: "8", format: "json", origin: "*" });
      return catalogJson("https://www.wikidata.org/w/api.php?" + params, signal);
    });
    const results = await Promise.allSettled(requests);
    if (results.every(r => r.status === "rejected")) throw new Error("Series index unavailable");
    const seen = new Set();
    return results.flatMap(r => r.status === "fulfilled" && Array.isArray(r.value.search) ? r.value.search : [])
      .filter(item => /^Q\d+$/.test(item.id) && item.label && /book series|novel series|literary series|trilogy|buchreihe|romanreihe|romanzyklus|trilogie|series of novels/i.test(item.description||"") && !seen.has(item.id) && seen.add(item.id))
      .map(item => ({ id: item.id, name: String(item.label), description: String(item.description || "") }))
      .sort((a, b) => Number(/series|trilogy|reihe|romanzyklus|trilogie/i.test(b.description)) - Number(/series|trilogy|reihe|romanzyklus|trilogie/i.test(a.description))).slice(0, 10);
  }

  function renderSeriesMatches() {
    const host = byId("bookCatalogSeriesMatches");
    if (!host) return;
    host.innerHTML = bulkSeriesMatches.length ? '<p class="muted">Choose the series entry that matches your books:</p>' + bulkSeriesMatches.map((item, i) =>
      `<button type="button" class="secondary-button book-catalog-series-match" data-series-match="${i}"><strong>${esc(item.name)}</strong><small>${esc(item.description || "Wikidata entry")}</small></button>`).join("") : "";
  }

  async function runBulkSearch(seriesSearch) {
    const typedQuery = String(byId("bookCatalogQuery")?.value || "").trim();
    const author=String(byId("bookCatalogAuthor")?.value||"").trim();
    const query=typedQuery||author;
    if (query.length < 2) { setBulkMessage("Enter a title, author, ISBN or series name first."); return; }
    const controller = startBulkSearch();
    bulkRows=bulkRows.filter(row=>row.selected).map(row=>({...row,previous:true}));renderBulkRows();
    bulkSeriesMatches = []; renderSeriesMatches();
    setBulkMessage(seriesSearch ? "Looking for series and possible volumes…" : "Searching both book catalogs…");
    try {
      const [catalog, series] = await Promise.allSettled([
        searchBookCatalogs(query, controller.signal, {author,seriesSearch,authorOnly:!typedQuery&&Boolean(author)}),
        seriesSearch ? findSeriesEntities(query, controller.signal) : Promise.resolve([])
      ]);
      if (bulkController !== controller) return;
      bulkSeriesMatches = series.status === "fulfilled" ? series.value : [];
      const items = catalog.status === "fulfilled" ? catalog.value.items : [];
      if(seriesSearch) {
        const ids=new Set();
        for(const item of items) {
          if(item.seriesId&&item.series&&catalogNorm(item.series)===catalogNorm(query)&&!ids.has(item.seriesId)) {
            ids.add(item.seriesId);bulkSeriesMatches.unshift({id:item.seriesId,name:item.series,source:"googlebooks",description:"Linked Google Books series"+(item.author?" · "+item.author:"")});
          }
        }
      }
      renderSeriesMatches();
      addBulkCandidates(items);
      const note = catalog.status === "rejected" || catalog.value?.failed?.length || series.status === "rejected" ? " Some sources are unavailable; you can retry." : "";
      if (seriesSearch) {
        const confirmed=items.filter(item=>item.series&&catalogNorm(item.series)===catalogNorm(query)&&(!author||authorMatches(item.author,author)));
        if(confirmed.length) addBulkCandidates(confirmed,true);
        setBulkMessage((bulkSeriesMatches.length ? "Choose the matching series entry above. " : "No linked series entry found. ") +
          `${confirmed.length} catalog volumes explicitly match the series; ${items.length} catalog candidates. Author-only matches are not assumed to belong to the series. Earlier selections are marked separately.`+note);
      } else setBulkMessage(`${items.length} matches. Select books to keep them in your batch while you search for more.` + note);
      renderBulkPreview();
    } finally { finishBulkSearch(controller); }
  }

  async function fetchSeriesMembers(series, signal) {
    if(series.source==="googlebooks") {
      const params=new URLSearchParams({series_id:series.id,page_size:"100"});
      const data=await catalogJson("https://www.googleapis.com/books/v1/series/membership/get?"+params,signal,15000);
      return (Array.isArray(data.member)?data.member:[]).map(mapGoogleBook).filter(item=>item.title).map(item=>({...item,series:item.series||series.name}));
    }
    if (!/^Q\d+$/.test(series.id)) return [];
    // P179 = part of the series, P1545 = series ordinal. A catalog's linked
    // members may be incomplete; never infer series length or ordinals.
    const query = `SELECT ?work ?workLabel ?ordinal ?authorLabel ?pages WHERE {
      ?work p:P179 ?membership . ?membership ps:P179 wd:${series.id} .
      OPTIONAL { ?membership pq:P1545 ?ordinal . }
      OPTIONAL { ?work wdt:P50 ?author . }
      OPTIONAL { ?work wdt:P1104 ?pages . }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en,de". }
    } LIMIT 250`;
    const params = new URLSearchParams({ query, format: "json" });
    const data = await catalogJson("https://query.wikidata.org/sparql?" + params, signal, 22000);
    return mapSeriesMembers(data?.results?.bindings, series);
  }

  function mapSeriesMembers(bindings, series) {
    const map = new Map();
    for (const row of Array.isArray(bindings) ? bindings : []) {
      const id = String(row.work?.value || "").match(/\/Q\d+$/)?.[0]?.slice(1);
      const title = String(row.workLabel?.value || "").trim();
      if (!id || !title || /^Q\d+$/.test(title)) continue;
      const item = map.get(id) || { provider: "wikidata", key: id, title, author: "", totalPages: null, pageCountApprox: false, series: series.name, seriesNumber: String(row.ordinal?.value || ""), authors: new Set(), pages: new Set() };
      const author = String(row.authorLabel?.value || "").trim();
      if (author && !/^Q\d+$/.test(author)) item.authors.add(author);
      if (safePositive(row.pages?.value)) item.pages.add(Number(row.pages.value));
      map.set(id, item);
    }
    return [...map.values()].map(({ authors, pages, ...item }) => ({ ...item, author: [...authors].join(", "), totalPages: pages.size === 1 ? [...pages][0] : null, pageCountApprox: pages.size === 1 }))
      .sort((a, b) => (Number(a.seriesNumber) || Infinity) - (Number(b.seriesNumber) || Infinity) || a.title.localeCompare(b.title));
  }

  async function loadSeriesMembers(index) {
    const series = bulkSeriesMatches[index];
    if (!series) return;
    const controller = startBulkSearch();
    setBulkMessage("Loading linked series volumes…");
    try {
      const items = await fetchSeriesMembers(series, controller.signal);
      if (bulkController !== controller) return;
      const author=String(byId("bookCatalogAuthor")?.value||"").trim();
      const matching=author?items.filter(item=>authorMatches(item.author,author)):items;
      if (matching.length) {
        addBulkCandidates(matching, true);
        setBulkMessage(`${matching.length} linked volumes selected, except books already in your library. Check the list; it may be incomplete. Find missing pages before importing if needed.`);
      } else {
        setBulkMessage("No linked volumes available for this entry. Search by series name or author and select the catalog candidates manually.");
      }
    } catch (error) {
      if (bulkController === controller) setBulkMessage("Series index temporarily unavailable. The book catalog candidates remain available below.");
    } finally { finishBulkSearch(controller); }
  }

  function exactPageMatch(row, results) {
    const title = titleIdentity(row.title), author = catalogNorm(row.author);
    const matches = results.filter(candidate => candidate.totalPages && (
      (row.isbn && candidate.isbn === row.isbn) || (author && titleIdentity(candidate.title) === title && catalogNorm(candidate.author) === author)));
    return matches.find(item => !item.pageCountApprox) || matches[0] || null;
  }

  async function enrichSelectedBooks() {
    const pending = bulkRows.filter(row => row.selected && (!row.totalPages || !row.series) && row.title && row.author && !alreadyInLibrary(row)).slice(0, 12);
    if (!pending.length) { setBulkMessage("Select books with missing pages or series and a known author first."); return; }
    const controller = startBulkSearch();
    let updated = 0;
    try {
      for (let i = 0; i < pending.length; i++) {
        if (bulkController !== controller) return;
        const row = pending[i];
        setBulkMessage(`Checking edition details for ${i + 1} of ${pending.length}…`);
        try {
          const result = await searchBookCatalogs(row.isbn || row.title, controller.signal, row);
          if (bulkController !== controller) return;
          const match = result.items.find(item=>sameCatalogWork(row,item)) || exactPageMatch(row,result.items);
          const enriched = await enrichCatalogMetadata(match || row, controller.signal);
          if(bulkController!==controller) return;
          const missing=(!row.totalPages&&enriched.totalPages)||(!row.series&&enriched.series);
          if (!row.totalPages && enriched.totalPages) {row.totalPages=enriched.totalPages;row.pageCountApprox=!row.isbn||enriched.pageCountApprox;}
          if(!row.series&&enriched.series) {row.series=enriched.series;row.seriesNumber ||= enriched.seriesNumber;}
          row.coverUrl ||= enriched.coverUrl;
          if(missing) updated++;
        } catch { /* Leave unknown values empty. */ }
        if (i < pending.length - 1) await new Promise(resolve => setTimeout(resolve, 1100));
      }
      if (bulkController === controller) {
        renderBulkRows();
        setBulkMessage(`Filled missing page or series details for ${updated} of ${pending.length} books. Edition counts may differ; unknown values stay blank. You can run this again for remaining selections.`);
      }
    } finally { finishBulkSearch(controller); }
  }

  function openBulkDialog() {
    if (!els.bulkDialog || !els.bulkForm) return;
    els.bulkForm.reset();
    const promptField=byId("bookBulkPromptText");
    if(promptField)promptField.value=bulkImportPrompt();
    const promptDetails=byId("bookBulkPromptDetails");
    if(promptDetails)promptDetails.open=false;
    const pasteStatus=byId("bookPasteStatus");
    if(pasteStatus)pasteStatus.textContent="";
    if (els.bulkStatus) els.bulkStatus.value = "want";
    if (els.bulkRole) els.bulkRole.value = "fun";
    if (els.bulkSource) els.bulkSource.value = "physical";
    cancelBulkSearch();
    bulkRows = []; bulkSeriesMatches = []; bulkDecisions.clear(); renderSeriesMatches();
    setBulkMode("catalog");
    setBulkMessage("");
    renderBulkRows();
    renderBulkPreview();
    showLibraryDialog(els.bulkDialog);
    window.setTimeout(() => byId("bookCatalogQuery")?.focus(), 20);
  }

  function closeBulkDialog() {
    cancelBulkSearch();
    els.bulkDialog?.close();
  }

  function parseBulkText(value) {
    const lines=String(value||"").replace(/^\uFEFF/,"").split(/\r?\n/).filter(line=>line.trim());
    return lines.flatMap(line=>{
      let p;
      if(line.includes("\t")) p=line.split("\t").map(x=>x.trim());
      else if(line.includes("|")) {
        p=line.split("|").map(x=>x.trim());
        // Markdown table delimiters and separator rows are not book data.
        if(line.startsWith("|")) p.shift(); if(line.endsWith("|")) p.pop();
      } else {
        const parts=line.split(/\s+—\s+/);
        p=[parts[0]?.trim(),parts.slice(1).join(" — ").trim()];
      }
      if(!p[0]||/^```/.test(p[0])||/^:?-{2,}:?$/.test(p[0])||(/^(?:title|titel)$/i.test(p[0])&&/^(?:author|autor(?:in)?)$/i.test(p[1]||""))) return [];
      const meta=extractBookSeries(p[0],"",p[3]||"");
      const pages=safePositive(String(p[2]||"").replace(/\s*(?:pages|seiten)$/i,""));
      const tagsAt=index=>String(p[index]||"").split(",").map(tag=>tag.trim()).filter(tag=>tag&&tag.length<=100).slice(0,30);
      const journalTags={tags:tagsAt(8),tagGroups:{character:tagsAt(9),relationship:tagsAt(10),setting:tagsAt(11),experience:tagsAt(12)}};
      const explicitKind=String(p[13]||"").toLowerCase();
      const mediumTags=[...new Set(journalTags.tags.map(t=>t.toLowerCase()).filter(t=>t!=="book"&&Object.hasOwn(KINDS,t)))];
      const kind=Object.hasOwn(KINDS,explicitKind)?explicitKind:mediumTags.length===1?mediumTags[0]:"";
      const rawStatus=String(p[14]||"").toLowerCase();
      const aliases={"read":"finished","want to read":"want","unread":"want","currently reading":"reading","did not finish":"dnf"};
      const status=Object.hasOwn(STATUSES,rawStatus)?rawStatus:Object.hasOwn(aliases,rawStatus)?aliases[rawStatus]:"";
      return [{kind,status,journalTags,title:meta.title,author:p[1]||"",totalPages:pages&&Number.isInteger(pages)?pages:null,series:meta.name,seriesNumber:String(p[4]||meta.number||"").slice(0,12),isbn:normalizeIsbn(p[5]),ownership:Object.hasOwn(OWNERSHIP,String(p[6]||"").toLowerCase())?String(p[6]).toLowerCase():"",source:Object.hasOwn(SOURCES,String(p[7]||"").toLowerCase())?String(p[7]).toLowerCase():"",pageCountApprox:Boolean(pages),coverUrl:normalizeIsbn(p[5])?"https://covers.openlibrary.org/b/isbn/"+normalizeIsbn(p[5])+"-M.jpg":""}];
    });
  }

  function parseBulkLines() { return parseBulkText(els.bulkText?.value); }

  function importOwnership(book, entry, defaultOwnership = "unknown", defaultSource = "physical") {
    const incoming = entry.ownership || defaultOwnership;
    const source = entry.source || defaultSource;
    let changed = false;
    if (incoming === "owned" && (book.ownership !== "owned" || source === "kindle" && book.ownedSource !== "kindle")) {
      book.ownership = "owned"; book.ownedSource = source; changed = true;
    } else if (incoming === "unowned" && (!book.ownership || book.ownership === "unknown") && book.status !== "owned") {
      book.ownership = "unowned"; changed = true;
    }
    if (changed) book.updatedAt = Date.now();
    return changed;
  }

  function duplicateCandidates(entry, items) {
    if(window.LifeRPGLibraryDuplicates){
      const matches=window.LifeRPGLibraryDuplicates.candidates(entry,items),exact=matches.filter(m=>m.exact);
      return {exact:exact.length===1&&matches.length===1?exact[0].book:null,candidates:matches.length===1&&exact.length===1?[]:matches.map(m=>m.book),matches};
    }
    const books = items.filter(book => !entry.kind || (book.kind || "book") === entry.kind || (book.kind || "book") === "book" || Boolean(entry.isbn && normalizeIsbn(book.isbn) === normalizeIsbn(entry.isbn)));
    const exact = books.filter(book => sameCatalogWork(book, entry) || Boolean(book.author && entry.author && duplicateKey(book.title, book.author) === duplicateKey(entry.title, entry.author)));
    if (exact.length) return { exact: exact.length === 1 ? exact[0] : null, candidates: exact.length > 1 ? exact : [] };
    const t = titleIdentity(entry.title);
    const candidates = books.filter(book => {
      const b = titleIdentity(book.title);
      if (!t || !b || Math.abs(t.length-b.length) > 4) return false;
      const authorOK = !entry.author || !book.author || authorMatches(entry.author, book.author) || authorMatches(book.author, entry.author);
      return authorOK && (t === b || t.length >= 8 && b.length >= 8 && editDistance(t,b) <= Math.min(3, Math.max(1, Math.floor(Math.max(t.length,b.length)/10))));
    });
    return {exact:null,candidates};
  }

  function reviewKey(entry) { return JSON.stringify([entry.title, entry.author, entry.isbn || "",entry.kind||"",entry.seriesNumber||""]); }
  function reviewEntries(entries, items) {
    return entries.map(entry => ({ entry, ...duplicateCandidates(entry, items), key: reviewKey(entry) }));
  }
  function renderBulkReview(reviews) {
    const host = byId("bookBulkReview");
    const pending = reviews.filter(row => row.candidates.length||row.exact);
    const known = reviews.filter(row => row.exact).length;
    const unresolved = pending.filter(row => !row.exact&&!["new","skip",...row.candidates.map(book=>book.id)].includes(bulkDecisions.get(row.key))).length;
    if (host) host.innerHTML = (known ? `<p>${known} existing match(es) · reading records preserved.</p>` : "") +
      (pending.length ? "<h3>Review possible duplicates</h3>" : "") + pending.map(row => {
        const decision = bulkDecisions.get(row.key) || row.exact?.id || "";
        const option = (value,label) => `<option value="${escAttr(value)}" ${value===decision?"selected":""}>${esc(label)}</option>`;
        return `<label class="book-duplicate-review"><strong>${esc(row.entry.title)} — ${esc(row.entry.author)}</strong><select data-review-key="${escAttr(row.key)}">${option("","Choose what to do")}${[...(row.exact?[row.exact]:[]),...row.candidates].map(book=>option(book.id,"Fill missing: "+book.title+" — "+(book.author||"unknown author")+" · "+(row.matches?.find(m=>m.book.id===book.id)?.reasons?.join(", ")||STATUSES[book.status]?.label||book.status))).join("")}${option("new","Different book — add a new entry")}${option("skip","Skip this import row")}</select></label>`;
      }).join("");
    return unresolved;
  }

  function fillMissingBookDetails(book, entry) {
    let changed=false;
    const set=(key,value)=>{if(!book[key]&&value){book[key]=value;changed=true;}};
    if(!book.totalPages&&safePositive(entry.totalPages)&&Number(entry.totalPages)>=Number(book.currentPage||0)){
      book.totalPages=safePositive(entry.totalPages);book.catalogPageCountApprox=Boolean(entry.pageCountApprox);changed=true;
    }
    if(!book.series&&entry.series) set("series",entry.series);
    if(book.series&&entry.series&&seriesKey(book.series)===seriesKey(entry.series)) set("seriesNumber",entry.seriesNumber);
    set("author",entry.author);set("isbn",entry.isbn);set("coverUrl",safeCoverUrl(entry.coverUrl));
    if(changed) book.updatedAt=Date.now();
    return changed;
  }

  function renderBulkPreview() {
    if (!els.bulkPreview) return;
    const entries = bulkMode === "catalog" ? selectedBulkEntries() : parseBulkLines();
    const status = STATUSES[els.bulkStatus?.value] || STATUSES.want;
    const role = ROLES[els.bulkRole?.value] || ROLES.fun;
    const source = SOURCES[els.bulkSource?.value] || SOURCES.physical;
    const reviews = reviewEntries(entries, model().items);
    const unresolved = renderBulkReview(reviews);
    if (bulkMode === "catalog") {
      els.bulkPreview.innerHTML = `<strong>${entries.length} selected</strong><span>${status.icon} ${status.label} · ${role.icon} ${role.label} · ${source.icon} ${source.label}</span>`;
      byId("bookBulkSubmit").textContent = "Import selected books";
      byId("bookBulkSubmit").disabled = !entries.length || Boolean(bulkController) || Boolean(unresolved);
      return;
    }
    byId("bookBulkSubmit").textContent = "Add all books";
    byId("bookBulkSubmit").disabled = !entries.length || Boolean(unresolved);
    els.bulkPreview.innerHTML = entries.length
      ? `<strong>${entries.length} book${entries.length === 1 ? "" : "s"} ready</strong><span>${entries.filter(e=>e.kind).length} with media type · ${entries.filter(e=>e.status).length} with reading status</span><small>Explicit row values win; defaults apply only to blank fields. Existing matches keep their reading status and media type.</small>`
      : `<strong>Paste one title per line.</strong><span>You can categorize the whole batch once instead of filling out a database row by row.</span>`;
  }

  function saveBulkBooks(event) {
    event.preventDefault();
    const entries = bulkMode === "catalog" ? selectedBulkEntries() : parseBulkLines();
    if (!entries.length || bulkController) return;
    const library = model();
    const defaultStatus = Object.hasOwn(STATUSES,els.bulkStatus?.value) ? els.bulkStatus.value : "want";
    const role = ROLES[els.bulkRole?.value] ? els.bulkRole.value : "fun";
    const source = SOURCES[els.bulkSource?.value] ? els.bulkSource.value : "physical";

    const reviews = reviewEntries(entries, library.items);
    if (renderBulkReview(reviews)) return;
    const defaultOwnership = byId("bookBulkOwnership")?.value || "unknown";
    const now = Date.now();
    let added = 0;
    let skipped = 0;
    let enriched = 0;
    const addedBooks = [];

    entries.forEach((entry, index) => {
      const review = reviews[index], decision = bulkDecisions.get(review.key);
      if (decision === "skip") { skipped++; return; }
      const currentMatch=duplicateCandidates(entry,library.items);
      if(!decision&&!review.exact&&!currentMatch.exact&&currentMatch.candidates.length){skipped++;return;}
      const existing = decision==="new"?null:(decision?library.items.find(book=>book.id===decision):review.exact||currentMatch.exact);
      if (existing) {
        const enrich=maySelectExisting()||Boolean(decision&&decision!=="new"&&decision!=="skip");
        const details = enrich && fillMissingBookDetails(existing,entry);
        const possession = importOwnership(existing,entry,(entry.status||defaultStatus)==="owned"?"owned":defaultOwnership,source);
        const tags=enrich && window.LifeRPGBookJournal?.mergeCatalogTags?.(app.getState(),existing,entry.journalTags);
        if (details || possession || tags) enriched++; else skipped++;
        return;
      }
      const kind=entry.kind || byId("bookBulkKind")?.value || "book";
      const status=(entry.status || defaultStatus)==="owned" && (entry.ownership||defaultOwnership)==="unowned"?"want":entry.status || defaultStatus;
      const book = {
        id: makeId("book"), kind, title: entry.title, author: entry.author, status, role, source: entry.source || source,
        ownership: "unknown",
        totalPages: safePositive(entry.totalPages), currentPage: status === "finished" ? safePositive(entry.totalPages) || 0 : 0, series: entry.series || "", seriesNumber: entry.seriesNumber || "", seriesTotal: null, continueSeries: false,
        preferredGoal: "auto", notes: "", coverUrl: safeCoverUrl(entry.coverUrl), isbn: entry.isbn || "", publishYear: safePositive(entry.publishYear), publisher: entry.publisher || "", language: entry.language || "",
        catalogProvider: entry.provider || "", catalogKey: entry.key || "", catalogUpdatedAt: entry.provider ? now : null, catalogPageCountApprox: Boolean(entry.pageCountApprox),
        createdAt: now + index, updatedAt: now + index,
        historicalStatus: true, startedAt: null, finishedAt: null, lastReadAt: null
      };
      importOwnership(book,entry,entry.ownership ? defaultOwnership : status === "owned" ? "owned" : defaultOwnership,source);
      if(book.status==="owned"&&book.ownership==="unowned")book.status="want";
      library.items.push(book);
      window.LifeRPGBookJournal?.mergeCatalogTags?.(app.getState(),book,entry.journalTags);
      addedBooks.push(book);
      added += 1;
    });

    const stewardshipReward = window.LifeRPGStewardship?.rewardMany?.(addedBooks
      .map(book => ({ type: "book", id: book.id, label: book.title, fields: [book.title, book.author] })));

    const saved = persist("book-library-bulk-add");
    if (saved === false) {
      setBulkMessage("Local save failed. Entries are in memory; use the app’s save recovery/export before closing. Do not import them again.");
      showToast("Save needs attention", "Use the app’s save recovery/export before closing.");
      renderBulkRows();
      return;
    }
    closeBulkDialog();
    if (Number(stewardshipReward?.xp || 0) > 0 || Number(stewardshipReward?.storyEnergy || 0) > 0) app.renderAll?.();
    const baseDetail = [enriched ? `${enriched} existing books completed with missing metadata.` : "", skipped ? `${skipped} duplicates skipped.` : ""].filter(Boolean).join(" ") || "Categorized in one pass.";
    const upkeepText = window.LifeRPGStewardship?.statusText?.(stewardshipReward) || "";
    showToast(`${added} book${added === 1 ? "" : "s"} added`, [baseDetail, upkeepText].filter(Boolean).join(" · "));
  }

  // Classification is metadata, not a reading session or reward event.
  function applyClassification(book, patch, now=Date.now()) {
    let changed=false;
    const set=(key,value)=>{if(book[key]!==value){book[key]=value;changed=true;}};
    if(Object.hasOwn(KINDS,patch.kind))set("kind",patch.kind);
    if(Object.hasOwn(ROLES,patch.role))set("role",patch.role);
    if(!book.series&&typeof patch.series==="string"&&patch.series.trim())set("series",patch.series.trim());
    if(!book.seriesNumber&&typeof patch.seriesNumber==="string"&&/^\d{1,3}$/.test(patch.seriesNumber))set("seriesNumber",patch.seriesNumber);
    if(patch.reviewed===true&&!book.classificationReviewedAt)set("classificationReviewedAt",now);
    if(Object.hasOwn(OWNERSHIP,patch.ownership)){
      set("ownership",patch.ownership);
      set("ownedSource",patch.ownership==="owned"?(book.ownedSource||book.source):"");
    }
    if(!book.activeReread&&Object.hasOwn(STATUSES,patch.status)&&patch.status!==book.status){
      set("status",patch.status);set("historicalStatus",true);
    }
    if(book.status==="owned"&&book.ownership==="unowned")set("status","want");
    else if(book.status==="owned"&&book.ownership==="unknown")set("ownership","owned");
    if(changed)book.updatedAt=now;
    return changed;
  }

  // Explicit series are authoritative. Infer candidates only when the same
  // known author has at least two distinct numbered titles with a common stem.
  // Never infer that a numbered series is manga: the user chooses the medium.
  function classificationGroups(items){
    const map=new Map(), singles=[];
    const norm=value=>String(value||"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
    for(const book of items){
      const title=String(book.title||"").trim(),author=norm(book.author);
      const tail=title.match(/^(.+?)\s+(?:(?:vol(?:ume)?\.?|band|bd\.?|#)\s*)?\(?(\d{1,3})\)?$/i) ||
        title.match(/^(.+?)\s*[-–—:]\s*(?:(?:vol(?:ume)?\.?|band|bd\.?|#)\s*)?(\d{1,3})$/i);
      const stem=tail?.[1]?.replace(/\s*[-–—:,]\s*$/,"").trim()||"";
      const explicit=String(book.series||"").trim(),name=explicit||stem,key=norm(name);
      const number=String(book.seriesNumber||((!explicit||norm(stem)===key)&&tail?Number(tail[2]):""));
      if(!key||(!explicit&&(!author||!tail||Number(tail[2])<1))){singles.push(book);continue;}
      const groupKey=JSON.stringify([key,author]);
      const group=map.get(groupKey)||{key:groupKey,name,author:book.author||"",explicit:false,members:[]};
      if(explicit){group.name=explicit;group.explicit=true;}
      group.members.push({book,number});map.set(groupKey,group);
    }
    const groups=[];
    for(const g of map.values()){
      const distinct=new Set(g.members.map(m=>m.number).filter(Boolean));
      if(g.members.length<2||(!g.explicit&&distinct.size<2)){singles.push(...g.members.map(m=>m.book));continue;}
      g.members.sort((a,b)=>a.number.localeCompare(b.number,undefined,{numeric:true})||String(a.book.title).localeCompare(String(b.book.title)));
      groups.push(g);
    }
    groups.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    singles.sort((a,b)=>String(a.title).localeCompare(String(b.title),undefined,{numeric:true}));
    return {groups,singles};
  }

  function bindBulkEdit(){
    const dialog=byId("libraryBulkEditDialog");
    if(!dialog)return;
    const table=byId("libraryBulkEditRows"), search=byId("libraryBulkEditSearch");
    const count=byId("libraryBulkEditCount"), selectAll=byId("libraryBulkEditAll");
    const fields={kind:KINDS,status:STATUSES,ownership:OWNERSHIP,role:ROLES};
    const filterNames=["kind","status","role","structure","review"];
    let root=null,drafts=new Map(),selected=new Set(),visible=[],expanded=new Set(),catalog={groups:[],singles:[]},byBook=new Map(),groupByBook=new Map(),shownGroups=new Map(),page=0;
    const pageSize=50;
    const opts=(field,value,blank=false)=> (blank?'<option value="">Keep unchanged</option>':"")+Object.entries(fields[field]).map(([key,meta])=>`<option value="${key}" ${key===value?"selected":""}>${esc(meta.label||meta)}</option>`).join("");
    const current=(book,field)=>drafts.get(book.id)?.[field]??book[field];
    const reviewed=book=>Boolean(book.classificationReviewedAt||drafts.get(book.id)?.reviewed);
    const filters=()=>Object.fromEntries(filterNames.map(f=>[f,byId("libraryBulkFilter-"+f).value]));
    const updateCount=()=>{
      let n=0;for(const id of visible)if(selected.has(id))n++;
      selectAll.checked=visible.length>0&&n===visible.length;
      selectAll.indeterminate=n>0&&n<visible.length;
      count.textContent=`${visible.length} matching · ${selected.size} selected · ${drafts.size} unsaved`;
      byId("libraryBulkEditSave").disabled=!drafts.size;
      byId("libraryBulkEditApply").disabled=!selected.size;
      byId("libraryBulkEditDone").disabled=!selected.size;
    };
    const row=(book)=>`<tr data-classification-id="${escAttr(book.id)}"><td><label class="library-edit-check"><input type="checkbox" data-select aria-label="Select ${escAttr(book.title)}" ${selected.has(book.id)?"checked":""}></label></td><th scope="row">${esc(book.title)}<small>${esc([book.author,current(book,"series"),current(book,"seriesNumber")].filter(Boolean).join(" · "))}${reviewed(book)?" · ✓ Reviewed":""}</small></th>${Object.keys(fields).map(f=>`<td><select data-field="${f}" aria-label="${f} for ${escAttr(book.title)}" ${f==="status"&&book.activeReread?"disabled title='Active reread — use reading controls'":""}>${opts(f,current(book,f))}</select></td>`).join("")}</tr>`;
    const groupRow=unit=>{
      const g=unit.group,ids=unit.items.map(b=>b.id),checked=ids.every(id=>selected.has(id)),open=expanded.has(g.key);
      const summary=Object.entries(KINDS).map(([k,v])=>[v.label,unit.items.filter(b=>current(b,"kind")===k).length]).filter(([,n])=>n).map(([l,n])=>n+" "+l).join(" · ");
      return `<tr class="library-edit-group" data-group-key="${escAttr(g.key)}"><td><label class="library-edit-check"><input type="checkbox" data-select-group aria-label="Select ${escAttr(g.name)}" ${checked?"checked":""}></label></td><td colspan="5"><div class="library-edit-group-line"><button type="button" class="library-edit-expand" data-expand-group aria-expanded="${open}"><span aria-hidden="true">${open?"▾":"▸"}</span><span><strong>${esc(g.name)}</strong><small>${esc(g.author)} · ${ids.length} of ${g.members.length} volumes · ${esc(summary)}${g.explicit?"":" · Suggested series"}</small></span></button><button type="button" data-group-manga>Set Manga</button><button type="button" data-group-done>✓ Done</button></div></td></tr>`+(open?unit.items.map(row).join(""):"");
    };
    const draw=()=>{
      const q=search.value.trim().toLowerCase(),f=filters();
      const matches=(b,g)=>[b.title,b.author,current(b,"series"),g?.name].join(" ").toLowerCase().includes(q)&&
        (!f.kind||current(b,"kind")===f.kind)&&(!f.status||current(b,"status")===f.status)&&(!f.role||current(b,"role")===f.role)&&
        (f.review==="all"|| (f.review==="reviewed"?reviewed(b):!reviewed(b)));
      const units=[];
      if(f.structure!=="single")for(const group of catalog.groups){
        const items=group.members.map(m=>m.book).filter(b=>matches(b,group));if(items.length)units.push({group,items});
      }
      if(f.structure!=="series")for(const book of catalog.singles)if(matches(book))units.push({items:[book]});
      visible=units.flatMap(u=>u.items.map(b=>b.id));
      const visibleSet=new Set(visible);for(const id of selected)if(!visibleSet.has(id))selected.delete(id);
      const max=Math.max(0,Math.ceil(units.length/pageSize)-1);page=Math.max(0,Math.min(max,page));
      const onPage=units.slice(page*pageSize,(page+1)*pageSize);
      shownGroups=new Map(onPage.filter(u=>u.group).map(u=>[u.group.key,u]));
      table.innerHTML=onPage.map(u=>u.group?groupRow(u):row(u.items[0])).join("")||'<tr><td colspan="6">No matching entries. Change filters to see other books.</td></tr>';
      byId("libraryBulkEditPage").textContent=`Page ${page+1} of ${max+1} · ${units.length} groups / single entries`;
      byId("libraryBulkEditPrev").disabled=page===0;byId("libraryBulkEditNext").disabled=page===max;
      for(const check of table.querySelectorAll("[data-select-group]")){
        const u=shownGroups.get(check.closest("[data-group-key]").dataset.groupKey),n=u.items.filter(b=>selected.has(b.id)).length;check.indeterminate=n>0&&n<u.items.length;
      }
      updateCount();
    };
    const stage=(book,field,value)=>{
      const patch=drafts.get(book.id)||{};
      if(value===book[field]||(field==="reviewed"&&book.classificationReviewedAt))delete patch[field];else patch[field]=value;
      if(Object.keys(patch).length)drafts.set(book.id,patch);else drafts.delete(book.id);
    };
    const classify=(book,field,value)=>{
      if(field==="status"&&book.activeReread)return;
      stage(book,field,value);
      if(field==="kind"&&value==="manga"){
        const group=groupByBook.get(book.id),member=group?.members.find(m=>m.book.id===book.id);
        if(group&&!book.series)stage(book,"series",group.name);
        if(member&&!book.seriesNumber&&/^\d{1,3}$/.test(member.number))stage(book,"seriesNumber",member.number);
      }else if(field==="kind"){
        const patch=drafts.get(book.id);if(patch){delete patch.series;delete patch.seriesNumber;if(!Object.keys(patch).length)drafts.delete(book.id);}
      }
    };
    for(const field of Object.keys(fields))byId("libraryBulkEdit-"+field).innerHTML=opts(field,"",true);
    for(const field of ["kind","status","role"])byId("libraryBulkFilter-"+field).innerHTML='<option value="">All</option>'+opts(field,"");
    const refreshCatalog=()=>{
      const items=model().items;byBook=new Map(items.map(b=>[b.id,b]));catalog=classificationGroups(items);
      groupByBook=new Map(catalog.groups.flatMap(g=>g.members.map(m=>[m.book.id,g])));
    };
    const open=()=>{root=app.getState();drafts.clear();selected.clear();expanded.clear();page=0;search.value="";for(const f of Object.keys(fields))byId("libraryBulkEdit-"+f).value="";for(const f of filterNames)byId("libraryBulkFilter-"+f).value=f==="review"?"pending":f==="structure"?"all":"";refreshCatalog();draw();showLibraryDialog(dialog);search.focus();};
    for(const id of ["libraryBulkEditOpen","libraryMobileEdit"])byId(id)?.addEventListener("click",open);
    const refilter=()=>{page=0;draw();};
    search.addEventListener("input",refilter);
    for(const f of filterNames)byId("libraryBulkFilter-"+f).addEventListener("change",refilter);
    byId("libraryBulkEditPrev").addEventListener("click",()=>{page--;draw();});
    byId("libraryBulkEditNext").addEventListener("click",()=>{page++;draw();});
    byId("libraryBulkEditSize").addEventListener("click",e=>{const compact=dialog.classList.toggle("library-edit-compact");e.currentTarget.textContent=compact?"Expand":"Compact";});
    selectAll.addEventListener("change",()=>{for(const id of visible){if(selectAll.checked)selected.add(id);else selected.delete(id);}draw();});
    table.addEventListener("change",e=>{
      const group=shownGroups.get(e.target.closest("[data-group-key]")?.dataset.groupKey);
      if(group&&e.target.matches("[data-select-group]")){for(const book of group.items){if(e.target.checked)selected.add(book.id);else selected.delete(book.id);}draw();return;}
      const r=e.target.closest("[data-classification-id]"),book=r&&byBook.get(r.dataset.classificationId);if(!book)return;
      if(e.target.matches("[data-select]")){if(e.target.checked)selected.add(book.id);else selected.delete(book.id);}
      else if(e.target.dataset.field)classify(book,e.target.dataset.field,e.target.value);
      // Do not steal focus on keyboard row edits. Filters refresh on batch apply or Done.
      updateCount();
      for(const check of table.querySelectorAll("[data-select-group]")){
        const u=shownGroups.get(check.closest("[data-group-key]").dataset.groupKey),n=u.items.filter(b=>selected.has(b.id)).length;check.checked=n===u.items.length;check.indeterminate=n>0&&n<u.items.length;
      }
    });
    table.addEventListener("click",e=>{
      const button=e.target.closest("button"),u=button&&shownGroups.get(button.closest("[data-group-key]")?.dataset.groupKey);if(!u)return;
      if(button.hasAttribute("data-expand-group")){if(expanded.has(u.group.key))expanded.delete(u.group.key);else expanded.add(u.group.key);}
      else if(button.hasAttribute("data-group-manga"))for(const book of u.items)classify(book,"kind","manga");
      else if(button.hasAttribute("data-group-done"))for(const book of u.items)stage(book,"reviewed",true);
      draw();
    });
    byId("libraryBulkEditApply").addEventListener("click",()=>{
      for(const id of selected){const book=byBook.get(id);if(!book)continue;
        for(const field of Object.keys(fields)){const value=byId("libraryBulkEdit-"+field).value;if(value)classify(book,field,value);}
      }draw();
    });
    byId("libraryBulkEditDone").addEventListener("click",()=>{for(const id of selected){const book=byBook.get(id);if(book)stage(book,"reviewed",true);}draw();});
    const close=()=>{if(!drafts.size||window.confirm("Discard unsaved classification changes?"))dialog.close();};
    byId("libraryBulkEditClose").addEventListener("click",close);
    dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
    byId("libraryBulkEditSave").addEventListener("click",()=>{
      if(app.getState()!==root){showToast("Library changed","Close and reopen the editor to use the latest save.");return;}
      let n=0;for(const book of model().items)if(drafts.has(book.id)&&applyClassification(book,drafts.get(book.id)))n++;
      const saved=persist("book-library-bulk-classification");
      if(saved===false){showToast("Local save failed","Changes are in memory. Resolve the save issue before closing.");return;}
      drafts.clear();selected.clear();refreshCatalog();draw();showToast("Library updated",`${n} entries saved. Reading records preserved.`);
    });
  }

  function duplicateKey(title, author) {
    return `${String(title || "").trim().toLowerCase()}|${String(author || "").trim().toLowerCase()}`;
  }

  function openLogDialog(id, suggestion = null) {
    const book = findBook(id);
    if (!book || !els.logDialog || !els.logForm) return;
    logSuggestion = suggestion && typeof suggestion === "object" ? suggestion : null;
    els.logForm.reset();
    populateLogPicker(book.id);
    configureLogForm(book, logSuggestion);
    const date=byId("bookLogDate");if(date){date.max=dateKey(new Date());date.value=validReadingLogDate(logSuggestion?.date)?logSuggestion.date:date.max;}
    setChainLogStatus("");
    showLibraryDialog(els.logDialog);
  }

  function populateLogPicker(selectedId = "") {
    if (!els.logPicker) return;
    const items = [...model().items].sort((a, b) => {
      const rank = value => value === "reading" ? 0 : value === "paused" ? 1 : value === "want" ? 2 : value === "finished" ? 3 : 4;
      return rank(a.status) - rank(b.status) || String(a.title || "").localeCompare(String(b.title || ""));
    });
    els.logPicker.innerHTML = items.map(book => `<option value="${escAttr(book.id)}">${esc(book.title)}${book.author ? ` — ${esc(book.author)}` : ""}</option>`).join("");
    if (items.some(book => book.id === selectedId)) els.logPicker.value = selectedId;
  }

  function configureLogForm(book, suggestion = null) {
    if (!book) return;
    if (els.logId) els.logId.value = book.id;
    if (els.logPicker && els.logPicker.value !== book.id) els.logPicker.value = book.id;
    if (els.logTitle) els.logTitle.textContent = book.title;
    const audio = book.source === "audio";
    const serial = isSerial(book);
    const unit = progressUnitFor(book);
    els.logPagesWrap?.classList.toggle("hidden", serial || audio);
    els.logMinutesWrap?.classList.remove("hidden");
    els.logChapterDetails?.classList.toggle("hidden", !serial || unit !== "chapters");
    els.logVolumeDetails?.classList.toggle("hidden", !serial || unit !== "volumes");
    els.logChapterCheck?.classList.toggle("hidden", serial);
    els.logPosition?.classList.toggle("hidden", audio);
    logEntryMode = "pages";
    if (els.logPages) els.logPages.value = !audio && suggestion?.type === "pages" ? String(suggestion.amount || 10) : "";
    if (els.logEndPage) {
      els.logEndPage.value = "";
      els.logEndPage.min = String(Math.max(0, Number(book.currentPage || 0)));
      els.logEndPage.max = book.totalPages ? String(book.totalPages) : "";
      els.logEndPage.placeholder = book.currentPage > 0 ? `currently ${formatNumber(book.currentPage)}` : "e.g. 143";
    }
    if (els.logMinutes) els.logMinutes.value = suggestion?.type === "minutes" ? String(suggestion.amount || 15) : "";
    if (els.logChapter) els.logChapter.checked = suggestion?.type === "chapter";
    if (els.logChapterCount) els.logChapterCount.value = serial && unit === "chapters" && suggestion?.type === "chapter" ? String(suggestion.amount || 1) : "";
    if (els.logChapterEnd) {
      els.logChapterEnd.value = "";
      els.logChapterEnd.min = String(book.currentChapter || 0);
      els.logChapterEnd.max = book.totalChapters ? String(book.totalChapters) : "";
    }
    if (els.logVolumeCount) els.logVolumeCount.value = serial && unit === "volumes" && ["volume", "chapter"].includes(suggestion?.type) ? String(suggestion.amount || 1) : "";
    if (els.logVolumeEnd) {
      els.logVolumeEnd.value = "";
      els.logVolumeEnd.min = String(book.currentVolume || 0);
      els.logVolumeEnd.max = book.totalVolumes ? String(book.totalVolumes) : "";
    }
    renderLogPosition(book);
    renderFinishAction(book);
    renderLogPreview();
  }

  function renderLogPosition(book) {
    if (!els.logPosition || !book || book.source === "audio") return;
    if (isSerial(book)) {
      const unit = progressUnitFor(book);
      const current = unit === "volumes" ? Number(book.currentVolume || 0) : Number(book.currentChapter || 0);
      const total = unit === "volumes" ? Number(book.totalVolumes || 0) : Number(book.totalChapters || 0);
      const label = unit === "volumes" ? "Volume" : "Chapter";
      els.logPosition.innerHTML = `<span>📍</span><div><strong>${label} ${formatNumber(current)}${total ? ` / ${formatNumber(total)} available` : ""}</strong><p>Reading progress is tracked here, independently from the reading website. ${book.publicationStatus === "complete" ? "This work is complete." : "Caught up does not mean Finished."}</p></div>`;
      return;
    }
    const current = Math.max(0, Number(book.currentPage || 0));
    const total = safePositive(book.totalPages);
    const pct = total ? Math.floor(clamp(current / total * 100, 0, 100)) : null;
    els.logPosition.innerHTML = `<span>📍</span><div><strong>Current position: page ${formatNumber(current)}${total ? ` / ${formatNumber(total)}` : ""}</strong><p>${pct === null ? "Add total pages whenever you know them; the current page still stays tracked." : `${pct}% complete · every page log updates this automatically.`}</p></div>`;
  }

  function renderFinishAction(book) {
    if (!els.finishButton || !els.finishHint) return;
    const total = safePositive(book?.totalPages);
    const current = Math.max(0, Number(book?.currentPage || 0));
    const canFinish = Boolean(book && !isSerial(book) && book.source !== "audio" && total && book.status !== "finished");
    els.finishButton.classList.toggle("hidden", !canFinish);
    els.finishHint.classList.toggle("hidden", isSerial(book) || Boolean(total) || book?.source === "audio" || book?.status === "finished");
    if (canFinish) {
      const remaining = Math.max(0, total - current);
      els.finishButton.textContent = remaining > 0 ? `Finish Book · log remaining ${formatNumber(remaining)} pages` : "Finish Book";
      els.finishHint.textContent = "";
    } else if (!isSerial(book) && book?.source !== "audio" && book?.status !== "finished" && !total) {
      els.finishHint.textContent = "Add the book's total page count to use Finish Book and log the exact remaining pages automatically.";
    } else {
      els.finishHint.textContent = "";
    }
  }

  function resolvedLogPages(book) {
    if (!book || isSerial(book) || book.source === "audio") return 0;
    const before = Math.max(0, Number(book.currentPage || 0));
    if (logEntryMode === "position" && String(els.logEndPage?.value || "").trim() !== "") {
      let end = Math.max(before, Number(els.logEndPage.value || before));
      if (book.totalPages) end = Math.min(end, Number(book.totalPages));
      return Math.max(0, end - before);
    }
    return Math.max(0, Number(els.logPages?.value || 0));
  }

  function resolvedSerialLog(book) {
    if (!book || !isSerial(book)) return { chapters: 0, volumes: 0 };
    const unit = progressUnitFor(book);
    const volumes = unit === "volumes";
    const before = Math.max(0, Number(volumes ? book.currentVolume : book.currentChapter) || 0);
    const total = safePositive(volumes ? book.totalVolumes : book.totalChapters);
    const end = volumes ? els.logVolumeEnd?.value : els.logChapterEnd?.value;
    const count = volumes ? els.logVolumeCount?.value : els.logChapterCount?.value;
    const amount = String(end ?? "").trim()
      ? Math.max(0, Math.floor(Number(end) || 0) - before)
      : Math.max(0, Math.floor(Number(count || 0)));
    const actual = Math.min(amount, total ? Math.max(0, total - before) : 1000);
    return volumes ? { chapters: 0, volumes: actual } : { chapters: actual, volumes: 0 };
  }

  function setChainLogStatus(message) {
    if (!els.logChainStatus) return;
    els.logChainStatus.textContent = message || "";
    els.logChainStatus.classList.toggle("hidden", !message);
  }

  function closeLogDialog() {
    els.logDialog?.close();
    logSuggestion = null;
    setChainLogStatus("");
  }

  function renderLogPreview() {
    if (!els.logPreview) return;
    const book = findBook(els.logId?.value);
    if (!book) { els.logPreview.innerHTML = ""; return; }
    const loggedMinutes=Math.max(0,Number(els.logMinutes?.value||0));
    if (isSerial(book)) {
      const { chapters, volumes } = resolvedSerialLog(book);
      const unit = progressUnitFor(book);
      const count = unit === "volumes" ? volumes : chapters;
      const before = Number(unit === "volumes" ? book.currentVolume : book.currentChapter) || 0;
      const label = unit === "volumes" ? "Volume" : "Chapter";
      els.logPreview.innerHTML = `<span>📖</span><div><small>AFTER THIS LOG</small><strong>${label} ${before} → ${before + count}</strong><p>${count ? `${count} ${unit} added to your reading history.` : loggedMinutes ? `${formatDuration(loggedMinutes)} logged without changing your position.` : "Enter minutes or a new chapter/volume."}</p></div>`;
      return;
    }
    if (book.source === "audio") {
      const minutes = Math.max(0, Number(els.logMinutes?.value || 0));
      els.logPreview.innerHTML = `<span>🎧</span><div><small>THIS LOG</small><strong>${minutes ? formatDuration(minutes) : "One listening session"}</strong><p>Last touched updates automatically. No extra database editing.</p></div>`;
      return;
    }
    const pages = resolvedLogPages(book);
    const before = Math.max(0, Number(book.currentPage || 0));
    const after = before + pages;
    const capped = book.totalPages ? Math.min(after, book.totalPages) : after;
    const pct = book.totalPages ? Math.floor(capped / book.totalPages * 100) : null;
    const chapter = Boolean(els.logChapter?.checked);
    const positionText = pages > 0
      ? `Page ${formatNumber(before)} → ${formatNumber(capped)}${pct === null ? "" : ` · ${pct}%`}`
      : chapter ? "Chapter / section logged" : loggedMinutes ? `${formatDuration(loggedMinutes)} reading logged` : "Reading session logged";
    els.logPreview.innerHTML = `<span>📖</span><div><small>AFTER THIS LOG</small><strong>${positionText}</strong><p>${book.totalPages && capped >= book.totalPages ? "This reaches the end — the book will be marked Finished automatically." : "Your current page and last-read date update automatically."}</p></div>`;
  }

  function saveLog(event) {
    event.preventDefault();
    const book = findBook(els.logId?.value);
    if (!book) return;
    const serial = isSerial(book);
    const { chapters, volumes } = resolvedSerialLog(book);
    const minutes = Math.max(0, Number(els.logMinutes?.value || 0));
    if (serial && !chapters && !volumes && !minutes) {
      setChainLogStatus("No new chapters or volumes to log. Your previous progress stays untouched.");
      return;
    }
    const pages = book.source === "audio" ? 0 : resolvedLogPages(book);

    const chapter = Boolean(els.logChapter?.checked);
    const addAnother = event.submitter?.dataset.logAnother === "true";
    const date=byId("bookLogDate")?.value||dateKey(new Date());
    const result=logBook(book, { pages, minutes, chapter: !serial && chapter, chapters, volumes, source: "dialog", date });
    if(result?.skipped)return;
    if (addAnother) {
      populateLogPicker(book.id);
      const nextBook = findBook(els.logPicker?.value || book.id) || book;
      configureLogForm(nextBook);
      setChainLogStatus(`✓ ${book.title} saved. Pick another book above or log another reading session.`);
      window.setTimeout(() => els.logPicker?.focus(), 20);
    } else {
      closeLogDialog();
    }
  }

  function finishCurrentBook() {
    const book = findBook(els.logId?.value);
    if (!book || isSerial(book) || book.source === "audio") return;
    const total = safePositive(book.totalPages);
    if (!total) {
      showToast("Total pages needed", "Add the book's total page count first so Life RPG can log the exact remaining pages.");
      return;
    }
    const remaining = Math.max(0, total - Math.max(0, Number(book.currentPage || 0)));
    const result = logBook(book, { pages: remaining, minutes: 0, chapter: false, source: "finish-book", date:byId("bookLogDate")?.value||dateKey(new Date()) });
    if(result?.skipped)return;
    populateLogPicker(book.id);
    configureLogForm(book);
    const reward = result?.reward || {};
    const rewardText = reward.deduped ? "already counted from a linked reading quest" : `+${app.formatEnergy?.(reward.storyEnergy) ?? reward.storyEnergy} 🔥 · +${Number(reward.xp || 0)} XP · +${Number(reward.coins || 0)} 🪙`;
    const finishText = result?.finishReward ? ` · finish bonus +${Number(result.finishReward.coins || 0)} 🪙` : "";
    setChainLogStatus(`✓ ${book.title} finished · ${formatNumber(remaining)} remaining page${remaining === 1 ? "" : "s"} logged · ${rewardText}${finishText}.`);
  }

  function quickLog(id, type, amount) {
    const book = findBook(id);
    if (!book) return;
    if (isSerial(book) && type!=="minutes") {
      const volume = progressUnitFor(book) === "volumes";
      logBook(book, { chapters: volume ? 0 : amount, volumes: volume ? amount : 0, source: "quick" });
      return;
    }
    logBook(book, type === "minutes" ? { minutes: amount, pages: 0, chapter: false, source: "quick" } : { pages: amount, minutes: 0, chapter: false, source: "quick" });
  }

  // Today uses the same book IDs, progress units, log and reward transaction as the Library.
  function quickReadingOptions() {
    return model().items.filter(book => book.status === "reading").sort((a,b) =>
      (Number(b.lastReadAt)||0)-(Number(a.lastReadAt)||0) || String(a.title||"").localeCompare(String(b.title||""))
    ).map(book => {
      const unit = isSerial(book) ? progressUnitFor(book) : book.source === "audio" ? "minutes" : "pages";
      const field = {pages:"Page", chapters:"Chapter", volumes:"Volume"}[unit];
      const total = field ? safePositive(book["total"+field+"s"]) : 0;
      const current = field ? Math.max(0,Number(book["current"+field])||0) : 0;
      return {id:book.id,title:book.title,unit,current,total,
        max:total ? Math.max(0,Math.floor(total-current)) : isSerial(book) ? 1000 : null};
    });
  }

  function todayReadingSummary() {
    const day = dateKey(new Date()), summary = {pages:0,minutes:0,chapters:0,volumes:0,sessions:0};
    for (const log of model().logs) {
      const at = log.date || log.at;
      if (!at) continue;
      const d = typeof at==="string" && /^\d{4}-\d{2}-\d{2}$/.test(at) ? new Date(at+"T00:00:00") : new Date(at);
      if (!Number.isFinite(d.getTime()) || dateKey(d)!==day || (typeof at==="string" && /^\d{4}-\d{2}-\d{2}$/.test(at) && at!==day)) continue;
      summary.sessions++;
      for (const unit of ["pages","minutes","chapters","volumes"]) {
        const n = Number(log[unit]); if (Number.isFinite(n) && n>0) summary[unit]+=n;
      }
    }
    return summary;
  }

  function logTodayReading(id, unit, amount) {
    const option = quickReadingOptions().find(b=>b.id===id);
    const book = option && findBook(id);
    if (!book || option.unit!==unit || !Number.isSafeInteger(amount) || amount<1 ||
        (option.max!==null && amount>option.max)) return {skipped:true};
    return logBook(book,{[unit]:amount,source:"today-quick-log",date:dateKey(new Date())});
  }

  function readingRewardSpec(book, { pages = 0, minutes = 0, chapter = false, chapters = 0, volumes = 0, at = Date.now() } = {}) {
    let storyEnergyBase = 0.2;
    if (pages > 0) storyEnergyBase = Math.min(3, Number(pages) * 0.04);
    else if (minutes > 0 && !(chapters>0||volumes>0)) storyEnergyBase = Math.min(3, Number(minutes) * 0.025);
    else if (chapter || chapters > 0 || volumes > 0) storyEnergyBase = 0.7;

    const role = ROLES[book.role] || ROLES.fun;
    const xp = Math.max(2, Math.round(storyEnergyBase * 10));
    const coins = pages > 0
      ? Math.min(15, Math.max(1, Math.round(Number(pages) / 2)))
      : minutes > 0 && !(chapters>0||volumes>0)
        ? Math.min(15, Math.max(1, Math.round(Number(minutes) / 6)))
        : chapter || chapters > 0 || volumes > 0 ? 5 : 0;
    const capability = book.role === "japanese" ? "japanese" : "knowledge";
    return {
      source: "library",
      sourceId: book.id,
      label: book.title,
      realm: role.realm,
      capability,
      xp,
      realmXP: xp,
      statXP: Math.max(1, Math.round(xp * 0.65)),
      coins,
      storyEnergyBase,
      dedupeFamily: "reading",
      at: new Date(at).toISOString(),
      metadata: { pages: Number(pages || 0), minutes: Number(minutes || 0), chapter: Boolean(chapter || chapters > 0 || volumes > 0), chapters, volumes, kind: book.kind || "book", role: book.role }
    };
  }

  function validReadingLogDate(value, now=Date.now()) {
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    const d=new Date(value+"T12:00:00");
    return Number.isFinite(d.getTime())&&dateKey(d)===value&&value<=dateKey(new Date(now));
  }

  function logBook(book, { pages = 0, minutes = 0, chapter = false, chapters = 0, volumes = 0, source = "manual", date = "" } = {}) {
    const now = Date.now(),localToday=dateKey(new Date(now));
    if(date&&!validReadingLogDate(date,now)){setChainLogStatus("Choose today or a valid past date.");return {skipped:true};}
    const logDate=date||localToday,readAt=logDate===localToday?now:new Date(logDate+"T12:00:00").getTime();
    if(book.activeReread?.startedAt&&logDate<dateKey(new Date(book.activeReread.startedAt))){
      setChainLogStatus("This date is before your current reread. Choose a date within this reading round.");return {skipped:true};
    }
    const wasFinished = book.status === "finished";
    const readId = book.activeReread?.id || null;
    if (isSerial(book)) {
      const unit = progressUnitFor(book);
      const before = Number(unit === "volumes" ? book.currentVolume : book.currentChapter) || 0;
      const total = safePositive(unit === "volumes" ? book.totalVolumes : book.totalChapters);
      const requested = Math.max(0, Math.floor(Number(unit === "volumes" ? volumes : chapters) || 0));
      const actual = total ? Math.min(requested, Math.max(0, total - before)) : Math.min(requested, 1000);
      if (!actual && !(minutes>0 && requested===0)) {
        showToast("No new reading to log", total && before >= total ? "Caught up! Update the published chapter/volume count when new content appears." : "Enter a chapter or volume you actually read.");
        return { skipped: true };
      }
      if (unit === "volumes") { book.currentVolume = before + actual; volumes = actual; chapters = 0; }
      else { book.currentChapter = before + actual; chapters = actual; volumes = 0; }
    }
    if (book.status !== "reading" && !wasFinished) {
      book.status = "reading";
      book.startedAt ||= readAt;
    }

    const beforePage = Math.max(0, Number(book.currentPage || 0));
    if (!isSerial(book) && pages > 0) {
      book.currentPage = beforePage + Number(pages);
      if (book.totalPages) book.currentPage = Math.min(book.currentPage, book.totalPages);
    }
    const actualPages = Math.max(0, Number(book.currentPage || 0) - beforePage);

    if(!wasFinished&&!book.startedAt)book.startedAt=readAt;
    if(!wasFinished&&book.startedAt&&readAt<Number(book.startedAt)&&!book.activeReread)book.startedAt=readAt;
    book.lastReadAt = Math.max(Number(book.lastReadAt)||0,readAt,Number(book.activeReread?.startedAt)||0);
    book.updatedAt = now;
    book.sessions = Number(book.sessions || 0) + 1;
    const unit = progressUnitFor(book);
    const totalSerial = isSerial(book) ? Number(unit === "volumes" ? book.totalVolumes : book.totalChapters) || 0 : 0;
    const currentSerial = isSerial(book) ? Number(unit === "volumes" ? book.currentVolume : book.currentChapter) || 0 : 0;
    if ((!isSerial(book) && book.totalPages && book.currentPage >= book.totalPages) ||
        (isSerial(book) && book.publicationStatus === "complete" && totalSerial && currentSerial >= totalSerial)) {
      book.status = "finished";
      if (!wasFinished || !book.finishedAt) book.finishedAt = book.lastReadAt;
    }

    const reward = app.awardActivity?.(readingRewardSpec(book, {
      pages: actualPages,
      minutes: Number(minutes || 0),
      chapter,
      chapters,
      volumes,
      at: readAt
    })) || { xp: 0, realmXP: 0, statXP: 0, storyEnergy: 0, rawStoryEnergy: 0, coins: 0 };

    let finishReward = null;
    if (!wasFinished && book.status === "finished" && !book.finishRewardEventId && !readId && !book.readingHistory?.length) {
      finishReward = app.awardActivity?.({
        source: "book-finish",
        sourceId: book.id,
        label: `Finished: ${book.title}`,
        realm: (ROLES[book.role] || ROLES.fun).realm,
        capability: book.role === "japanese" ? "japanese" : "knowledge",
        xp: 10,
        realmXP: 10,
        statXP: 6,
        coins: 50,
        storyEnergyBase: 1,
        progressionRelevant: true,
        at: new Date(now).toISOString(),
        metadata: { bookFinished: true }
      }) || null;
      book.finishRewardEventId = finishReward?.eventId || `local-book-finish-${now}`;
    }

    archiveReread(book);
    model().logs.push({
      ...(readId?{readId}:{}),
      id: makeId("read"), bookId: book.id, at: now, date: logDate,
      pages: actualPages, minutes: Number(minutes || 0), chapter: Boolean(chapter || chapters || volumes), chapters, volumes, source,
      xp: Number(reward.xp || 0), realmXP: Number(reward.realmXP || 0), statXP: Number(reward.statXP || 0),
      storyEnergy: Number(reward.storyEnergy || 0), rawStoryEnergy: Number(reward.rawStoryEnergy || 0), coins: Number(reward.coins || 0),
      finishCoins: Number(finishReward?.coins || 0), finishRewardEventId: finishReward?.eventId || null,
      rewardEventId: reward.eventId || null, deduped: Boolean(reward.deduped),
      ...(reward.skillXP != null ? {economySkillXP:reward.skillXP} : {})
    });
    const saved = persist("book-library-log");
    app.renderAll?.();
    const detail = book.status === "finished"
      ? "Finished ✨"
      : isSerial(book)
        ? `Now on ${unit === "volumes" ? "volume" : "chapter"} ${formatNumber(currentSerial)}${totalSerial ? ` / ${formatNumber(totalSerial)} available` : ""}`
        : actualPages > 0
        ? `Now on page ${formatNumber(book.currentPage)}${book.totalPages ? ` / ${formatNumber(book.totalPages)}` : ""}`
        : minutes > 0 ? `${formatDuration(minutes)} logged` : "Reading session logged";
    const rewardText = reward.deduped
      ? " · already counted from a linked reading quest"
      : ` · +${app.formatEnergy?.(reward.storyEnergy) ?? reward.storyEnergy} 🔥 · +${Number(reward.xp || 0)} XP · +${Number(reward.coins || 0)} 🪙`;
    const finishText = finishReward ? ` · finish bonus +${Number(finishReward.coins || 0)} 🪙` : "";
    showToast("Reading logged", `${book.title} · ${detail}${rewardText}${finishText}`);
    return { book, reward, finishReward, saved, actualPages, chapters, volumes, minutes: Number(minutes || 0), chapter: Boolean(chapter || chapters || volumes) };
  }

  function bookProgress(book) {
    if (isSerial(book)) {
      const unit = progressUnitFor(book);
      const total = Number(unit === "volumes" ? book.totalVolumes : book.totalChapters) || 0;
      const current = Number(unit === "volumes" ? book.currentVolume : book.currentChapter) || 0;
      return total ? Math.floor(clamp(current / total * 100, 0, 100)) : null;
    }
    if (!book.totalPages) return null;
    return Math.floor(clamp(Number(book.currentPage || 0) / book.totalPages * 100, 0, 100));
  }

  function bookLogs(id) {
    return model().logs.filter(log => log.bookId === id);
  }

  function findBook(id) {
    const root=app.getState(),canonical=window.LifeRPGLibraryDuplicates?.resolve(root,id)||id;
    return model().items.find(book => book.id === canonical) || null;
  }

  function exposeApi() {
    window.LifeRPGLibrary = {
      openLog: openLogDialog,
      quickReadingOptions, todayReadingSummary, logTodayReading,
      openBook: openBookDialog,
      openDetail:id=>{const book=findBook(id);if(book){app.showView?.("library");openBookDetail(book.id);}},
      getItems: () => [...model().items],
      getLogs: id => bookLogs(id),
      findBook, refreshMaintenance:()=>render(),
      roleMeta: role => ROLES[role] || ROLES.fun,
      statusMeta: status => STATUSES[status] || STATUSES.want,
      startReread, correctReadingDates,
      searchCatalog: lookupBooks
    };
  }

  function showToast(title, detail) {
    if (!els.toast) return;
    if (toastTimer) window.clearTimeout(toastTimer);
    if (els.toastTitle) els.toastTitle.textContent = title;
    if (els.toastDetail) els.toastDetail.textContent = detail;
    els.toast.classList.remove("hidden");
    requestAnimationFrame(() => els.toast.classList.add("show"));
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove("show");
      window.setTimeout(() => els.toast.classList.add("hidden"), 240);
    }, 3300);
  }

  function bookSpineMark(book) {
    if (book.kind === "fanfiction") return "✍";
    if (book.kind === "manga") return "🌸";
    if (book.kind === "manhwa") return "💜";
    if (book.kind === "webtoon") return "▣";
    if (book.role === "japanese") return "あ";
    if (book.role === "knowledge") return "K";
    if (book.role === "growth") return "✦";
    if (book.role === "work") return "W";
    return "❀";
  }

  function seriesProgressText(book) {
    const series = String(book?.series || "").trim();
    if (!series) return "";
    const siblings = model().items.filter(item => sameSeries(book,item) || item.id === book.id);
    if (siblings.length > 1 && siblings.some(item => item.status === "dnf") && siblings.every(item => ["dnf","finished"].includes(item.status))) return "Series discontinued · " + siblings.filter(item=>item.status==="dnf").length + " DNF";
    const finished = siblings.filter(item => item.status === "finished").length;
    const configuredTotal = Math.max(...siblings.map(item => Number(item.seriesTotal || 0)), Number(book.seriesTotal || 0), 0);
    if (configuredTotal > 0) return `Series progress · ${finished}/${configuredTotal} finished`;
    if (siblings.length > 1) return `Series progress · ${finished}/${siblings.length} tracked finished`;
    return "";
  }

  function syncViewControls() {
    els.viewToggle?.querySelectorAll?.("[data-library-view]").forEach(button => {
      const active = (button.dataset.libraryView || "grid") === viewMode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function safeStorageGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function safeStorageSet(key, value) {
    try { localStorage.setItem(key, value); } catch { /* preference is non-critical */ }
  }

  function humanAgo(value) {
    const days = daysSinceTimestamp(value);
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 7) return `${days} days ago`;
    if (days < 35) {
      const weeks = Math.floor(days / 7);
      return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
    }
    const months = Math.floor(days / 30);
    return `${months} month${months === 1 ? "" : "s"} ago`;
  }

  function daysSinceTimestamp(value) {
    if (!value) return 0;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);
    return Math.max(0, Math.floor((today - date) / 86400000));
  }

  function formatDuration(minutes) {
    const n = Math.max(0, Math.round(Number(minutes || 0)));
    if (n < 60) return `${n} min`;
    const h = Math.floor(n / 60);
    const m = n % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  function boundedReadingPreference(value,max) {
    const n=Number(value);
    return Number.isFinite(n)&&n>0?Math.min(max,Math.max(1,Math.round(n))):null;
  }

  function safePositive(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function setRadio(name, value) {
    const input = els.form?.querySelector(`input[name="${name}"][value="${cssEscape(value)}"]`);
    if (input) input.checked = true;
  }

  function radioValue(name) {
    return els.form?.querySelector(`input[name="${name}"]:checked`)?.value || "";
  }

  function makeId(prefix) {
    if (window.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function dateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function formatNumber(value) {
    const n = Number(value || 0);
    return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, "");
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, Number(value || 0)));
  }

  function byId(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  }
  function escAttr(value) { return esc(value); }
  function cssEscape(value) {
    return window.CSS?.escape ? CSS.escape(String(value ?? "")) : String(value ?? "").replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }
})();
