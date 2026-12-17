# Whitman Associates Lead Desk

A password-protected page that lists employers in Washington, DC, Northern Virginia, Montgomery County and Prince George's County whose office staffing is about to change, scores each one, and drafts a letter for [Whitman Associates](https://whitmanjobs.com/) to send. Every lead comes from a dated public record.

**Address:** https://hamzaaslamcoalition.github.io/whitman-associates-layoff-hiring-leads/ (password required)

**Refreshed twice a day.** A scheduled GitHub Actions job collects new records twice a day, morning and evening Eastern, and republishes the page. Counts, the grade spread and the state of each source are on the Sources tab.

## The two lead families

| Family | What the record says | Who to reach | Why now |
|---|---|---|---|
| Layoff Leads | An employer told a labor agency (WARN notice) or the SEC (restructuring costs, Form 8-K item 2.05) that jobs are ending | The contact named on the notice, or Human Resources | The weeks between the notice and the day the jobs end |
| Hiring Leads | New funding (SEC Form D), a federal contract won, new lobbying clients, a new office in DC, or an office-support job open on the employer's own job board | The company office, or the contact a lobbying registration names | The record is days or weeks old, before the roles are filled another way |

An employer with both kinds of record is one layoff lead. The growth record is shown under "Also on record" and earns no points, so the employer gets one letter and it is the careful one: no congratulations to a company that has just announced layoffs.

Layoff letters lead with placing the people who are leaving. A permanent job costs them nothing, because the hiring company pays all fees, as Whitman's permanent placement page says. Then comes one line offering temporary cover. Whitman's site has no outplacement service, so the letters claim none. Hiring letters congratulate, ask which roles are needed, and offer temp, temp-to-perm or direct hire.

## Tabs

- **Leads**: the working list beside a map. Filter by family, grade, lead type, area, source, contact on file, outreach status and record date; search names, streets and ZIP codes. Click a lead for the why-now line, the facts, who to reach, what to offer, a draft letter, outreach status, notes and the score breakdown. Export the filtered list or a mailing list to CSV.
- **Sources**: the status of every source, the last 14 scans, leads per day by source, what each source provides, the publishers' own statements, the records left out and why, and the sources checked and not used.
- **Scoring**: grade bands, every rule with its points and how many leads match, and a worked example. Generated from `scripts/rules.mjs`, so it matches the code.
- **Services**: the Whitman services and roles each lead is offered, linked to pages on whitmanjobs.com. Whitman publishes no fees, so none are shown.

## Where the data comes from

| Source | Publisher | What it adds | Contact fields |
|---|---|---|---|
| WARN notices, Virginia | Virginia Works | Layoff leads: employer, notice date, date the jobs end, workers affected, site city | Street address and the contact named on the notice |
| WARN notices, DC | DC Department of Employment Services | Layoff leads, same fields | None on the notice. An address is filled from a recent DC certificate of occupancy only when the name matches exactly |
| WARN notices, Maryland | Maryland Department of Labor | Layoff leads for Montgomery and Prince George's counties and the rest of the area | Company address |
| Restructuring, SEC Form 8-K item 2.05 | SEC | Layoff leads from public companies | Business address and phone |
| New funding, SEC Form D | SEC | Hiring leads, with pooled funds, limited partnerships and real estate vehicles removed | Business address and phone |
| Federal contract awards | USAspending.gov | Hiring leads, kept when the work is in the area and is something Whitman staffs | Company address |
| New lobbying registrations | US Senate Office of Public Records (LDA.gov) | Hiring leads: firms with three or more new clients in 30 days, and organizations that registered for themselves | Address, phone and the contact the registration names |
| Certificates of occupancy | DC Department of Buildings, through Open Data DC (CC BY 4.0) | Hiring leads: new office space in DC | Street address |
| Employers' own job boards | Each employer, through Greenhouse | Office-support openings, checked for the best leads from the other sources and in one case a lead of its own | A link to the posting |

SEC data comes only from `efts.sec.gov` and `data.sec.gov`. The collector sends no contact details anywhere and makes no request to `www.sec.gov`, so Form D leads show no officers and no amount raised, and the page says so. The filing archive is listed under "Checked and not used" for that reason.

The Sources tab carries the Senate's statement that it cannot vouch for the lobbying data, with the date it was read.

**Checked and not used** (the full list, with a reason for each, is on the Sources tab): the SEC filing archive, Form 8-K item 5.02, DC corporate registrations and business licenses, NPPES, Montgomery and Prince George's permit and occupancy data, the IRS nonprofit file (used only as a lookup), federal grants, NSF and NIH awards, FDIC branches, bankruptcy feeds, economic development feeds, Arlington County commercial tenant permits (the county's terms limit the data to non-commercial, personal use; it can return with the county's written permission), several sources that need a key or a license, and sites whose terms forbid automated collection.

## How a lead is scored

