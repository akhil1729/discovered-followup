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
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}( [0-2]\d:[0-5]\d:[0-5]\d)?$/.test(value)) {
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
function analyze(source, today, excel) {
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
    if (excluded.has(number)) return;
    if (!excel && row.length!==headers.length) {
      review.push({number,values:row,issues:["Check column count"]});
      return;
    }
    const values = indexes.map(j=>row[j] instanceof Date ? row[j].toISOString().slice(0,10) : String(row[j]??"").trim());
    const [,email,job,owner,status,raw] = values;
    const stage = status.toLowerCase();
    const issues = fields.filter((_,j)=>!values[j]).map(f=>"Missing "+f);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) issues.push("Check email");
    if (status && !rules.has(stage) && !closed.has(stage)) issues.push("Unknown status");
    const age = elapsed(day(raw),reportDay);
    if (raw && !(age>=0)) issues.push("Invalid or future date");
    if (owner && !managers.has(owner)) managers.set(owner,[]);
    const key = email && job ? JSON.stringify([email.toLowerCase(),job.toLowerCase()]) : number;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push({number,values,issues,owner,age,stage});
  });
  let clear=0, count=0;
  for (const group of groups.values()) {
    const first = group[0];
    if (group.some(row=>row.values.some((v,i)=>v!==first.values[i]))) {
      for (const row of group) {
        row.conflict=group;
        row.issues.unshift("Conflicting application");
        review.push(row);
      }
      continue;
    }
    for (const row of group.slice(1)) duplicates.push({...row,issues:["Duplicate of row "+first.number]});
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
function canReplace() {
  return (!el("lists").querySelector("form") && !history.length && ![...drafts.values()].some(d=>d.edited)) ||
    confirm("Leave this report? Unsaved corrections and edited emails will be cleared.");
}
function action(parent,label,fn,style="") {
  const button=add(parent,"button",label,style);
  button.type="button";
  button.onclick=fn;
  return button;
}
function field(parent,label,value,tag="input") {
  const control=add(add(parent,"label",label),tag);
  control.value=value;
  return control;
}
function canDiscardForm(){
  return !el("lists").querySelector("form") || confirm("Discard the open correction?");
}
function change(number,values,discard=[]) {
  const {rows,data}=currentFile;
  const previous=rows[number-1];
  const next=previous.slice();
  data.indexes.forEach((index,i)=>next[index]=values[i]);
  history.push({number,previous,discard});
  rows[number-1]=next;
  discard.forEach(n=>excluded.add(n));
  refresh("Updated row "+number+". Lists recalculated.",true);
}
function editCard(card,row) {
  issue(card,row);
  const {number,values,conflict}=row;
  if (row.issues.includes("Check column count")) {
    add(card,"small","Check separators in the source CSV and reopen it.");
    return;
  }
  const controls=add(card,"div","","line");
  action(controls,"Edit row "+number,()=>{
    if (el("lists").querySelector("form")) {
      el("lists").querySelector("form input").focus();
      el("feedback").textContent="Save or cancel the open correction first.";
      return;
    }
    controls.hidden=true;
    const form=add(card,"form");
    const grid=add(form,"div","","grid");
    const inputs=fields.map((name,i)=>{
      const input=field(grid,name,values[i],i===4?"select":"input");
      input.required=true;
      if (i===1) input.type="email";
      if (i===3) input.setAttribute("list","owners");
      if (i===4) {
        add(input,"option","Choose a status").value="";
        for (const status of [...rules.keys(),...closed]) {
          const opt=add(input,"option",status.replace(/\b\w/g,c=>c.toUpperCase()));
          opt.value=status===values[i].toLowerCase()?values[i]:opt.textContent;
          opt.selected=status===values[i].toLowerCase();
        }
      }
      if (i===5) {
        input.type="date";
        input.max=currentFile.today;
        const parsed=day(values[i]);
        input.value=Number.isFinite(parsed)?new Date(parsed*86400000).toISOString().slice(0,10):"";
      }
      return input;
    });
    const bar=add(form,"div","","line");
    action(bar,"Cancel",()=>{form.remove();controls.hidden=false});
    add(bar,"button","Save correction","primary");
    form.onsubmit=e=>{
      e.preventDefault();
      change(number,inputs.map(input=>input.value.trim()));
    };
    (inputs.find(input=>!input.validity.valid)||inputs[0]).focus();
  });
  if (conflict) {
    const others=conflict.filter(r=>r!==row).map(r=>r.number);
    action(controls,"Keep row "+number,()=>{
      if (canDiscardForm() && confirm("Keep row "+number+" and exclude rows "+others.join(", ")+" from this report and corrected CSV?")) {
        change(number,values,others);
      }
    });
  }
}
function managerPanel(owner,rows,today) {
  const box=panel(owner, rows.length===1?"1 follow-up":rows.length+" follow-ups");
  if (!rows.length) {
    add(box,"p","No follow-ups due for this manager.");
    return;
  }
  const unit=prefs.weekends?"day":"weekday";
  const duration=n=>n+" "+unit+(n===1?"":"s");
  const standard=()=>["Hi "+owner+",","Please review these applications as of "+today+". Check recent activity before reaching out.",
    ...rows.map(({values:[name,email,job],age,reason,action})=>
      name+" — "+job+" ("+email+")\n"+duration(age)+" in status · "+reason+"\n"+action)].join("\n\n");
  const subject="Weekly follow-up — "+today;
  const bar=add(box,"div","","line actions");
  const editor=add(box,"div","","preview");
  editor.hidden=true;
  const existing=drafts.get(owner);
  const stale=existing?.edited && existing.original!==standard();
  let needsRefresh=Boolean(stale);
  let draft=existing;
  function ensureDraft() {
    if (!draft || !draft.edited) {
      const original=standard();
      draft={original,body:original,subject,edited:false};
      drafts.set(owner,draft);
    }
    return draft;
  }
  const edit=action(bar,"Preview & edit email",()=>{
    editor.hidden=!editor.hidden;
    edit.textContent=editor.hidden?"Preview & edit email":"Close preview";
    if (editor.hidden || editor.children.length) return;
    ensureDraft();
    const title=field(editor,"Subject",draft.subject);
    const body=field(editor,"Message for "+owner,draft.body,"textarea");
    title.oninput=body.oninput=()=>{
      bar.querySelector("textarea")?.remove();
      draft.subject=title.value;
      draft.body=body.value;
      draft.edited=true;
      copy.disabled=!body.value.trim() || !title.value.trim() || needsRefresh;
    };
    if(stale) add(editor,"p","The list changed. Save any wording you want to keep, then refresh the email before copying.","warn");
    action(editor,"Refresh from current list",()=>{
      if (draft.edited && !confirm("Replace this edited draft with the current candidate list?")) return;
      bar.querySelector("textarea")?.remove();
      draft.edited=false;
      ensureDraft();
      body.value=draft.body;
      title.value=draft.subject;
      needsRefresh=false;
      copy.disabled=false;
      editor.querySelector(".warn")?.remove();
      warning?.remove();
      box.querySelector("summary span").textContent=rows.length===1?"1 follow-up":rows.length+" follow-ups";
    });
  });
  const copy=action(bar,"Copy email",async()=>{
    const message=ensureDraft();
    const text="Subject: "+message.subject+"\n\n"+message.body;
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent="Email copied";
      setTimeout(()=>copy.textContent="Copy email",2200);
    } catch {
      const area=bar.querySelector("textarea") || add(bar,"textarea");
      area.value=text;
      area.readOnly=true;
      area.select();
      copy.textContent="Press Ctrl+C or ⌘C";
    }
  },"primary");
  copy.setAttribute("aria-label","Copy email for "+owner);
  copy.disabled=Boolean(stale || (existing?.edited && (!existing.subject.trim() || !existing.body.trim())));
  const warning=stale?add(box,"p","List changed. Open the preview to refresh your draft.","warn"):null;
  const countLabel=box.querySelector("summary span");
  if (stale) countLabel.textContent+=" · Refresh email";
  paginate(box,rows,(card,row)=>{
    const [name,email,job,,,date]=row.values;
    const line=add(card,"div","","line");
    add(line,"b",name+" · "+job);
    add(line,"strong",duration(row.age));
    add(card,"small",email+" · "+row.reason+" since "+date.replace(/ 00:00:00$/,"")+" · Due at "+duration(row.threshold));
    add(card,"p",row.action);
  });
}
function refresh(message="",openReview=false) {
  const {rows,today,excel,name}=currentFile;
  const data=analyze(rows,today,excel);
  currentFile.data=data;
  const {managers,review,duplicates,notes,count,clear,total}=data;
  el("lists").replaceChildren();
  el("owners").replaceChildren();
  el("source").textContent=name+" · "+today;
  el("heading").textContent=count===1?"1 follow-up":count+" follow-ups";
  el("stats").textContent=total+" rows · "+review.length+" for office review · "+clear+" closed or below threshold · "+duplicates.length+(duplicates.length===1?" duplicate":" duplicates")+(excluded.size?" · "+excluded.size+" excluded":"");
  el("feedback").textContent=message;
  if (openReview) el("feedback").scrollIntoView?.({block:"nearest"});
  el("changes").hidden=!history.length;
  for (const [owner,list] of [...managers].sort(([a],[b])=>a.localeCompare(b))) {
    add(el("owners"),"option").value=owner;
    managerPanel(owner,list,today);
  }
  if (review.length) {
    const box=panel("Office review",review.length===1?"1 row":review.length+" rows");
    box.className="review";
    add(box,"p","Correct missing details or choose which conflicting row to keep.");
    paginate(box,review,editCard);
    box.open=openReview;
  }
  if (duplicates.length) {
    const box=panel("Duplicates",String(duplicates.length));
    box.className="duplicates";
    paginate(box,duplicates,issue);
  }
  for (const note of notes) add(el("lists"),"p",note);
  el("start").hidden=true;
  el("report").hidden=false;
}
el("undo").onclick=()=>{
  if (!canDiscardForm()) return;
  const {number,previous,discard}=history.pop();
  currentFile.rows[number-1]=previous;
  discard.forEach(n=>excluded.delete(n));
  refresh("Undid the change to row "+number+".",true);
};
el("download").onclick=()=>{
  const rows=currentFile.rows.filter((_,i)=>!excluded.has(i+1)).map(row=>
    row.map(value=>value instanceof Date?value.toISOString().slice(0,10):value));
  const file=new Blob(["\ufeff",Papa.unparse(rows,{escapeFormulae:true})],{type:"text/csv;charset=utf-8"});
  const link=document.createElement("a");
  link.href=URL.createObjectURL(file);
  link.download="corrected-"+currentFile.today+".csv";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
function setForm(values) {
  for (const key of ["assessment","interview","other"]) el(key).value=values[key];
  el("weekends").checked=values.weekends;
}
function describe() {
  el("policy").textContent="Flag completed assessments at "+prefs.assessment+", interview requests at "+prefs.interview+" and other active stages at "+prefs.other+(prefs.weekends?" calendar days.":" weekdays.");
}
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
  if (currentFile) refresh("Rules applied. "+el("policy").textContent);
};
function csv(text) {
  const parsed=Papa.parse(text,{delimiter:",",skipEmptyLines:false});
  if (parsed.errors.length) throw Error("Check quotation marks in the CSV near record "+(parsed.errors[0].row+1)+".");
  if (parsed.data.at(-1)?.length===1 && parsed.data.at(-1)[0]==="") parsed.data.pop();
  return parsed.data;
}
let version=0;
window.addEventListener("beforeunload",event=>{
  if (history.length || [...drafts.values()].some(d=>d.edited) || el("lists").querySelector("form")) {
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
  el("owners").replaceChildren();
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
  if (!canReplace()) return;
  reset();
  const current=version;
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
    currentFile={rows,today,excel,name:file?.name || "Sample"};
    refresh();
    el("error").textContent="";
  } catch(error) {
    if (version===current) el("error").textContent=error.message;
  }
}
el("drop").onclick=()=>el("file").click();
el("file").onchange=e=>{if(e.target.files.length) load(e.target.files[0])};
el("demo").onclick=()=>load();
el("reset").onclick=()=>{if(canReplace()) reset()};
document.ondragover=e=>{e.preventDefault();document.body.classList.add("drag")};
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove("drag")};
document.ondrop=e=>{
  e.preventDefault();
  document.body.classList.remove("drag");
  if (e.dataTransfer.files.length===1) load(e.dataTransfer.files[0]);
  else {el("error").textContent="Drop one spreadsheet at a time."}
};

