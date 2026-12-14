import Papa from "papaparse";
import readExcel from "read-excel-file";

const fields = ["Candidate Name","Email","Job Title","Hiring Manager","Status","Status Date"];
const rules = new Map([
  ["assessment completed",["Assessment complete","Check call notes. If nobody reached out, call today."]],
  ["interview requested",["Booking unconfirmed","Check the calendar. Resend the booking link if needed."]],
  ["interview scheduled",["Interview scheduled","Check the appointment date and record the outcome if past."]],
  ["new candidate",["New application","Review the application and record a decision."]],
  ["send assessment",["Assessment pending","Check delivery and follow up if incomplete."]],
  ["offer sent",["Offer outstanding","Check the deadline and confirm the candidate's decision."]]
]);
const closed = new Set(["rejected","hired","withdrawn","declined","offer declined"]);
const months = "January February March April May June July August September October November December".toLowerCase().split(" ");

function day(value) {
  let year,month,date;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}( (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)?$/.test(value)) {
    [year,month,date] = value.split(" ")[0].split(/[-/]/).map(Number);
  } else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value)) {
    [month,date,year] = value.split("/").map(Number);
  } else {
    const parts = value.toLowerCase().match(/^([a-z]+) (\d{1,2}), (\d{4})$/);
    if (!parts) return NaN;
    month = months.findIndex(m=>m===parts[1] || m.slice(0,3)===parts[1])+1;
    date = Number(parts[2]);
    year = Number(parts[3]);
  }
  const result = new Date(Date.UTC(year,month-1,date));
  if (result.getUTCMonth()!==month-1 || result.getUTCDate()!==date) return NaN;
  return result.getTime()/86400000;
}

const defaults = {assessment:2, interview:3, other:8, weekends:true};
let prefs = {...defaults};
let currentFile;
const drafts = new Map();
const history = [];
const excluded = new Set();

function elapsed(start,end) {
  const days=end-start;
  if (prefs.weekends || !(days>0)) return days;
  let result=Math.floor(days/7)*5;
  for (let i=1;i<=days%7;i++) {
    const weekday=new Date((start+i)*86400000).getUTCDay();
    if (weekday!==0 && weekday!==6) result++;
  }
  return result;
}
function normalized(value) {
  return value.trim().replace(/\s+/g," ").toLowerCase();
}
function analyze(source, today, excel, omitted=excluded) {
  const managerNames=new Map();
  const rows=source.slice();
  const headers = (rows.shift() || []).map(v=>String(v??"").trim().toLowerCase());
  if (!headers.some(Boolean) || !rows.length) throw Error("No applicants found. Choose an export with a header and applicant rows.");
  const indexes = fields.map(f=>headers.indexOf(f.toLowerCase()));
  if (indexes.includes(-1)) throw Error("Missing columns — "+fields.filter((_,i)=>indexes[i]<0).join(", "));
  if (new Set(headers).size!==headers.length) throw Error("Repeated column names. Give each column a unique heading.");
  const groups = new Map(), managers = new Map(), review = [], duplicates = [], notes = [];
  const extra = headers.filter((h,i)=>!indexes.includes(i) && h!=="assessment score");
  if (extra.length) notes.push("Ignored columns — "+extra.join(", "));
  if (indexes.some((v,i)=>v<indexes[i-1])) notes.push("Matched reordered columns by name.");
  const reportDay = day(today);
  rows.forEach((row,i)=>{
    const number = i+2;
    if (omitted.has(number)) return;
    const values = indexes.map(j=>row[j] instanceof Date ? row[j].toISOString().slice(0,10) : String(row[j]??"").trim());
    const [,email,job,manager,status,raw] = values;
    const ownerKey=normalized(manager);
    if(manager && !managerNames.has(ownerKey)) managerNames.set(ownerKey,manager.replace(/\s+/g," "));
    const owner=managerNames.get(ownerKey)||"";
    const stage = status.toLowerCase();
    const issues = fields.filter((_,j)=>!values[j]).map(f=>"Missing "+f);
    // An incomplete row can still contradict another status for the same job.
    if (!excel && row.length!==headers.length) issues.push("Check column count");
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) issues.push("Check email");
    if (status && !rules.has(stage) && !closed.has(stage)) issues.push("Unknown status");
    const parsedDay=day(raw);
    const age = elapsed(parsedDay,reportDay);
    if (raw && !(age>=0)) issues.push("Invalid or future date");
    if (owner && !managers.has(owner)) managers.set(owner,[]);
    const key = email && job ? JSON.stringify([email.toLowerCase(),job.toLowerCase()]) : number;
    if (!groups.has(key)) groups.set(key,[]);
    const comparison=[values[0],email.toLowerCase(),job.toLowerCase(),ownerKey,stage,
      Number.isFinite(parsedDay)?parsedDay:raw,issues.includes("Check column count")];
    groups.get(key).push({number,values,issues,owner,age,stage,comparison});
  });
  let clear=0, count=0;
  for (const group of groups.values()) {
    const first = group[0];
    if (group.some(row=>row.comparison.some((v,i)=>v!==first.comparison[i]))) {
      for (const row of group) {
        row.conflict=group;
        row.issues.unshift("Conflicting application");
        review.push(row);
      }
      continue;
    }
    for (const row of group.slice(1)) duplicates.push({...row,original:first.number,issues:["Duplicate of row "+first.number]});
    if (first.issues.length) { review.push(first); continue; }
    const rule = rules.get(first.stage);
    const threshold = first.stage==="assessment completed" ? prefs.assessment :
      first.stage==="interview requested" ? prefs.interview : prefs.other;
    if (!rule || first.age<threshold) { clear++; continue; }
    managers.get(first.owner).push({...first,threshold,reason:rule[0],action:rule[1]});
    count++;
  }
  for (const list of managers.values()) list.sort((a,b)=>b.age-a.age);
  return {managers,review,duplicates,notes,count,clear,indexes,total:rows.length};
}

