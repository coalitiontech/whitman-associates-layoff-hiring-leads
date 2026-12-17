# UI audit: Whitman Associates lead desk

Baseline: the lead-gen-demo template page, the roll in `DESIGN-BRIEF.md` and the values in `BRAND.md`. Where the brief and the brand disagree, the brand wins and the row says so. Last look: the real pull, built without Maryland notices, at 1440, 1100 and 390 px wide.

## Brand

| # | Change | Why |
|---|---|---|
| 1 | Headings in Oswald 300 and 400, everything else in Lato 400 and 700. The rolled Libre Caslon Text and Work Sans are not used. | `BRAND.md`, Fonts. The brief says client fonts replace the fallback pair. |
| 2 | Maroon `#7F0000` for buttons, the active tab and layoff marks. `#760101` for links. | `BRAND.md`, Colors. Both pass contrast for small text on white, so neither was changed. |
| 3 | Deep red band `#71140D` behind the why-now line of a layoff lead. Charcoal `#2B2B2B` behind a hiring lead's. | The band is the site's own section color. The charcoal was picked by eye to match the middle of the logo; it is not a measured brand value. |
| 4 | Page ground `#F4F4F4` with white panels, not the rolled cool grey. | `BRAND.md`, Light surface 1. A cool grey beside maroon looked off brand. |
| 5 | Panels are square. Buttons and fields have 5 px corners. The rolled 2 px is not used. | `BRAND.md`, Corners and Buttons. |
| 6 | Logo sits on the white header, unaltered, 448 by 418 source scaled down. | The file has a white background and would show as a block on any other color. |
| 7 | Password page: deep red band beside a white half that holds the logo and the form. | Same band as the record, and the logo stays on white. |
| 8 | No photos, badges or star reviews. | They sell to visitors. Staff open this page to work a list. |

## Layout

| # | Change | Why |
|---|---|---|
| 9 | List on the left. Map on the right, with the open record under it. | The brief asks for a record below the map and for a pane beside the list. One right column gives both. |
| 10 | The map fills the column until a record opens, then takes about a third of it. List and record scroll on their own. | List, map and record stay in view together at 1440, with no sideways scroll. |
| 11 | Type column goes at 1320, Contact at 1180. Both are still in the record, and the type moves under the name. | Seven columns squeezed every name onto two lines. |
| 12 | Under 900 px the map sits above the list and the record covers the screen. Under 700 px rows become cards. | A third of a phone screen is too small for a record. |
| 13 | Reset sits in the list bar, beside the count it changes. | In the filter row it wrapped to a second line and pushed the list down. |
| 14 | Filled cells on the grade filter mean "shown". | Counts and filter are one control. |

## Two lead families

| # | Change | Why |
|---|---|---|
| 15 | A triangle pointing down marks a layoff lead, one pointing up a hiring lead. Used in the list, map, filters, charts and tables. | Shape carries the meaning, so color is a second cue. The triangles come from the faceted pyramid in the logo. |
| 16 | On a pin, layoff counts are white on maroon and hiring counts are dark on white. | Readable in greyscale. |
| 17 | Maroon and charcoal kept for the charts although the palette check fails charcoal as a grey and puts the pair at its lower limit for protanopia. | These are the two logo colors. Each chart holds one family and carries its triangle and name. |

## Map

| # | Change | Why |
|---|---|---|
| 18 | Each pin shows how many leads of each family are at that point. | Pins sit at ZIP code centers, so leads share exact points and a plain dot would hide them. |
| 19 | Pins that would collide are joined. A double frame means several ZIP codes, and the count covers all of them. | Central Washington is unreadable otherwise. |
| 20 | Selecting a pin narrows the list to its leads. One with several ZIP codes also zooms in. "Show every place" undoes it. | Every lead at a shared point can be reached, however many there are. |
| 21 | Pointing at a row marks its pin. Pointing at a pin marks its rows. | Required by the `map-list` archetype. |
| 22 | Leads with no ZIP stay in the list. The list bar counts them and can show only them. | Leaving them out of the map must not look like leaving them out of the desk. |
| 23 | A small map written for this page, not Leaflet. | No library from a CDN and no vendored file. It pans, zooms, takes touch and keyboard input, and is part of the same page. |
| 24 | OpenStreetMap credit always visible. One tile is asked for before any is drawn, and the page sends its origin as Referer. | OpenStreetMap answers refused requests with a picture of an error. Checking first keeps that picture off the page. |
| 25 | With no tiles the pins stay on a plain ground with town names. | The map still says where things are. |
| 26 | Tiles are washed to near grey. | The pins are the only strong color on the map. |

## Record and list

