// The OpenAlex and Markdown importers can supply only a DOI or a title.
type Reference = { title: string, sourceUrl?: string, url?: string, doi?: string }
export function referenceUrl(entry: Reference): string {
  if (entry.sourceUrl || entry.url) return entry.sourceUrl || entry.url || ""
  const doi = entry.doi?.trim()
  if (doi) return /^https?:/i.test(doi) ? doi : "https://doi.org/" + doi
  return "https://scholar.google.com/scholar?q=" + encodeURIComponent(entry.title + " Lu Zhang")
}
export function patentUrl(entry: { patent_no: string, url?: string }): string {
  return entry.url || "https://patents.google.com/patent/" + entry.patent_no.replace(/[\s,]/g, "")
}