const el = id=>document.getElementById(id);
function add(parent, tag, text="", className="") {
  const node = document.createElement(tag);
  node.textContent=text;
  node.className=className;
  parent.append(node);
  return node;
}
function panel(title, detail) {
  const box = add(el("lists"),"details");
  const label = add(box,"summary",title);
  add(label,"span",detail);
  return box;
}
function paginate(box, rows, render) {
  let offset=0;
  function more() {
    for (const row of rows.slice(offset,offset+50)) render(add(box,"div","","item"),row);
    offset+=50;
    if (offset<rows.length) {
      const button=add(box,"button","Show more ("+(rows.length-offset)+" left)");
      button.onclick=()=>{button.remove();more()};
    }
  }
  box.addEventListener("toggle",()=>{if(box.open && !offset) more()});
}
function issue(card,row) {
  add(card,"b","Row "+row.number+" · "+row.issues.join(", "));
  add(card,"small",row.values.filter(Boolean).join(" · "));
}
const pending = new Set();
const skipped = new Set();
let savedRevision;
let deferred=false;
let finished=false;
const rulesKey="hiring-desk.rules.v1";

function action(parent,label,fn,style="") {
  const button=add(parent,"button",label,style);
  button.type="button";
  button.onclick=fn;
  return button;
}
function field(parent,label,value,tag="input") {
  const control=add(add(parent,"label",label),tag);
  control.autocomplete="off";
  control.spellcheck=false;
  control.value=value;
  return control;
}
function notice(message){
  el("feedback").textContent=message;
}
function readyToSave(){
  const form=el("review").querySelector("form");
  if(!form && !pending.size)return true;
  const target=form || el("bulk");
  for(let node=target;node;node=node.parentElement){
    if(node.tagName==="DETAILS") node.open=true;
  }
  const prompt=form?"Save or cancel the open correction first.":"Assign or clear the selected applicants first.";
  notice(prompt);
  target.querySelector("input, select, button")?.focus();
  return false;
}
function focusOn(node){
  node.tabIndex=-1;
  node.focus();
}
function dirty(){
  return history.at(-1)!==savedRevision || (!finished && (pending.size ||
    el("review").querySelector("form") || [...drafts.values()].some(d=>d.edited || d.last)));
}
function canReplace(){
  return !dirty() || confirm("Leave this report? Changes since the last export, email drafts and progress will be cleared.");
}
function canDiscardForm(){
  return (!el("review").querySelector("form") && !pending.size) ||
    confirm("Clear the open edit or selection?");
}
function change(edits,discard=[],message="Correction saved.") {
  const {rows,data}=currentFile;
  // Correct all copies as one undoable change. Keep non-report columns on their own rows.
  const updates=new Map(edits);
  for(const copy of data.duplicates){
    if(updates.has(copy.original)) updates.set(copy.number,updates.get(copy.original));
  }
  const previous=[];
  for (const [n,values] of updates) {
    previous.push([n,rows[n-1]]);
    const next=rows[n-1].slice();
    values.forEach((value,i)=>{if(value!==undefined) next[data.indexes[i]]=value});
    rows[n-1]=next;
  }
  history.push({previous,discard});
  discard.forEach(n=>excluded.add(n));
  refresh(message,true);
}
function ownerPicker(parent) {
  const select=field(parent,"Hiring manager","","select");
  add(select,"option","Choose a manager").value="";
  const names=[...currentFile.data.managers.keys()].sort();
  for (const name of names) add(select,"option",name).value="name:"+name;
  add(select,"option","+ Add another manager").value="new";
  const custom=field(parent,"New manager’s name","");
  const hint=add(parent,"div","","suggestion");
  function update(){
    const adding=select.value==="new";
    custom.parentElement.hidden=!adding;
    custom.required=adding;
    select.required=true;
    hint.replaceChildren();
    if (adding) custom.focus();
  }
  select.onchange=update;
  custom.oninput=()=>{
    hint.replaceChildren();
    const term=custom.value.trim().toLowerCase();
    if (!term) return;
    const similar=names.find(name=>{
      const other=name.toLowerCase();
      if(Math.abs(other.length-term.length)>1) return false;
      const [longer,shorter]=other.length>=term.length?[other,term]:[term,other];
      let i=0;
      while(i<shorter.length && longer[i]===shorter[i]) i++;
      return longer.slice(i+1)===shorter.slice(i+(other.length===term.length?1:0));
    });
    if(similar) action(hint,"Use existing manager "+similar,()=>{
      select.value="name:"+similar;
      update();
    });
  };
  update();
  return ()=>{
    if(select.value!=="new") return select.value.slice(5);
    const name=custom.value.trim().replace(/\s+/g," ");
    const match=names.find(n=>n.toLowerCase()===name.toLowerCase());
    if(match) return match;
    return name && confirm("Create a separate email list for "+name+"?")?name:"";
  };
}

