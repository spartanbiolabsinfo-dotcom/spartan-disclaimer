export default {
  slug: "how-to-read-a-coa",
  kind: "guide",
  title: "How to Read a Peptide Certificate of Analysis (COA)",
  seoTitle: "How to Read a Peptide COA: Purity, HPLC, Mass Spec & Lot Numbers",
  description: "A plain-language guide to the parts of a peptide certificate of analysis: lot number, HPLC purity, mass spectrometry identity, content, endotoxin and heavy metals, and how to match a COA to the vial in front of you.",
  published: "2026-12-19",
  updated: "2026-12-19",
  pids: [],
  related: ["storing-research-peptides", "research-use-only"],
  body: `
<p>A certificate of analysis (COA) is the report a testing laboratory issues after it analyzes a sample from one production lot. For research peptides it is the main evidence that the material in a vial is what the label says, at the purity the label claims. This guide walks through each part of a typical peptide COA and what to look for.</p>

<h3>1. The header: who tested what, and when</h3>
<p>The top of a COA identifies the sample. Look for:</p>
<ul>
  <li><b>Compound name</b>: the peptide that was tested, sometimes with its sequence or CAS number.</li>
  <li><b>Lot (batch) number</b>: the production lot the sample came from. This is the most important line on the page, because a COA only describes the lot it names.</li>
  <li><b>Sample and report IDs</b>: the lab's own reference numbers for the sample and the report.</li>
  <li><b>Dates</b>: when the sample was received and when testing was completed.</li>
  <li><b>Testing laboratory</b>: an independent (third-party) lab is preferred over in-house testing, because it has no stake in the result.</li>
</ul>

<h3>2. Identity: is it the right molecule?</h3>
<p>Identity is usually confirmed by <b>mass spectrometry (MS)</b>, often coupled with liquid chromatography (LC-MS). The instrument measures the mass of the molecules in the sample and compares it with the theoretical mass calculated from the peptide's sequence.</p>
<ul>
  <li>The COA lists an <b>expected (theoretical) mass</b> and an <b>observed mass</b>, in daltons (Da) or as a mass-to-charge ratio (m/z).</li>
  <li>The two numbers should agree closely, typically within about 1 Da for small peptides. A large mismatch means the sample is a different molecule.</li>
  <li>Larger peptides often appear as several charged forms (for example [M+2H]²⁺, [M+3H]³⁺). The lab converts these back to one molecular mass.</li>
</ul>

<h3>3. Purity: how much of the sample is the target peptide?</h3>
<p>Purity is measured by <b>high-performance liquid chromatography (HPLC)</b>. The sample is pushed through a column, and each component leaves the column at its own time (the <b>retention time</b>). A detector records each component as a peak on a chart called a <b>chromatogram</b>.</p>
<ul>
  <li><b>Purity %</b> is the area of the main peak divided by the area of all peaks. A result of 99.8% means 99.8% of what the detector saw was the target peptide.</li>
  <li>The remaining few tenths of a percent are usually related impurities from synthesis, such as shortened (truncated) or modified versions of the peptide.</li>
  <li>A good COA shows the chromatogram itself, not just the number. You should see one dominant peak and, at most, small minor peaks.</li>
  <li>Research-grade peptides are commonly specified at 98% purity or higher.</li>
</ul>

<h3>4. Content: how much peptide is in the vial?</h3>
<p>Purity says what fraction of the material is the right peptide. <b>Content</b> (also called quantity or assay) says how much of it is actually in the vial, compared with the amount on the label.</p>
<ul>
  <li>It is usually reported in milligrams (for example "Measured: 10.2 mg, Label: 10 mg"), or as a percentage of label claim.</li>
  <li>Lyophilized peptides also contain counter-ions (such as acetate or trifluoroacetate) and a little residual water. That is why <b>net peptide content</b> can be lower than the gross weight of the powder.</li>
</ul>

<h3>5. Endotoxin and heavy metals</h3>
<p>Some COAs include extra screens, usually on qualifying products:</p>
<ul>
  <li><b>Endotoxin</b>: bacterial endotoxin, measured by the LAL (Limulus amebocyte lysate) method, and reported in endotoxin units per milligram (EU/mg). Lower is better, and the COA shows the result against a stated limit.</li>
  <li><b>Heavy metals</b>: elements such as lead, arsenic, cadmium and mercury, commonly measured by ICP-MS and reported in parts per million (ppm) or parts per billion (ppb), each against a limit.</li>
</ul>

<h3>6. The result</h3>
<p>Most COAs end with a pass or fail against the specification (for example "Purity ≥ 98%: Pass"), along with a signature or approval from the lab. A COA that shows only numbers with no specification to compare against is harder to judge.</p>

<h3>Matching a COA to your vial</h3>
<p>A COA is only useful if it belongs to the vial in front of you. Check these three things:</p>
<ol>
  <li><b>The lot number matches.</b> The lot on the vial label and the lot on the COA should be identical.</li>
  <li><b>The compound and amount match.</b> A 10 mg vial should not be backed by a COA for a 5 mg lot or a different peptide.</li>
  <li><b>The dates make sense.</b> Testing should be recent relative to when the lot was made available.</li>
</ol>
<p>At Spartan Biolabs every vial label shows its lot number and a QR code that opens the certificate for that lot. You can also type the lot number into the <a href="/#coa">COA Library</a>, and a printed copy ships in every box.</p>

<h3>Warning signs on a COA</h3>
<ul>
  <li>No lot number, or a lot number that doesn't appear on any vial.</li>
  <li>The same certificate reused across many products or many lots.</li>
  <li>A purity number with no chromatogram, or an identity claim with no mass data.</li>
  <li>Testing done only in-house, with no independent lab named on the report.</li>
  <li>Dates that are years older than the product being sold.</li>
</ul>

<h3>Quick checklist</h3>
<ul>
  <li>Lot number on the COA = lot number on the vial</li>
  <li>Observed mass ≈ expected mass (identity)</li>
  <li>HPLC purity at or above the stated specification, with the chromatogram shown</li>
  <li>Measured content close to the label amount</li>
  <li>Endotoxin and heavy metals within limits, where tested</li>
  <li>Independent lab, recent test date, clear pass result</li>
</ul>
<p>To see how every Spartan Biolabs lot goes through this process, read <a href="/about/">how every lot is verified</a>.</p>
`,
  sources: [],
};