Each lead scores 0 to 100. The points of every rule it matches are added up and the total is held between 0 and 100. Rules fall in six groups: timing, event, fit, size, contact and second signals. A layoff lead is timed by the date the jobs end; every other lead by the date of its record. Fit follows the client types Whitman names on its site: law firms, associations and nonprofits score highest. A site known from a public report to be mostly production work scores lower.

**A** is 75 and up (call this week), **B** 60 to 74 (letter or email, then call within the month), **C** 45 to 59 (next mail drop, watch for a second record), **D** under 45. The points are in `scripts/rules.mjs` and shown with live counts on the Scoring tab. After changing a point value, run `node scripts/collect.mjs --rescore`.

## How the twice-daily refresh handles trouble

| What happens | What the scan does | What the page shows |
|---|---|---|
| The code is broken (`npm test` fails) | Stops before collecting | The live page stays as it was |
| Short rate limit | Waits and carries on | Connected |
| Long rate limit (10 minutes or more) | Stops calling that source and skips it until the limit clears | "Rate limit reached" or "Waiting for rate limit", with records from its last good pull |
| Some detail lookups cut off by a limit | Keeps the leads, finishes the lookups on later scans | "Connected, some lookups deferred" |
| Source down, slow, or answering with errors | Retries with a growing wait, then uses its last good pull | "Not responding", with the time of that pull |
| Source changed so the scan cannot read it, or answers with nothing at all | Treated as down. A core source's empty answer never replaces a good pull | "Not responding", with the last good pull |
| A request refused outright | Marks the source and keeps the last good pull | "Request refused", with a note to check whether the site changed its rules for automated reading |
| The same lookup put off or refused in four scans in a row | Publishes as usual and marks the run failed, so GitHub emails the repository owner | "Connected, lookups keep failing", with which lookup |
| The history cannot be restored | Stops before collecting, so the saved copy is not replaced | The live page stays as it was |
| The history cannot be saved | Publishes the page, keeps the copy from the scan before, and marks the run failed | The new page |
| Four failed scans in a row, or a pull older than 3 days | Publishes with the last good pull and marks the run failed, so GitHub emails the repository owner | The source and what to do |
| Nothing usable from the core sources, or the page check fails | Leaves the live page as it was and marks the run failed | Yesterday's page |

Records outside each source's window drop off; the Virginia and DC WARN sources keep a notice older than 90 days while its last date is still ahead. The Sources tab has the status table and the last 14 scans. Each run also writes a status table to its GitHub run page. The repository is public, so logs and run summaries carry counts and statuses only, never lead names. Three small settings files in `sources/` do name a few employers, because the scan needs them: the job boards it reads, two names for one employer, and one site known from a news report to be a printing plant. They hold no contacts, grades or lead status.

