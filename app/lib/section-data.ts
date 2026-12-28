// Only shared data lives here. Self-contained panels fetch on mount.
export type CrmResource = "chats" | "pipeline" | "presets" | "automations" | "quickReplies" | "stickers" | "ctaTemplates" | "templates" | "scenarios" | "documents" | "collections";
export function crmResources(view: string, controlTab: string, conversationOpen = false): CrmResource[] {
  const resources = new Set<CrmResource>();
  if (view === "inbox") { resources.add("chats"); resources.add("pipeline"); }
  if (view === "pipeline" || view === "remarketing" || view === "scenarios" || view === "column-rules") resources.add("pipeline");
  if (view === "remarketing") resources.add("presets");
  if (view === "automations") resources.add("automations");
  if (view === "quick-replies") { resources.add("quickReplies"); resources.add("ctaTemplates"); }
  if (view === "stickers") resources.add("stickers");
  if (view === "cta-buttons") resources.add("ctaTemplates");
  // Escenarios: las plantillas se eligen en los que inician con la respuesta a una plantilla.
  if (view === "templates" || view === "scenarios") resources.add("templates");
  if (view === "documents") resources.add("documents");
  if (view === "collections" || view === "scenarios" || view === "chat-ads" || (view === "control" && controlTab === "bundles")) resources.add("collections");
  if (view === "scenarios") resources.add("scenarios");
  if (view === "control" && controlTab === "customers") resources.add("chats");
  // These are also used by the conversation composer, not just their management pages.
  if (conversationOpen) for (const resource of ["pipeline", "automations", "quickReplies", "stickers", "collections"] as const) resources.add(resource);
  return [...resources].sort();
}

export type ControlResource = "customers" | "products" | "categories" | "sales" | "report";
export function controlResources(tab: string): ControlResource[] {
  switch (tab) {
    case "summary": return ["customers", "products", "sales"];
    case "customers": return ["customers"];
    case "categories": return ["categories"];
    case "products": return ["products", "categories"];
    case "inventory": return []; // InventoryPanel uses the shared inventory snapshot (/products/all).
    case "weights": case "price-list": case "prices": case "bundles": return ["products"];
    case "sales": return []; // SalesWorkspace loads only the opened subtab.
    case "purchases": return ["products"]; // PurchasesWorkspace pagina su propio historial.
    case "reports": return []; // ProfitReport carga su propio desglose (reales o pruebas).
    default: return [];
  }
}
