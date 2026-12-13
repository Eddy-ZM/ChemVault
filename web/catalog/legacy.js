export const LEGACY_PAGES = Object.freeze([
  "platform", "search", "record", "workbench", "app", "reagents", "materials",
  "methods", "spectroscopy", "dossiers", "atlas", "library", "research"
]);

const pageTypes = new Map([
  ["reagents", "reagent"], ["materials", "material"], ["methods", "method"],
  ["spectroscopy", "spectroscopy"], ["dossiers", "dossier"], ["atlas", "mechanism"],
  ["research", "research-case"], ["compounds", "compound"]
]);
const views = new Map([
  ["reaction-workbench", "reaction"], ["research-desk", "research-case"],
  ["dossier-system", "dossier"], ["molecule-explorer", "compound"], ["panel-ui", ""]
]);
const tabs = new Map([
  ["systems", "reaction"], ["routes", "route"], ["mechanisms", "mechanism"],
  ["materials", "material"], ["evidence", "method"]
]);

function url(path, fields) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) if (value) query.set(key, value);
  return query.size ? `${path}?${query}` : path;
}

function normalizeType(value) {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}

function recordMatch(index, type, id) {
  if (type) {
    const key = `${type}:${id}`;
    return index.find(row => row.key === key);
  }
  const matches = index.filter(row => row.id === id);
  return matches.length === 1 ? matches[0] : null;
}

// Destinations are constrained to local V1 paths, even if a link is malformed.
function destination(row, workbench) {
  if (workbench && row.type === "compound" && row.hasStructure) return url("/workbench", { record: row.key });
  if (/^\/(?:molecules|knowledge)\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(row.url)) return row.url;
  return url("/search", { q: row.key });
}

/** Resolve legacy links against the public index only. null means no redirect. */
export function resolveLegacy(pathname, searchParams, index = []) {
  const params = new URLSearchParams(searchParams);
  const get = name => params.get(name)?.trim() || "";
  const filter = name => get(name) === "all" ? "" : get(name);
  const page = pathname.match(/^\/(?:pages\/)?([a-z-]+)(?:\.html)?\/?$/)?.[1];
  const q = get("q");
  if (pathname === "/") return q ? url("/search", { q }) : null;
  if (page === "index" || page === "home") return q ? url("/search", { q }) : "/";
  if (!LEGACY_PAGES.includes(page) && page !== "compounds") return null;
  // These two former aliases are now real pages. Never bounce normal visits.
  if (pathname === "/workbench" && (get("record") || get("workspace") ||
      !["id", "tab", "start", "goal", "domain", "q", "focus"].some(get))) return null;
  if (pathname === "/search" && !["scope", "facet", "tag", "source", "focus"].some(get)) return null;
  if (page === "research" && !get("case") && !get("id")) return "/archive/research";

  const focus = get("focus");
  const split = focus.indexOf(":");
  const focusType = split < 0 ? "" : normalizeType(focus.slice(0, split));
  const focusId = focus.slice(split + 1);
  const id = get("id") || (page === "research" ? get("case") : "");
  const type = normalizeType(filter("type") || filter("scope"));
  if (get("source") === "imported" || /^(?:imported|pubchem|pubmed)/.test(focusType || type) ||
      /^(?:pubchem|pubmed)-/i.test(focusId || id)) return "/vault";
  if (focusId) {
    const match = recordMatch(index, focusType, focusId);
    if (match) return destination(match, page === "workbench");
  }

  const tab = get("tab") || "systems";
  const view = get("view") || "reaction-workbench";
  let kind = pageTypes.get(page) || type;
  let query = q;
  if (page === "app") {
    kind = views.get(view) ?? type;
    if (!views.has(view) && !q) query = get("view");
  }
  if (page === "workbench") {
    kind = type || tabs.get(tab);
    if (tab === "routes" || (!get("tab") && !id && (get("start") || get("goal")))) {
      kind = "route";
      const start = get("start");
      const goal = get("goal");
      const title = `${start} to ${goal}`.toLowerCase();
      const route = index.find(row => row.type === "route" && row.title.toLowerCase() === title);
      if (route) return destination(route);
      query = [start, goal].filter(Boolean).join(" ") || q;
    }
  }

  // Workbench used to keep a selected reaction ID even on the other tabs.
  if (id) {
    const match = recordMatch(index, kind, id) ||
      (page === "workbench" && tab === "systems" && kind === "reaction" && !type
        ? recordMatch(index, "", id) : null);
    if (match) return destination(match, page === "workbench");
    if (page !== "workbench" || tab === "systems" || !recordMatch(index, "reaction", id)) {
      return url("/search", { q: id, type: type || pageTypes.get(page) });
    }
  }
  if (focus) return url("/search", { q: focusId || focus, type: focusType });
  if (page === "workbench" && !q && !get("tab") && !filter("domain") && !query) return "/workbench";

  // The previous app retained the reaction-domain selector across all views.
  const domain = ["app", "workbench"].includes(page) && kind !== "reaction" ? "" : filter("domain");
  const topic = filter("topic") || domain || filter("family") || filter("facet");
  const knownTopic = topic && index.find(row => row.topic.toLowerCase() === topic.toLowerCase())?.topic;
  query = [query, filter("tag"), !knownTopic && topic].filter(Boolean).join(" ");
  if (kind === "compound" || kind === "molecules") return url("/molecules", { q: query, topic: knownTopic });
  const browse = kind || ["platform", "library", "workbench"].includes(page);
  if (kind === "knowledge") kind = "";
  return url(browse ? "/knowledge" : "/search", { q: query, type: kind, topic: knownTopic });
}