Between scans the collector keeps its history (each source's last good pull, cached lookups, the status record) in one encrypted file on a separate branch, `state`. That branch holds a single commit, which each scan replaces, so the repository does not grow. The file has its own password, `STATE_PASSWORD`, so the page's password cannot open it. Before it is encrypted, private people named as lobbying clients and the contacts of records that are not leads are removed. Raw pulls and the dropped-record sample are rebuilt every scan and are not saved.

`npm test` runs the model and per-source failure tests against mock APIs and pages, including a check that text reaching the page from the collector holds no fixed years, prices or stale claims.

## Maryland notices and `--without warn-md`

Maryland's labor department asks that AI tools not read its WARN notice text. The scheduled script is a plain program and reads the page. Anything an AI tool looks at (previews, samples, screenshots, tests, reviews) is built with `--without warn-md`, which means:

- the source is not fetched, not read from its last good pull, and not in the output;
- Maryland rows are kept in their own files (`.cache/last-good/warn-md.json`, `.cache/leads.raw.md.json`, `.cache/fed-recipients.md.json`), so the main raw file is always safe to open;
- the merge runs after the filter, so no Maryland address or count reaches a merged lead in a preview, and a lead can score differently in a preview than in the published build;
- the page says plainly that the source was left out on purpose and that nothing is wrong with it.

`data/leads.json` from a full run holds Maryland rows. Check that `meta.without` lists `warn-md` before opening a file that an AI tool will read.

## Phone, email and mail

Most records carry no phone or email. Phones appear where the publisher prints a company line (SEC filings, lobbying registrations). Named contacts are limited to two kinds, both published in a business role: the contact on a Virginia WARN notice and the contact on a lobbying registration. That contact can be one of the firm's own lobbyists; other lobbyists are only counted. Officers, owners and registered agents are not read. The mailing list leaves out any lead with no street address of its own, any lead marked Not interested or Do not contact, and a head office is labelled as one.

## Privacy

- No private person is named. A record whose only name is a person's is dropped.
- Organizations and the business contacts above are shown as the publisher shows them.
- Honor every request to stop and mark it "Do not contact"; those leads leave the mailing list.
- Check any phone number against the National Do Not Call Registry before calling.
- Statuses, notes and sender details are saved in the browser on the machine that made them. Nothing is sent anywhere.

## Password protection

`docs/index.html` holds the whole page encrypted with AES-256-GCM, using a key derived from the password (PBKDF2-SHA256, 310,000 rounds). The repository and site are public, but the lead data cannot be read without the password. `data/`, `.cache/` and `.env` are git-ignored, and so are the working notes, because they discuss real leads by name. The password is never in a tracked file; it lives in the `SITE_PASSWORD` repository secret. It has to be 16 characters or longer, because anyone can download the page and guess at it.

## Run it locally

Node 20 or later, no packages.

```bash
node scripts/collect.mjs --without warn-md         # review copy: sources, scoring -> data/leads.json
node scripts/collect.mjs                           # full run, Maryland included (the scheduled job does this)
node scripts/collect.mjs --rescore                 # re-grade saved pulls after changing points
node scripts/build.mjs --preview                   # plaintext preview -> data/preview.html
SITE_PASSWORD='...' node scripts/build.mjs         # encrypted page -> docs/index.html
SITE_PASSWORD='...' node scripts/verify-page.mjs   # check the page before publishing
npm test                                           # model, source and failure tests
npm run leaks                                      # no lead or contact name in a file git would publish
```

`npm run look` is the same as the first line. Before a local scan, pull the saved history so it does not start over, and save it after:

```bash
node scripts/publish.mjs restore-history           # state branch -> state/cache.enc
STATE_PASSWORD='...' node scripts/state.mjs unpack
node scripts/collect.mjs --without warn-md
STATE_PASSWORD='...' node scripts/state.mjs pack
node scripts/publish.mjs save-history              # replaces the state branch on GitHub
```

To run a scan now instead of waiting: GitHub, Actions, Refresh data, Run workflow. The job needs two secrets, `SITE_PASSWORD` and `STATE_PASSWORD`, and they must differ. No source needs a key.

## Files you can extend

These are tracked, small and hand-edited. Nothing on the page depends on anyone updating them.

- `sources/job-boards.json`: employers whose Greenhouse board is checked, as `{ "token", "name" }`. Add one when an employer is known to hire office staff. The scan reads each board live and keeps only office-support roles.
- `sources/office-buildings.json`: buildings known to hold offices, as `{ "street", "zip", "note" }`. An address there with a bare unit number ("25 Massachusetts Avenue NW, 500K") is not taken for an apartment.
- `sources/site-types.json`: sites whose work is known from a public report, as `{ "street", "zip", "segment", "note", "url" }`. A match sets the employer type before any other step and shows the note with its link. Use it to stop a production site from reading as an office.
- `sources/same-employer.json`: names known to be one employer, as `{ "names": [...] }`, so records under different names merge into one lead.

Others: `sources/services.json` (the Whitman pages leads are matched to) and `sources/zip-centroids.json` (ZIP positions for the map).

## Limits worth knowing

- Map pins sit at the center of the lead's ZIP code, not at the street address, and several leads can share a point. A handful of leads have no ZIP and are listed but not pinned.
- A registration address can be a home, and a Form D address can be a founder's residence. Apartment addresses are dropped, but a house is not detectable.
- A WARN notice's address can be a head office elsewhere. The Virginia location column is used first, and DC notices carry no address at all, so some layoff leads have none and stay off the mailing list.
- DC notices only get an address when a recent certificate of occupancy matches the name exactly.
- Form D and 8-K leads show no amount and no job count, because those are in filings this page does not read.
- Federal contract leads rely on short award text; defense awards reach the data late, so recent weeks run civilian.
- Lead counts and scores in a review copy differ from the published build, which includes Maryland.
- Virginia has no permit or occupancy source. No usable public dataset was found, and Arlington's terms do not allow commercial use.
- The area ZIP lists were checked against the 2025 Census gazetteer. ZIPs missing from it, mostly PO boxes and single-organization ZIPs, get no map pin.

## Files

```
web/app.html, app.css, view.js     page layout and styles
web/config.js                      labels, filters, why-now lines, letters, CSV layouts
web/core.js                        filters, sorting, status, exports
web/gate.html                      password page
scripts/collect.mjs                runs the sources, merge, scoring and status record
scripts/adapters.mjs               one reader per source
scripts/model.mjs                  keep and drop rules, merging, employer types
scripts/rules.mjs                  scoring rules, grades, service matching
scripts/source-info.mjs            what the Sources tab says about each source
scripts/state.mjs                  encrypted history between scans
scripts/scrub.mjs                  what is removed from the history before it is saved
scripts/publish.mjs                the scheduled job's git steps and its report
scripts/verify-page.mjs            the check before publishing
scripts/build.mjs                  inlines and encrypts the page into docs/
test/*.test.mjs                    model, source and failure tests
sources/                           the tracked files above
.github/workflows/refresh.yml      the twice-daily job
BRAND.md, DESIGN-BRIEF.md, DESIGN-AUDIT.md   the client's look and each design decision
```
