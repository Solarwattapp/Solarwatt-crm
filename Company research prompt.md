# Company research prompt — for another chat

Two things in this file: the prompt to paste (Part A), and the HTML template the other chat must fill in (Part B). You can paste Part A alone if the template is included — it is, so just copy from "PART A" to the end.

---

## PART A — paste this into the other chat

You are researching one Australian solar company so its record can be created in a CRM. I will give you a company name, a website, or both. Find as much of the following as you can, then return it as a self-contained HTML page with a Copy button on every field.

**Identify the company first.** Make sure the name and website belong to the same business. Note the legal entity name and ABN if you can find them. If the company is not Australian or cannot be identified with confidence, say so plainly and stop — don't pad the record with guesses.

**Where to look, in this order**

1. The company's own website: home, about, contact, service areas, brands, careers, team.
2. Their SolarQuotes installer review page — the overall score out of 5, the number of reviews, and the four sub-scores (value for money, quality of system, installation, customer service).
3. Their Google Business Profile — star rating and review count.
4. LinkedIn — the company page and any named staff with sales, director, operations or procurement titles.
5. Facebook, Instagram, YouTube — only for a handle or a service-area claim.
6. ABN Lookup and the CEC approved-retailer / Solar Accreditation lists — for legal name, address and accreditation.
7. Anything else public and specific: local news, supplier "find an installer" pages, trade directories.

**Rules that matter more than completeness**

- Never invent a value. If something isn't public, write `not found` and, in the notes, say what you checked. A blank is useful; a wrong phone number is not.
- Every value carries a source URL. If two sources disagree, give both and say which you trust.
- Never guess an email address. If you infer one from a pattern (first.last@domain), write it as `(inferred — verify)`.
- Ratings are only valid with the review count and the date you checked: `4.9 (527 reviews, checked 4 Dec 2026)`.
- Only include people who are publicly listed with a name and a business role. No personal mobiles, no home addresses, maximum 8 contacts, decision-makers first.
- Brands: only tick a brand the company actually claims or is documented installing. Don't infer from a single product photo. Main brands = the two they lead with.
- Partnerships: only record one when the company states it themselves ("Tesla Certified Installer", "Sungrow Gold Partner"). Map it to the tier list below and quote their wording in the notes. If they say nothing, leave partnerships empty.
- Keep every field value short — one line, no sentences. Anything longer belongs in the notes.

**Field list — use these exact labels and this order**

Company section: Company name · Website · Segment · Status · Industry · Company size · Billing address · City · State · Country · Phone · Email · LinkedIn · Facebook · Instagram · YouTube · Service postcodes · State coverage · Brands installed · Main brands · Brand partnerships · SolarQuotes page · SolarQuotes rating · Google rating · Payment terms · Tags

Contact sections (repeat for each person): Name · Title · Role · Email · Phone · Mobile · LinkedIn · Primary

Notes section: Legal entity & ABN · Summary · Sources checked

**Controlled vocabularies — use only these values**

- Segment: Installer, EPC, Distributor, Retailer, Wholesaler
- Status: Prospect (default for a new company)
- Company size: Small (under 20 batteries/month), Medium (20–50), Large (50–100), Pro (more than 100) — leave blank unless the site says something concrete
- Partner level (the Solarwatt partner scale, separate from brand partnerships): Authorised installer, Gold partner, Platinum partner, Diamond partner — usually `not found`
- Contact Role: Decision maker, BDM, Installer, Operations, Admin, Finance, Logistics, Sales
- Brands installed — only from: Tesla, Sungrow, Deye, FoxESS, Alpha, Anker, EcoFlow, Goodwe, Sigenergy, Fronius, Solarwatt, Growatt, Jinko, Canadian Solar, Enphase, BYD, Sofar, FranklinWH, Hinen, iStore
- Brand partnership tiers: Authorised, Silver, Gold, Platinum, Premium

**Output**

Return one HTML artifact, self-contained, no external files — fill in the DATA array in the template below and change nothing else. Values go in the second slot of each `[label, value, source]` triple; put the source URL in the third slot, which is rendered small under the value. Then, after the artifact, repeat the same data as a plain text block in a code fence (`Label: value`, one per line) in case the artifact can't be opened.

---

## PART B — the template (already part of the prompt above; the other chat only edits DATA)

