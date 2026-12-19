export default {
  slug: "nad-plus",
  kind: "profile",
  title: "NAD+ (Nicotinamide Adenine Dinucleotide): Research Profile",
  seoTitle: "NAD+ Research Compound: Structure, CAS, Roles in Metabolism & Storage",
  description: "NAD+ is a coenzyme found in every living cell, central to energy metabolism and a substrate for sirtuins and PARP enzymes. Its chemistry, identifiers, published research and storage.",
  published: "2026-12-19",
  updated: "2026-12-19",
  pids: ["nad"],
  related: ["mots-c", "storing-research-peptides"],
  facts: [
    ["Full name", "Nicotinamide adenine dinucleotide (oxidized form)"],
    ["CAS number", "53-84-9"],
    ["Formula", "C₂₁H₂₇N₇O₁₄P₂"],
    ["Molecular weight", "≈ 663.4 g/mol"],
    ["Appearance", "White to off-white powder, hygroscopic"],
    ["Solubility", "Highly soluble in water"],
  ],
  brief: "NAD+ is a molecule every cell uses to turn food into energy. Its levels tend to drop with age, so it is widely studied in research on energy metabolism and aging.",
  body: `
<h3>What it is</h3>
<p>NAD+ is not a peptide. It is a dinucleotide: two nucleotides (one carrying nicotinamide, one carrying adenine) joined by their phosphate groups. It was discovered in 1906 by Arthur Harden and William John Young, who noticed that a heat-stable factor in yeast extract sped up fermentation.</p>
<p>NAD exists in an oxidized form (NAD+) and a reduced form (NADH). Moving between the two lets it carry electrons between reactions.</p>

<h3>Roles in the cell</h3>
<ul>
  <li><b>Redox coenzyme:</b> NAD+ accepts electrons in glycolysis and the citric acid cycle, and NADH passes them to the mitochondrial electron transport chain.</li>
  <li><b>Sirtuins:</b> these enzymes use NAD+ to remove acetyl groups from proteins, linking the cell's energy state to gene regulation.</li>
  <li><b>PARPs:</b> poly(ADP-ribose) polymerases consume NAD+ when they respond to DNA damage.</li>
  <li><b>CD38:</b> an enzyme that breaks down NAD+ and is a major regulator of its levels.</li>
</ul>

<h3>Published research</h3>
<p>The summary below describes what has been published. It is not a claim about any use of the product.</p>
<ul>
  <li><b>Biosynthesis.</b> Reviews describe how cells make NAD+ from precursors such as nicotinamide, nicotinamide riboside and nicotinamide mononucleotide, and recycle it through the salvage pathway.</li>
  <li><b>Aging research.</b> Many studies in model organisms report that NAD+ levels fall with age, and reviews (2015, 2018, 2020) discuss NAD+ as a target in aging research. Evidence in humans is less consistent.</li>
</ul>

<h3>Storage and handling</h3>
<ul>
  <li><b>Powder:</b> keep tightly sealed, dry and dark. NAD+ is hygroscopic (it absorbs moisture from the air). −20 °C for long-term storage, 2–8 °C short term.</li>
  <li><b>In solution:</b> stable for about a week at 4 °C near neutral pH. It breaks down quickly in acidic or alkaline solutions and with heat.</li>
</ul>
`,
  sources: [
    ["Belenky P, Bogan KL, Brenner C. NAD+ metabolism in health and disease. Trends in Biochemical Sciences, 2007.", "https://pubmed.ncbi.nlm.nih.gov/17161604/"],
    ["Verdin E. NAD+ in aging, metabolism, and neurodegeneration. Science, 2015.", "https://pubmed.ncbi.nlm.nih.gov/26785480/"],
    ["Rajman L, Chwalek K, Sinclair DA. Therapeutic potential of NAD-boosting molecules: the in vivo evidence. Cell Metabolism, 2018.", "https://pubmed.ncbi.nlm.nih.gov/29514064/"],
    ["McReynolds MR, Chellappa K, Baur JA. Age-related NAD+ decline. Experimental Gerontology, 2020.", "https://pubmed.ncbi.nlm.nih.gov/32097708/"],
  ],
};
