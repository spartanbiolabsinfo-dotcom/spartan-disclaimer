# Research articles

One file per article (`<slug>.mjs`). `tools/build-pages.mjs` turns each into a page at
`/research/<slug>/`, lists it on `/research/`, adds it to the sitemap, and links compound
profiles from their product pages (via `pids`).

Fields:
- `slug`      page address, fixed once published
- `kind`      `"guide"` (store-wide) or `"profile"` (one compound)
- `title`     heading on the page
- `seoTitle`  browser/Google title (optional, defaults to title)
- `description` one or two sentences, used as the page lead and Google snippet
- `published`, `updated`  dates (YYYY-MM-DD)
- `pids`      store product ids this article is about (shows a live product + COA box)
- `brief`     "In plain terms": 1-2 short sentences on what the compound is and what research has studied it for
- `facts`     profile quick facts, `[label, value]` pairs
- `body`      the article HTML (h3, p, ul, ol, table)
- `sources`   `[text, url]` pairs, shown at the bottom
- `related`   other article slugs to link at the bottom

Wording rules: research use only. No human or veterinary use, dosing, or health/benefit claims.
No location, no testing-lab names.