```html
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Company profile</title>
<style>
body{font:14px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;background:#F2F6F5;color:#12211F;margin:0;padding:24px 16px}
.card{max-width:780px;margin:0 auto;background:#fff;border:1px solid #DCE5E4;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(11,87,84,.06)}
h1{font-size:17px;margin:0;padding:16px 18px;border-bottom:1px solid #E6ECEB;letter-spacing:-.01em}
h2{font-size:11.5px;letter-spacing:.07em;text-transform:uppercase;color:#6A7B79;margin:18px 18px 4px;font-weight:600}
table{width:100%;border-collapse:collapse}
td{padding:7px 6px;border-bottom:1px solid #F1F5F4;vertical-align:top}
td.k{width:150px;color:#5A6B69;font-size:12.5px;padding-left:18px}
td.v{font-weight:500;word-break:break-word}
td.a{width:66px;text-align:right;padding-right:18px}
.src{display:block;color:#93A3A1;font-size:10.5px;margin-top:2px;word-break:break-all;font-weight:400}
button{font:inherit;font-size:11.5px;padding:3px 10px;border:1px solid #CBD8D6;background:#fff;border-radius:6px;cursor:pointer;color:#0B5754}
button:hover{background:#EAF3F2}
button.ok{background:#0B5754;color:#fff;border-color:#0B5754}
.bar{position:sticky;bottom:0;background:#fff;border-top:1px solid #E6ECEB;padding:12px 18px;display:flex;gap:10px;align-items:center}
.bar .big{padding:8px 16px;font-size:12.5px}
#msg{font-size:11.5px;color:#6A7B79}
</style></head>
<body>
<div class="card">
  <h1 id="ttl">Company profile</h1>
  <div id="body"></div>
  <div class="bar"><button class="big" onclick="copyAll()">Copy for CRM</button><span id="msg"></span></div>
</div>
<script>
/* ---------- the only part to edit ---------- */
const DATA = [
  {section:'Company', fields:[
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
  ]},
  {section:'Contact — First Last', fields:[
    ['Name','',''],
    ['Title','',''],
    ['Role','',''],
    ['Email','',''],
    ['Phone','',''],
    ['Mobile','',''],
    ['LinkedIn','',''],
    ['Primary','','']
  ]},
  {section:'Notes', fields:[
    ['Legal entity & ABN','',''],
    ['Summary','',''],
    ['Sources checked','','']
  ]}
];
/* ---------- leave the rest alone ---------- */
const body = document.getElementById('body');
let all = '';
const seen = {};
DATA.forEach(g=>{
  const h = document.createElement('h2'); h.textContent = g.section; body.appendChild(h);
  const t = document.createElement('table');
  g.fields.forEach(f=>{
    const k = f[0], v = f[1] || '', s = f[2] || '';
    const tr = document.createElement('tr');
    const c1 = document.createElement('td'); c1.className = 'k'; c1.textContent = k;
    const c2 = document.createElement('td'); c2.className = 'v'; c2.textContent = v || '—';
    if(s){ const sp = document.createElement('span'); sp.className = 'src'; sp.textContent = s; c2.appendChild(sp); }
    const c3 = document.createElement('td'); c3.className = 'a';
    const b = document.createElement('button'); b.textContent = 'Copy';
    b.onclick = ()=>{ copyText(v); b.textContent = 'Copied'; b.classList.add('ok');
      setTimeout(()=>{ b.textContent = 'Copy'; b.classList.remove('ok'); }, 1200); };
    c3.appendChild(b);
    tr.append(c1, c2, c3); t.appendChild(tr);
    if(!seen[g.section]){ seen[g.section] = 1; all += (all? '\n' : '') + '--- ' + g.section.toUpperCase() + ' ---\n'; }
    all += k + ': ' + v + '\n';
  });
  body.appendChild(t);
});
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
function copyAll(){ copyText(all); document.getElementById('msg').textContent = 'Copied — paste it into Clients → Paste company'; }
document.getElementById('ttl').textContent = (DATA[0].fields[0][1] || 'Company profile');
</script>
</body></html>
```

---

## How to use it

1. Open a new chat in ChatGPT, Claude or Gemini and paste everything from PART A down, including the template.
2. Then type just the company: a name, a website, or both — e.g. `Positive Energy Solutions Pty Ltd, positiveenergysolutions.com.au`.
3. The reply should be an HTML card with a Copy button per field and **Copy for CRM** at the bottom. Press that once, then in the CRM go to Clients → **Paste company**, drop it in, and press Create company: the form opens filled in, with the contacts queued behind it.
4. If the chat won't render HTML, say "give me the plain text block only" — you still get every field, just without buttons.

Fields marked `not found` are worth a two-minute phone call rather than an invented value — especially service postcodes, which drive which leads get offered to the company.

**Why the field labels matter.** The CRM reads the copied text by label — `Company name:`, `Website:`, `Brands installed:`, `--- CONTACT ---`, and so on. Don't rename labels, don't translate them, and keep one value per line. The importer also accepts JSON (`{"company":{…},"contacts":[…]}`) if you'd rather hand it that from a script.