function editRow(card,row){
  if(!canDiscardForm()) return;
  el("review").querySelector("form")?.remove();
  clearSelection();
  const form=add(card,"form");
  const inputs=[];
  const grid=add(form,"div","","grid");
  const extra=add(form,"details");
  add(extra,"summary","Edit other details");
  const more=add(extra,"div","","grid");
  let manager;
  fields.forEach((label,i)=>{
    const old=row.values[i];
    const needed=!old || (i===1 && row.issues.includes("Check email")) ||
      (i===4 && !rules.has(row.stage) && !closed.has(row.stage)) ||
      (i===5 && !(row.age>=0));
    const parent=needed?grid:more;
    if(i===3){
      manager=ownerPicker(parent);
      if(old) parent.querySelector("select").value="name:"+row.owner;
      return;
    }
    const input=field(parent,label,old,i===4?"select":"input");
    inputs[i]=input;
    input.required=true;
    if(i===1) input.type="email";
    if(i===4){
      add(input,"option","Choose status").value="";
      for(const stage of [...rules.keys(),...closed]){
        const option=add(input,"option",stage.replace(/\b\w/g,c=>c.toUpperCase()));
        option.value=stage===row.stage?old:option.textContent;
        option.selected=stage===row.stage;
      }
    }
    if(i===5){
      input.type="date";
      input.max=currentFile.today;
      input.value=Number.isFinite(day(old))?new Date(day(old)*86400000).toISOString().slice(0,10):"";
    }
  });
  if(!grid.children.length) extra.open=true;
  form.addEventListener("invalid",e=>{if(extra.contains(e.target))extra.open=true},true);
  const bar=add(form,"div","","line");
  action(bar,"Cancel",()=>form.remove());
  add(bar,"button","Save correction","primary");
  form.onsubmit=e=>{
    e.preventDefault();
    const owner=manager();
    if(!owner) return;
    const values=row.values.map((value,i)=>i===3?owner:inputs[i].value.trim());
    if(day(values[5])===day(row.values[5]))values[5]=row.values[5];
    const edits=values.map((value,i)=>value===row.values[i] || (i===3 && value===row.owner)?undefined:value);
    change([[row.number,edits]],[],"Updated "+values[0]+" (row "+row.number+").");
  };
  form.querySelector("input:not([type=hidden]),select")?.focus();
}
function clearSelection(){
  pending.clear();
  el("review").querySelectorAll("input[type=checkbox]").forEach(c=>c.checked=false);
  el("bulk").hidden=true;
}
function bulkControls(box){
  const bar=add(box,"div","","bulk");
  bar.id="bulk";
  bar.hidden=true;
  const count=add(bar,"strong");
  const picker=add(bar,"div");
  const owner=ownerPicker(picker);
  action(bar,"Assign selected",()=>{
    if(![...picker.querySelectorAll("input,select")].every(input=>input.reportValidity()))return;
    const name=owner();
    if(!name || !pending.size) return;
    if(!confirm("Assign "+pending.size+" selected applications to "+name+"?"))return;
    change([...pending].map(n=>[n,[,,,name]]),[],"Assigned "+pending.size+" to "+name+".");
  },"primary");
  action(bar,"Clear selection",clearSelection);
  return (card,row)=>{
    const label=add(card,"label","","check");
    const check=add(label,"input");
    check.type="checkbox";
    add(label,"span",(row.values[0]||"Unnamed applicant")+" · "+row.values[2]);
    check.onchange=()=>{
      if(el("review").querySelector("form")){
        check.checked=false;
        el("review").querySelector("form").scrollIntoView?.();
        notice("Save or cancel the open edit first.");
        return;
      }
      if(check.checked) pending.add(row.number);
      else pending.delete(row.number);
      count.textContent=pending.size+" selected";
      bar.hidden=!pending.size;
    };
  };
}
function reviewPanel(data,open){
  const root=el("review");
  root.replaceChildren();
  if(!data.review.length) return;
  const box=add(root,"details","","review");
  const summary=add(box,"summary",data.review.length+(data.review.length===1?" row needs review":" rows need review"));
  add(summary,"span",deferred?"Deferred":"Review now");
  const selectable=bulkControls(box);
  const groups=new Map();
  for(const row of data.review){
    if(row.conflict && row!==row.conflict[0])continue;
    const key=row.conflict?"Conflicting applications":row.issues.includes("Missing Hiring Manager")?"Missing manager":
      row.issues.some(issue=>/date/i.test(issue))?"Missing or invalid date":"Other issues";
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  for(const [title,items] of groups){
    const group=add(box,"details","","group");
    const size=items.reduce((n,item)=>n+(item.conflict?.length || 1),0);
    const label=add(group,"summary",title);
    group.dataset.title=title;
    add(label,"span",size+(size===1?" row":" rows"));
    if(title==="Conflicting applications"){
      items.sort((a,b)=>Number(skipped.has(a.number))-Number(skipped.has(b.number)));
    }
    if(title==="Missing manager") add(group,"p","Select applicants who share a manager to assign them together.");
    paginate(group,items,(card,row)=>{
      const [name,email,job,owner,status,date]=row.values;
      if(row.conflict){
        add(card,"b",name+" · "+job);
        const note=add(card,"small",email+" · Choose the current application or leave it for later.");
        if(skipped.has(row.number))note.textContent=email+" · Deferred for verification";
        for(const entry of row.conflict){
          const line=add(card,"div","","line choice");
          const info=add(line,"div");
          add(info,"b",(entry.values[4]||"No status")+" · "+(entry.values[5].replace(/ 00:00:00$/,"")||"No date"));
          add(info,"small",entry.values.slice(0,3).join(" · ")+" · "+(entry.owner||"Unassigned")+" · Row "+entry.number);
          action(line,"Keep row "+entry.number,()=>{
            if(!canDiscardForm())return;
            const others=row.conflict.filter(r=>r!==entry).map(r=>r.number);
            if(confirm("Keep row "+entry.number+" and exclude "+others.join(", ")+" from this report and corrected CSV?")){
              change([],others,"Kept row "+entry.number+". Excluded "+others.join(", ")+".");
            }
          });
        }
        if(!skipped.has(row.number))action(card,"Skip for now",event=>{
          skipped.add(row.number);
          card.parentElement.insertBefore(card,card.parentElement.querySelector(":scope > button"));
          note.textContent=email+" · Deferred for verification";
          event.currentTarget.remove();
        });
        return;
      }
      if(row.issues.includes("Check column count")){
        issue(card,row);
        add(card,"small","Fix the column count in the source CSV.");
        return;
      }
      if(!owner) selectable(card,row);
      else add(card,"b",[name,job,owner].filter(Boolean).join(" · "));
      add(card,"small",[email,status,date.replace(/ 00:00:00$/,""),"Row "+row.number].filter(Boolean).join(" · "));
      add(card,"span",row.issues.join(", "),"warn");
      action(card,"Edit row "+row.number,()=>editRow(card,row));
    });
  }
  box.open=open;
  const line=add(root,"div","","line decision");

  add(line,"small","These rows are left out of manager emails.");
  if(!deferred)action(line,"Continue without these rows",()=>{
    if(!canDiscardForm())return;
    deferred=true;
    refresh("Review deferred. You can return to it any time.");
  });
}
function progress(){
  let sent=0,total=0;
  for(const [owner,rows] of currentFile.data.managers){
    if(!rows.length)continue;
    total++;
    if(drafts.get(owner)?.state==="Sent")sent++;
  }
  el("progress").textContent=!total?"No manager emails needed":sent+" of "+total+" managers marked sent";
  el("finish").hidden=sent!==total || (currentFile.data.review.length>0 && !deferred);
  return {sent,total};
}
function managerPanel(owner,rows,today) {
  if(!rows.length && !drafts.get(owner)?.last)return;
  const box=panel(owner, "");
  const badge=box.querySelector("summary span");
  const duration=n=>n+(prefs.weekends?" day":" weekday")+(n===1?"":"s");
  const list=rows.map(({values:[name,email,job],age,reason,action})=>
    name+" — "+job+" ("+email+")\n"+duration(age)+" in status · "+reason+"\n"+action).join("\n\n");
  const draft=drafts.get(owner)||{
    to:"",subject:"Weekly follow-up — "+today,greeting:"Hi "+owner+",",
    intro:"Please review these applications as of "+today+". Check recent activity before reaching out.",
    closing:"Thanks!",state:"Prepare email"
  };
  drafts.set(owner,draft);
  const message=()=>[draft.greeting,draft.intro,list,draft.closing].filter(Boolean).join("\n\n");
  const signature=()=>JSON.stringify([draft.to,draft.subject,message()]);
  const warning=add(box,"p","","warn");
  function sync(initial=false){
    const changed=draft.last && draft.last!==signature();
    draft.state=changed?"Updated since "+draft.kind:draft.last?draft.status:"Prepare email";
    warning.hidden=!changed;
    warning.textContent=changed?"This version has changed. Review it before following up again.":"";
    badge.textContent=rows.length+(rows.length===1?" applicant · ":" applicants · ")+draft.state;
    badge.className=changed?"warn":draft.state==="Sent"?"sent":"";
    if(!initial)progress();
  }
  sync(true);
  if(!rows.length){
    add(box,"p","No follow-ups remain. Check any earlier message to this manager.");
    return;
  }
  const bar=add(box,"div","","line actions");
  const editor=add(box,"div","","preview");
  editor.hidden=true;
  const response=add(box,"small");
  response.setAttribute("role","status");
  const toggle=action(bar,"Preview & edit email",()=>{
    editor.hidden=!editor.hidden;
    quickCopy.hidden=!editor.hidden;
    toggle.textContent=editor.hidden?"Preview & edit email":"Close preview";
    if(editor.children.length)return;
    function edit(label,key,type="input"){
      const input=field(editor,label,draft[key],type==="textarea"?"textarea":"input");
      if(type==="email")input.type="email";
      input.oninput=()=>{
        draft[key]=input.value;
        draft.edited=true;
        response.textContent="";
        box.querySelector(".fallback")?.remove();
        sync();
        sent.textContent=draft.state==="Sent"?"Undo sent":"Mark as sent";
      };
      return input;
    }
    const to=edit("To (optional email address)","to","email");
    edit("Subject","subject");
    action(editor,"Copy subject",()=>copy(draft.subject,"Subject"));
    edit("Greeting","greeting");
    edit("Introduction","intro","textarea");
    const generated=add(editor,"details");
    add(generated,"summary","Candidate list · "+rows.length+" (updates automatically)");
    add(generated,"pre",list);
    edit("Closing","closing","textarea");
    const controls=add(editor,"div","","line");
    action(controls,"Copy message",()=>copy(message(),"Message","copy"),"primary");
    action(controls,"Open email app",()=>{
      if(!to.reportValidity())return;
      if(!draft.subject.trim()){response.textContent="Enter a subject first.";return}
      const url="mailto:"+encodeURIComponent(draft.to)+"?subject="+encodeURIComponent(draft.subject)+"&body="+encodeURIComponent(message());
      if(url.length>1900){
        response.textContent="This draft may be cut off by your email app. Copy the subject and message separately.";
        response.scrollIntoView?.({block:"nearest"});
        return;
      }
      if(draft.state!=="Sent")record("email handoff","Email app requested");
      const link=document.createElement("a");
      link.href=url;
      link.click();
      response.textContent="Verify the recipient in your email app. If it didn’t open, use Copy message.";
    });
  });
  function record(kind,status){
    draft.last=signature();
    draft.status=status;
    draft.kind=kind;
    sync();
    sent.textContent=status==="Sent"?"Undo sent":"Mark as sent";
    if(status==="Sent"){
      box.open=false;
      box.querySelector("summary").focus();
    }
  }
  async function copy(text,label,kind){
    const original=signature();
    box.querySelector(".fallback")?.remove();
    try{
      await navigator.clipboard.writeText(text);
      if(!box.isConnected || original!==signature())return;
      response.textContent=label+" copied";
      if(kind && draft.state!=="Sent")record(kind,"Copied");
    }catch{
      const area=add(bar,"textarea","","fallback");
      area.value=text;
      area.readOnly=true;
      area.select();
      response.textContent="Press Ctrl+C or ⌘C to copy the selected text.";
    }
  }
  const quickCopy=action(bar,"Copy message",()=>copy(message(),"Message","copy"),"primary");
  const sent=action(bar,draft.state==="Sent"?"Undo sent":"Mark as sent",()=>{
    if(draft.state==="Sent"){
      draft.last=null;
      sync();
      sent.textContent="Mark as sent";
      response.textContent="Sent status removed.";
    }else if(confirm("Have you sent this version to "+owner+"? This only records your progress.")){
      record("sending","Sent");
      response.textContent="Marked as sent.";
    }
  });
  paginate(box,rows,(card,row)=>{
    const [name,email,job,,,date]=row.values;
    const line=add(card,"div","","line");
    add(line,"b",name+" · "+job);
    add(line,"strong",duration(row.age));
    add(card,"small",email+" · "+row.reason+" since "+date.replace(/ 00:00:00$/,"")+" · Due at "+duration(row.threshold));
    add(card,"p",row.action);
  });
}
function refresh(message="",openReview=false,prepared=null) {
  const {rows,today,excel,name}=currentFile;
  const opened=[...el("review").querySelectorAll(".group[open]")].map(node=>node.dataset.title);
  const data=prepared || analyze(rows,today,excel);
  currentFile.data=data;
  pending.clear();
  const {managers,review,duplicates,notes,count,clear,total}=data;
  el("lists").replaceChildren();
  el("source").textContent=name+" · "+today;
  el("heading").textContent=count===1?"1 follow-up":count+" follow-ups";
  el("stats").textContent=total+" rows · "+review.length+" for office review · "+clear+" closed or below threshold · "+duplicates.length+(duplicates.length===1?" duplicate":" duplicates")+(excluded.size?" · "+excluded.size+" excluded":"");
  notice(message);
  el("changes").hidden=!history.length && !savedRevision;
  el("undo").hidden=!history.length;
  reviewPanel(data,openReview);
  for(const group of el("review").querySelectorAll(".group")){
    if(opened.includes(group.dataset.title))group.open=true;
  }
  el("emails").hidden=Boolean(review.length && !deferred);
  for(const [owner,list] of [...managers].sort(([a],[b])=>a.localeCompare(b))) managerPanel(owner,list,today);
  for(const [owner,draft] of drafts)if(draft.last && !managers.has(owner))managerPanel(owner,[],today);
  progress();
  el("audit").replaceChildren();
  if(duplicates.length){
    const box=add(el("audit"),"details","","duplicates");
    add(box,"summary","Duplicates ("+duplicates.length+")");
    paginate(box,duplicates,issue);
  }
  for(const note of notes)add(el("audit"),"p",note);
  el("start").hidden=true;
  el("report").hidden=false;
  if(openReview)focusOn(el("feedback"));
  else if(deferred)focusOn(el("emails").querySelector("h2"));
  else focusOn(el("heading"));
}
el("undo").onclick=()=>{
  if(!canDiscardForm())return;
  const {previous,discard}=history.pop();
  for(const [number,row] of previous)currentFile.rows[number-1]=row;
  discard.forEach(n=>excluded.delete(n));
  refresh("Last correction undone.",true);
};
el("finish").onclick=()=>{
  if(!readyToSave())return;
  const {sent}=progress();
  const {count,review}=currentFile.data;
  finished=true;
  el("work").hidden=true;
  el("heading").scrollIntoView?.({block:"nearest"});
  el("summary").hidden=false;
  focusOn(el("summary").querySelector("h2"));
  el("summaryText").textContent=count+" follow-ups · "+sent+" managers marked sent · "+review.length+" rows deferred";
  el("saveFinal").hidden=false;
  notice(history.at(-1)!==savedRevision?"Save your corrected CSV before leaving.":review.length?"Deferred rows remain in your spreadsheet. Return to review to resolve them.":"");
};
el("resume").onclick=()=>{
  finished=false;
  el("summary").hidden=true;
  el("work").hidden=false;
  notice("");
};
el("saveFinal").onclick=()=>el("download").click();
el("download").onclick=()=>{
  if(!readyToSave())return;
  const rows=currentFile.rows.filter((_,i)=>!excluded.has(i+1)).map(row=>
    row.map(value=>value instanceof Date?value.toISOString().slice(0,10):value));
  const file=new Blob(["\ufeff",Papa.unparse(rows,{escapeFormulae:true})],{type:"text/csv;charset=utf-8"});
  const link=document.createElement("a");
  link.href=URL.createObjectURL(file);
  link.download="corrected-"+currentFile.today+".csv";
  link.click();
  savedRevision=history.at(-1);
  notice("CSV download requested · "+currentFile.data.review.length+" rows still need review. Drafts stay in this tab.");
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
function setForm(values) {
  for (const key of ["assessment","interview","other"]) el(key).value=values[key];
  el("weekends").checked=values.weekends;
}
function describe() {
  el("policy").textContent="Flag completed assessments at "+prefs.assessment+", interview requests at "+prefs.interview+" and other active stages at "+prefs.other+(prefs.weekends?" calendar days.":" weekdays.");
}
try{
  const saved=JSON.parse(localStorage.getItem(rulesKey));
  if(saved && typeof saved.weekends==="boolean" && ["assessment","interview","other"].every(key=>Number.isInteger(saved[key]) && saved[key]>=1 && saved[key]<=365)) prefs=saved;
}catch{}
describe();
el("configure").onclick=()=>{
  setForm(prefs);
  el("settings").hidden=!el("settings").hidden;
  el("configure").setAttribute("aria-expanded",String(!el("settings").hidden));
};
el("defaults").onclick=()=>setForm(defaults);
el("settings").onsubmit=e=>{
  e.preventDefault();
  if (!canDiscardForm()) return;
  for (const key of ["assessment","interview","other"]) prefs[key]=el(key).valueAsNumber;
  prefs.weekends=el("weekends").checked;
  describe();
  el("configure").click();
  let feedback="Rules saved in this browser.";
  try{localStorage.setItem(rulesKey,JSON.stringify(prefs))}
  catch{feedback="Rules applied for this tab only."}
  if(currentFile){
    if(finished)el("resume").click();
    refresh(feedback+" "+el("policy").textContent);
  }else el("error").textContent=feedback;
};
function csv(text) {
  const parsed=Papa.parse(text,{delimiter:",",skipEmptyLines:false});
  if (parsed.errors.length) throw Error("Check quotation marks in the CSV near record "+(parsed.errors[0].row+1)+".");
  if (parsed.data.at(-1)?.length===1 && parsed.data.at(-1)[0]==="") parsed.data.pop();
  return parsed.data;
}
let version=0;
window.addEventListener("beforeunload",event=>{
  if (dirty()) {
    event.preventDefault();
    event.returnValue=true;
  }
});
function reset(){
  version++;
  currentFile=null;
  history.length=0;
  excluded.clear();
  drafts.clear();
  el("feedback").textContent="";
  pending.clear();
  skipped.clear();
  savedRevision=undefined;
  finished=false;
  deferred=false;
  el("work").hidden=false;
  el("summary").hidden=true;
  el("review").replaceChildren();
  el("summaryText").textContent="";
  el("audit").replaceChildren();
  el("source").textContent="";
  el("settings").hidden=true;
  el("configure").setAttribute("aria-expanded","false");
  el("file").value="";
  el("lists").replaceChildren();
  el("error").textContent="";
  el("start").hidden=false;
  el("report").hidden=true;
}
async function load(file) {
  const current=++version;
  el("file").value="";
  const today=file?new Date().toLocaleDateString("sv-SE"):"2026-12-14";
  const excel=file && /\.xlsx$/i.test(file.name);
  el("error").textContent="Reading spreadsheet…";
  try {
    if (file && !/\.(csv|xlsx)$/i.test(file.name)) throw Error("Choose a CSV or Excel (.xlsx) file.");
    if (file?.size===0) throw Error("This file is empty. Choose another export.");
    let rows;
    if (excel) {
      try {rows=await readExcel(file)}
      catch {throw Error("Could not read the first worksheet. Save it as CSV UTF-8 and try again.")}
    } else rows=csv(file?await file.text():SAMPLE);
    if (version!==current) return;
    const prepared=analyze(rows,today,excel,new Set());
    if(!canReplace()){
      el("error").textContent="";
      return;
    }
    reset();
    currentFile={rows,today,excel,name:file?.name || "Sample"};
    refresh("",false,prepared);
    el("error").textContent="";
  } catch(error) {
    if(version===current){
      el("error").textContent=error.message+(currentFile?" Your previous report is still open.":"");
      focusOn(el("error"));
    }
  }
}
el("drop").onclick=()=>el("file").click();
el("file").onchange=e=>{if(e.target.files.length) load(e.target.files[0])};
el("demo").onclick=()=>load();
el("reset").onclick=()=>{if(canReplace()){reset();el("browse").focus()}};
document.ondragover=e=>{e.preventDefault();document.body.classList.add("drag")};
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove("drag")};
document.ondrop=e=>{
  e.preventDefault();
  document.body.classList.remove("drag");
  if (e.dataTransfer.files.length===1) load(e.dataTransfer.files[0]);
  else {el("error").textContent="Drop one spreadsheet at a time."}
};