| # | Change | Why |
|---|---|---|
| 27 | Signature: the why-now sentence large in Oswald on the family band, with the reason to act in the heavier weight. | Rolled signature. It is the one loud element on the page. |
| 28 | Grade is a letter, the score and a thin bar from 0 to 100. | Rolled `meter`. A bar shows how close a B is to an A. |
| 29 | For a layoff the Date column leads with the day the jobs end, then the notice date. | That day decides when to write. |
| 30 | Size shows the unit under the number and sorts inside each lead type. | Workers, dollars and square feet cannot be ranked against each other. |
| 31 | Figures are one sentence. | Rolled `sentence`. The numbers are for reading once, not for watching. |
| 32 | Missing phone, address or ZIP is written out under Who to reach. | An empty row looks like a bug. |
| 33 | Several WARN notices from one employer are totaled, with every city, agency and date range named. | A total pinned to one city would be wrong. |

## Charts and tables

| # | Change | Why |
|---|---|---|
| 34 | Leads per day as one small chart per source, on the same two scales. A grey field covers days before a source's window. | Rolled `small-multiples`. Windows differ, so an empty stretch could be read as a quiet month. |
| 35 | The same counts by week in a table under the charts. | For screen readers and for exact numbers. |
| 36 | Source status uses a square that is dark, grey, outlined or maroon, always with words. | No meaning rests on color. |
| 37 | Motion is one short rise of the why-now line, off when the visitor asks for less motion. | It points at the sentence to read first. |

## Real data

| # | Change | Why |
|---|---|---|
| 38 | Sentences and letters use the short name of an organization. The record and the address block keep the full one. | A company suffix or a former name in brackets reads badly in a sentence, and the full name is still needed on an envelope. |
| 39 | An office-support award is described in plain words. The award's own text stays on the record. | The real text is full of codes and cut-off words. |
| 40 | A head office from the corporate register is headed "Head office, not the local office". The letter shows "[Street address]" above the city, and the lead has no pin and no mailing row. | A letter about a Washington office must not go to another city unnoticed. |
| 41 | A source left out on purpose gets its own row in Source status, marked "Left out", with the reason and the counties it affects. The row comes from the list of left-out sources in the data, so a build with every source has no such row. | A missing row, or a red mark, would look like a failure. |
| 42 | A certificate that does not record a new occupant gets a different why-now line and letter. | "Welcome to" is wrong for a tenant who was already there. |
| 43 | A lobbying firm with fewer new clients than the month before is told so in the why-now line. | The numbers are side by side, so the reason after them has to agree with them. |
| 44 | The record names the matched federal recipient and the amount, and links the note about what a site does. | A wrong match can be seen, and the note can be checked. |
| 45 | Amounts are short in lists ("M") and spelled out in the federal contract sentence ("million"). | A list is scanned, a sentence is read. |

## After QA

| # | Change | Why |
|---|---|---|
| 46 | Every time on the page is in Eastern time and ends in "ET". | The scan date is an Eastern date. A reader elsewhere saw two different days side by side. |
| 47 | A pressed filter button shows keyboard focus as a white ring inside the charcoal. Other controls keep the maroon ring. | Maroon on charcoal was 1.3 to 1. White on charcoal is 14 to 1. |
| 48 | The map has its own stacking layer. | Its zoom buttons were painted over an open filter menu. |
| 49 | With a record open, the map hides at widths from 901 to 1180 px and in windows up to 800 px tall. Elsewhere it keeps at least 260 px. | The key, zoom buttons and credit filled the strip that was left. The map comes back when the record closes. |
| 50 | Below 901 px, buttons, menus, fields, tabs, map zoom and the close button are at least 44 px. | Thumb size. Map pins stay smaller, because larger ones would cover each other. |
| 51 | Phone cards show the contact and the outreach status. | Both decide whom to call next, and they were only visible after opening the record. |
| 52 | Short captions say whether a table counts every lead a source appears on or each lead once. | The two counts differ and looked like a mistake. |
| 53 | The export buttons carry their row counts. The mailing list leaves out leads with no ZIP code, and the note above the list says so. | An address without a ZIP code cannot be mailed, and a short file should not be a surprise. |

## After the final review

| # | Change | Why |
|---|---|---|
| 54 | A contract lead says whether the work has started, from the dates on the award, and its letter asks a question that fits. With no dates it claims neither. | Most awards are already under way when they are published. Asking when the work starts would show the letter was not read. |
| 55 | The list under a layoff letter links job seeker pages only. A role with no such page is named in the text and not linked. | Pages for employers are of no use to someone losing a job. |
| 56 | Every letter opens with "Hello," and the contact is named in the address block. | The records give no title. A full name in a greeting reads like a mail merge, and a first name is too familiar in a letter about layoffs. |
| 57 | Dates in lists show the year when it is not the year of the scan. | Around January a bare "Feb 4" could be either year. |
| 58 | A CSV cell that could run as a formula starts with an apostrophe. Plain numbers and phone numbers do not. | The text comes from public filings and is opened in a spreadsheet. |
| 59 | A school or fiscal year in front of a job title moves behind it, in brackets. | The title reads normally and still says which year the job is for. |
| 60 | A lead whose address may be a home says so and asks for a check before mailing. | A letter meant for an office should not arrive at a private home. |
