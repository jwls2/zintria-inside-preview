// packs.js — THE ONE front-end trade/pack list (audit item 45, front-end
// half, 24 Dec 2026). Every place a trade/pack is chosen or listed reads
// THIS module — the Settings picker and the onboarding picker used to
// carry two different hard-coded lists (7 and 16 entries); both copies
// are DELETED and both now import from here (replace-don't-layer).
//
// This list mirrors the server's canonical pack_list() EXACTLY — same
// keys, same labels, same order (fix round 2, 24 Dec 2026):
// app-src packages/industry_registry (data.json `order`/`trades`)
// holds 26 keys: 25 specialist trades plus "general". The 25th
// specialist trade is "funeral" (Funeral directors) — a fully built
// registry trade (departments, records, folders, extra menu), NOT an
// extra: the earlier "24 specialist" count in this file and in the
// item45 units was stale and is corrected in both places. "general"
// is the fallback business type, carried separately below as
// GENERAL_PACK so a picker can offer it without counting it among
// the 25; its canonical label is "General" (registry label, not
// "General Office"). `pack` is the industry_packs key the trade
// resolves to on the server (registry trades[key].pack), so the
// front end and the server name the same thing. In a signed-in
// workspace the server's own catalogue (GET /tenants/{id}/pack ->
// {current, packs}) remains the authority for which pack is ACTIVE;
// this list is the one CHOICE list.
export const TRADE_PACKS = Object.freeze([
  { key: "construction", label: "Construction", pack: "construction" },
  { key: "nursery", label: "Nursery or childcare", pack: "nursery" },
  { key: "chome", label: "Children's home", pack: "childrens_home" },
  { key: "architects", label: "Architects", pack: "architects" },
  { key: "healthcare", label: "Healthcare", pack: "other" },
  { key: "legal", label: "Legal", pack: "other" },
  { key: "accountancy", label: "Accountancy", pack: "office" },
  { key: "propertysourcing", label: "Property Sourcing", pack: "other" },
  { key: "realestate", label: "Estate Agency and Lettings", pack: "other" },
  { key: "nonprofit", label: "Non-profit / Charity", pack: "other" },
  { key: "restaurant", label: "Restaurant, café or catering", pack: "restaurant" },
  { key: "retail", label: "Retail", pack: "other" },
  { key: "ecommerce", label: "Ecommerce", pack: "other" },
  { key: "manufacturing", label: "Manufacturing", pack: "other" },
  { key: "education", label: "Education", pack: "other" },
  { key: "fitness", label: "Fitness", pack: "other" },
  { key: "salon", label: "Salon", pack: "other" },
  { key: "dental", label: "Dental", pack: "other" },
  { key: "veterinary", label: "Veterinary", pack: "other" },
  { key: "marketing", label: "Marketing", pack: "other" },
  { key: "it", label: "IT / Software", pack: "other" },
  { key: "freight", label: "Freight", pack: "office" },
  { key: "events", label: "Events", pack: "office" },
  { key: "maintenance", label: "Maintenance", pack: "maintenance" },
  { key: "funeral", label: "Funeral directors", pack: "other" },
]);
export const GENERAL_PACK = Object.freeze({ key: "general", label: "General", pack: "office" });
// Every value a picker may legitimately hold: the 25 trades + General.
export const ALL_PACK_CHOICES = Object.freeze([...TRADE_PACKS, GENERAL_PACK]);
export function packChoiceByLabel(label) {
  return ALL_PACK_CHOICES.find((p) => p.label === label) || null;
}
export function packChoiceByKey(key) {
  return ALL_PACK_CHOICES.find((p) => p.key === key) || null;
}
export function isKnownPackLabel(label) { return !!packChoiceByLabel(label); }
