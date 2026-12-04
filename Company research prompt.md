# Company research prompt — batch mode

Give it one company or a list of fifty. It returns one row per company — the name and a **Copy for CRM** button — and what you copy goes straight into the CRM's Clients → **Paste company** box.

---

## PART A — paste this into the other chat

You are researching Australian solar companies so their records can be created in a CRM. I will give you one company or a list of companies (names, websites, or both — one per line or comma separated). Work through **every** company in the list, one at a time, and give me a row for each.

**For each company, identify it first.** Make sure the name and website belong to the same business. Note the legal entity name and ABN if you can find them. If a company can't be identified with confidence, still give it a row — the name, and a note saying what you could and couldn't find — so the count matches what I sent.

**Where to look, in this order**

1. The company's own website: home, about, contact, service areas, brands, team.
2. Their SolarQuotes installer review page — overall score out of 5, number of reviews, and the four sub-scores (value for money, quality of system, installation, customer service).
3. Their Google Business Profile — star rating and review count.
4. LinkedIn — the company page and named staff with sales, director, operations or procurement titles.
5. Facebook, Instagram, YouTube — for a handle or a service-area claim only.
6. ABN Lookup, the CEC approved-retailer list and Solar Accreditation — legal name, registered address, accreditation.
7. Anything else public and specific: local news, supplier "find an installer" pages, trade directories.

**Address coordinates are not optional.** Every company needs a `Coordinates` value so the pin lands on the right building in the CRM's map.

- Geocode the **street address**, not the suburb and not the postcode centre.
- Format: decimal degrees, `latitude, longitude`, at least 4 decimals — `-27.5647, 153.0214`. Latitude first, negative in the southern hemisphere.
- Cross-check the pin against the stated state and postcode before you output it: if the coordinates fall outside that state's bounds, you have the wrong address — redo it rather than shipping a pin in the wrong place.
- If the only thing you can find is a suburb centroid, give it and write `(suburb centroid)` after the numbers.
- If the website address and the ABN registered address differ, use the one they actually operate from, and say so in the notes.

**Rules that matter more than completeness**

- Never invent a value. If something isn't public, write `not found`. A blank is useful; a wrong phone number is not.
- Every value carries a source URL. If two sources disagree, give both and say which you trust.
- Never guess an email address. If you infer one from a pattern, write it as `(inferred — verify)`.
- Ratings only count with the review count and the date checked: `4.9 (527 reviews, checked 4 Dec 2026)`.
- Only include people publicly listed with a name and a business role. No personal mobiles, no home addresses, maximum 8 per company, decision-makers first.
- Brands: only tick what the company claims or is documented installing. Main brands = the two they lead with.
- Partnerships: only when the company states it themselves ("Tesla Certified Installer", "Sungrow Gold Partner"), mapped to the tier list below, with their wording quoted in the notes.
- Keep every value to one line. Anything longer belongs in the notes.

**Field list — use these exact labels and this order**

Company: Company name · Website · Segment · Status · Industry · Company size · Billing address · City · State · Country · Coordinates · Phone · Email · LinkedIn · Facebook · Instagram · YouTube · Service postcodes · State coverage · Brands installed · Main brands · Brand partnerships · SolarQuotes page · SolarQuotes rating · Google rating · Payment terms · Tags

Each contact: Name · Title · Role · Email · Phone · Mobile · LinkedIn · Primary

Notes: Legal entity & ABN · Summary · Sources checked

**Controlled vocabularies — use only these values**

- Segment: Installer, EPC, Distributor, Retailer, Wholesaler
- Status: Prospect (default for a new company)
- Company size: Small (under 20 batteries/month), Medium (20–50), Large (50–100), Pro (more than 100) — blank unless the site says something concrete
- Partner level (the Solarwatt scale, separate from brand partnerships): Authorised installer, Gold partner, Platinum partner, Diamond partner — usually `not found`
- Contact Role: Decision maker, BDM, Installer, Operations, Admin, Finance, Logistics, Sales
- Brands installed, only from: Tesla, Sungrow, Deye, FoxESS, Alpha, Anker, EcoFlow, Goodwe, Sigenergy, Fronius, Solarwatt, Growatt, Jinko, Canadian Solar, Enphase, BYD, Sofar, FranklinWH, Hinen, iStore
- Brand partnership tiers: Authorised, Silver, Gold, Platinum, Premium

