"use client";
import { fileSha256, MAX_VIDEO_UPLOAD_BYTES, videoContentType } from "./lib/video-upload";
import { mediaUploadRequest, type UploadProgress } from "./lib/media-upload-request";
import { refreshAfterAcceptedUpload, refreshIndependently } from "./lib/chat-refresh";

import { createClient } from "@supabase/supabase-js";
import { ChangeEvent, DragEvent, FormEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { api, request } from "./lib/api";
import { controlSession, loginControl } from "./lib/control-api";
import { crmResources, type CrmResource } from "./lib/section-data";
import type { LeadBoardSummary, AutomationIntent, QuoteBundleRef, AutomationScenario, Chat, ConversationFilter, CtaUrlMessage, CtaUrlTemplate, DocumentOption, DocumentTemplate, EntrepreneurPackage, LeadColumn, Message, QuickReply, RemarketingPreset, SavedSticker, User, WhatsAppTemplate, WhatsAppTemplateMapping } from "./lib/types";
import { AutomationsPanel } from "./components/AutomationsPanel";
import { DocumentTemplatesPanel } from "./components/DocumentTemplatesPanel";
import { ConversationModal } from "./components/ConversationModal";
import { Inbox } from "./components/Inbox";
import { LeadBoard } from "./components/LeadBoard";
import { BoardTabs } from "./components/BoardTabs";
import { boardFamily, childBoardOf, columnsFromBoards, withLeadColumnId, readStoredBoard, resolveBoardId, storeBoard } from "./lib/lead-boards";
import { LoginScreen } from "./components/LoginScreen";
import { RemarketingPanel } from "./components/RemarketingPanel";
import { Sidebar } from "./components/Sidebar";
import { EcommerceCatalogPanel } from "./components/EcommerceCatalogPanel";
import { StoreCategoriesPanel } from "./components/StoreCategoriesPanel";
import { contactName } from "./lib/channels";
import { ColumnRulesPanel } from "./components/ColumnRulesPanel";
import { RemarketingTabs } from "./components/TemplateCampaignPanel";
import { TestimonialsPanel } from "./components/TestimonialsPanel";
import { PresentationPanel } from "./components/PresentationPanel";
import { FeaturesPanel } from "./components/FeaturesPanel";
import { PendingOrdersPanel } from "./components/PendingOrdersPanel";
import { ScenariosPanel } from "./components/ScenariosPanel";
import { ChatAdsPanel } from "./components/ChatAdsPanel";
import { ControlPanel } from "./components/ControlPanel";
import { EntrepreneurPackagesPanel } from "./components/EntrepreneurPackagesPanel";
import { QuickRepliesPanel } from "./components/QuickRepliesPanel";
import { StickersPanel } from "./components/StickersPanel";
import { CtaUrlTemplatesPanel } from "./components/CtaUrlTemplatesPanel";
import { InteractiveOptionsPanel } from "./components/InteractiveOptionsPanel";
import { BusinessHoursPanel } from "./components/BusinessHoursPanel";
import { DeliveriesPanel } from "./components/DeliveriesPanel";
import { RemindersPanel } from "./components/RemindersPanel";
import { OPEN_CHAT_EVENT } from "./lib/reminders";
import { WhatsAppTemplatesPanel } from "./components/WhatsAppTemplatesPanel";
import { EnviaShippingPanel } from "./components/EnviaShippingPanel";
import { VideosPanel } from "./components/VideosPanel";
import { FinancesPanel } from "./components/FinancesPanel";
import { ConversationAnalysisPanel } from "./components/ConversationAnalysisPanel";
import type { PendingChatImage } from "./components/ConversationPanel";
import { rangeLabel, type DateRange } from "./lib/lead-move";
import { useAutoDismiss } from "./lib/use-auto-dismiss";
import { OutgoingContext, outgoingFromComposer, withOutgoing, type OutgoingItem } from "./lib/outgoing";

/** Leads por página en cada columna del tablero (scroll infinito). */
const LEADS_PAGE = 20;
/** El servidor filtra «No leídos» y «Pendientes»; lo demás se pide completo. */
const serverLeadFilter = (filter: string) => (["unread", "needs-response", "no-remarketing", "remarketed", "remarketing-no-reply", "remarketing-replied"].includes(filter) ? filter : "all");
type View = "finances" | "conversation-analysis" | "videos" | "ecommerce-presentation" | "ecommerce-testimonials" | "column-rules" | "ecommerce-categories" | "feature" | "inbox" | "pipeline" | "remarketing" | "automations" | "quick-replies" | "stickers" | "documents" | "collections" | "cta-buttons" | "option-messages" | "business-hours" | "deliveries" | "reminders" | "templates" | "scenarios" | "chat-ads" | "shipping" | "control" | "ecommerce-orders" | "ecommerce-bundles" | "ecommerce-products";
type ControlTab = import("./components/ControlPanel").ControlTab;
type UploadResponse = { error?: string; mediaId?: string; filename?: string };
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

export default function Home() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<View>("inbox");
  const [controlTab, setControlTab] = useState<ControlTab>("summary");
  const [chats, setChats] = useState<Chat[]>([]);
  const [chat, setChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [replyToMessage, setReplyToMessage] = useState<Message | null>(null);
  const [modalChat, setModalChat] = useState<Chat | null>(null);
  const [modalMessages, setModalMessages] = useState<Message[]>([]);
  const [pipeline, setPipeline] = useState<LeadColumn[]>([]);
  // Multi dashboard: lista ligera de dashboards (con columnas y contadores) y el dashboard abierto.
  const [boards, setBoards] = useState<LeadBoardSummary[]>([]);
  const [activeBoardId, setActiveBoardId] = useState("");
  const [draft, setDraft] = useState("");
  const [modalDraft, setModalDraft] = useState("");
  const [number, setNumber] = useState("");
  const [columnName, setColumnName] = useState("");
  const [remarketingColumnId, setRemarketingColumnId] = useState("");
  const [remarketingEnableScenarios, setRemarketingEnableScenarios] = useState(false);
  const [remarketingBody, setRemarketingBody] = useState("");
  const [remarketingImage, setRemarketingImage] = useState<{
    mediaId: string;
    filename: string;
  } | null>(null);
  const [presets, setPresets] = useState<RemarketingPreset[]>([]);
  const [automationIntents, setAutomationIntents] = useState<AutomationIntent[]>([]);
  const [automationScenarios, setAutomationScenarios] = useState<AutomationScenario[]>([]);
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([]);
  const [stickers, setStickers] = useState<SavedSticker[]>([]);
  const [ctaUrlTemplates, setCtaUrlTemplates] = useState<CtaUrlTemplate[]>([]);
  const [whatsAppTemplates, setWhatsAppTemplates] = useState<WhatsAppTemplate[]>([]);
  const [syncingWhatsAppTemplates, setSyncingWhatsAppTemplates] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [pendingImages, setPendingImages] = useState<PendingChatImage[]>([]);
  // Lo que salió del composer y aún se envía: se ve en el chat con reloj (como WhatsApp) y el
  // composer queda libre al instante, así no se reenvía lo mismo por no saber si ya salió.
  const [outgoing, setOutgoing] = useState<OutgoingItem[]>([]);
  const outgoingQueue = useRef<Promise<void>>(Promise.resolve());
  const outgoingTargets = useRef(new Map<string, Chat>());
  const [documentOptions, setDocumentOptions] = useState<DocumentOption[]>([]);
  const [documentTemplates, setDocumentTemplates] = useState<DocumentTemplate[]>([]);
  const [entrepreneurPackages, setEntrepreneurPackages] = useState<EntrepreneurPackage[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [documentCaption, setDocumentCaption] = useState("");
  const [notice, setNotice] = useState("");
  // Los avisos (snackbar) se cierran solos a los 2 s.
  const noticeHover = useAutoDismiss(notice, () => setNotice(""));
  const [busy, setBusy] = useState(false);
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [draggingColumnId, setDraggingColumnId] = useState<string | null>(null);
  const [inboxFilter, setInboxFilter] = useState<ConversationFilter>("all");
  // Inbox: dashboard elegido ("" = todos); se combina con Todos / No leídos / Pendientes.
  const [inboxBoardId, setInboxBoardId] = useState("");
  const [dashboardFilter, setDashboardFilter] = useState<ConversationFilter>("all");
  // Escenarios abiertos desde un dashboard: solo los de ese dashboard (desde el menú lateral, todos).
  const [scenarioBoardId, setScenarioBoardId] = useState<string | null>(null);
  const soundContext = useRef<AudioContext | null>(null);
  const [sectionLoading, setSectionLoading] = useState(false);
  const [sectionError, setSectionError] = useState("");
  const [sectionRetry, setSectionRetry] = useState(0);
  const visibleChat = view === "inbox" ? chat : null;
  const resourceKey = crmResources(view, controlTab, Boolean(visibleChat || modalChat)).join(",");
  const liveController = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    liveController.current = controller;
    return () => controller.abort();
  }, [user, view, controlTab, chat?.id, modalChat?.id]);

  const loadChats = async (signal?: AbortSignal) => {
    const items = await request<Chat[]>("/conversations", { signal });
    if (!signal?.aborted) setChats(items);
  };
  const loadMessages = (item: Chat, signal?: AbortSignal) =>
    request<Message[]>(`/conversations/${item.id}/messages`, { signal });
  const loadDocumentOptions = async (item: Chat, selectLatest = false) => {
    const options = await request<DocumentOption[]>(`/conversations/${item.id}/document-options`);
    setDocumentOptions(options);
    setSelectedDocumentId((current) => {
      const nextId = selectLatest || !options.some((option) => option.mediaId === current)
        ? options[0]?.mediaId || ""
        : current;
      setDocumentCaption(options.find((option) => option.mediaId === nextId)?.caption || "");
      return nextId;
    });
  };
  const loadPresets = async () =>
    setPresets(await request<RemarketingPreset[]>("/remarketing/presets"));
  const loadAutomations = async () => setAutomationIntents(await request<AutomationIntent[]>("/automations"));
  const loadQuickReplies = async () => setQuickReplies(await request<QuickReply[]>("/quick-replies"));
  const loadStickers = async () => setStickers(await request<SavedSticker[]>("/settings/stickers"));
  const loadCtaUrlTemplates = async () => setCtaUrlTemplates(await request<CtaUrlTemplate[]>("/settings/cta-url-templates"));
  const loadScenarios = async () => setAutomationScenarios(await request<AutomationScenario[]>("/scenarios"));
  const loadDocumentTemplates = async () => setDocumentTemplates(await request<DocumentTemplate[]>("/settings/document-templates"));
  const loadEntrepreneurPackages = async () => setEntrepreneurPackages(await request<EntrepreneurPackage[]>("/settings/entrepreneur-packages"));
  const applyBoards = (list: LeadBoardSummary[]) => {
    setBoards(list);
    const boardId = resolveBoardId(list, activeBoardId || readStoredBoard());
    if (boardId !== activeBoardId) setActiveBoardId(boardId);
    const columns = list.flatMap((board) => board.columns);
    setRemarketingColumnId((current) => {
      if (columns.some((column) => column.id === current)) return current;
      const remarketing = columns.find(
        (column) =>
          column.name.toLocaleLowerCase("es-MX").replace(/[^a-z]/g, "") ===
          "remarketing",
      );
      return remarketing?.id || columns[0]?.id || "";
    });
    return boardId;
  };
  /** Leads del tablero: 20 por columna con el filtro aplicado en el servidor; al refrescar se pide lo ya cargado. */
  const boardUrl = (boardId: string, limit = LEADS_PAGE) => `/leads/board?boardId=${encodeURIComponent(boardId)}&filter=${serverLeadFilter(dashboardFilter)}&limit=${limit}`;
  /** Dashboards (ligero) y, solo en la vista del tablero, los leads del dashboard abierto. */
  const loadPipeline = async (signal?: AbortSignal, selectBoardId?: string) => {
    const list = await request<LeadBoardSummary[]>("/leads/boards", { signal });
    if (signal?.aborted) return;
    let boardId = applyBoards(list);
    if (selectBoardId && list.some((board) => board.id === selectBoardId)) { boardId = selectBoardId; setActiveBoardId(boardId); storeBoard(boardId); }
    if (view !== "pipeline" || !boardId) return;
    // Si cambió de dashboard se empieza en la primera página; si no, se conserva lo que ya se desplazó.
    const keep = boardId === activeBoardId ? Math.min(200, Math.max(LEADS_PAGE, ...pipeline.map((column) => column.leads.length))) : LEADS_PAGE;
    const columns = await request<LeadColumn[]>(boardUrl(boardId, keep), { signal });
    if (!signal?.aborted) setPipeline(columns);
  };
  /** Renombra una columna (conserva leads, ⏳, ⏱, escenarios y reglas). */
  const renameColumn = async (column: LeadColumn, name: string) => {
    try {
      await request(`/leads/columns/${column.id}`, { method: "PATCH", body: JSON.stringify({ name }) });
      setPipeline((current) => current.map((item) => item.id === column.id ? { ...item, name } : item));
      await loadPipeline();
      setNotice(`Columna renombrada a «${name}».`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "No se pudo renombrar la columna."); throw error; }
  };
  /** Mueve una columna completa (con sus leads, ⏳ y ⏱) a otro dashboard. */
  const moveColumnToBoard = async (column: LeadColumn, boardId: string) => {
    try {
      const moved = await request<{ boardName: string }>(`/leads/columns/${column.id}/board`, { method: "PATCH", body: JSON.stringify({ boardId }) });
      setPipeline((current) => current.filter((item) => item.id !== column.id));
      await loadPipeline();
      setNotice(`«${column.name}» ahora está en el dashboard «${moved.boardName}».`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "No se pudo mover la columna."); }
  };
  /** Scroll infinito: siguiente página de una columna (sin repetir leads si el orden cambió mientras tanto). */
  const loadMoreLeads = async (target: LeadColumn) => {
    const loaded = pipeline.find((column) => column.id === target.id);
    if (!loaded) return;
    try {
      const page = await request<{ leads: Chat[]; leadCount: number }>(`/leads/columns/${target.id}/leads?offset=${loaded.leads.length}&limit=${LEADS_PAGE}&filter=${serverLeadFilter(dashboardFilter)}`);
      setPipeline((current) => current.map((column) => {
        if (column.id !== target.id) return column;
        const seen = new Set(column.leads.map((lead) => lead.id));
        return { ...column, leads: [...column.leads, ...page.leads.filter((lead) => !seen.has(lead.id))], leadCount: page.leadCount };
      }));
    } catch (error) { setNotice(error instanceof Error ? error.message : "No se pudieron cargar más leads."); }
  };
  const selectBoard = (boardId: string) => {
    if (boardId === activeBoardId) return;
    setPipeline([]);
    setActiveBoardId(boardId);
    storeBoard(boardId);
  };
  const allColumns = columnsFromBoards(boards);
  const openInbox = async (item: Chat) => {
    setMessages([]);
    setChat(item);
    setReplyToMessage(null);
    await Promise.all([loadDocumentOptions(item), request(`/conversations/${item.id}/read`, { method: "POST" })]);
    await Promise.all([loadChats(), loadPipeline()]);
  };
  const openModal = async (opened: Chat) => {
    // Los leads del tablero traen su columna como lead_column_id; el chat la usa como leadColumnId
    // (sin ella, las columnas del chat caían en el primer dashboard, p. ej. el padre).
    const item = withLeadColumnId(opened);
    setModalMessages([]);
    setModalChat(item);
    setReplyToMessage(null);
    setModalDraft("");
    await Promise.all([loadDocumentOptions(item), request(`/conversations/${item.id}/read`, { method: "POST" })]);
    await loadPipeline();
  };
  const refreshData = async () => {
    const signal = liveController.current?.signal;
    if (signal?.aborted) return;
    const resources = crmResources(view, controlTab, Boolean(visibleChat || modalChat));
    await refreshIndependently([
      ...(resources.includes("chats") ? [() => loadChats(signal)] : []),
      ...(resources.includes("pipeline") ? [() => loadPipeline(signal)] : []),
      ...(visibleChat ? [async () => {
        const items = await loadMessages(visibleChat, signal);
        if (!signal?.aborted) setMessages(items);
      }] : []),
      ...(modalChat ? [async () => {
        const items = await loadMessages(modalChat, signal);
        if (!signal?.aborted) setModalMessages(items);
      }] : []),
    ]);
  };
  const canEditPipeline = user?.role === "owner" || user?.role === "admin";
  const setAutoReply = async (target: Chat | null, enabled: boolean) => {
    if (!target) return;
    try {
      await request(`/conversations/${target.id}/automation`, { method: "PATCH", body: JSON.stringify({ enabled }) });
      setChats((items) => items.map((item) => item.id === target.id ? { ...item, autoReplyEnabled: enabled } : item));
      setPipeline((columns) => columns.map((column) => ({ ...column, leads: column.leads.map((lead) => lead.id === target.id ? { ...lead, autoReplyEnabled: enabled } : lead) })));
      if (chat?.id === target.id) setChat({ ...chat, autoReplyEnabled: enabled });
      if (modalChat?.id === target.id) setModalChat({ ...modalChat, autoReplyEnabled: enabled });
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible actualizar el bot."); }
  };
  const setScenarioEnabled = async (target: Chat | null, enabled: boolean) => {
    if (!target) return;
    try {
      await request(`/conversations/${target.id}/scenarios`, { method: "PATCH", body: JSON.stringify({ enabled }) });
      const update = (item: Chat) => item.id === target.id ? { ...item, scenarioEnabled: enabled } : item;
      setChats((items) => items.map(update));
      setPipeline((columns) => columns.map((column) => ({ ...column, leads: column.leads.map(update) })));
      if (chat?.id === target.id) setChat({ ...chat, scenarioEnabled: enabled });
      if (modalChat?.id === target.id) setModalChat({ ...modalChat, scenarioEnabled: enabled });
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible actualizar los escenarios."); }
  };
  const setQuoteBundle = async (target: Chat | null, bundle: QuoteBundleRef | null) => {
    if (!target) return;
    try {
      const saved = await request<Pick<Chat, "quoteBundleId" | "quoteBundleName">>(`/conversations/${target.id}/quote-bundle`, { method: "PATCH", body: JSON.stringify({ bundle }) });
      const update = (item: Chat) => item.id === target.id ? { ...item, ...saved } : item;
      setChats((items) => items.map(update));
      setPipeline((columns) => columns.map((column) => ({ ...column, leads: column.leads.map(update) })));
      setChat((current) => current ? update(current) : current);
      setModalChat((current) => current ? update(current) : current);
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible cambiar el paquete."); throw error; }
  };
  const deleteConversation = async (target: Chat | null) => {
    if (!target || !window.confirm(`¿Borrar la conversación de ${contactName(target)}? Esta acción elimina sus mensajes y el progreso de escenarios para poder hacer pruebas.`)) return;
    try {
      await request(`/conversations/${target.id}`, { method: "DELETE" });
      if (chat?.id === target.id) { setChat(null); setMessages([]); setDraft(""); }
      if (modalChat?.id === target.id) { setModalChat(null); setModalMessages([]); setModalDraft(""); }
      await refreshData();
      setNotice("Conversación eliminada. El próximo mensaje del número iniciará una prueba limpia.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible borrar la conversación."); }
  };
  const matchesFilter = (item: Chat, filter: ConversationFilter) => {
    if (filter === "unread") return item.unreadCount > 0;
    if (filter === "needs-response") return item.needsResponse === true;
    if (filter === "no-remarketing") return !item.lastRemarketing?.inColumn;
    if (filter === "remarketed") return item.lastRemarketing?.inColumn === true;
    if (filter === "remarketing-no-reply") return item.lastRemarketing?.inColumn === true && !item.lastRemarketing.repliedAt;
    if (filter === "remarketing-replied") return item.lastRemarketing?.inColumn === true && Boolean(item.lastRemarketing.repliedAt);
    if (filter.startsWith("column:")) return item.leadColumnId === filter.slice("column:".length);
    if (filter.startsWith("channel:")) return (item.channel || "whatsapp") === filter.slice("channel:".length);
    return true;
  };
  const boardOfColumn = new Map(boards.flatMap((board) => board.columns.map((column) => [column.id, board.id] as const)));
  const inboxBoard = boards.some((board) => board.id === inboxBoardId) ? inboxBoardId : "";
  // Un dashboard padre incluye los chats de sus dashboards hijos.
  const inboxFamily = inboxBoard ? boardFamily(boards, inboxBoard) : null;
  const filteredChats = chats.filter((item) => matchesFilter(item, inboxFilter) && (!inboxFamily || inboxFamily.has(boardOfColumn.get(item.leadColumnId || "") || "")));
  const parentOf = new Map(boards.filter((board) => board.parentBoardId).map((board) => [board.id, board.parentBoardId as string]));
  const inboxBoardUnread: Record<string, number> = {};
  for (const item of chats) {
    const owner = boardOfColumn.get(item.leadColumnId || "");
    if (!owner || item.unreadCount <= 0) continue;
    inboxBoardUnread[owner] = (inboxBoardUnread[owner] || 0) + 1;
    const parent = parentOf.get(owner);
    if (parent) inboxBoardUnread[parent] = (inboxBoardUnread[parent] || 0) + 1;
  }
  const filteredPipeline = pipeline.map((column) => ({
    ...column,
    loadedCount: column.leads.length,
    leads: column.leads.filter((lead) => matchesFilter(lead, dashboardFilter)),
  }));
  const playIncomingSound = () => {
    try {
      const BrowserAudioContext = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!BrowserAudioContext) return;
      const context = soundContext.current || new BrowserAudioContext();
      soundContext.current = context;
      context.resume().catch(() => undefined);
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.setValueAtTime(740, context.currentTime);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.22);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.23);
    } catch { /* Audio notifications can be blocked until a user interacts with the page. */ }
  };

  useEffect(() => {
    request<{ user: User }>("/auth/me")
      .then((session) => {
        setUser(session.user);
      })
      .catch(() => undefined);
  }, []);

  const applyBoardsEvent = useEffectEvent((list: LeadBoardSummary[]) => { applyBoards(list); });
  // Leads del dashboard abierto: solo en la vista del tablero y al cambiar de tab.
  useEffect(() => {
    if (!user || view !== "pipeline" || !activeBoardId) return;
    const controller = new AbortController();
    void Promise.resolve().then(async () => {
      try {
        const columns = await request<LeadColumn[]>(boardUrl(activeBoardId), { signal: controller.signal });
        if (!controller.signal.aborted) setPipeline(columns);
      } catch (error) {
        if (!controller.signal.aborted && !(error instanceof Error && error.name === "AbortError")) setNotice(error instanceof Error ? error.message : "No se pudo cargar el dashboard.");
      }
    });
    return () => controller.abort();
    // boardUrl solo cambia con el filtro, que ya está en la lista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, view, activeBoardId, dashboardFilter]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    const { signal } = controller;
    const get = async <T,>(path: string, apply: (data: T) => void) => {
      const data = await request<T>(path, { signal });
      if (!signal.aborted) apply(data);
    };
    const loaders: Record<CrmResource, () => Promise<void>> = {
      chats: () => get<Chat[]>("/conversations", setChats),
      pipeline: () => get<LeadBoardSummary[]>("/leads/boards", applyBoardsEvent),
      presets: () => get<RemarketingPreset[]>("/remarketing/presets", setPresets),
      automations: () => get<AutomationIntent[]>("/automations", setAutomationIntents),
      quickReplies: () => get<QuickReply[]>("/quick-replies", setQuickReplies),
      stickers: () => get<SavedSticker[]>("/settings/stickers", setStickers),
      ctaTemplates: () => get<CtaUrlTemplate[]>("/settings/cta-url-templates", setCtaUrlTemplates),
      templates: () => get<WhatsAppTemplate[]>("/whatsapp-templates", setWhatsAppTemplates),
      scenarios: () => get<AutomationScenario[]>("/scenarios", setAutomationScenarios),
      documents: () => get<DocumentTemplate[]>("/settings/document-templates", setDocumentTemplates),
      collections: () => get<EntrepreneurPackage[]>("/settings/entrepreneur-packages", setEntrepreneurPackages),
    };
    const selected = resourceKey ? resourceKey.split(",") as CrmResource[] : [];
    // Defer until setup completes so a Strict Mode cleanup cancels duplicate work.
    void Promise.resolve().then(async () => {
      if (signal.aborted) return;
      setSectionLoading(selected.length > 0);
      setSectionError("");
      const results = await Promise.allSettled(selected.map(resource => loaders[resource]()));
      if (signal.aborted) return;
      const failed = results.find(result => result.status === "rejected");
      if (failed?.status === "rejected") setSectionError(failed.reason instanceof Error ? failed.reason.message : "No se pudieron cargar los datos de esta sección.");
      setSectionLoading(false);
    });
    return () => controller.abort();
  }, [user, resourceKey, sectionRetry]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    const { signal } = controller;
    const loadVisible = async (id: string, apply: (items: Message[]) => void) => {
      try {
        const items = await request<Message[]>(`/conversations/${id}/messages`, { signal });
        if (!signal.aborted) {
          apply(items);
          setNotice(current => current.startsWith("No pudimos actualizar los mensajes.") || current.startsWith("Archivo aceptado para envío.") ? "" : current);
        }
      } catch {
        if (!signal.aborted) setNotice("No pudimos actualizar los mensajes. Volveremos a intentarlo al recuperar la conexión; esto no significa que el envío haya fallado.");
      }
    };
    let refreshing = false;
    const refreshVisible = async () => {
      if (signal.aborted || refreshing || document.visibilityState === "hidden" || !navigator.onLine) return;
      refreshing = true;
      try {
        await Promise.all([
          ...(visibleChat?.id ? [loadVisible(visibleChat.id, setMessages)] : []),
          ...(modalChat?.id ? [loadVisible(modalChat.id, setModalMessages)] : []),
        ]);
      } finally { refreshing = false; }
    };
    void Promise.resolve().then(refreshVisible);
    if (!visibleChat?.id && !modalChat?.id) return () => controller.abort();
    const interval = window.setInterval(() => { void refreshVisible(); }, 30000);
    window.addEventListener("online", refreshVisible);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("online", refreshVisible);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [user, visibleChat?.id, modalChat?.id]);

  // «Abrir chat» desde Recordatorios, el chat interno o un enlace ?chat=<id>.
  const openChatById = useEffectEvent(async (id: string) => {
    let item = chats.find(entry => entry.id === id);
    if (!item) {
      try { const items = await request<Chat[]>("/conversations"); setChats(items); item = items.find(entry => entry.id === id); }
      catch { /* Se informa abajo. */ }
    }
    if (!item) { setNotice("No se encontró esa conversación en el inbox."); return; }
    setView("inbox");
    await openInbox(item);
  });
  useEffect(() => {
    if (!user) return;
    const handler = (event: Event) => { const id = (event as CustomEvent<string>).detail; if (id) void openChatById(id); };
    window.addEventListener(OPEN_CHAT_EVENT, handler);
    const params = new URLSearchParams(window.location.search);
    const pending = params.get("chat");
    // «Abrir en otra ventana» del cotizador: abre el chat con el cotizador ya desplegado.
    if (pending && params.get("quote") === "1") { try { window.sessionStorage.setItem("merlynseller:open-quote", pending); } catch { /* opcional */ } }
    if (pending) { window.history.replaceState(null, "", window.location.pathname); void Promise.resolve().then(() => openChatById(pending)); }
    return () => window.removeEventListener(OPEN_CHAT_EVENT, handler);
  }, [user]);

  const onConversationUpdate = useEffectEvent(async (event: Event) => {
    try {
      const update = JSON.parse((event as MessageEvent).data);
      if (update.type === "internal.updated") {
        // Chat interno «Recordatorios»: no toca las conversaciones de WhatsApp.
        playIncomingSound();
        window.dispatchEvent(new Event("merlyn:internal-chat"));
        window.dispatchEvent(new Event("merlyn:internal-chat-updated"));
        return;
      }
      if (update.type === "message.received") {
        playIncomingSound();
        const activeConversationId = modalChat?.id || visibleChat?.id;
        if (activeConversationId === update.conversationId) {
          await request(`/conversations/${activeConversationId}/read`, { method: "POST" });
        }
      }
    } catch { /* Refresh still works if the read marker or event is unavailable. */ }
    try { await refreshData(); }
    catch (error) { if (!(error instanceof Error && error.name === "AbortError")) setNotice("No fue posible actualizar los leads y conversaciones."); }
  });

  useEffect(() => {
    if (!user) return;
    const stream = new EventSource(`${api}/realtime/events`, {
      withCredentials: true,
    });
    const handleConversationUpdate = (event: Event) => { void onConversationUpdate(event); };
    stream.addEventListener("conversation.updated", handleConversationUpdate);
    return () => stream.close();
  }, [user]);

  const login = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return setNotice("Falta configurar Supabase en .env.local.");
    setBusy(true);
    setNotice("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.session)
        throw new Error(error?.message || "No se pudo iniciar sesión.");
      const session = await request<{ user: User }>("/auth/session", {
        method: "POST",
        body: JSON.stringify({ accessToken: data.session.access_token }),
      });
      await supabase.auth.signOut();
      try {
        await loginControl(email, password);
      } catch (controlError) {
        setNotice(`Iniciaste sesión en MerlynSeller, pero no fue posible conectar Control Socks. ${controlError instanceof Error ? controlError.message : "Intenta iniciar sesión nuevamente."}`);
      }
      setUser(session.user);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Error al iniciar sesión.",
      );
    } finally {
      setPassword("");
      setBusy(false);
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const item = await request<Chat>("/conversations", {
        method: "POST",
        body: JSON.stringify({ phoneNumber: number }),
      });
      setNumber("");
      await refreshData();
      await openInbox(item);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "No se pudo crear el chat.",
      );
    }
  };

  const finishOutgoing = (item: OutgoingItem) => {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    outgoingTargets.current.delete(item.id);
    setOutgoing((current) => current.filter((value) => value.id !== item.id));
  };
  const deliverOutgoing = async (item: OutgoingItem) => {
    const target = outgoingTargets.current.get(item.id);
    if (!target) return;
    try {
      if (item.kind === "image" && item.file) await uploadMedia(target, "image", item.file, item.body);
      else if (item.kind === "video" && item.file) await uploadMedia(target, "video", item.file, item.body, (progress) =>
        setOutgoing((current) => current.map((value) => value.id === item.id ? { ...value, progress } : value)));
      else {
        await request(`/conversations/${target.id}/messages/text`, { method: "POST", body: JSON.stringify({ body: item.body, replyToMessageId: item.replyToMessageId }) });
        await refreshData();
      }
      // El mensaje real ya llegó con la recarga: se quita la burbuja local sin dejar hueco.
      finishOutgoing(item);
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo enviar.";
      setOutgoing((current) => current.map((value) => value.id === item.id ? { ...value, status: "failed", error: message } : value));
    }
  };
  // En orden: una foto termina de subirse antes de empezar la siguiente.
  const enqueueOutgoing = (items: OutgoingItem[]) => {
    for (const item of items) outgoingQueue.current = outgoingQueue.current.then(() => deliverOutgoing(item));
  };
  const outgoingActions = {
    retry: (id: string) => {
      const item = outgoing.find((value) => value.id === id && value.status === "failed");
      if (!item) return;
      const retried = { ...item, status: "sending" as const, error: undefined, ...(item.kind === "video" ? { progress: { phase: "checking" as const, fraction: 0 } } : {}) };
      setOutgoing((current) => current.map((value) => value.id === id ? retried : value));
      enqueueOutgoing([retried]);
    },
    discard: (id: string) => { const item = outgoing.find((value) => value.id === id && value.status === "failed"); if (item) finishOutgoing(item); },
  };

  const queueOutgoingVideo = (target: Chat, file: File) => {
    const item: OutgoingItem = { id: crypto.randomUUID(), chatId: target.id, kind: "video", createdAt: new Date().toISOString(), status: "sending", file, previewUrl: URL.createObjectURL(file), progress: { phase: "checking", fraction: 0 } };
    outgoingTargets.current.set(item.id, target);
    setOutgoing((current) => [...current, item]);
    enqueueOutgoing([item]);
  };

  const sendText = async (
    event: FormEvent,
    target: Chat | null,
    value: string,
    clear: () => void,
  ) => {
    event.preventDefault();
    if (!target) return;
    const items = outgoingFromComposer({ chatId: target.id, text: value, images: pendingImages, replyToMessageId: replyToMessage?.id });
    if (!items.length) return;
    clear();
    setPendingImages([]);
    setReplyToMessage(null);
    items.forEach((item) => outgoingTargets.current.set(item.id, target));
    setOutgoing((current) => [...current, ...items]);
    enqueueOutgoing(items);
  };

  const uploadAudio = async (
    target: Chat | null,
    audio: Blob,
    filename: string,
  ) => {
    if (!target) return;
    const rawContentType = audio.type.toLowerCase();
    const baseContentType = rawContentType.split(";", 1)[0];
    const contentType = baseContentType === "audio/x-m4a" ? "audio/mp4" : baseContentType;
    const allowedTypes = [
      "audio/aac",
      "audio/mp4",
      "audio/mpeg",
      "audio/amr",
      "audio/ogg",
      "audio/opus",
      "audio/webm",
    ];
    if (!allowedTypes.includes(contentType))
      throw new Error("Selecciona un audio compatible.");
    if (audio.size > 16 * 1024 * 1024)
      throw new Error("El audio no puede superar 16 MB.");
    setUploadingAudio(true);
    try {
      const response = await fetch(
        `${api}/conversations/${target.id}/messages/audio`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": contentType,
            "X-Upload-Filename": encodeURIComponent(filename),
          },
          body: audio,
        },
      );
      const result = (await response.json().catch(() => ({}))) as UploadResponse;
      if (!response.ok)
        throw new Error(result.error || "No fue posible enviar el audio.");
      await refreshData();
    } finally {
      setUploadingAudio(false);
    }
  };
  const uploadSelectedAudio =
    (target: Chat | null) => async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      try {
        await uploadAudio(target, file, file.name);
      } catch (error) {
        setNotice(
          error instanceof Error
            ? error.message
            : "No fue posible enviar el audio.",
        );
      }
    };

  const uploadMedia = async (target: Chat | null, type: "image" | "video" | "document", file: File, caption?: string, onProgress?: UploadProgress) => {
    if (!target) return;
    const allowedTypes = type === "image" ? ["image/jpeg", "image/png", "image/webp"] : type === "document" ? ["application/pdf"] : ["video/mp4", "video/3gpp"];
    const maxSize = type === "image" ? 20 * 1024 * 1024 : type === "document" ? 25 * 1024 * 1024 : MAX_VIDEO_UPLOAD_BYTES;
    const isPdf = type === "document" && /\.pdf$/i.test(file.name);
    const videoMime = type === "video" ? videoContentType(file) : null;
    if (!(type === "video" ? videoMime : allowedTypes.includes(file.type) || isPdf)) throw new Error(type === "image" ? "Selecciona una imagen JPEG, PNG o WebP." : type === "document" ? "Selecciona un archivo PDF." : "Selecciona un video MP4, MOV, M4V o 3GPP.");
    if (file.size > maxSize) throw new Error(type === "image" ? "La imagen no puede superar 20 MB." : type === "document" ? "El PDF no puede superar 25 MB." : "El video no puede superar 250 MB.");
    setUploadingMedia(true);
    try {
      // Mismo video enviado antes (cualquier chat, últimos 25 días): se reutiliza sin subirlo ni convertirlo.
      const sha256 = type === "video" ? await fileSha256(file) : null;
      if (sha256) {
        const cached = await request<{ cached: boolean }>(`/conversations/${target.id}/messages/video/cached`, { method: "POST", body: JSON.stringify({ sha256, caption: caption || undefined }) }).catch(() => ({ cached: false }));
        if (cached.cached) { await refreshData(); setNotice("Video enviado al instante: ya se había subido antes."); return; }
      }
      const endpoint = type === "document" ? "document/upload" : type;
      const uploadId = crypto.randomUUID();
      const response = await mediaUploadRequest(`${api}/conversations/${target.id}/messages/${endpoint}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": videoMime || (isPdf ? "application/pdf" : file.type), "X-Upload-Filename": encodeURIComponent(file.name), ...(caption ? { "X-Message-Caption": encodeURIComponent(caption) } : {}), ...(sha256 ? { "X-Content-Sha256": sha256 } : {}) },
        body: file,
      }, uploadId, onProgress);
      const result = (await response.json().catch(() => ({}))) as UploadResponse;
      if (!response.ok) throw new Error(result.error || `No fue posible enviar el ${type === "document" ? "PDF" : type === "image" ? "archivo" : "video"}.`);
      const refreshNotice = await refreshAfterAcceptedUpload(async () => {
        await refreshIndependently([
          () => refreshData(),
          ...(type === "document" ? [() => loadDocumentOptions(target, true)] : []),
        ]);
      });
      if (refreshNotice) setNotice(refreshNotice);
    } finally { setUploadingMedia(false); }
  };
  const uploadSelectedMedia = (target: Chat | null, type: "image" | "video" | "document") => async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    if (type === "image") {
      const valid = files.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= 20 * 1024 * 1024);
      if (valid.length !== files.length) { setNotice("Selecciona imágenes JPEG, PNG o WebP de máximo 20 MB."); return; }
      setPendingImages((current) => [...current, ...valid.map((file) => ({ id: `${file.name}-${file.lastModified}-${crypto.randomUUID()}`, file, previewUrl: URL.createObjectURL(file) }))]);
      return;
    }
    // Videos: aparecen al instante en el chat con su porcentaje de subida (como WhatsApp).
    if (type === "video" && target) {
      const file = files[0];
      if (!videoContentType(file)) { setNotice("Selecciona un video MP4, MOV, M4V o 3GPP."); return; }
      if (file.size > MAX_VIDEO_UPLOAD_BYTES) { setNotice("El video no puede superar 250 MB."); return; }
      queueOutgoingVideo(target, file);
      return;
    }
    try { await uploadMedia(target, type, files[0]); } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible enviar el archivo."); }
  };
  const removePendingImage = (id: string) => setPendingImages((current) => {
    const image = current.find((item) => item.id === id);
    if (image) URL.revokeObjectURL(image.previewUrl);
    return current.filter((item) => item.id !== id);
  });
  const deleteMessage = async (target: Chat | null, messageId: string, scope: "for_me" | "for_everyone") => {
    if (!target) return;
    await request(`/conversations/${target.id}/messages/${messageId}`, { method: "DELETE", body: JSON.stringify({ scope }) });
    await refreshData();
  };
  const sendDocument = async (target: Chat | null) => {
    const document = documentOptions.find((option) => option.mediaId === selectedDocumentId);
    if (!target || !document) return;
    setUploadingMedia(true);
    try {
      await request(`/conversations/${target.id}/messages/document`, {
        method: "POST",
        body: JSON.stringify({ mediaId: document.mediaId, filename: document.filename, caption: documentCaption.trim() || undefined }),
      });
      await refreshData();
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible enviar el catálogo."); } finally { setUploadingMedia(false); }
  };
  const sendCtaUrl = async (target: Chat | null, data: CtaUrlMessage) => {
    if (!target) throw new Error("Selecciona una conversación antes de enviar la invitación.");
    try {
      await request(`/conversations/${target.id}/messages/cta-url`, {
        method: "POST",
        body: JSON.stringify(data),
      });
      await refreshData();
    } catch (error) {
      const message = error instanceof Error ? error.message : "No fue posible enviar la invitación.";
      setNotice(message);
      throw new Error(message);
    }
  };
  const sendQuickReplyCta = async (target: Chat | null, templateId: string) => {
    const template = ctaUrlTemplates.find((item) => item.id === templateId);
    if (!template) throw new Error("La invitación rápida ya no existe. Edita el atajo y elige otra invitación.");
    await sendCtaUrl(target, {
      header: template.header,
      headerImageUrl: template.headerImageUrl,
      body: template.body,
      footer: template.footer,
      buttonText: template.buttonText,
      url: template.url,
    });
  };
  const saveCtaUrlTemplate = async (template: Omit<CtaUrlTemplate, "id" | "created_at" | "updated_at">, id?: string) => {
    try {
      await request(id ? `/settings/cta-url-templates/${id}` : "/settings/cta-url-templates", { method: id ? "PATCH" : "POST", body: JSON.stringify(template) });
      await loadCtaUrlTemplates();
      window.dispatchEvent(new Event("cta-url-templates-updated"));
      setNotice(id ? "Invitación actualizada." : "Invitación guardada.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible guardar la invitación."); throw error; }
  };
  const deleteCtaUrlTemplate = async (id: string) => {
    if (!window.confirm("¿Eliminar esta invitación guardada?")) return;
    try {
      await request(`/settings/cta-url-templates/${id}`, { method: "DELETE" });
      await loadCtaUrlTemplates();
      window.dispatchEvent(new Event("cta-url-templates-updated"));
      setNotice("Invitación eliminada.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible eliminar la invitación."); }
  };
  const syncWhatsAppTemplates = async () => {
    setSyncingWhatsAppTemplates(true);
    try {
      setWhatsAppTemplates(await request<WhatsAppTemplate[]>("/whatsapp-templates/sync", { method: "POST" }));
      setNotice("Plantillas sincronizadas con Meta.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible sincronizar las plantillas."); }
    finally { setSyncingWhatsAppTemplates(false); }
  };
  const saveWhatsAppTemplateMappings = async (templateId: string, mappings: WhatsAppTemplateMapping[]) => {
    try {
      const updated = await request<WhatsAppTemplate>(`/whatsapp-templates/${templateId}/mappings`, { method: "PUT", body: JSON.stringify({ mappings }) });
      setWhatsAppTemplates(items => items.map(item => item.id === updated.id ? updated : item));
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible guardar el mapeo de variables."); }
  };

  const addColumn = async (event: FormEvent) => {
    event.preventDefault();
    if (!columnName.trim()) return;
    try {
      await request("/leads/columns", {
        method: "POST",
        body: JSON.stringify({ name: columnName, boardId: activeBoardId || undefined }),
      });
      setColumnName("");
      await loadPipeline();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No se pudo agregar la columna.",
      );
    }
  };
  const removeColumn = async (column: LeadColumn) => {
    if (
      !window.confirm(
        `Se eliminará “${column.name}”. Sus leads pasarán a otra columna.`,
      )
    )
      return;
    try {
      await request(`/leads/columns/${column.id}`, { method: "DELETE" });
      await loadPipeline();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No se pudo eliminar la columna.",
      );
    }
  };
  const moveAllLeads = async (sourceColumn: LeadColumn, targetColumnId: string, range: DateRange = {}) => {
    try {
      const result = await request<{ movedLeads: number }>(`/leads/columns/${sourceColumn.id}/move-leads`, { method: "PATCH", body: JSON.stringify({ targetColumnId, from: range.from || null, to: range.to || null }) });
      await refreshData();
      const dates = rangeLabel(range);
      setNotice(`${result.movedLeads} ${result.movedLeads === 1 ? "lead movido" : "leads movidos"} desde “${sourceColumn.name}”${dates ? ` (chats ${dates})` : ""}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudieron mover los leads.";
      setNotice(message);
      throw error;
    }
  };
  const dropLead = async (event: DragEvent<HTMLElement>, columnId: string) => {
    event.preventDefault();
    const leadId =
      event.dataTransfer.getData("text/merlynsales-conversation") ||
      draggingLeadId;
    setDraggingLeadId(null);
    if (!leadId) return;
    // Soltar en la columna de un dashboard hijo (dentro del padre): entra a la primera columna del hijo.
    const childId = childBoardOf(columnId);
    const targetColumnId = childId ? boards.find((board) => board.id === childId)?.columns[0]?.id : columnId;
    if (!targetColumnId) { setNotice("Ese dashboard no tiene columnas."); return; }
    try {
      await request(`/leads/${leadId}/column`, {
        method: "PATCH",
        body: JSON.stringify({ columnId: targetColumnId }),
      });
      await refreshData();
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "No se pudo mover el lead.",
      );
    }
  };

  const moveLeadToColumn = async (lead: Chat | null, columnId: string) => {
    if (!lead || !columnId || lead.leadColumnId === columnId) return;
    try {
      await request(`/leads/${lead.id}/column`, {
        method: "PATCH",
        body: JSON.stringify({ columnId }),
      });
      const updatedLead = { ...lead, leadColumnId: columnId };
      setChat((current) => current?.id === lead.id ? updatedLead : current);
      setModalChat((current) => current?.id === lead.id ? updatedLead : current);
      await refreshData();
      setNotice("Lead movido de columna.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo mover el lead.";
      setNotice(message);
      throw error;
    }
  };

  const dropColumn = async (event: DragEvent<HTMLElement>, destinationId: string) => {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData("text/merlynsales-column") || draggingColumnId;
    setDraggingColumnId(null);
    if (!sourceId || sourceId === destinationId || childBoardOf(sourceId) || childBoardOf(destinationId)) return;
    const from = pipeline.findIndex((column) => column.id === sourceId);
    const to = pipeline.findIndex((column) => column.id === destinationId);
    if (from < 0 || to < 0) return;
    const reordered = [...pipeline];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    setPipeline(reordered);
    try {
      // Las columnas de los dashboards hijos no se ordenan aquí (van al final).
      await request("/leads/columns/order", { method: "PUT", body: JSON.stringify({ columnIds: reordered.filter((column) => !column.virtual).map((column) => column.id) }) });
      await loadPipeline();
    } catch (error) {
      await loadPipeline();
      setNotice(error instanceof Error ? error.message : "No se pudo reordenar las columnas.");
    }
  };

  const uploadRemarketingImage = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    )
      return setNotice("Selecciona una imagen JPEG, PNG o WebP de hasta 5 MB.");
    setUploadingImage(true);
    try {
      const response = await fetch(`${api}/remarketing/images`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": file.type,
          "X-Upload-Filename": encodeURIComponent(file.name),
        },
        body: file,
      });
      const result = (await response.json().catch(() => ({}))) as UploadResponse;
      if (!response.ok)
        throw new Error(result.error || "No fue posible cargar la imagen.");
      if (!result.mediaId || !result.filename)
        throw new Error("La carga no devolvió la información de la imagen.");
      setRemarketingImage({ mediaId: result.mediaId, filename: result.filename });
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No fue posible cargar la imagen.",
      );
    } finally {
      setUploadingImage(false);
    }
  };
  const sendRemarketing = async (event: FormEvent) => {
    event.preventDefault();
    if (!remarketingColumnId || (!remarketingBody.trim() && !remarketingImage))
      return;
    try {
      const result = await request<{ queued: number; skipped: number; scenariosEnabled?: number }>(
        "/remarketing/campaigns",
        {
          method: "POST",
          body: JSON.stringify({
            columnId: remarketingColumnId,
            enableScenarios: remarketingEnableScenarios,
            // Si se usa un mensaje guardado sin cambios, su configuración de columnas aplica.
            presetId: presets.find((preset) => preset.name === presetName.trim() && (preset.body || "") === remarketingBody.trim() && (preset.mediaId || null) === (remarketingImage?.mediaId || null))?.id,
            body: remarketingBody.trim() || undefined,
            mediaId: remarketingImage?.mediaId,
            filename: remarketingImage?.filename,
          }),
        },
      );
      setNotice(
        `Campaña encolada para ${result.queued} leads.${result.skipped ? ` ${result.skipped} quedaron fuera de la ventana de 24 horas.` : ""}${result.scenariosEnabled ? ` Se encendieron los escenarios en ${result.scenariosEnabled} chats.` : ""}`,
      );
      setRemarketingBody("");
      setRemarketingImage(null);
      await refreshData();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No se pudo enviar la campaña.",
      );
    }
  };
  const savePreset = async () => {
    if (!presetName.trim() || (!remarketingBody.trim() && !remarketingImage))
      return;
    try {
      await request("/remarketing/presets", {
        method: "POST",
        body: JSON.stringify({
          name: presetName,
          body: remarketingBody.trim() || undefined,
          mediaId: remarketingImage?.mediaId,
          filename: remarketingImage?.filename,
        }),
      });
      setPresetName("");
      await loadPresets();
      setNotice("Mensaje de remarketing guardado.");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No se pudo guardar el mensaje.",
      );
    }
  };
  const usePreset = (preset: RemarketingPreset) => {
    setRemarketingBody(preset.body || "");
    setRemarketingImage(
      preset.mediaId
        ? { mediaId: preset.mediaId, filename: preset.filename || "imagen" }
        : null,
    );
    setPresetName(preset.name);
  };
  const deletePreset = async (preset: RemarketingPreset) => {
    if (!window.confirm(`¿Eliminar el mensaje guardado “${preset.name}”?`))
      return;
    try {
      await request(`/remarketing/presets/${preset.id}`, { method: "DELETE" });
      await loadPresets();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No se pudo eliminar el mensaje.",
      );
    }
  };
  const saveAutomation = async (intent: Omit<AutomationIntent, "id">, id?: string) => {
    try {
      await request(id ? `/automations/${id}` : "/automations", { method: id ? "PATCH" : "POST", body: JSON.stringify(intent) });
      await loadAutomations();
      setNotice("Automatización guardada.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No se pudo guardar la automatización."); }
  };
  const deleteAutomation = async (id: string) => {
    if (!window.confirm("¿Eliminar esta automatización?")) return;
    try { await request(`/automations/${id}`, { method: "DELETE" }); await loadAutomations(); } catch (error) { setNotice(error instanceof Error ? error.message : "No se pudo eliminar la automatización."); }
  };
  const saveQuickReply = async (reply: Omit<QuickReply, "id" | "created_at" | "updated_at">, id?: string) => {
    await request(id ? `/quick-replies/${id}` : "/quick-replies", { method: id ? "PUT" : "POST", body: JSON.stringify(reply) });
    await loadQuickReplies();
  };
  const deleteQuickReply = async (id: string) => {
    if (!window.confirm("¿Eliminar esta respuesta rápida?")) return;
    await request(`/quick-replies/${id}`, { method: "DELETE" });
    await loadQuickReplies();
  };
  const uploadSticker = async (file: File, name: string) => {
    const response = await fetch(`${api}/settings/stickers/upload`, { method: "POST", credentials: "include", headers: { "Content-Type": "image/webp", "X-Upload-Filename": encodeURIComponent(file.name), "X-Sticker-Name": encodeURIComponent(name) }, body: file });
    const result = (await response.json().catch(() => ({}))) as UploadResponse; if (!response.ok) throw new Error(result.error || "No fue posible subir el sticker.");
    await loadStickers();
  };
  const deleteSticker = async (sticker: SavedSticker) => { if (!window.confirm(`¿Eliminar el sticker “${sticker.name}”?`)) return; await request(`/settings/stickers/${sticker.id}`, { method: "DELETE" }); await loadStickers(); };
  const uploadDocumentTemplate = async (file: File) => {
    try {
      const response = await fetch(`${api}/settings/document-templates/upload`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/pdf", "X-Upload-Filename": encodeURIComponent(file.name) }, body: file,
      });
      const result = (await response.json().catch(() => ({}))) as UploadResponse;
      if (!response.ok) throw new Error(result.error || "No fue posible subir el PDF.");
      await loadDocumentTemplates();
      setNotice("Documento guardado. Ahora puedes editar su mensaje predeterminado.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible subir el PDF."); }
  };
  const saveDocumentTemplate = async (template: DocumentTemplate, changes: { filename: string; caption: string; isCatalog: boolean }) => {
    try {
      await request(`/settings/document-templates/${template.id}`, { method: "PATCH", body: JSON.stringify(changes) });
      await Promise.all([loadDocumentTemplates(), visibleChat ? loadDocumentOptions(visibleChat) : Promise.resolve(), modalChat ? loadDocumentOptions(modalChat) : Promise.resolve()]);
      setNotice("Plantilla de documento guardada.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible guardar el documento."); }
  };
  const deleteDocumentTemplate = async (template: DocumentTemplate) => {
    if (!window.confirm(`¿Eliminar “${template.filename}”? Ya no estará disponible para enviar.`)) return;
    try { await request(`/settings/document-templates/${template.id}`, { method: "DELETE" }); await loadDocumentTemplates(); setNotice("Documento eliminado."); }
    catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible eliminar el documento."); }
  };
  const createEntrepreneurPackage = async (name: string, imageCategory: string) => {
    const group = await request<EntrepreneurPackage>("/settings/entrepreneur-packages", { method: "POST", body: JSON.stringify({ name, imageCategory }) });
    await loadEntrepreneurPackages(); setNotice("Conjunto creado. Ahora agrega sus imágenes."); return group;
  };
  const createBundleImageSet = async (name: string, bundleType: string, controlBundleId: number) => {
    const group = await request<EntrepreneurPackage>("/settings/entrepreneur-packages", { method: "POST", body: JSON.stringify({ name, bundleType, controlBundleId }) });
    await loadEntrepreneurPackages();
    setNotice("Bundle listo. Ahora agrega sus fotografías.");
    return group;
  };
  const uploadEntrepreneurPackage = async (packageId: string, file: File) => {
    try {
      const response = await fetch(`${api}/settings/entrepreneur-packages/upload`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": file.type, "X-Upload-Filename": encodeURIComponent(file.name), "X-Package-Id": packageId },
        body: file,
      });
      const result = (await response.json().catch(() => ({}))) as UploadResponse;
      if (!response.ok) throw new Error(result.error || "No fue posible subir la imagen del paquete.");
      await loadEntrepreneurPackages();
      setNotice("Imagen agregada al conjunto.");
    } catch (error) { const message = error instanceof Error ? error.message : "No fue posible subir la imagen del conjunto."; setNotice(message); throw new Error(message); }
  };
  const saveEntrepreneurPackage = async (item: EntrepreneurPackage, changes: { name: string; caption: string; imageCategory: string }) => {
    try {
      await request(`/settings/entrepreneur-packages/${item.id}`, { method: "PATCH", body: JSON.stringify(changes) });
      await loadEntrepreneurPackages();
      setNotice("Paquete actualizado.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible guardar el paquete."); }
  };
  const deleteEntrepreneurPackage = async (item: EntrepreneurPackage) => {
    if (!window.confirm(`¿Eliminar “${item.name}”? Ya no estará disponible en el chat.`)) return;
    try { await request(`/settings/entrepreneur-packages/${item.id}`, { method: "DELETE" }); await loadEntrepreneurPackages(); setNotice("Paquete eliminado."); }
    catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible eliminar el paquete."); }
  };
  const sendEntrepreneurPackages = async (target: Chat | null, selection: { packageIds?: string[]; imageIds?: string[]; caption?: string }) => {
    const selectedIds = selection.imageIds || selection.packageIds || [];
    if (!target || !selectedIds.length) return;
    try {
      await request(`/conversations/${target.id}/messages/entrepreneur-packages`, { method: "POST", body: JSON.stringify(selection) });
      await refreshData();
    } catch (error) { const message = error instanceof Error ? error.message : "No fue posible enviar los paquetes."; setNotice(message); throw error; }
  };
  const sendSticker = async (target: Chat | null, stickerId: string) => {
    if (!target) return;
    try {
      await request(`/conversations/${target.id}/messages/sticker`, { method: "POST", body: JSON.stringify({ stickerId }) });
      await refreshData();
    } catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible enviar el sticker."); }
  };
  const saveScenario = async (value: Omit<AutomationScenario, "id" | "key" | "updatedAt" | "position">, id?: string) => {
    // Si falla, el error se propaga: el editor lo muestra y conserva lo capturado.
    const saved = await request<AutomationScenario>(id ? `/scenarios/${id}` : "/scenarios", { method: id ? "PUT" : "POST", body: JSON.stringify(value) });
    try { await loadScenarios(); } catch { /* la lista se actualizará en la siguiente carga */ }
    setNotice("Escenario guardado.");
    return saved;
  };
  const reorderScenarios = async (scenarioIds: string[]) => {
    try {
      await request("/scenarios/order", { method: "PUT", body: JSON.stringify({ scenarioIds }) });
      await loadScenarios();
    } catch (error) {
      await loadScenarios();
      setNotice(error instanceof Error ? error.message : "No se pudo reordenar los escenarios.");
      throw error;
    }
  };
  const learnIntent = async (target: Chat | null, messageId: string, intentId: string) => {
    if (!target) return;
    try {
      const result = await request<{ intentName: string }>(`/conversations/${target.id}/messages/${messageId}/learn-intent`, { method: "POST", body: JSON.stringify({ intentId }) });
      await loadAutomations();
      setNotice(`Ejemplo guardado para “${result.intentName}”.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "No se pudo guardar el ejemplo."); }
  };
  const reactToMessage = async (target: Chat | null, messageId: string, emoji: string) => {
    if (!target) return;
    try {
      await request(`/conversations/${target.id}/messages/${messageId}/reaction`, { method: "POST", body: JSON.stringify({ emoji }) });
      await refreshData();
    } catch (error) {
      const message = error instanceof Error ? error.message : "No fue posible enviar la reacción.";
      setNotice(message);
      throw error;
    }
  };
  const logout = async () => {
    await request("/auth/session", { method: "DELETE" });
    controlSession.clear();
    setPassword("");
    setNotice("");
    setUser(null);
    setChats([]);
    setChat(null);
    setModalChat(null);
    setMessages([]);
    setModalMessages([]);
    setPipeline([]);
    setPresets([]);
    setAutomationIntents([]);
    setQuickReplies([]);
    setStickers([]);
    setCtaUrlTemplates([]);
    setWhatsAppTemplates([]);
    setAutomationScenarios([]);
    setDocumentTemplates([]);
    setEntrepreneurPackages([]);
    setView("inbox");
  };

  if (!user)
    return (
      <LoginScreen
        email={email}
        password={password}
        busy={busy}
        notice={notice}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        onSubmit={login}
      />
    );
  return (
    <OutgoingContext.Provider value={outgoingActions}>
    <main className={view === "inbox" ? "shell inbox-shell" : "shell pipeline-mode"}>
      <Sidebar
        user={user}
        view={view}
        controlTab={controlTab}
        onViewChange={(nextView) => { if (nextView === "scenarios") setScenarioBoardId(null); setView(nextView); }}
        onControlTabChange={(tab) => { setControlTab(tab); setView("control"); }}
        onLogout={logout}
      />
      {(sectionLoading || sectionError) && <div className="section-data-status" role="status">
        {sectionLoading ? "Cargando datos de esta sección…" : <>{sectionError} <button type="button" onClick={() => setSectionRetry(value => value + 1)}>Reintentar</button></>}
      </div>}
      {view === "inbox" ? (
        <Inbox
          chats={filteredChats}
          columns={allColumns}
          boards={boards}
          boardId={inboxBoard}
          boardUnread={inboxBoardUnread}
          onBoardChange={setInboxBoardId}
          filter={inboxFilter}
          chat={chat}
          messages={withOutgoing(messages, outgoing, chat?.id)}
          number={number}
          draft={draft}
          uploadingAudio={uploadingAudio}
          uploadingMedia={uploadingMedia}
          pendingImages={pendingImages}
          documentOptions={documentOptions}
          selectedDocumentId={selectedDocumentId}
          documentCaption={documentCaption}
          entrepreneurPackages={entrepreneurPackages}
          quickReplies={quickReplies}
          stickers={stickers}
          onNumberChange={setNumber}
          onDraftChange={setDraft}
          onSendQuickReplyCta={(templateId) => sendQuickReplyCta(chat, templateId)}
          onCreate={create}
          onOpen={openInbox}
          onFilterChange={setInboxFilter}
          onSendText={(event) => sendText(event, chat, draft, () => setDraft(""))}
          replyToMessage={replyToMessage}
          onReplyToChange={setReplyToMessage}
          onUploadAudio={uploadSelectedAudio(chat)}
          onUploadImage={(event) => uploadSelectedMedia(chat, "image")(event)}
          onUploadVideo={(event) => uploadSelectedMedia(chat, "video")(event)}
          onUploadDocument={(event) => uploadSelectedMedia(chat, "document")(event)}
          onRemovePendingImage={removePendingImage}
          onDocumentChange={(mediaId) => {
            setSelectedDocumentId(mediaId);
            setDocumentCaption(documentOptions.find((option) => option.mediaId === mediaId)?.caption || "");
          }}
          onDocumentCaptionChange={setDocumentCaption}
          onSendDocument={() => sendDocument(chat)}
          onSendCtaUrl={(data) => sendCtaUrl(chat, data)}
          onSendEntrepreneurPackages={(packageIds) => sendEntrepreneurPackages(chat, packageIds)}
          onSendSticker={(stickerId) => sendSticker(chat, stickerId)}
          onRecordAudio={(audio, filename) =>
            uploadAudio(chat, audio, filename)
          }
          onAutoReplyChange={(enabled) => setAutoReply(chat, enabled)}
          onScenarioChange={(enabled) => setScenarioEnabled(chat, enabled)}
          onQuoteBundleChange={(bundle) => setQuoteBundle(chat, bundle)}
          automationIntents={automationIntents}
          onLearnIntent={(messageId, intentId) => learnIntent(chat, messageId, intentId)}
          onReact={(messageId, emoji) => reactToMessage(chat, messageId, emoji)}
          onDeleteMessage={(messageId, scope) => deleteMessage(chat, messageId, scope)}
          onMoveLead={(columnId) => moveLeadToColumn(chat, columnId)}
          onOpenShipping={() => setView("shipping")}
          onDeleteConversation={() => deleteConversation(chat)}
        />
      ) : view === "pipeline" ? (
        <LeadBoard
          tabs={<BoardTabs boards={boards} activeBoardId={activeBoardId} canEdit={canEditPipeline} onSelect={selectBoard} onChanged={(selectId) => loadPipeline(undefined, selectId)} />}
          columns={filteredPipeline}
          onLoadMore={loadMoreLeads}
          onMoveColumn={canEditPipeline ? moveColumnToBoard : undefined}
          onRenameColumn={canEditPipeline ? renameColumn : undefined}
          onSelectBoard={selectBoard}
          onOpenScenarios={activeBoardId ? () => { setScenarioBoardId(activeBoardId); setView("scenarios"); } : undefined}
          boards={boards}
          activeBoardId={activeBoardId}
          onRemarketingSent={(message) => { setNotice(message); void refreshData(); }}
          filter={dashboardFilter}
          canEdit={canEditPipeline}
          columnName={columnName}
          draggingLeadId={draggingLeadId}
          draggingColumnId={draggingColumnId}
          onColumnNameChange={setColumnName}
          onFilterChange={setDashboardFilter}
          onAddColumn={addColumn}
          onRemoveColumn={removeColumn}
          onMoveAll={moveAllLeads}
          onOpenLead={openModal}
          onDragStart={(event, leadId) => {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/merlynsales-conversation", leadId);
            setDraggingLeadId(leadId);
          }}
          onDragEnd={() => setDraggingLeadId(null)}
          onDrop={dropLead}
          onColumnDragStart={(event, columnId) => {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/merlynsales-column", columnId);
            setDraggingColumnId(columnId);
          }}
          onColumnDragEnd={() => setDraggingColumnId(null)}
          onColumnDrop={dropColumn}
        />
      ) : view === "remarketing" ? (
        <RemarketingTabs columns={allColumns}><RemarketingPanel
          columns={allColumns}
          selectedColumnId={remarketingColumnId}
          body={remarketingBody}
          image={remarketingImage}
          presets={presets}
          presetName={presetName}
          uploadingImage={uploadingImage}
          enableScenarios={remarketingEnableScenarios}
          onEnableScenariosChange={setRemarketingEnableScenarios}
          onColumnChange={setRemarketingColumnId}
          onBodyChange={setRemarketingBody}
          onPresetNameChange={setPresetName}
          onUploadImage={uploadRemarketingImage}
          onRemoveImage={() => setRemarketingImage(null)}
          onUsePreset={usePreset}
          onDeletePreset={deletePreset}
          onSavePreset={savePreset}
          onSend={sendRemarketing}
        /></RemarketingTabs>
      ) : view === "automations" ? (
        <div className="automation-workspace"><AutomationsPanel intents={automationIntents} onSave={saveAutomation} onDelete={deleteAutomation} /></div>
      ) : view === "quick-replies" ? (
        <div className="automation-workspace"><QuickRepliesPanel replies={quickReplies} ctaTemplates={ctaUrlTemplates} imageSets={entrepreneurPackages} onSave={saveQuickReply} onDelete={deleteQuickReply} /></div>
      ) : view === "stickers" ? (
        <div className="automation-workspace"><StickersPanel stickers={stickers} onUpload={uploadSticker} onDelete={deleteSticker} /></div>
      ) : view === "documents" ? (
        <div className="automation-workspace"><DocumentTemplatesPanel templates={documentTemplates} onUpload={uploadDocumentTemplate} onSave={saveDocumentTemplate} onDelete={deleteDocumentTemplate} /></div>
      ) : view === "collections" ? (
        <div className="automation-workspace"><EntrepreneurPackagesPanel packages={entrepreneurPackages} onCreate={createEntrepreneurPackage} onUpload={uploadEntrepreneurPackage} onSave={saveEntrepreneurPackage} onDelete={deleteEntrepreneurPackage} onChanged={loadEntrepreneurPackages} /></div>
      ) : view === "cta-buttons" ? (
        <div className="automation-workspace"><CtaUrlTemplatesPanel templates={ctaUrlTemplates} onSave={saveCtaUrlTemplate} onDelete={deleteCtaUrlTemplate} /></div>
      ) : view === "deliveries" ? (
        <div className="automation-workspace"><DeliveriesPanel /></div>
      ) : view === "reminders" ? (
        <div className="automation-workspace"><RemindersPanel /></div>
      ) : view === "business-hours" ? (
        <div className="automation-workspace"><BusinessHoursPanel /></div>
      ) : view === "column-rules" ? (
        <div className="automation-workspace"><ColumnRulesPanel columns={allColumns} /></div>
      ) : view === "option-messages" ? (
        <div className="automation-workspace"><InteractiveOptionsPanel /></div>
      ) : view === "templates" ? (
        <div className="automation-workspace"><WhatsAppTemplatesPanel templates={whatsAppTemplates} syncing={syncingWhatsAppTemplates} onSync={syncWhatsAppTemplates} onSaveMappings={saveWhatsAppTemplateMappings} /></div>
      ) : view === "ecommerce-orders" ? (
        <PendingOrdersPanel onOpenShipping={() => setView("shipping")} />
      ) : view === "ecommerce-presentation" ? (
        <PresentationPanel />
      ) : view === "ecommerce-testimonials" ? (
        <TestimonialsPanel />
      ) : view === "ecommerce-categories" ? (
        <StoreCategoriesPanel />
      ) : view === "ecommerce-bundles" || view === "ecommerce-products" ? (
        <EcommerceCatalogPanel key={view} kind={view === "ecommerce-bundles" ? "bundles" : "products"} />
      ) : view === "chat-ads" ? (
        <div className="automation-workspace"><ChatAdsPanel imageSets={entrepreneurPackages} /></div>
      ) : view === "scenarios" ? (
        <ScenariosPanel scenarios={automationScenarios} columns={allColumns} entrepreneurPackages={entrepreneurPackages} whatsAppTemplates={whatsAppTemplates} boards={boards} boardFilter={scenarioBoardId} onClearBoardFilter={() => setScenarioBoardId(null)} onSave={saveScenario} onReorder={reorderScenarios} onDelete={async (id) => { await request(`/scenarios/${id}`, { method: "DELETE" }); await loadScenarios(); setNotice("Escenario eliminado."); }} onDuplicate={async (id) => { const copy = await request<AutomationScenario>(`/scenarios/${id}/duplicate`, { method: "POST" }); await loadScenarios(); setNotice(`Se creó «${copy.name}» pausado. Cambia sus frases de inicio antes de activarlo.`); return copy; }} />
      ) : view === "videos" ? (
        <VideosPanel />
      ) : view === "finances" && ["owner", "admin"].includes(user.role) ? (
        <FinancesPanel />
      ) : view === "conversation-analysis" ? (
        <ConversationAnalysisPanel />
      ) : view === "feature" ? (
        <FeaturesPanel />
      ) : view === "shipping" ? (
        <EnviaShippingPanel />
      ) : view === "control" ? (
        <ControlPanel chats={chats} tab={controlTab} onTabChange={setControlTab} entrepreneurPackages={entrepreneurPackages} onCreateBundleImageSet={createBundleImageSet} onUploadBundleImage={uploadEntrepreneurPackage} />
      ) : null}
      <ConversationModal
        chat={modalChat}
        messages={withOutgoing(modalMessages, outgoing, modalChat?.id)}
        draft={modalDraft}
        uploadingAudio={uploadingAudio}
        uploadingMedia={uploadingMedia}
        pendingImages={pendingImages}
        documentOptions={documentOptions}
        selectedDocumentId={selectedDocumentId}
        documentCaption={documentCaption}
        entrepreneurPackages={entrepreneurPackages}
        quickReplies={quickReplies}
        stickers={stickers}
        replyToMessage={replyToMessage}
        onDraftChange={setModalDraft}
        onSendQuickReplyCta={(templateId) => sendQuickReplyCta(modalChat, templateId)}
        onSendText={(event) => sendText(event, modalChat, modalDraft, () => setModalDraft(""))}
        onReplyToChange={setReplyToMessage}
        onUploadAudio={uploadSelectedAudio(modalChat)}
        onUploadImage={(event) => uploadSelectedMedia(modalChat, "image")(event)}
        onUploadVideo={(event) => uploadSelectedMedia(modalChat, "video")(event)}
        onUploadDocument={(event) => uploadSelectedMedia(modalChat, "document")(event)}
        onRemovePendingImage={removePendingImage}
        onDocumentChange={(mediaId) => {
          setSelectedDocumentId(mediaId);
          setDocumentCaption(documentOptions.find((option) => option.mediaId === mediaId)?.caption || "");
        }}
        onDocumentCaptionChange={setDocumentCaption}
        onSendDocument={() => sendDocument(modalChat)}
        onSendCtaUrl={(data) => sendCtaUrl(modalChat, data)}
        onSendEntrepreneurPackages={(packageIds) => sendEntrepreneurPackages(modalChat, packageIds)}
        onSendSticker={(stickerId) => sendSticker(modalChat, stickerId)}
        onRecordAudio={(audio, filename) =>
          uploadAudio(modalChat, audio, filename)
        }
        onAutoReplyChange={(enabled) => setAutoReply(modalChat, enabled)}
        onScenarioChange={(enabled) => setScenarioEnabled(modalChat, enabled)}
        onQuoteBundleChange={(bundle) => setQuoteBundle(modalChat, bundle)}
        automationIntents={automationIntents}
        onLearnIntent={(messageId, intentId) => learnIntent(modalChat, messageId, intentId)}
        onReact={(messageId, emoji) => reactToMessage(modalChat, messageId, emoji)}
        onDeleteMessage={(messageId, scope) => deleteMessage(modalChat, messageId, scope)}
        columns={allColumns}
        onMoveLead={(columnId) => moveLeadToColumn(modalChat, columnId)}
        onOpenShipping={() => { setModalChat(null); setView("shipping"); }}
        onDeleteConversation={() => deleteConversation(modalChat)}
        onClose={() => {
          setModalChat(null);
          setModalMessages([]);
          setModalDraft("");
        }}
      />
      {notice && (
        <div className="toast" {...noticeHover}>
          {notice}
          <button onClick={() => setNotice("")}>×</button>
        </div>
      )}
    </main>
    </OutgoingContext.Provider>
  );
}
