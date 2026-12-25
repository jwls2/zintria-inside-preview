// packs.js — THE ONE front-end trade/pack list (audit item 45, front-end
// half, 24 Dec 2026). Every place a trade/pack is chosen or listed reads
// THIS module — the Settings picker and the onboarding picker used to
// carry two different hard-coded lists (7 and 16 entries); both copies
// are DELETED and both now import from here (replace-don't-layer).
//
// This list mirrors the server's canonical pack_list() EXACTLY — same
// keys, same labels, same order (fix round 2, 24 Dec 2026):
// app-src packages/industry_registry (data.json `order`/`trades`)
// holds 31 keys: 30 specialist trades plus "general". The five
// newest specialist trades (cleaning, garage, driving, gardening,
// petservices) joined in the five-packs fix round, 24 Dec 2026.
// "general"
// is the fallback business type, carried separately below as
// GENERAL_PACK so a picker can offer it without counting it among
// the 30; its canonical label is "General" (registry label, not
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
  { key: "garage", label: "Garages & MOT centres", pack: "other" },
  { key: "retail", label: "Retail", pack: "other" },
  { key: "ecommerce", label: "Ecommerce", pack: "other" },
  { key: "manufacturing", label: "Manufacturing", pack: "other" },
  { key: "education", label: "Education", pack: "other" },
  { key: "fitness", label: "Fitness", pack: "other" },
  { key: "salon", label: "Salon", pack: "other" },
  { key: "dental", label: "Dental", pack: "other" },
  { key: "veterinary", label: "Veterinary", pack: "other" },
  { key: "petservices", label: "Pet services", pack: "other" },
  { key: "marketing", label: "Marketing", pack: "other" },
  { key: "it", label: "IT / Software", pack: "other" },
  { key: "freight", label: "Freight", pack: "office" },
  { key: "events", label: "Events", pack: "office" },
  { key: "gardening", label: "Gardeners", pack: "other" },
  { key: "maintenance", label: "Maintenance", pack: "maintenance" },
  { key: "cleaning", label: "Cleaners", pack: "other" },
  { key: "driving", label: "Driving instructors", pack: "other" },
  { key: "funeral", label: "Funeral directors", pack: "other" },
]);
export const GENERAL_PACK = Object.freeze({ key: "general", label: "General", pack: "office" });
// Every value a picker may legitimately hold: the 30 trades + General.
export const ALL_PACK_CHOICES = Object.freeze([...TRADE_PACKS, GENERAL_PACK]);
export function packChoiceByLabel(label) {
  return ALL_PACK_CHOICES.find((p) => p.label === label) || null;
}
export function packChoiceByKey(key) {
  return ALL_PACK_CHOICES.find((p) => p.key === key) || null;
}
export function isKnownPackLabel(label) { return !!packChoiceByLabel(label); }
