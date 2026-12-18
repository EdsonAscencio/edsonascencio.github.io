import { writeFile } from "node:fs/promises";

const orcid = "0000-0002-8340-9236";
const out = new URL("../src/data/publications.json", import.meta.url);

try {
  const res = await fetch(`https://pub.orcid.org/v3.0/${orcid}/works`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`ORCID ${res.status}`);
  const data = await res.json();
  const works = data.group
    .map((g) => g["work-summary"][0])
    .map((s) => {
      const ids = s["external-ids"]?.["external-id"] ?? [];
      const doi = ids.find((i) => i["external-id-type"] === "doi")?.["external-id-value"];
      return {
        title: s.title?.title?.value ?? "",
        year: Number(s["publication-date"]?.year?.value ?? 0),
        type: s.type,
        journal: s["journal-title"]?.value ?? "",
        url: doi ? `https://doi.org/${doi}` : s.url?.value ?? null,
      };
    })
    .filter((w) => w.type === "journal-article")
    .sort((a, b) => b.year - a.year);
  await writeFile(out, JSON.stringify({ fetched: new Date().toISOString(), works }, null, 2));
  console.log(`orcid: ${works.length} journal articles`);
} catch (err) {
  console.warn(`orcid: fetch failed (${err.message}); keeping the cached list`);
}
