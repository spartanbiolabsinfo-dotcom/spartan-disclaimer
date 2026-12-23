# Product page extras

One optional file per product (`<product id>.mjs`, the id Admin shows in the product's link).
`tools/build-pages.mjs` adds it to that product's page at `/products/<slug>/`. Products without
a file keep the standard page.

Fields (all optional):
- `seoTitle`       Google/browser title. Keep it under 60 characters with " | Spartan Biolabs".
                   Put the words people search first (e.g. "CJC-1295 / Ipamorelin ... for Sale").
- `seoDescription` Google snippet, under 155 characters.
- `aka`            other names people search for (shown on the page, and given to Google).
- `sections`       `[heading, html]` pairs shown under the details table.
- `faq`            `[question, answer html]` pairs shown as "Questions about <product>".

Admin > Products > (product) > "Google title" / "Google description" override `seoTitle` /
`seoDescription` when filled in.

Wording rules: research use only. No human or veterinary use, dosing, or health/benefit claims.
No location, no testing-lab names. Write each product's text fresh so pages don't read as copies.
