/* Safe, deliberately small Markdown dialect for personal and reading journals.
 * Render only authored text and fixed tags. Source strings are never rewritten. */
(() => {
  "use strict";
  const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  // Inline runs preserve formatting when a long paragraph spans multiple pages.
  function runs(value, tags=[], depth=0) {
    if(depth>8)return [{chars:Array.from(value),tags}];
    const out=[], pattern=/(\*\*\*|___|\*\*|__|~~|\*|_)(?=\S)([^\n]+?)(?<=\S)\1/g;
    let at=0;
    for(const match of value.matchAll(pattern)){
      if(match.index>at)out.push({chars:Array.from(value.slice(at,match.index)),tags});
      const mark=match[1], nested=mark.length===3?["strong","em"]:mark==="~~"?["del"]:mark.length===2?["strong"]:["em"];
      out.push(...runs(match[2],[...tags,...nested],depth+1));at=match.index+match[0].length;
    }
    if(at<value.length)out.push({chars:Array.from(value.slice(at)),tags});
    return out;
  }
  function blocks(source, separateParagraphs=false) {
    const result=[];let plain="", offset=0, plainStart=0;
    const add=(kind,text,extra={})=>{
      const segments=runs(text), chars=segments.flatMap(r=>r.chars);
      result.push({kind,segments,chars,...extra});
    };
    const flush=()=>{if(plain){add("p",plain,{sourceStart:plainStart,sourceEnd:plainStart+plain.length});plain="";}};
    for(const line of String(source??"").split(/(?<=\n)/u)){
      const raw=line.replace(/\r?\n$/,""), nl=line.slice(raw.length);
      const range={sourceStart:offset,sourceEnd:offset+line.length};
      let m;
      if((m=raw.match(/^ {0,3}(#{1,6})[ \t]+(.+)$/))){flush();add("h"+m[1].length,m[2]+nl,range);}
      else if(/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(raw)){flush();add("hr","",range);}
      else if((m=raw.match(/^ {0,3}>[ \t]?(.*)$/))){flush();add("blockquote",m[1]+nl,range);}
      else if((m=raw.match(/^ {0,3}([-+*]|\d+\.)[ \t]+(.*)$/))){
        flush();const task=m[2].match(/^\[([ xX])\][ \t]+(.*)$/);
        add(task?"task":/\d/.test(m[1])?"ol":"ul",(task?task[2]:m[2])+nl,{...range,start:parseInt(m[1],10)||1,checked:task?.[1].toLowerCase()==="x"});
      }else {
        if(!plain)plainStart=offset;
        plain+=line;
        if(separateParagraphs&&!raw.trim()&&plain.trim())flush();
      }
      offset+=line.length;
    }
    flush();return result;
  }
  function fragment(block,start=0,end=block.chars.length,cls=""){
    let offset=0,body="";
    for(const run of block.segments){
      const a=Math.max(0,start-offset),b=Math.min(run.chars.length,end-offset);
      if(b>a){let value=esc(run.chars.slice(a,b).join(""));for(const tag of [...run.tags].reverse())value="<"+tag+">"+value+"</"+tag+">";body+=value;}
      offset+=run.chars.length;
    }
    const attr=' class="journal-markdown bj-reading-text '+esc(cls)+'"';
    if(block.kind==="hr")return "<hr"+attr+">";
    if(block.kind==="task")return '<ul class="journal-markdown journal-task"><li'+attr+'>'+(start===0?'<input type="checkbox" disabled aria-label="Task" '+(block.checked?"checked":"")+'> ':"")+body+"</li></ul>";
    if(block.kind==="ul"||block.kind==="ol"){const tag=block.kind;return "<"+tag+' class="journal-markdown"'+(tag==="ol"?' start="'+block.start+'"':"")+"><li"+attr+">"+body+"</li></"+tag+">";}
    return "<"+block.kind+attr+">"+body+"</"+block.kind+">";
  }
  const render=(text,cls="")=>blocks(text).map(b=>fragment(b,0,b.chars.length,cls)).join("");
  // Shared pagination: fit each safe block, then find a word boundary within
  // its rendered text. The same inline formatting is retained on continuation.
  function append(text, label, cls, page, fits, flush, continuation=()=>"", allowPartial=false){
    for(const block of blocks(text)){
      let start=0;
      do{
        const whole=label+fragment(block,start,block.chars.length,cls);
        if(fits(page.html+whole)){page.html+=whole;label="";break;}
        if(page.html!==page.head&&!allowPartial){flush();if(!label)label=continuation();continue;}
        let lo=1,hi=block.chars.length-start,best=0;
        while(lo<=hi){const mid=(lo+hi)>>1;if(fits(page.html+label+fragment(block,start,start+mid,cls))){best=mid;lo=mid+1;}else hi=mid-1;}
        if(page.html!==page.head&&best<Math.min(80,block.chars.length-start)){flush();if(!label)label=continuation();continue;}
        if(!best)best=Math.min(block.chars.length-start,700);
        if(best<block.chars.length-start){let boundary=best;while(boundary>Math.max(1,best-80)&&!/\s/u.test(block.chars[start+boundary-1]))boundary--;if(boundary>Math.max(1,best-80))best=boundary;}
        page.html+=label+fragment(block,start,start+best,cls);label="";start+=best;
        if(start<block.chars.length){flush();label=continuation();}
      }while(start<block.chars.length);
    }
  }
  window.LifeRPGJournalMarkdown={render,blocks,fragment,append};
})();
