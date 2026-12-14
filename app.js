import Papa from "papaparse";
import readExcel from "read-excel-file";

const fields = ["Candidate Name","Email","Job Title","Hiring Manager","Status","Status Date"];
const rules = new Map([
  ["assessment completed",[2,"Assessment complete","Check call notes. If nobody reached out, call today."]],
  ["interview requested",[3,"Booking unconfirmed","Check the calendar. Resend the booking link if needed."]],
  ["interview scheduled",[8,"Interview scheduled","Check the appointment date and record the outcome if past."]],
  ["new candidate",[8,"New application","Review the application and record a decision."]],
  ["send assessment",[8,"Assessment pending","Check delivery and follow up if incomplete."]],
  ["offer sent",[8,"Offer outstanding","Check the deadline and confirm the candidate's decision."]]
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

function analyze(rows, today, excel) {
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
    const age = reportDay-day(raw);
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
        row.issues.unshift("Conflicting application");
        review.push(row);
      }
      continue;
    }
    for (const row of group.slice(1)) duplicates.push({...row,issues:["Duplicate of row "+first.number]});
    if (first.issues.length) { review.push(first); continue; }
    const rule = rules.get(first.stage);
    if (!rule || first.age<rule[0]) { clear++; continue; }
    managers.get(first.owner).push({...first,reason:rule[1],action:rule[2]});
    count++;
  }
  for (const list of managers.values()) list.sort((a,b)=>b.age-a.age);
  return {managers,review,duplicates,notes,count,clear,total:rows.length};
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
function managerPanel(owner, rows, today) {
  const box=panel(owner, rows.length===1?"1 follow-up":rows.length+" follow-ups");
  if (!rows.length) return;
  const bar=add(box,"div","","line actions");
  add(bar,"small","Days since last status change");
  const copy=add(bar,"button","Copy email","primary");
  copy.setAttribute("aria-label","Copy email for "+owner);
  copy.onclick=async()=>{
    const body=rows.map(({values:[name,email,job],age,reason,action})=>
      name+" — "+job+" ("+email+")\n"+age+" days in status · "+reason+"\n"+action);
    const draft=["Hi "+owner+",","Please review these applications as of "+today+". Check recent activity before reaching out.",...body].join("\n\n");
    try {
      await navigator.clipboard.writeText(draft);
      copy.textContent="Email copied";
      setTimeout(()=>copy.textContent="Copy email",2200);
    } catch {
      const area=bar.querySelector("textarea") || add(bar,"textarea");
      area.value=draft;
      area.readOnly=true;
      area.select();
      copy.textContent="Press Ctrl+C or ⌘C";
    }
  };
  paginate(box,rows,(card,row)=>{
    const [name,email,job]=row.values;
    const line=add(card,"div","","line");
    add(line,"b",name+" · "+job);
    add(line,"strong",row.age+" days");
    add(card,"small",email+" · "+row.reason);
    add(card,"p",row.action);
  });
}
function show(data,name,today) {
  const {managers,review,duplicates,notes,count,clear,total}=data;
  el("source").textContent=name+" · "+today;
  el("heading").textContent=count===1?"1 follow-up":count+" follow-ups";
  el("stats").textContent=total+" rows · "+review.length+" for office review · "+clear+" closed or below threshold · "+duplicates.length+" duplicates";
  for (const [owner,rows] of [...managers].sort()) managerPanel(owner,rows,today);
  if (review.length) {
    const box=panel("Office review",review.length+" rows");
    add(box,"p","Fix these rows in your export and drop it here again. The header is row 1.");
    paginate(box,review,issue);
  }
  if (duplicates.length) paginate(panel("Duplicates",String(duplicates.length)),duplicates,issue);
  for (const note of notes) add(el("lists"),"p",note);
  el("start").hidden=true;
  el("report").hidden=false;
}
function csv(text) {
  const parsed=Papa.parse(text,{delimiter:",",skipEmptyLines:false});
  if (parsed.errors.length) throw Error("Check quotation marks in the CSV near record "+(parsed.errors[0].row+1)+".");
  if (parsed.data.at(-1)?.join("")==="") parsed.data.pop();
  return parsed.data;
}
let version=0;
function reset(){
  version++;
  el("file").value="";
  el("lists").replaceChildren();
  el("error").textContent="";
  el("start").hidden=false;
  el("report").hidden=true;
}
async function load(file) {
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
    show(analyze(rows,today,excel),file?.name || "Sample",today);
    el("error").textContent="";
  } catch(error) {
    if (version===current) el("error").textContent=error.message;
  }
}
el("drop").onclick=()=>el("file").click();
el("file").onchange=e=>{if(e.target.files.length) load(e.target.files[0])};
el("demo").onclick=()=>load();
el("reset").onclick=reset;
document.ondragover=e=>{e.preventDefault();document.body.classList.add("drag")};
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove("drag")};
document.ondrop=e=>{
  e.preventDefault();
  document.body.classList.remove("drag");
  if (e.dataTransfer.files.length===1) load(e.dataTransfer.files[0]);
  else {reset();el("error").textContent="Drop one spreadsheet at a time."}
};