**Output**

One HTML artifact, self-contained, no external files. Fill in the `DATA` array in the template below — one object per company, in the order I gave them — and change nothing else.

The result should be a list where each row is **just the company name and a Copy for CRM button**, with the detail folded away behind a "Details" toggle for checking. Pressing that button copies one company's whole block — company fields, then each contact — which I paste into the CRM one company at a time. Include a company even when the research came back thin, with its note explaining why.

If the artifact can't be rendered, give me the same thing as plain text blocks, one per company, separated by a blank line.

---

## PART B — the template (the other chat only edits DATA)

```html
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Company research</title>
<style>
body{font:14px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;background:#F2F6F5;color:#12211F;margin:0;padding:24px 16px}
.wrap{max-width:820px;margin:0 auto}
.top{display:flex;align-items:baseline;gap:10px;margin:0 2px 12px}
.top h1{font-size:18px;margin:0;letter-spacing:-.01em}
.top span{font-size:12px;color:#6A7B79}
.co{background:#fff;border:1px solid #DCE5E4;border-radius:10px;margin-bottom:10px;overflow:hidden}
.coh{display:flex;align-items:center;gap:10px;padding:11px 14px}
.coh .name{font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tag{font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;color:#6A7B79;background:#F1F5F4;border-radius:20px;padding:2px 8px}
button{font:inherit;font-size:12px;padding:5px 12px;border:1px solid #CBD8D6;background:#fff;border-radius:7px;cursor:pointer;color:#0B5754;white-space:nowrap}
button:hover{background:#EAF3F2}
button.ok{background:#0B5754;color:#fff;border-color:#0B5754}
details{border-top:1px solid #F0F4F3}
summary{cursor:pointer;padding:8px 14px;font-size:12px;color:#6A7B79;list-style:none}
summary::-webkit-details-marker{display:none}
summary:before{content:"▸ ";color:#93A3A1}
details[open] summary:before{content:"▾ "}
.note{margin:0 14px 8px;font-size:11.5px;color:#8A6A3A;background:#FBF6EC;border-radius:6px;padding:7px 9px;line-height:1.5}
h2{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#6A7B79;margin:12px 14px 4px}
table{width:100%;border-collapse:collapse}
td{padding:6px 6px;border-bottom:1px solid #F4F7F6;vertical-align:top;font-size:13px}
td.k{width:150px;color:#5A6B69;font-size:12px;padding-left:14px}
td.v{font-weight:500;word-break:break-word}
.src{display:block;color:#93A3A1;font-size:10px;margin-top:1px;word-break:break-all;font-weight:400}
</style></head>
<body>
<div class="wrap">
  <div class="top"><h1>Company research</h1><span id="count"></span></div>
  <div id="body"></div>
</div>
<script>
/* ---------- the only part to edit: one object per company, in my order ---------- */
const DATA = [
  {
    name: 'Sunline Solar Pty Ltd',
    status: 'researched',
    note: '',
    fields: [
      ['Company name','',''],
      ['Website','',''],
      ['Segment','',''],
      ['Status','Prospect',''],
      ['Industry','',''],
      ['Company size','',''],
      ['Billing address','',''],
      ['City','',''],
      ['State','',''],
      ['Country','Australia',''],
      ['Coordinates','',''],
      ['Phone','',''],
      ['Email','',''],
      ['LinkedIn','',''],
      ['Facebook','',''],
      ['Instagram','',''],
      ['YouTube','',''],
      ['Service postcodes','',''],
      ['State coverage','',''],
      ['Brands installed','',''],
      ['Main brands','',''],
      ['Brand partnerships','',''],
      ['SolarQuotes page','',''],
      ['SolarQuotes rating','',''],
      ['Google rating','',''],
      ['Payment terms','',''],
      ['Tags','','']
    ],
    contacts: [
      { label:'First Last', fields:[
        ['Name','',''],['Title','',''],['Role','',''],['Email','',''],
        ['Phone','',''],['Mobile','',''],['LinkedIn','',''],['Primary','','']
      ]}
    ]
  }
];
/* ---------- leave the rest alone ---------- */
const body = document.getElementById('body');
document.getElementById('count').textContent = DATA.length + ' compan' + (DATA.length===1? 'y' : 'ies');

DATA.forEach(co=>{
  const card = document.createElement('div'); card.className = 'co';
  const head = document.createElement('div'); head.className = 'coh';
  const nm = document.createElement('div'); nm.className = 'name'; nm.textContent = co.name || 'Untitled';
  head.appendChild(nm);
  if(co.status){ const t = document.createElement('span'); t.className = 'tag'; t.textContent = co.status; head.appendChild(t); }
  const btn = document.createElement('button'); btn.textContent = 'Copy for CRM';
  const block = coText(co);
  btn.onclick = ()=>{ copyText(block); btn.textContent = 'Copied'; btn.classList.add('ok');
    setTimeout(()=>{ btn.textContent = 'Copy for CRM'; btn.classList.remove('ok'); }, 1200); };
  head.appendChild(btn);
  card.appendChild(head);

  const det = document.createElement('details');
  const sum = document.createElement('summary'); sum.textContent = 'Details'; det.appendChild(sum);
  if(co.note){ const p = document.createElement('p'); p.className = 'note'; p.textContent = co.note; det.appendChild(p); }
  det.appendChild(tableFor(co.fields));
  (co.contacts||[]).forEach(c=>{
    const h = document.createElement('h2'); h.textContent = 'Contact — ' + (c.label||'');
    det.appendChild(h); det.appendChild(tableFor(c.fields));
  });
  card.appendChild(det);
  body.appendChild(card);
});

function tableFor(fields){
  const t = document.createElement('table');
  (fields||[]).forEach(f=>{
    const tr = document.createElement('tr');
    const k = document.createElement('td'); k.className = 'k'; k.textContent = f[0];
    const v = document.createElement('td'); v.className = 'v'; v.textContent = f[1] || '—';
    if(f[2]){ const s = document.createElement('span'); s.className = 'src'; s.textContent = f[2]; v.appendChild(s); }
    tr.append(k, v); t.appendChild(tr);
  });
  return t;
}
function coText(co){
  let t = '--- COMPANY ---\n';
  (co.fields||[]).forEach(f=>{ t += f[0] + ': ' + (f[1] || 'not found') + '\n'; });
  (co.contacts||[]).forEach(c=>{
    t += '\n--- CONTACT — ' + String(c.label||'').toUpperCase() + ' ---\n';
    (c.fields||[]).forEach(f=>{ t += f[0] + ': ' + (f[1] || '') + '\n'; });
  });
  return t;
}
function copyText(t){
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(t).then(()=>{}, fallback);
  } else fallback();
  function fallback(){
    const ta = document.createElement('textarea'); ta.value = t;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
}
</script>
</body></html>
```

---

## How to use it

1. New chat (or a Project, so you don't paste the prompt every time) → paste everything from PART A down, including the template.
2. Then send the list: `Sunline Solar Pty Ltd — sunlinesolar.com.au`, one per line, or just a column of names. Ten or fifteen at a time works well; fifty in one go gets thin at the end.
3. You get one row per company. Press **Copy for CRM**, then in the CRM: Clients → **Paste company** → Ctrl+V → **Create company**. The form opens filled in with the contacts queued behind it; save, and move to the next row.
4. Open **Details** whenever something looks off — every value has its source under it, and the note says what was missing.

Two things worth checking on every record before you save: that **Coordinates** put the pin on the right building (the company page map will show it), and that **Service postcodes** are filled — those decide which leads get offered to that installer.
