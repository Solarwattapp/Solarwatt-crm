# Prompt for another chat — turn any company list into a file the CRM reads

Copy everything between the two lines and paste it into a chat that has your Excel or CSV attached.

---

You are preparing a company list for a solar and battery wholesaler's CRM. I will give you an Excel or CSV file. Convert it into one clean CSV that the CRM can import without errors, following the specification below exactly.

## Output

- One file: `companies.csv`, UTF-8, comma separated, quoted where a value contains a comma. One header row, then one row per company.
- No merged cells, no blank rows, no totals, no title rows above the header, no colour coding, no formulas in the cells.
- Never invent data. If a field is missing, leave it empty — do not write "N/A", "-", "unknown" or "TBC".
- If you cannot attach a file, return the CSV as text in a single code block and nothing else.

## Columns — use these headings, in this order

| Heading | What goes in it |
|---|---|
| `Company` | Registered trading name, nothing else. No ABN, no "Pty Ltd" needed but keep it if that is the real name. **Required — a row without it is dropped.** |
| `Address` | Street address of the main location, without suburb, state or postcode. |
| `Suburb` | Suburb only. |
| `State` | Two or three letters: `ACT`, `NSW`, `NT`, `QLD`, `SA`, `TAS`, `VIC`, `WA`. Nothing else. |
| `Postcode` | Four digits only. `4223`, never `QLD 4223`. If unknown, leave empty rather than guess. |
| `Phone` | Company phone, digits and spaces. Keep the area code. |
| `Email` | The company's general inbox (`info@`, `sales@`, `admin@`). Not a person's address. |
| `Website` | Domain only: `company.com.au`. No `https://`, no `www`, no trailing slash. |
| `Category` | Exactly one of: `Installer`, `Distributor`, `Retailer`, `Builder`, `Electrician`, `Wholesaler`, `Consultant`, `Other`. |
| `Notes` | One short sentence, plain text, no line breaks: what they do, why they are worth keeping, who you met. |
| `Contact 1 Name` | Full name of the first person. |
| `Contact 1 Title` | Job title, e.g. `Director`, `Owner`, `Purchasing Manager`. |
| `Contact 1 Email` | That person's email. |
| `Contact 1 Phone` | That person's mobile or direct line. |
| `Contact 2 Name` … `Contact 4 Phone` | Same four fields for the second, third and fourth person. |

Add `Contact 5`, `Contact 6` and so on if a company genuinely has more people — the importer reads any number. Leave the contact cells empty when a company has no named person; the company is still imported.

## Rules that matter most

1. **One row per company.** If the same business appears twice in my file, merge it into a single row and put all of its people into the contact columns. Never output two rows for the same business.
2. **One person per contact slot.** Never put two names in one cell, never put "Jane / Tom" together.
3. **The company email and a person's email are different columns.** Do not copy one into the other.
4. **Do not merge branch locations into a second row.** Use the head office in the address fields and list branches in `Notes`.
5. **Keep the company name as close to the source as possible** — do not expand, translate or "tidy" it into something different, because the CRM matches records on the name.
6. If a row is a person with no company (a mobile number and a name, no business), drop it and tell me at the end.
7. Do not add columns I did not ask for. Do not rename the headings.

## Example of the finished shape

```
Company,Address,Suburb,State,Postcode,Phone,Email,Website,Category,Notes,Contact 1 Name,Contact 1 Title,Contact 1 Email,Contact 1 Phone,Contact 2 Name,Contact 2 Title,Contact 2 Email,Contact 2 Phone
Sunline Solar,12 Kortum Drive,Currumbin,QLD,4223,07 5555 1188,info@sunlinesolar.com.au,sunlinesolar.com.au,Installer,Met at the Gold Coast expo - keen on the 10 kWh stack,Jane Doe,Director,jane@sunlinesolar.com.au,0400 111 222,Tom Hale,Operations,tom@sunlinesolar.com.au,
Coast Power Electrical,4/9 Ern Harley Drive,Burleigh Heads,QLD,4220,07 5555 2244,admin@coastpower.com.au,coastpower.com.au,Electrician,Does its own battery installs,Lee Marin,Owner,lee@coastpower.com.au,0412 555 000,,,,
Northern Rivers Batteries,22 River Street,Murwillumbah,NSW,2484,,hello@nrbatts.com.au,nrbatts.com.au,Retailer,Retail counter plus small install crew,,,,,,,,
```

## Before you hand it over

1. Every row has a `Company`.
2. Every `State` is one of the eight abbreviations or empty, and every `Postcode` is four digits or empty.
3. Every `Category` is from the allowed list.
4. No duplicated company names in the file.
5. No contact email sitting in the `Email` column.
6. Tell me: how many companies, how many people, and list any rows you dropped and why.

---

## For you, not the other chat

1. Save the CSV it gives you, or just open it and copy the rows.
2. CRM → **Companies** → **Import a list** → paste the rows or **Choose a CSV**.
3. Press **Check the list**. It reads every row and marks each one **new** or **on file** before anything is saved. Leave **Fill blanks on records already on file** ticked so a second export can top up phone numbers and people without creating a duplicate company.
4. Press **Import**. People land on the company record, and they move across as contacts the moment you promote the company to a prospect.

Duplicates are caught on four keys: same name + postcode, same name + suburb, same website domain, same phone. A name on its own is never treated as a duplicate, because a chain can share a name across towns — the **Duplicates** button is there to review those by eye.

If your file has multiple branches of one business, keep them as one row (head office) and let the notes carry the rest. If you later need each branch in the CRM, add a company per branch with the branch's own postcode — the postcode makes them different records.
