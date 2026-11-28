"use client";

import { MAX_VIDEO_UPLOAD_BYTES, VIDEO_ACCEPT, videoContentType } from "../lib/video-upload";
import { CHANNEL_LABELS } from "../lib/channels";
import {
  ChangeEvent,
  type CSSProperties,
  DragEvent,
  FormEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api } from "../lib/api";
import ScenarioCodexConnection from "./ScenarioCodexConnection";
import { ConfirmDialog } from "./ConfirmDialog";
import { StepTypePicker } from "./StepTypePicker";
import { ScenarioQuoteBundleField } from "./QuoteBundlePicker";
import { ScenarioTemplateTriggerField } from "./ScenarioTemplateTriggerField";
import { belongsToBoard, campaignNames, groupByCampaign, scenarioTab, type ScenarioTab } from "../lib/scenario-groups";
import { ScenarioProductImages } from "./ProductStockImages";
import { useSavedVideos } from "./SavedVideos";
import { NewScenarioStart, type NewScenarioChoice } from "./NewScenarioStart";
import { buildFlowGraph, connectSteps, disconnectStep, hasNext, INPUT_Y, insertStepAfter, NODE_WIDTH, outputY, START_HEIGHT, START_WIDTH, stepPorts, type LinkSource } from "../lib/scenario-graph";
import { FlowCanvas, type FlowCanvasHandle } from "./FlowCanvas";
import { instantiateSteps } from "../lib/scenario-templates";
import { ScenarioOptionsStep, stepOptionsIssue } from "./ScenarioOptionsStep";
import type {
  AutomationScenario,
  EntrepreneurPackage,
  LeadColumn,
  ScenarioBranch,
  ScenarioBudgetOption,
  ScenarioMedia,
  ScenarioStep,
  WhatsAppTemplate,
  LeadBoardSummary,
} from "../lib/types";

type Draft = Omit<AutomationScenario, "id" | "key" | "updatedAt" | "position">;
type Props = {
  scenarios: AutomationScenario[];
  columns: LeadColumn[];
  entrepreneurPackages: EntrepreneurPackage[];
  /** Plantillas de WhatsApp para los escenarios que inician con la respuesta a una plantilla. */
  whatsAppTemplates?: WhatsAppTemplate[];
  /** Dashboards: para filtrar por dashboard y elegir el del escenario. */
  boards?: LeadBoardSummary[];
  /** Abierto desde un dashboard: solo sus escenarios, y los nuevos quedan en ese dashboard. */
  boardFilter?: string | null;
  onClearBoardFilter?: () => void;
  onSave: (value: Draft, id?: string) => Promise<AutomationScenario | void>;
  onDelete: (id: string) => Promise<void>;
  onReorder: (scenarioIds: string[]) => Promise<void>;
  /** Crea una copia pausada del escenario (versión guardada) y la devuelve. */
  onDuplicate?: (id: string) => Promise<AutomationScenario>;
};
type ReusableScenarioMedia = ScenarioMedia & { source: string };

const stepId = () =>
  `step_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
const labels: Record<ScenarioStep["type"], string> = {
  send_text: "Enviar mensaje",
  send_catalog: "Enviar catálogo",
  send_media: "Enviar imágenes o documentos",
  wait_reply: "Esperar respuesta",
  send_options: "Mensaje con opciones",
  budget_recommendation: "Recomendar por presupuesto",
  move_column: "Mover lead",
  end: "Finalizar",
};
const icons: Record<ScenarioStep["type"], string> = {
  send_text: "✉",
  send_catalog: "▤",
  send_media: "▧",
  wait_reply: "◌",
  send_options: "☰",
  budget_recommendation: "💰",
  move_column: "↗",
  end: "✓",
};
const defaultBudgetOptions = (): ScenarioBudgetOption[] => [
  {
    id: `budget_low_${stepId()}`,
    label: "Menos de $1,500",
    min: 0,
    max: 1499,
    examples: ["menos de 1500", "mil", "1000", "1200"],
    packageIds: [],
    items: [],
    recommendationBody: "",
  },
  {
    id: `budget_mid_${stepId()}`,
    label: "De $1,500 a $3,000",
    min: 1500,
    max: 3000,
    examples: ["1500", "2000", "2500", "3000"],
    packageIds: [],
    items: [],
    recommendationBody: "",
  },
  {
    id: `budget_high_${stepId()}`,
    label: "Más de $3,000",
    min: 3001,
    examples: ["mas de 3000", "más de 3000", "4000", "5000"],
    packageIds: [],
    items: [],
    recommendationBody: "",
  },
];
const optionDefaults = (): Partial<ScenarioStep> => ({
  body: "",
  format: "auto",
  buttonText: "Ver opciones",
  options: [{ title: "" }, { title: "" }],
});
const blankStep = (type: ScenarioStep["type"] = "send_text"): ScenarioStep => ({
  id: stepId(),
  type,
  label: labels[type],
  ...(type === "send_text" ? { body: "" } : {}),
  ...(type === "wait_reply" ? { branches: [] } : {}),
  ...(type === "send_options" ? optionDefaults() : {}),
  ...(type === "budget_recommendation"
    ? { budgetOptions: defaultBudgetOptions() }
    : {}),
});
const emptyScenario = (): Draft => {
  const message = blankStep("send_text");
  const end = blankStep("end");
  message.nextStepId = end.id;
  return {
    name: "",
    isActive: true,
    triggerExamples: [],
    aiDescription: "",
    priority: 0,
    canInterrupt: true,
    quoteBundle: null,
    templateTrigger: null,
    campaign: null,
    boardId: null,
    adFallback: null,
    steps: [message, end],
  };
};
const truncate = (value?: string, limit = 78) =>
  !value
    ? "Sin contenido configurado"
    : value.length > limit
      ? `${value.slice(0, limit)}…`
      : value;

const snapshotOf = (draft: Draft, triggers: string) =>
  JSON.stringify({
    ...draft,
    triggerExamples: triggers
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean),
  });

function FlowBuilder({
  initial,
  initialDraft,
  columns,
  entrepreneurPackages,
  whatsAppTemplates = [],
  campaigns = [],
  boards = [],
  reusableMedia,
  onSave,
  onDelete,
  onDuplicate,
  onClose,
}: {
  /** Campañas existentes para sugerirlas al escribir. */
  campaigns?: string[];
  boards?: LeadBoardSummary[];
  initial?: AutomationScenario;
  initialDraft?: Draft;
  columns: LeadColumn[];
  entrepreneurPackages: EntrepreneurPackage[];
  whatsAppTemplates?: WhatsAppTemplate[];
  reusableMedia: ReusableScenarioMedia[];
  onSave: Props["onSave"];
  onDelete?: () => Promise<void>;
  onDuplicate?: () => Promise<void>;
  onClose: () => void;
}) {
  // Videos guardados (solo nombres): se eligen en los pasos «Enviar archivos».
  const savedVideoStore = useSavedVideos();
  const [value, setValue] = useState<Draft>(
    initial
      ? {
          name: initial.name,
          isActive: initial.isActive,
          triggerExamples: initial.triggerExamples,
          aiDescription: initial.aiDescription || "",
          priority: initial.priority || 0,
          canInterrupt: initial.canInterrupt !== false,
          quoteBundle: initial.quoteBundle ?? null,
          templateTrigger: initial.templateTrigger ?? null,
          campaign: initial.campaign ?? null,
          boardId: initial.boardId ?? null,
          adFallback: initial.adFallback ?? null,
          steps: initial.steps,
        }
      : initialDraft || emptyScenario(),
  );
  const [triggerText, setTriggerText] = useState(
    (initial?.triggerExamples || initialDraft?.triggerExamples || []).join("\n"),
  );
  const [selectedStepId, setSelectedStepId] = useState(
    value.steps[0]?.id || "",
  );
  // Contenido guardado para saber si hay cambios; un escenario nuevo nunca está guardado.
  const [savedJson, setSavedJson] = useState(() =>
    initial ? snapshotOf(value, triggerText) : "",
  );
  const dirty = savedJson !== snapshotOf(value, triggerText);
  // El espacio de trabajo ocupa toda la pantalla: la página de fondo no se desplaza.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  // Menú de tipos de paso abierto: "toolbar" o el id de la tarjeta.
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null);
  const [pickerPort, setPickerPort] = useState<number | undefined>(undefined);
  const [statusOpen, setStatusOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try { return localStorage.getItem("merlyn.flowTheme") === "light" ? "light" : "dark"; } catch { return "dark"; }
  });
  const canvas = useRef<FlowCanvasHandle>(null);
  // Conexión que se está arrastrando desde una salida (coordenadas del lienzo).
  const [linking, setLinking] = useState<{
    source: LinkSource;
    sx: number;
    sy: number;
    x: number;
    y: number;
    over: string | null;
  } | null>(null);
  const linkMoved = useRef(false);
  const [hoverEdge, setHoverEdge] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(!initial && !initialDraft);
  const [stepEditorOpen, setStepEditorOpen] = useState(false);
  // Pasos tal como estaban al abrir el editor del paso, para «Descartar».
  const [stepSnapshot, setStepSnapshot] = useState<ScenarioStep[] | null>(null);
  const [stepConfirm, setStepConfirm] = useState<"delete" | "discard" | "save" | null>(null);
  const selectedStep =
    value.steps.find((step) => step.id === selectedStepId) || value.steps[0];
  const flowGraph = useMemo(() => buildFlowGraph(value.steps), [value.steps]);
  // Curva de cada conexión, desde su salida hasta la entrada del destino.
  const curve = (sx: number, sy: number, ex: number, ey: number) => {
    if (ex > sx + 20) {
      const pull = Math.max(60, (ex - sx) * 0.5);
      return `M ${sx} ${sy} C ${sx + pull} ${sy}, ${ex - pull} ${ey}, ${ex} ${ey}`;
    }
    // Conexión hacia atrás: rodea por debajo como en n8n.
    const drop = Math.max(sy, ey) + 90;
    return `M ${sx} ${sy} C ${sx + 90} ${sy}, ${sx + 90} ${drop}, ${(sx + ex) / 2} ${drop} S ${ex - 90} ${ey}, ${ex} ${ey}`;
  };
  const edgeEnds = (edge: (typeof flowGraph.edges)[number]) => {
    const source = flowGraph.positions.get(edge.from);
    const target = flowGraph.positions.get(edge.to);
    const step = value.steps.find((item) => item.id === edge.from);
    if (!source || !target || !step) return null;
    const sx = source.x + NODE_WIDTH;
    const sy = source.y + outputY(step, edge.port);
    const ex = target.x;
    const ey = target.y + INPUT_Y;
    return {
      d: curve(sx, sy, ex, ey),
      mx: (sx + ex) / 2,
      my: ex > sx + 20 ? (sy + ey) / 2 : Math.max(sy, ey) + 90,
      step,
    };
  };
  const edgePath = (edge: (typeof flowGraph.edges)[number]) => edgeEnds(edge)?.d || null;
  const stepIdAt = (clientX: number, clientY: number) =>
    (document.elementFromPoint(clientX, clientY) as HTMLElement | null)
      ?.closest("[data-step-id]")
      ?.getAttribute("data-step-id") || null;
  /**
   * Arrastrar desde una salida: soltar sobre un paso lo conecta; soltar en el
   * vacío abre el menú para crear un paso nuevo ya conectado. Un clic sin
   * arrastrar ejecuta `onClick` (p. ej. abrir el menú del «＋»).
   */
  const startLink = (
    event: ReactPointerEvent<HTMLElement>,
    source: LinkSource,
    sx: number,
    sy: number,
  ) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const element = event.currentTarget;
    element.setPointerCapture(event.pointerId);
    const origin = { x: event.clientX, y: event.clientY };
    linkMoved.current = false;
    const move = (moveEvent: PointerEvent) => {
      if (!linkMoved.current && Math.hypot(moveEvent.clientX - origin.x, moveEvent.clientY - origin.y) < 6) return;
      linkMoved.current = true;
      const point = canvas.current?.toWorld(moveEvent.clientX, moveEvent.clientY) || { x: sx, y: sy };
      const over = stepIdAt(moveEvent.clientX, moveEvent.clientY);
      setLinking({ source, sx, sy, x: point.x, y: point.y, over: over && over !== source.stepId ? over : null });
    };
    const finish = (upEvent: PointerEvent) => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", finish);
      element.removeEventListener("pointercancel", cancel);
      setLinking(null);
      if (!linkMoved.current) return;
      const target = stepIdAt(upEvent.clientX, upEvent.clientY);
      if (target && target !== source.stepId) {
        setValue((current) => ({ ...current, steps: connectSteps(current.steps, source, target) }));
        return;
      }
      if (source.stepId === "__start__") return;
      // Soltó en el vacío: crear un paso nuevo conectado a esa salida.
      const port = "port" in source ? source.port : undefined;
      setSelectedStepId(source.stepId);
      setPickerAnchor(new DOMRect(upEvent.clientX, upEvent.clientY, 0, 0));
      setPickerPort(port);
      setPickerFor(`${source.stepId}:${port ?? "next"}:drop`);
    };
    const cancel = () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", finish);
      element.removeEventListener("pointercancel", cancel);
      setLinking(null);
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", finish);
    element.addEventListener("pointercancel", cancel);
  };
  const outHandle = (source: LinkSource, sx: number, sy: number, style: CSSProperties, label: string) => (
    <span
      className="wf-handle out"
      style={style}
      role="button"
      tabIndex={-1}
      aria-label={`Arrastra para conectar «${label}» con otro paso`}
      title="Arrastra hasta otro paso para conectarlo"
      onPointerDown={(event) => startLink(event, source, sx, sy)}
      onClick={(event) => event.stopPropagation()}
    />
  );
  const triggerPreview = triggerText
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
  const currentScenarioMedia: ReusableScenarioMedia[] = value.steps.flatMap(
    (step) =>
      step.type === "send_media"
        ? (step.items || []).map((item) => ({
            ...item,
            source: value.name.trim() || "Este escenario",
          }))
        : [],
  );
  const mediaLibrary = useMemo(
    () => [
      ...new Map(
        [...reusableMedia, ...currentScenarioMedia].map((item) => [
          item.mediaId,
          item,
        ]),
      ).values(),
    ],
    [reusableMedia, currentScenarioMedia],
  );
  const issueEntries = useMemo(
    () =>
      value.steps.flatMap((step, index) => ((): string[] => {
        const prefix = `Paso ${index + 1}`;
        if (step.type === "send_text" && !step.body?.trim())
          return [`${prefix}: falta el mensaje.`];
        if (step.type === "send_media" && !(step.items || []).length && !(step.packageIds || []).length && !(step.products || []).length && !(step.savedVideos || []).length)
          return [`${prefix}: agrega al menos un archivo, conjunto, producto o video guardado.`];
        if (step.type === "wait_reply" && !(step.branches || []).length)
          return [`${prefix}: agrega una respuesta posible.`];
        if (step.type === "send_options") {
          const problem = stepOptionsIssue(step);
          if (problem) return [`${prefix}: ${problem}`];
        }
        if (
          step.type === "wait_reply" &&
          (step.branches || []).some(
            (branch) =>
              !branch.name.trim() ||
              !branch.examples.some((example) => example.trim()) ||
              !branch.nextStepId,
          )
        )
          return [
            `${prefix}: completa el nombre, ejemplos y destino de cada respuesta.`,
          ];
        if (
          step.type === "budget_recommendation" &&
          (!(step.budgetOptions || []).length ||
            (step.budgetOptions || []).some(
              (option) =>
                (!(option.packageIds || []).length &&
                  !(option.items || []).length) ||
                !option.recommendationBody.trim(),
            ))
        )
          return [
            `${prefix}: agrega fotografías o paquetes y escribe la recomendación para cada presupuesto.`,
          ];
        if (step.type === "budget_recommendation" && !step.nextStepId)
          return [
            `${prefix}: elige el paso que continúa después de recomendar.`,
          ];
        if (
          [
            step.nextStepId,
            step.fallbackStepId,
            ...(step.branches || []).map((branch) => branch.nextStepId),
            ...(step.options || []).map((option) => option.nextStepId),
          ]
            .filter(Boolean)
            .some((id) => !value.steps.some((candidate) => candidate.id === id))
        )
          return [
            `${prefix}: hay una conexión que apunta a un paso eliminado.`,
          ];
        return [];
      })().map((text) => ({ id: step.id, text }))),
    [value.steps],
  );
  const issues = issueEntries.map((entry) => entry.text);
  const issueByStep = new Map(
    issueEntries.map((entry) => [entry.id, entry.text.replace(/^Paso \d+: /, "")]),
  );

  const updateStep = (id: string, patch: Partial<ScenarioStep>) =>
    setValue((current) => ({
      ...current,
      steps: current.steps.map((step) =>
        step.id === id ? { ...step, ...patch } : step,
      ),
    }));
  // Older budget steps may have been saved before ranges were introduced, or
  // with an empty array. Give those steps a usable first range automatically.
  useEffect(() => {
    if (
      selectedStep?.type !== "budget_recommendation" ||
      selectedStep.budgetOptions?.length
    )
      return;
    updateStep(selectedStep.id, { budgetOptions: defaultBudgetOptions() });
  }, [
    selectedStep?.id,
    selectedStep?.type,
    selectedStep?.budgetOptions?.length,
  ]);
  const openStepEditor = (id: string) => {
    setStepSnapshot(value.steps);
    setSelectedStepId(id);
    setStepEditorOpen(true);
  };
  // La × solo cierra: los cambios quedan en el borrador del escenario.
  const closeStepEditor = () => {
    setStepEditorOpen(false);
    setStepConfirm(null);
  };
  const stepChanged =
    stepSnapshot !== null &&
    JSON.stringify(stepSnapshot) !== JSON.stringify(value.steps);
  const discardStepChanges = () => {
    if (stepSnapshot) {
      const restored = stepSnapshot;
      setValue((current) => ({ ...current, steps: restored }));
      if (!restored.some((step) => step.id === selectedStepId))
        setSelectedStepId(restored[0]?.id || "");
    }
    closeStepEditor();
  };
  const targetOptions = (currentId: string) =>
    value.steps.filter((step) => step.id !== currentId);
  const addStepAfter = (
    afterId: string | undefined,
    type: ScenarioStep["type"],
    port?: number,
  ) => {
    const step = blankStep(type);
    setStepSnapshot(value.steps);
    setValue((current) => ({
      ...current,
      steps: insertStepAfter(current.steps, afterId, step, port),
    }));
    setPickerFor(null);
    setSelectedStepId(step.id);
    setStepEditorOpen(true);
  };
  const removeStep = (id: string) => {
    if (value.steps.length <= 1) return;
    const remaining = value.steps
      .filter((step) => step.id !== id)
      .map((step) => ({
        ...step,
        nextStepId: step.nextStepId === id ? undefined : step.nextStepId,
        fallbackStepId:
          step.fallbackStepId === id ? undefined : step.fallbackStepId,
        branches: step.branches?.filter((branch) => branch.nextStepId !== id),
        options: step.options?.map((option) =>
          option.nextStepId === id ? { ...option, nextStepId: undefined } : option,
        ),
      }));
    setValue({ ...value, steps: remaining });
    setSelectedStepId(remaining[0]?.id || "");
    closeStepEditor();
  };
  const uploadMedia = async (
    step: ScenarioStep,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    // Videos (MP4, MOV, M4V, 3GPP): el servidor los convierte a MP4 compatible con WhatsApp.
    const videoType = videoContentType(file);
    if (
      !videoType &&
      !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(
        file.type,
      )
    ) {
      setError("Selecciona una imagen JPEG, PNG, WebP, un PDF o un video MP4/MOV.");
      return;
    }
    if (videoType && file.size > MAX_VIDEO_UPLOAD_BYTES) {
      setError("El video no puede superar 250 MB.");
      return;
    }
    setError("");
    setUploadingVideo(Boolean(videoType));
    try {
      const response = await fetch(`${api}/scenarios/evidence/${videoType ? "upload-video" : "upload"}`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": videoType || file.type,
          "X-Upload-Filename": encodeURIComponent(file.name),
        },
        body: file,
      });
      const uploaded = (await response.json().catch(() => ({}))) as {
        error?: string;
        mediaId?: string;
        filename?: string;
      };
      if (!response.ok)
        throw new Error(uploaded.error || "No fue posible subir el archivo.");
      if (!uploaded.mediaId)
        throw new Error("La carga no devolvió un identificador de archivo.");
      updateStep(step.id, {
        items: [
          ...(step.items || []),
          {
            mediaId: uploaded.mediaId,
            filename: uploaded.filename || file.name,
            type: videoType ? "video" : file.type === "application/pdf" ? "document" : "image",
          },
        ],
      });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No fue posible subir el archivo.",
      );
    } finally {
      setUploadingVideo(false);
    }
  };
  const addReusableMedia = (step: ScenarioStep, mediaId: string) => {
    const item = mediaLibrary.find(
      (candidate) => candidate.mediaId === mediaId,
    );
    if (
      !item ||
      (step.items || []).some((candidate) => candidate.mediaId === item.mediaId)
    )
      return;
    updateStep(step.id, {
      items: [
        ...(step.items || []),
        {
          mediaId: item.mediaId,
          filename: item.filename,
          caption: item.caption,
          type: item.type,
        },
      ],
    });
  };
  const saveScenario = async (closeSettings = false) => {
    if (value.adFallback && !value.adFallback.adMatch.trim()) {
      setSaveError("Escribe la palabra o el id del anuncio de este respaldo de campaña.");
      setSettingsOpen(true);
      return false;
    }
    if (value.templateTrigger && !value.templateTrigger.templateId) {
      setSaveError("Elige la plantilla que inicia este escenario.");
      setSettingsOpen(true);
      return false;
    }
    setSaving(true);
    setSaveError("");
    try {
      await onSave(
        {
          ...value,
          campaign: value.campaign?.trim() || null,
          adFallback: value.adFallback ? { adMatch: value.adFallback.adMatch.trim() } : null,
          aiDescription: value.aiDescription?.trim() || null,
          // El respaldo de campaña no lleva frases: lo inicia el anuncio.
          triggerExamples: value.adFallback ? [] : triggerText
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean),
          steps: value.steps.map((step) => ({
            ...step,
            branches: step.branches?.map((branch) => ({
              ...branch,
              name: branch.name.trim(),
              aiDescription: branch.aiDescription?.trim() || undefined,
              examples: branch.examples
                .map((item) => item.trim())
                .filter(Boolean),
            })),
            options: step.options
              ?.filter((option) => option.title.trim())
              .map((option) => ({
                ...option,
                title: option.title.trim(),
                description: option.description?.trim() || undefined,
              })),
          })),
        },
        initial?.id,
      );
      setSavedJson(snapshotOf(value, triggerText));
      if (closeSettings) setSettingsOpen(false);
      return true;
    } catch (reason) {
      setSaveError(
        reason instanceof Error ? reason.message : "No fue posible guardar.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void saveScenario();
  };
  const branchEditor = (step: ScenarioStep) => (
    <div className="flow-branches">
      <strong>Si el cliente responde…</strong>
      <small>
        Las frases se comparan primero. Si no coinciden, la IA usa la
        descripción de significado para elegir una rama solo cuando tiene alta
        confianza.
      </small>
      {(step.branches || []).map((branch, branchIndex) => (
        <article key={branch.id}>
          <input
            value={branch.name}
            placeholder="Ej. Confirmó que abrió el catálogo"
            onChange={(event) => {
              const branches = [...(step.branches || [])];
              branches[branchIndex] = { ...branch, name: event.target.value };
              updateStep(step.id, { branches });
            }}
          />
          <textarea
            value={branch.aiDescription || ""}
            placeholder="Significado para la IA: el cliente confirma que pudo abrir, ver o consultar el catálogo correctamente."
            onChange={(event) => {
              const branches = [...(step.branches || [])];
              branches[branchIndex] = {
                ...branch,
                aiDescription: event.target.value,
              };
              updateStep(step.id, { branches });
            }}
          />
          <textarea
            value={branch.examples.join("\n")}
            placeholder="Frases conocidas que significan esta respuesta, una por línea"
            onChange={(event) => {
              const branches = [...(step.branches || [])];
              branches[branchIndex] = {
                ...branch,
                examples: event.target.value.split("\n"),
              };
              updateStep(step.id, { branches });
            }}
          />
          <label>
            Continuar en
            <select
              value={branch.nextStepId}
              onChange={(event) => {
                const branches = [...(step.branches || [])];
                branches[branchIndex] = {
                  ...branch,
                  nextStepId: event.target.value,
                };
                updateStep(step.id, { branches });
              }}
            >
              <option value="">Selecciona un paso…</option>
              {targetOptions(step.id).map((target) => (
                <option key={target.id} value={target.id}>
                  {target.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="danger-link"
            onClick={() =>
              updateStep(step.id, {
                branches: (step.branches || []).filter(
                  (candidate) => candidate.id !== branch.id,
                ),
              })
            }
          >
            Eliminar
          </button>
        </article>
      ))}
      <button
        type="button"
        className="plain-button"
        onClick={() => {
          const next = targetOptions(step.id)[0];
          const branch: ScenarioBranch = {
            id: `branch_${stepId()}`,
            name: "",
            aiDescription: "",
            examples: [],
            nextStepId: next?.id || "",
          };
          updateStep(step.id, { branches: [...(step.branches || []), branch] });
        }}
      >
        ＋ Agregar respuesta
      </button>
    </div>
  );
  const updateBudgetOption = (
    step: ScenarioStep,
    optionId: string,
    patch: Partial<ScenarioBudgetOption>,
  ) =>
    updateStep(step.id, {
      budgetOptions: (step.budgetOptions || []).map((option) =>
        option.id === optionId ? { ...option, ...patch } : option,
      ),
    });
  const toggleBudgetPackage = (
    step: ScenarioStep,
    option: ScenarioBudgetOption,
    packageId: string,
  ) =>
    updateBudgetOption(step, option.id, {
      packageIds: (option.packageIds || []).includes(packageId)
        ? (option.packageIds || []).filter((id) => id !== packageId)
        : [...(option.packageIds || []), packageId],
    });
  const budgetImageLibrary = useMemo(() => {
    const savedImages: ReusableScenarioMedia[] = entrepreneurPackages.flatMap(
      (item) =>
        item.images.map((image) => ({
          mediaId: image.mediaId,
          filename: image.filename ?? undefined,
          caption: image.caption || item.caption || undefined,
          type: "image",
          source: `Imágenes guardadas · ${item.name}`,
        })),
    );
    return [
      ...new Map(
        [
          ...savedImages,
          ...mediaLibrary.filter((item) => item.type !== "document"),
        ].map((item) => [item.mediaId, item]),
      ).values(),
    ];
  }, [entrepreneurPackages, mediaLibrary]);
  const addBudgetImage = (
    step: ScenarioStep,
    option: ScenarioBudgetOption,
    mediaId: string,
  ) => {
    const item = budgetImageLibrary.find(
      (candidate) => candidate.mediaId === mediaId,
    );
    if (
      !item ||
      (option.items || []).some(
        (candidate) => candidate.mediaId === item.mediaId,
      )
    )
      return;
    updateBudgetOption(step, option.id, {
      items: [
        ...(option.items || []),
        {
          mediaId: item.mediaId,
          filename: item.filename,
          caption: item.caption,
          type: "image",
        },
      ],
    });
  };
  const uploadBudgetImage = async (
    step: ScenarioStep,
    option: ScenarioBudgetOption,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Selecciona una imagen JPEG, PNG o WebP.");
      return;
    }
    setError("");
    try {
      const response = await fetch(`${api}/scenarios/evidence/upload`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": file.type,
          "X-Upload-Filename": encodeURIComponent(file.name),
        },
        body: file,
      });
      const uploaded = (await response.json().catch(() => ({}))) as {
        error?: string;
        mediaId?: string;
        filename?: string;
      };
      if (!response.ok || !uploaded.mediaId)
        throw new Error(uploaded.error || "No fue posible subir la imagen.");
      updateBudgetOption(step, option.id, {
        items: [
          ...(option.items || []),
          {
            mediaId: uploaded.mediaId,
            filename: uploaded.filename || file.name,
            type: "image",
          },
        ],
      });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No fue posible subir la imagen.",
      );
    }
  };
  const budgetEditor = (step: ScenarioStep) => (
    <div className="flow-branches budget-recommendation-editor">
      <strong>Paquetes para recomendar según el presupuesto</strong>
      <small>
        Agrega tantos rangos como necesites. Cada respuesta envía su texto, los
        paquetes elegidos y las fotografías individuales que configures.
      </small>
      {(step.budgetOptions || []).map((option) => (
        <article key={option.id}>
          <div className="budget-option-header">
            <strong>Rango de presupuesto</strong>
            <button
              type="button"
              className="danger-link"
              onClick={() =>
                updateStep(step.id, {
                  budgetOptions: (step.budgetOptions || []).filter(
                    (candidate) => candidate.id !== option.id,
                  ),
                })
              }
            >
              Eliminar rango
            </button>
          </div>
          <input
            value={option.label}
            placeholder="Nombre del rango"
            onChange={(event) =>
              updateBudgetOption(step, option.id, { label: event.target.value })
            }
          />
          <div className="budget-range-fields">
            <label>
              Mínimo
              <input
                type="number"
                min="0"
                value={option.min ?? ""}
                onChange={(event) =>
                  updateBudgetOption(step, option.id, {
                    min:
                      event.target.value === ""
                        ? undefined
                        : Number(event.target.value),
                  })
                }
              />
            </label>
            <label>
              Máximo
              <input
                type="number"
                min="0"
                value={option.max ?? ""}
                placeholder="Sin límite"
                onChange={(event) =>
                  updateBudgetOption(step, option.id, {
                    max:
                      event.target.value === ""
                        ? undefined
                        : Number(event.target.value),
                  })
                }
              />
            </label>
          </div>
          <div className="budget-package-picker">
            <strong>Paquetes o conjuntos de fotos</strong>
            <small>
              Marca los paquetes que quieres recomendar. Vuelve a hacer clic
              para quitarlos; cada paquete enviará sus fotografías.
            </small>
            <div className="budget-package-options">
              {entrepreneurPackages.map((item) => {
                const selected = (option.packageIds || []).includes(item.id);
                return <label className={selected ? "selected" : ""} key={item.id}>
                  <input type="checkbox" checked={selected} onChange={() => toggleBudgetPackage(step, option, item.id)} />
                  <span><b>{item.name}</b><small>{item.images.length ? `${item.images.length} fotos` : "Sin fotos"}</small></span>
                </label>;
              })}
            </div>
            {!entrepreneurPackages.length && <small>Aún no hay paquetes ni conjuntos guardados.</small>}
          </div>
          <div className="budget-photo-picker">
            <label>
              Fotografías individuales
              <select
                defaultValue=""
                onChange={(event) => {
                  addBudgetImage(step, option, event.target.value);
                  event.target.value = "";
                }}
              >
                <option value="">Selecciona una imagen guardada…</option>
                {budgetImageLibrary
                  .filter(
                    (item) =>
                      !(option.items || []).some(
                        (selected) => selected.mediaId === item.mediaId,
                      ),
                  )
                  .map((item) => (
                    <option key={item.mediaId} value={item.mediaId}>
                      {item.filename || "Imagen"} · {item.source}
                    </option>
                  ))}
              </select>
            </label>
            <label className="media-button">
              ＋ Cargar fotografía nueva
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) =>
                  void uploadBudgetImage(step, option, event)
                }
              />
            </label>
            {(option.items || []).length > 0 && (
              <div className="budget-selected-photos">
                {option.items?.map((item) => (
                  <span key={item.mediaId}>
                    ▧ {item.filename || "Imagen"}
                    <button
                      type="button"
                      onClick={() =>
                        updateBudgetOption(step, option.id, {
                          items: (option.items || []).filter(
                            (candidate) => candidate.mediaId !== item.mediaId,
                          ),
                        })
                      }
                      aria-label={`Quitar ${item.filename || "imagen"}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <textarea
            value={option.recommendationBody}
            placeholder="Mensaje de recomendación"
            onChange={(event) =>
              updateBudgetOption(step, option.id, {
                recommendationBody: event.target.value,
              })
            }
          />
        </article>
      ))}
      <button
        type="button"
        className="plain-button"
        onClick={() =>
          updateStep(step.id, {
            budgetOptions: [
              ...(step.budgetOptions || []),
              {
                id: `budget_${stepId()}`,
                label: "",
                examples: [],
                packageIds: [],
                items: [],
                recommendationBody: "",
              },
            ],
          })
        }
      >
        ＋ Agregar rango de presupuesto
      </button>
    </div>
  );

  const openPicker = (
    key: string,
    element: HTMLElement,
    port?: number,
  ) => {
    setPickerAnchor(element.getBoundingClientRect());
    setPickerPort(port);
    setPickerFor((open) => (open === key ? null : key));
  };
  const requestClose = () => (dirty ? setLeaveConfirm(true) : onClose());
  const toggleTheme = () =>
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try { localStorage.setItem("merlyn.flowTheme", next); } catch { /* preferencia opcional */ }
      return next;
    });
  const unreachableEntries = value.steps
    .map((step, index) => ({ step, index }))
    .filter(({ step }) => flowGraph.unreachable.has(step.id))
    .map(({ step, index }) => ({
      id: step.id,
      text: `Paso ${index + 1}: ningún paso llega a «${step.label}», nunca se enviará.`,
    }));
  const statusEntries = [...issueEntries, ...unreachableEntries];
  const focusStep = (id: string) => {
    const position = flowGraph.positions.get(id);
    if (position) canvas.current?.centerOn(position.x + NODE_WIDTH / 2, position.y + 60);
    setStatusOpen(false);
    openStepEditor(id);
  };
  const outputStub = (
    key: string,
    y: number,
    label: string,
    stepIdForPicker: string,
    port?: number,
  ) => (
    <div className="wf-stub" style={{ top: y }} key={key}>
      <span className="wf-stub-line" />
      <button
        type="button"
        className="wf-stub-add"
        aria-label={`Agregar paso en «${label}»`}
        title="Agregar paso"
        aria-haspopup="menu"
        aria-expanded={pickerFor === key}
        onPointerDown={(event) => {
          const position = flowGraph.positions.get(stepIdForPicker);
          if (!position) return;
          startLink(event, { stepId: stepIdForPicker, port }, position.x + NODE_WIDTH, position.y + y);
        }}
        onClick={(event) => {
          event.stopPropagation();
          if (linkMoved.current) {
            linkMoved.current = false;
            return;
          }
          setSelectedStepId(stepIdForPicker);
          openPicker(key, event.currentTarget, port);
        }}
      >
        ＋
      </button>
    </div>
  );

  return (
    <form
      className="flow-builder flow-workspace"
      data-theme={theme}
      onSubmit={submit}
    >
      <header className="wf-topbar">
        <button
          type="button"
          className="wf-icon-button"
          aria-label="Volver a escenarios"
          title="Volver a escenarios"
          onClick={requestClose}
        >
          ←
        </button>
        <input
          className="wf-name"
          value={value.name}
          aria-label="Nombre del escenario"
          placeholder="Nombre del escenario"
          maxLength={100}
          onChange={(event) => setValue({ ...value, name: event.target.value })}
        />
        <span className="wf-meta">{value.steps.length} pasos</span>
        <span className="wf-spacer" />
        <span className={`wf-saved${dirty ? " dirty" : ""}`}>
          {dirty ? (initial ? "Cambios sin guardar" : "Sin guardar") : "Guardado"}
        </span>
        <label className="wf-switch" title="Responder automáticamente a clientes">
          <input
            type="checkbox"
            checked={value.isActive}
            onChange={(event) =>
              setValue({ ...value, isActive: event.target.checked })
            }
          />
          <span aria-hidden="true" />
          {value.isActive ? "Activo" : "Pausado"}
        </label>
        <button
          type="button"
          className="wf-button"
          onClick={() => setSettingsOpen(true)}
        >
          ⚙ <span>Configuración</span>
        </button>
        <button
          type="button"
          className="wf-icon-button"
          aria-label={theme === "dark" ? "Usar lienzo claro" : "Usar lienzo oscuro"}
          title={theme === "dark" ? "Lienzo claro" : "Lienzo oscuro"}
          onClick={toggleTheme}
        >
          {theme === "dark" ? "☀" : "☾"}
        </button>
        {onDuplicate && (
          <button
            type="button"
            className="wf-icon-button"
            aria-label="Clonar escenario"
            title={dirty ? "Clonar la versión guardada (tus cambios sin guardar no se copian)" : "Clonar escenario"}
            onClick={() => void onDuplicate()}
          >
            ⧉ <span>Clonar</span>
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            className="wf-icon-button wf-danger"
            aria-label="Eliminar escenario"
            title="Eliminar escenario"
            onClick={() => void onDelete()}
          >
            🗑
          </button>
        )}
        <button className="wf-save" disabled={saving}>
          {saving ? "Guardando…" : "Guardar"}
        </button>
      </header>
      {saveError && (
        <p className="scenario-save-error wf-floating-error" role="alert">
          <b>No se guardó.</b> {saveError} Tus cambios siguen aquí; corrige y
          vuelve a guardar.
        </p>
      )}
      {settingsOpen && (
        <div
          className="scenario-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Configuración del escenario"
        >
          <button
            type="button"
            className="scenario-modal-backdrop"
            aria-label="Cerrar"
            onClick={() => setSettingsOpen(false)}
          />
          <section className="scenario-modal-card scenario-settings-modal">
            <header>
              <div>
                <p>ESCENARIO</p>
                <h2>Configuración</h2>
              </div>
              <button
                type="button"
                className="scenario-modal-close"
                onClick={() => setSettingsOpen(false)}
              >
                ×
              </button>
            </header>
            <div className="flow-settings-modal-fields">
              <label>
                Nombre del escenario
                <input
                  value={value.name}
                  onChange={(event) =>
                    setValue({ ...value, name: event.target.value })
                  }
                  placeholder="Ej. Envíos nacionales"
                  required
                />
              </label>
              <label>
                Campaña
                <input
                  value={value.campaign || ""}
                  maxLength={60}
                  list="scenario-campaigns"
                  onChange={(event) =>
                    setValue({ ...value, campaign: event.target.value })
                  }
                  placeholder="Ej. Campaña 120 · vacío = Genérico"
                />
                <datalist id="scenario-campaigns">
                  {campaigns.map((name) => <option key={name} value={name} />)}
                </datalist>
              </label>
              {boards.length > 0 && (
                <label>
                  Dashboard
                  <select
                    value={value.boardId || ""}
                    onChange={(event) => setValue({ ...value, boardId: event.target.value || null })}
                  >
                    <option value="">Ninguno en particular</option>
                    {boards.map((board) => <option key={board.id} value={board.id}>{board.name}</option>)}
                  </select>
                </label>
              )}
              <ScenarioTemplateTriggerField
                templates={whatsAppTemplates}
                value={value.templateTrigger ?? null}
                onChange={(templateTrigger) => setValue((current) => ({ ...current, templateTrigger }))}
                triggerText={triggerText}
                onTriggerTextChange={setTriggerText}
                adFallback={value.adFallback ?? null}
                onAdFallbackChange={(adFallback) => setValue((current) => ({ ...current, adFallback }))}
              />
              {!value.adFallback && <label>
                {value.templateTrigger ? "Respuestas que lo inician (opcional)" : "Frases que inician el flujo"}
                <textarea
                  value={triggerText}
                  onChange={(event) => setTriggerText(event.target.value)}
                  placeholder={value.templateTrigger ? "Sí, la quiero\n(vacío = cualquier respuesta a la plantilla)" : "Hacen envíos\nEnvían a Veracruz"}
                  required={!value.templateTrigger}
                />
              </label>}
              <label>
                Descripción para la IA
                <textarea
                  value={value.aiDescription || ""}
                  onChange={(event) =>
                    setValue({ ...value, aiDescription: event.target.value })
                  }
                  placeholder="Describe el propósito del escenario y qué preguntas debe reconocer."
                />
              </label>
              <label>
                Prioridad
                <input
                  type="number"
                  min="0"
                  max="1000"
                  value={value.priority}
                  onChange={(event) =>
                    setValue({
                      ...value,
                      priority: Number(event.target.value) || 0,
                    })
                  }
                />
              </label>
              <label className="scenario-active-toggle">
                <input
                  type="checkbox"
                  checked={value.canInterrupt}
                  onChange={(event) =>
                    setValue({ ...value, canInterrupt: event.target.checked })
                  }
                />{" "}
                Puede reemplazar otro escenario activo si coincide claramente
              </label>
              <ScenarioQuoteBundleField
                value={value.quoteBundle ?? null}
                onChange={(quoteBundle) => setValue({ ...value, quoteBundle })}
              />
            </div>
            <footer>
              {saveError && (
                <p className="scenario-save-error" role="alert">
                  <b>No se guardó.</b> {saveError}
                </p>
              )}
              <button
                type="button"
                className="primary-action"
                disabled={saving}
                onClick={() => void saveScenario(true)}
              >
                {saving ? "Guardando…" : "Guardar y cerrar"}
              </button>
            </footer>
          </section>
        </div>
      )}
      <div className="flow-builder-layout">
        <FlowCanvas
          handle={canvas}
          width={flowGraph.width}
          height={flowGraph.height}
          fitKey={initial?.id || "nuevo"}
          focus={{ x: flowGraph.start.x, y: flowGraph.start.y + START_HEIGHT / 2 }}
          overlay={
            <>
              <div className="wf-tools">
                <button
                  type="button"
                  className="wf-tool-add"
                  aria-label="Agregar paso"
                  title="Agregar paso"
                  aria-haspopup="menu"
                  aria-expanded={pickerFor === "toolbar"}
                  onClick={(event) => openPicker("toolbar", event.currentTarget)}
                >
                  ＋
                </button>
              </div>
              {pickerFor === "toolbar" && (
                <StepTypePicker
                  anchor={pickerAnchor}
                  title={
                    selectedStep
                      ? `Agregar después de «${selectedStep.label}»`
                      : "Agregar paso"
                  }
                  onClose={() => setPickerFor(null)}
                  onPick={(type) => addStepAfter(selectedStep?.id, type)}
                />
              )}
              <div className="wf-status">
                <button
                  type="button"
                  className={statusEntries.length ? "has-issues" : ""}
                  aria-expanded={statusOpen}
                  disabled={!statusEntries.length}
                  onClick={() => setStatusOpen((open) => !open)}
                >
                  {statusEntries.length
                    ? `⚠ ${statusEntries.length} detalle${statusEntries.length === 1 ? "" : "s"} por revisar`
                    : "✓ Flujo listo"}
                </button>
                {statusOpen && statusEntries.length > 0 && (
                  <ul>
                    {statusEntries.map((entry) => (
                      <li key={entry.text}>
                        <button type="button" onClick={() => focusStep(entry.id)}>
                          {entry.text}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <p className="wf-hint">
                Arrastra desde un punto de salida hasta un paso para conectarlo · Ctrl/⌘ + rueda para acercar
              </p>
            </>
          }
        >
          <svg
            className="wf-links"
            width={flowGraph.width}
            height={flowGraph.height}
            aria-hidden="true"
          >
            <defs>
              <marker
                id="wf-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" />
              </marker>
            </defs>
            {flowGraph.startId && flowGraph.positions.get(flowGraph.startId) && (
              <path
                className="wf-link direct"
                d={curve(
                  flowGraph.start.x + START_WIDTH,
                  flowGraph.start.y + START_HEIGHT / 2,
                  (flowGraph.positions.get(flowGraph.startId) as { x: number }).x,
                  (flowGraph.positions.get(flowGraph.startId) as { y: number }).y + INPUT_Y,
                )}
              />
            )}
            {flowGraph.edges.map((edge) => {
              const d = edgePath(edge);
              const key = `${edge.from}-${edge.port ?? "next"}-${edge.to}`;
              return d ? (
                <g key={key}>
                  <path className={`wf-link ${edge.kind}${hoverEdge === key ? " hover" : ""}`} d={d} />
                  <path
                    className="wf-link-hit"
                    d={d}
                    data-canvas-item
                    onMouseEnter={() => setHoverEdge(key)}
                    onMouseLeave={() => setHoverEdge((current) => (current === key ? null : current))}
                  />
                </g>
              ) : null;
            })}
            {linking && (
              <path
                className={`wf-link wf-link-draft${linking.over ? " ready" : ""}`}
                d={curve(linking.sx, linking.sy, linking.x, linking.y)}
              />
            )}
          </svg>
          {flowGraph.edges.map((edge) => {
            const key = `${edge.from}-${edge.port ?? "next"}-${edge.to}`;
            if (hoverEdge !== key || linking) return null;
            const ends = edgeEnds(edge);
            if (!ends) return null;
            const portIndex = edge.port === undefined ? undefined : stepPorts(ends.step)[edge.port]?.index;
            return (
              <button
                key={`remove-${key}`}
                type="button"
                className="wf-edge-remove"
                data-canvas-item
                style={{ left: ends.mx, top: ends.my }}
                aria-label="Quitar conexión"
                title="Quitar conexión"
                onMouseEnter={() => setHoverEdge(key)}
                onMouseLeave={() => setHoverEdge(null)}
                onClick={() => {
                  setValue((current) => ({ ...current, steps: disconnectStep(current.steps, edge.from, portIndex) }));
                  setHoverEdge(null);
                }}
              >
                ✕
              </button>
            );
          })}
          {flowGraph.startId && (
            <div
              className="wf-start"
              data-canvas-item
              style={{
                left: flowGraph.start.x,
                top: flowGraph.start.y,
                width: START_WIDTH,
                minHeight: START_HEIGHT,
              }}
            >
              <span className="wf-start-icon" aria-hidden="true">⚡</span>
              <b>{value.adFallback ? `Respaldo del anuncio «${value.adFallback.adMatch || "sin elegir"}»` : value.templateTrigger ? `Responde a la plantilla «${value.templateTrigger.templateName || "sin elegir"}»` : "Cuando el cliente escribe"}</b>
              <div>
                {value.adFallback ? (
                  <em>Primer mensaje del anuncio que nada más atiende</em>
                ) : triggerPreview.length ? (
                  triggerPreview.slice(0, 2).map((item) => <q key={item}>{item}</q>)
                ) : (
                  <em>{value.templateTrigger ? "Cualquier respuesta" : "Sin frases de inicio"}</em>
                )}
              </div>
              <button type="button" onClick={() => setSettingsOpen(true)}>
                {value.adFallback ? "Editar anuncio" : triggerPreview.length > 2
                  ? `+${triggerPreview.length - 2} · Editar frases`
                  : "Editar frases"}
              </button>
              {outHandle(
                { stepId: "__start__" },
                flowGraph.start.x + START_WIDTH,
                flowGraph.start.y + START_HEIGHT / 2,
                { top: START_HEIGHT / 2 },
                "Inicio",
              )}
            </div>
          )}
          {flowGraph.unreachable.size > 0 && (
            <div
              className="wf-orphan-lane"
              style={{ top: flowGraph.orphanTop, width: flowGraph.width }}
            >
              Pasos sin conexión · nunca se envían hasta que los conectes
            </div>
          )}
          {value.steps.map((step, index) => {
            const position = flowGraph.positions.get(step.id) || { x: 40, y: 40 };
            const height = flowGraph.heights.get(step.id) || 88;
            const ports = stepPorts(step);
            const unreachable = flowGraph.unreachable.has(step.id);
            const issue = issueByStep.get(step.id);
            const summary =
              step.type === "send_text"
                ? truncate(step.body, 60)
                : step.type === "send_media"
                  ? [(step.items || []).length && `${(step.items || []).length} archivo${(step.items || []).length === 1 ? "" : "s"}`, (step.packageIds || []).length && `${(step.packageIds || []).length} conjunto${(step.packageIds || []).length === 1 ? "" : "s"}`, (step.products || []).length && `${(step.products || []).length} producto${(step.products || []).length === 1 ? "" : "s"} con tallas`, (step.savedVideos || []).length && `${(step.savedVideos || []).length} video${(step.savedVideos || []).length === 1 ? "" : "s"} guardado${(step.savedVideos || []).length === 1 ? "" : "s"}`].filter(Boolean).join(" · ") || "Sin archivos"
                  : step.type === "wait_reply"
                    ? "Espera lo que escribe el cliente"
                    : step.type === "send_options"
                      ? truncate(step.body, 40)
                      : step.type === "send_catalog"
                        ? step.caption?.trim() || "Catálogo del negocio"
                        : step.type === "budget_recommendation"
                          ? `${(step.budgetOptions || []).length} rangos de presupuesto`
                          : step.type === "move_column"
                            ? `A «${columns.find((column) => column.id === step.columnId)?.name || "sin columna"}»`
                            : "El escenario termina aquí";
            return (
              <article
                key={step.id}
                data-canvas-item
                data-step-id={step.id}
                className={`wf-node type-${step.type}${linking?.over === step.id ? " link-target" : ""}${linking ? " linking" : ""}${selectedStep?.id === step.id ? " selected" : ""}${unreachable ? " unreachable" : ""}${issue ? " has-issue" : ""}`}
                style={{ left: position.x, top: position.y, width: NODE_WIDTH, height }}
                role="button"
                tabIndex={0}
                aria-label={`Paso ${index + 1}: ${step.label}. ${labels[step.type]}. Editar`}
                onClick={() => openStepEditor(step.id)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openStepEditor(step.id);
                  }
                }}
              >
                <span className="wf-handle in" style={{ top: INPUT_Y }} />
                <div className="wf-node-head">
                  <span className="wf-node-icon" aria-hidden="true">{icons[step.type]}</span>
                  <div>
                    <small>{index === 0 ? "Inicio · " : ""}{labels[step.type]}</small>
                    <strong>{step.label}</strong>
                    <em>{summary}</em>
                    {step.channels?.length ? <span className="wf-node-channels" title="Solo en estos canales">{step.channels.map((channel) => CHANNEL_LABELS[channel]).join(" · ")}</span> : null}
                  </div>
                </div>
                {(issue || unreachable) && (
                  <span
                    className="wf-node-badge"
                    title={issue || "Ningún paso llega aquí"}
                    aria-label={issue || "Ningún paso llega aquí"}
                  >
                    !
                  </span>
                )}
                {ports.map((port, slot) => (
                  <div
                    key={`${port.kind}-${port.index}`}
                    className={`wf-port ${port.kind}`}
                    style={{ top: outputY(step, slot) - 13 }}
                  >
                    <span>{port.label}</span>
                    {outHandle(
                      { stepId: step.id, port: port.index },
                      position.x + NODE_WIDTH,
                      position.y + outputY(step, slot),
                      {},
                      port.label,
                    )}
                  </div>
                ))}
                {ports.map((port, slot) =>
                  !port.to && port.kind === "branch"
                    ? outputStub(`${step.id}:${port.index}`, outputY(step, slot), port.label, step.id, port.index)
                    : null,
                )}
                {hasNext(step) && (
                  <>
                    {outHandle(
                      { stepId: step.id },
                      position.x + NODE_WIDTH,
                      position.y + outputY(step),
                      { top: outputY(step) },
                      step.label,
                    )}
                    {!step.nextStepId
                      ? outputStub(`${step.id}:next`, outputY(step), step.label, step.id)
                      : (
                        <button
                          type="button"
                          className="wf-insert"
                          style={{ top: outputY(step) }}
                          aria-label={`Insertar paso después de ${step.label}`}
                          title="Insertar paso después"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedStepId(step.id);
                            openPicker(`${step.id}:next`, event.currentTarget);
                          }}
                        >
                          ＋
                        </button>
                      )}
                  </>
                )}
                {step.type === "send_options" && ports.length === 0 && (
                  <em className="wf-node-empty">Agrega opciones para conectar</em>
                )}
              </article>
            );
          })}
        </FlowCanvas>
        {pickerFor && pickerFor !== "toolbar" && (() => {
          const [stepIdFromKey] = pickerFor.split(":");
          const source = value.steps.find((step) => step.id === stepIdFromKey);
          if (!source) return null;
          const portLabel =
            pickerPort !== undefined ? stepPorts(source).find((port) => port.index === pickerPort)?.label : undefined;
          return (
            <StepTypePicker
              anchor={pickerAnchor}
              title={portLabel ? `Si elige «${portLabel}»` : `Después de «${source.label}»`}
              note={
                pickerPort === undefined &&
                source.type === "send_options" &&
                (source.options || []).every((option) => option.nextStepId)
                  ? "Todas las opciones ya tienen destino: el paso nuevo quedará sin conectar."
                  : undefined
              }
              onClose={() => setPickerFor(null)}
              onPick={(type) => addStepAfter(source.id, type, pickerPort)}
            />
          );
        })()}
        <aside
          className="flow-inspector flow-inspector-modal"
          data-open={stepEditorOpen}
          aria-label="Editor del paso"
        >
          {selectedStep ? (
            <>
              <header>
                <div>
                  <p>
                    <span className="flow-inspector-type" aria-hidden="true">
                      {icons[selectedStep.type]}
                    </span>
                    PASO{" "}
                    {value.steps.findIndex(
                      (step) => step.id === selectedStep.id,
                    ) + 1}{" "}
                    · {labels[selectedStep.type]}
                  </p>
                  <h2>{selectedStep.label}</h2>
                </div>
                <div className="flow-inspector-actions">
                  <button
                    type="button"
                    className="scenario-modal-close"
                    aria-label="Cerrar sin eliminar"
                    title="Cerrar (los cambios quedan en el borrador)"
                    onClick={closeStepEditor}
                  >
                    ×
                  </button>
                </div>
              </header>
              <label>
                Nombre visible del paso
                <input
                  value={selectedStep.label}
                  onChange={(event) =>
                    updateStep(selectedStep.id, { label: event.target.value })
                  }
                />
              </label>
              <fieldset className="scenario-step-channels">
                <legend>Canales donde se ejecuta este paso</legend>
                {(["whatsapp", "messenger", "instagram"] as const).map((channel) => {
                  const current = selectedStep.channels?.length ? selectedStep.channels : (["whatsapp", "messenger", "instagram"] as const);
                  const checked = current.includes(channel);
                  return <label key={channel} className={checked ? "selected" : ""}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={checked && current.length === 1}
                      onChange={(event) => {
                        const next = event.target.checked ? [...current, channel] : current.filter((item) => item !== channel);
                        updateStep(selectedStep.id, { channels: next.length === 3 ? undefined : [...next] });
                      }}
                    />
                    {CHANNEL_LABELS[channel]}
                  </label>;
                })}
                <small>En los canales sin marcar el paso se salta y el flujo sigue al siguiente. Instagram no acepta PDF: para Instagram usa «Enviar imágenes» con un conjunto de fotos.</small>
              </fieldset>
              <label>
                Tipo de paso
                <select
                  value={selectedStep.type}
                  onChange={(event) => {
                    const type = event.target.value as ScenarioStep["type"];
                    updateStep(selectedStep.id, {
                      type,
                      label: labels[type],
                      body:
                        type === "send_text" || type === "send_options"
                          ? selectedStep.body || ""
                          : undefined,
                      ...(type === "send_options"
                        ? {
                            format: selectedStep.format || "auto",
                            buttonText:
                              selectedStep.buttonText ?? "Ver opciones",
                            options: selectedStep.options?.length
                              ? selectedStep.options
                              : optionDefaults().options,
                          }
                        : {
                            options: undefined,
                            header: undefined,
                            footer: undefined,
                            format: undefined,
                            buttonText: undefined,
                            sectionTitle: undefined,
                          }),
                      branches:
                        type === "wait_reply"
                          ? selectedStep.branches || []
                          : undefined,
                      budgetOptions:
                        type === "budget_recommendation"
                          ? selectedStep.budgetOptions || defaultBudgetOptions()
                          : undefined,
                      items:
                        type === "send_media"
                          ? selectedStep.items || []
                          : undefined,
                    });
                  }}
                >
                  {Object.entries(labels).map(([type, label]) => (
                    <option key={type} value={type}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {selectedStep.type === "send_text" && (
                <label>
                  Mensaje
                  <textarea
                    value={selectedStep.body || ""}
                    onChange={(event) =>
                      updateStep(selectedStep.id, { body: event.target.value })
                    }
                    placeholder="Escribe el mensaje que recibirá el cliente"
                  />
                  <span className="wa-preview" aria-label="Vista previa">
                    <small>Así lo verá el cliente</small>
                    <span className="wa-bubble">
                      {selectedStep.body?.trim() || "Escribe el mensaje…"}
                    </span>
                  </span>
                </label>
              )}
              {selectedStep.type === "send_catalog" && (
                <>
                  <label>
                    Mensaje que acompaña el catálogo
                    <textarea
                      value={selectedStep.caption || ""}
                      onChange={(event) =>
                        updateStep(selectedStep.id, {
                          caption: event.target.value,
                        })
                      }
                      placeholder="Opcional"
                    />
                  </label>
                  <span className="wa-preview" aria-label="Vista previa">
                    <small>Así lo verá el cliente</small>
                    <span className="wa-bubble wa-document">
                      <b>📄 Catálogo (PDF)</b>
                      {selectedStep.caption?.trim() && (
                        <span>{selectedStep.caption}</span>
                      )}
                    </span>
                  </span>
                  <label className="scenario-active-toggle">
                    <input
                      type="checkbox"
                      checked={selectedStep.resendCatalog === true}
                      onChange={(event) =>
                        updateStep(selectedStep.id, {
                          resendCatalog: event.target.checked,
                        })
                      }
                    />{" "}
                    Reenviar aunque ya exista en la conversación
                  </label>
                </>
              )}
              {selectedStep.type === "send_media" && (
                <div className="flow-media-picker">
                  <strong>Archivos de este paso</strong>
                  <div>
                    <label className={`media-button${uploadingVideo ? " busy" : ""}`}>
                      {uploadingVideo ? "Preparando video…" : "＋ Subir imagen, video o PDF"}
                      <input
                        type="file"
                        accept={`image/jpeg,image/png,image/webp,application/pdf,.pdf,${VIDEO_ACCEPT}`}
                        disabled={uploadingVideo}
                        onChange={(event) => uploadMedia(selectedStep, event)}
                      />
                    </label>
                    <select
                      defaultValue=""
                      onChange={(event) => {
                        addReusableMedia(selectedStep, event.target.value);
                        event.target.value = "";
                      }}
                      disabled={
                        !mediaLibrary.some(
                          (item) =>
                            !(selectedStep.items || []).some(
                              (current) => current.mediaId === item.mediaId,
                            ),
                        )
                      }
                    >
                      <option value="">Reutilizar imagen, video o documento…</option>
                      {mediaLibrary
                        .filter(
                          (item) =>
                            !(selectedStep.items || []).some(
                              (current) => current.mediaId === item.mediaId,
                            ),
                        )
                        .map((item) => (
                          <option key={item.mediaId} value={item.mediaId}>
                            {item.type === "document" ? "PDF" : item.type === "video" ? "Video" : "Imagen"} ·{" "}
                            {item.filename || "Sin nombre"} · {item.source}
                          </option>
                        ))}
                    </select>
                    <select
                      aria-label="Agregar conjunto reutilizable"
                      defaultValue=""
                      onChange={(event) => {
                        const id = event.target.value;
                        event.target.value = "";
                        if (id && !(selectedStep.packageIds || []).includes(id))
                          updateStep(selectedStep.id, { packageIds: [...(selectedStep.packageIds || []), id] });
                      }}
                      disabled={!entrepreneurPackages.some((item) => item.images.length > 0 && !(selectedStep.packageIds || []).includes(item.id))}
                    >
                      <option value="">Enviar conjunto reutilizable…</option>
                      {entrepreneurPackages
                        .filter((item) => item.images.length > 0 && !(selectedStep.packageIds || []).includes(item.id))
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} · {item.images.length} foto{item.images.length === 1 ? "" : "s"}{item.imageCategory ? ` · ${item.imageCategory}` : ""}
                          </option>
                        ))}
                    </select>
                    <select
                      aria-label="Agregar video guardado"
                      defaultValue=""
                      onChange={(event) => {
                        const video = savedVideoStore.videos.find((item) => item.id === event.target.value);
                        event.target.value = "";
                        if (video && !(selectedStep.savedVideos || []).some((item) => item.videoId === video.id))
                          updateStep(selectedStep.id, { savedVideos: [...(selectedStep.savedVideos || []), { videoId: video.id, label: video.name }] });
                      }}
                      disabled={!savedVideoStore.videos.some((video) => !(selectedStep.savedVideos || []).some((item) => item.videoId === video.id))}
                    >
                      <option value="">{savedVideoStore.videos.length ? "Enviar video guardado…" : "Sin videos guardados (súbelos desde un chat)"}</option>
                      {savedVideoStore.videos
                        .filter((video) => !(selectedStep.savedVideos || []).some((item) => item.videoId === video.id))
                        .map((video) => (
                          <option key={video.id} value={video.id}>🎬 {video.name}</option>
                        ))}
                    </select>
                  </div>
                  {(selectedStep.savedVideos || []).map((video) => {
                    const current = savedVideoStore.videos.find((item) => item.id === video.videoId);
                    const name = current?.name || video.label || "Video guardado";
                    return (
                      <article key={`video-${video.videoId}`}>
                        <span>VID</span>
                        <strong>{savedVideoStore.videos.length && !current ? `${name} (eliminado: no se enviará)` : `🎬 ${name}`}</strong>
                        <textarea
                          className="flow-media-caption"
                          aria-label={`Mensaje que acompaña a ${name}`}
                          placeholder="Mensaje que acompaña al video (opcional: déjalo vacío para enviar solo el video)"
                          maxLength={1024}
                          rows={2}
                          value={video.caption || ""}
                          onChange={(event) =>
                            updateStep(selectedStep.id, {
                              savedVideos: (selectedStep.savedVideos || []).map((item) =>
                                item.videoId === video.videoId ? { ...item, caption: event.target.value || undefined } : item,
                              ),
                            })
                          }
                        />
                        <button
                          type="button"
                          className="danger-link"
                          onClick={() => updateStep(selectedStep.id, { savedVideos: (selectedStep.savedVideos || []).filter((item) => item.videoId !== video.videoId) })}
                        >
                          Quitar
                        </button>
                      </article>
                    );
                  })}
                  {(selectedStep.packageIds || []).map((id) => {
                    const set = entrepreneurPackages.find((item) => item.id === id);
                    return (
                      <article key={`set-${id}`}>
                        <span>CONJ</span>
                        <strong>{set ? `${set.name} · ${set.images.length} foto${set.images.length === 1 ? "" : "s"}` : "Conjunto eliminado"}</strong>
                        <button
                          type="button"
                          className="danger-link"
                          onClick={() => updateStep(selectedStep.id, { packageIds: (selectedStep.packageIds || []).filter((current) => current !== id) })}
                        >
                          Quitar
                        </button>
                      </article>
                    );
                  })}
                  {(selectedStep.items || []).length === 0 && (selectedStep.packageIds || []).length === 0 ? (
                    (selectedStep.products || []).length > 0 || (selectedStep.savedVideos || []).length > 0 ? null : <small>Aún no hay archivos ni conjuntos para enviar. Los conjuntos envían sus fotos actuales de Documentos → Conjuntos reutilizables.</small>
                  ) : (
                    selectedStep.items?.map((item) => (
                      <article key={item.mediaId}>
                        <span>{item.type === "document" ? "PDF" : item.type === "video" ? "VID" : "IMG"}</span>
                        <strong>{item.filename || item.mediaId}</strong>
                        {/* Texto que viaja junto al archivo (pie del video/foto en WhatsApp; mensaje aparte en Messenger e Instagram). */}
                        <textarea
                          className="flow-media-caption"
                          aria-label={`Mensaje que acompaña a ${item.filename || "el archivo"}`}
                          placeholder={item.type === "video" ? "Mensaje que acompaña al video (opcional)" : item.type === "document" ? "Mensaje que acompaña al documento (opcional)" : "Mensaje que acompaña a la imagen (opcional)"}
                          maxLength={1024}
                          rows={2}
                          value={item.caption || ""}
                          onChange={(event) =>
                            updateStep(selectedStep.id, {
                              items: (selectedStep.items || []).map((candidate) =>
                                candidate.mediaId === item.mediaId ? { ...candidate, caption: event.target.value || undefined } : candidate,
                              ),
                            })
                          }
                        />
                        <button
                          type="button"
                          className="danger-link"
                          onClick={() =>
                            updateStep(selectedStep.id, {
                              items: (selectedStep.items || []).filter(
                                (candidate) =>
                                  candidate.mediaId !== item.mediaId,
                              ),
                            })
                          }
                        >
                          Quitar
                        </button>
                      </article>
                    ))
                  )}
                  <ScenarioProductImages
                    value={selectedStep.products || []}
                    onChange={(products) => updateStep(selectedStep.id, { products: products.length ? products : undefined })}
                  />
                </div>
              )}
              {selectedStep.type === "wait_reply" && (
                <>
                  <label>
                    Respuesta si no coincide con ninguna opción
                    <textarea
                      value={selectedStep.fallbackBody || ""}
                      onChange={(event) =>
                        updateStep(selectedStep.id, {
                          fallbackBody: event.target.value,
                        })
                      }
                      placeholder="Opcional. Si queda vacío, el lead pasa a Requiere atención."
                    />
                  </label>
                  {branchEditor(selectedStep)}
                </>
              )}
              {selectedStep.type === "send_options" && (
                <ScenarioOptionsStep
                  step={selectedStep}
                  targets={targetOptions(selectedStep.id)}
                  onChange={(patch) => updateStep(selectedStep.id, patch)}
                />
              )}
              {selectedStep.type === "budget_recommendation" && (
                <>
                  <label>
                    Respuesta si no entendió el presupuesto
                    <textarea
                      value={selectedStep.fallbackBody || ""}
                      onChange={(event) =>
                        updateStep(selectedStep.id, {
                          fallbackBody: event.target.value,
                        })
                      }
                      placeholder="Ej. ¿Me indica un monto aproximado para recomendarle el mejor paquete?"
                    />
                  </label>
                  {budgetEditor(selectedStep)}
                </>
              )}
              {selectedStep.type === "move_column" && (
                <label>
                  Columna de destino
                  <select
                    value={selectedStep.columnId || ""}
                    onChange={(event) =>
                      updateStep(selectedStep.id, {
                        columnId: event.target.value,
                      })
                    }
                  >
                    <option value="">No mover</option>
                    {columns.map((column) => (
                      <option key={column.id} value={column.id}>
                        {column.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!["wait_reply", "send_options", "end"].includes(selectedStep.type) && (
                <label>
                  Qué sigue después
                  <select
                    value={selectedStep.nextStepId || ""}
                    onChange={(event) =>
                      updateStep(selectedStep.id, {
                        nextStepId: event.target.value || undefined,
                      })
                    }
                  >
                    <option value="">
                      {selectedStep.type === "budget_recommendation"
                        ? "Selecciona el siguiente paso…"
                        : "Terminar después de este paso"}
                    </option>
                    {targetOptions(selectedStep.id).map((target) => (
                      <option key={target.id} value={target.id}>
                        {target.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {value.steps[0]?.id !== selectedStep.id && (
                <button
                  type="button"
                  className="flow-make-start"
                  onClick={() =>
                    setValue((current) => ({
                      ...current,
                      steps: [
                        ...current.steps.filter((step) => step.id === selectedStep.id),
                        ...current.steps.filter((step) => step.id !== selectedStep.id),
                      ],
                    }))
                  }
                >
                  ⚡ Hacer que el escenario empiece en este paso
                </button>
              )}
              <footer className="flow-inspector-footer">
                {saveError && (
                  <p className="scenario-save-error" role="alert">
                    <b>No se guardó.</b> {saveError}
                  </p>
                )}
                <button
                  type="button"
                  className="flow-step-delete"
                  disabled={value.steps.length <= 1}
                  title={
                    value.steps.length <= 1
                      ? "El escenario necesita al menos un paso"
                      : undefined
                  }
                  onClick={() => setStepConfirm("delete")}
                >
                  Eliminar paso
                </button>
                <button
                  type="button"
                  className="plain-button"
                  onClick={() => setStepConfirm("discard")}
                >
                  Descartar
                </button>
                <button
                  type="button"
                  className="primary-action"
                  disabled={saving}
                  onClick={() => setStepConfirm("save")}
                >
                  {saving ? "Guardando…" : "Guardar"}
                </button>
              </footer>
            </>
          ) : (
            <div className="flow-empty">
              Selecciona un paso para configurarlo.
            </div>
          )}
        </aside>
      </div>
      {error && <p className="scenario-error">{error}</p>}
      {selectedStep && (
        <>
          <ConfirmDialog
            open={stepConfirm === "delete"}
            tone="danger"
            title={`¿Eliminar el paso «${selectedStep.label}»?`}
            confirmLabel="Eliminar paso"
            onCancel={() => setStepConfirm(null)}
            onConfirm={() => {
              setStepConfirm(null);
              removeStep(selectedStep.id);
            }}
          >
            <p>
              Se quitará del flujo y las conexiones que llegan a él quedarán
              sin destino.
            </p>
            <p>
              El cambio se aplica al guardar el escenario; hasta entonces puedes
              cerrar sin guardar.
            </p>
          </ConfirmDialog>
          <ConfirmDialog
            open={stepConfirm === "discard"}
            tone="danger"
            title="¿Descartar los cambios de este paso?"
            confirmLabel="Descartar cambios"
            cancelLabel="Seguir editando"
            onCancel={() => setStepConfirm(null)}
            onConfirm={discardStepChanges}
          >
            <p>
              {stepChanged
                ? "Se perderá lo que cambiaste desde que abriste este paso" +
                  (stepSnapshot &&
                  !stepSnapshot.some((step) => step.id === selectedStep.id)
                    ? ", incluido el paso nuevo."
                    : ".")
                : "No hiciste cambios en este paso; solo se cerrará."}
            </p>
          </ConfirmDialog>
          <ConfirmDialog
            open={stepConfirm === "save"}
            title="¿Guardar el escenario?"
            confirmLabel="Guardar"
            busy={saving}
            onCancel={() => setStepConfirm(null)}
            onConfirm={async () => {
              const ok = await saveScenario();
              setStepConfirm(null);
              // Si falla, el editor sigue abierto con el error visible.
              if (ok) closeStepEditor();
            }}
          >
            <p>
              Se guardan todos los cambios del escenario, incluido este paso
              {value.isActive ? ", y se aplicarán a las conversaciones nuevas." : "."}
            </p>
            {issues.length > 0 && (
              <p>
                Hay {issues.length} detalle{issues.length === 1 ? "" : "s"} por
                revisar; si el servidor no lo acepta, verás el motivo aquí.
              </p>
            )}
          </ConfirmDialog>
        </>
      )}
      <ConfirmDialog
        open={leaveConfirm}
        tone="danger"
        title="¿Salir sin guardar?"
        confirmLabel="Salir sin guardar"
        cancelLabel="Seguir editando"
        onCancel={() => setLeaveConfirm(false)}
        onConfirm={() => {
          setLeaveConfirm(false);
          onClose();
        }}
      >
        <p>Los cambios de este escenario se perderán.</p>
      </ConfirmDialog>
    </form>
  );
}

const draftFromChoice = (choice: NewScenarioChoice): Draft => ({
  name: choice.name,
  isActive: choice.isActive,
  triggerExamples: choice.triggers,
  aiDescription: choice.aiDescription,
  priority: 0,
  canInterrupt: true,
  templateTrigger: null,
  campaign: null,
  boardId: null,
  adFallback: null,
  steps: instantiateSteps(choice.template, stepId),
});

export function ScenariosPanel({
  scenarios,
  columns,
  entrepreneurPackages,
  whatsAppTemplates = [],
  boards = [],
  boardFilter = null,
  onClearBoardFilter,
  onSave,
  onDelete,
  onReorder,
  onDuplicate,
}: Props) {
  // Escenario abierto en el espacio de trabajo a pantalla completa.
  const [openId, setOpenId] = useState<string | null>(null);
  // false: sin crear · "start": eligiendo punto de partida · Draft: editando el nuevo.
  const [creating, setCreating] = useState<false | "start" | Draft>(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [duplicateError, setDuplicateError] = useState("");
  // Pestaña recordada por navegador (normales / de plantilla).
  const [tab, setTab] = useState<ScenarioTab>(() => {
    try { return localStorage.getItem("merlyn.scenarios.tab") === "template" ? "template" : "normal"; } catch { return "normal"; }
  });
  const chooseTab = (next: ScenarioTab) => { setTab(next); try { localStorage.setItem("merlyn.scenarios.tab", next); } catch { /* sin almacenamiento */ } };
  const campaigns = campaignNames(scenarios);
  const boardOfColumn = new Map(boards.flatMap((board) => board.columns.map((column) => [column.id, board.id] as const)));
  const filterBoard = boards.find((board) => board.id === boardFilter);
  // Desde un dashboard: solo los escenarios de ese dashboard (elegido o porque mueven leads a sus columnas).
  const visible = filterBoard ? scenarios.filter((scenario) => belongsToBoard(scenario, filterBoard.id, boardOfColumn)) : scenarios;
  const tabScenarios = visible.filter((scenario) => scenarioTab(scenario) === tab);
  const templateCount = visible.filter((scenario) => scenarioTab(scenario) === "template").length;
  const groups = groupByCampaign(tabScenarios);
  const [movingCampaignId, setMovingCampaignId] = useState<string | null>(null);
  // Cambia la campaña desde la tarjeta sin abrir el lienzo (guarda el escenario tal cual, solo con la campaña nueva).
  const changeCampaign = async (scenario: AutomationScenario, choice: string) => {
    let campaign: string | null = choice || null;
    if (choice === "__new__") {
      const typed = window.prompt("Nombre de la nueva campaña", "");
      if (typed === null) return;
      campaign = typed.trim().slice(0, 60) || null;
    }
    if ((campaign || null) === (scenario.campaign || null)) return;
    setMovingCampaignId(scenario.id); setDuplicateError("");
    try {
      await onSave({ name: scenario.name, isActive: scenario.isActive, triggerExamples: scenario.triggerExamples, aiDescription: scenario.aiDescription || null, priority: scenario.priority, canInterrupt: scenario.canInterrupt, quoteBundle: scenario.quoteBundle ?? null, templateTrigger: scenario.templateTrigger ?? null, campaign, boardId: scenario.boardId ?? null, adFallback: scenario.adFallback ?? null, steps: scenario.steps }, scenario.id);
    } catch (error) { setDuplicateError(error instanceof Error ? error.message : "No se pudo cambiar la campaña."); }
    finally { setMovingCampaignId(null); }
  };
  // La copia se crea pausada, debajo del original, y se abre en el lienzo para editarla.
  const duplicate = async (scenario: AutomationScenario) => {
    if (!onDuplicate || duplicatingId) return;
    setDuplicatingId(scenario.id); setDuplicateError("");
    try { const copy = await onDuplicate(scenario.id); setOpenId(copy.id); }
    catch (error) { setDuplicateError(error instanceof Error ? error.message : "No se pudo clonar el escenario."); }
    finally { setDuplicatingId(null); }
  };
  const openScenario = scenarios.find((scenario) => scenario.id === openId);
  const reusableMedia: ReusableScenarioMedia[] = scenarios.flatMap((scenario) =>
    scenario.steps.flatMap((step) =>
      step.type === "send_media"
        ? (step.items || []).map((item) => ({ ...item, source: scenario.name }))
        : [],
    ),
  );
  const dropScenario = async (
    event: DragEvent<HTMLElement>,
    destinationId: string,
  ) => {
    event.preventDefault();
    const sourceId =
      event.dataTransfer.getData("text/merlynsales-scenario") || draggingId;
    setDraggingId(null);
    if (!sourceId || sourceId === destinationId || savingOrder) return;
    const ordered = [...scenarios];
    const from = ordered.findIndex((item) => item.id === sourceId);
    const to = ordered.findIndex((item) => item.id === destinationId);
    if (from < 0 || to < 0) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    setSavingOrder(true);
    try {
      await onReorder(ordered.map((item) => item.id));
    } finally {
      setSavingOrder(false);
    }
  };
  return (
    <section className="scenario-studio">
      <header className="scenario-studio-header">
        <div>
          <p>ESCENARIOS</p>
          <h1>Constructor de flujos</h1>
          {filterBoard && (
            <span className="scenario-board-filter">
              Dashboard <b>{filterBoard.name}</b>
              {onClearBoardFilter && <button type="button" className="plain-button" onClick={onClearBoardFilter}>Ver todos ✕</button>}
            </span>
          )}
          <span>
            Abre un escenario para editarlo en el lienzo. El orden de la lista
            es la prioridad cuando un mensaje coincide con varios.
          </span>
        </div>
        <button
          className="primary-action"
          type="button"
          onClick={() => setCreating("start")}
        >
          ＋ Nuevo escenario
        </button>
      </header>
      <ScenarioCodexConnection />
      {creating === "start" ? (
        <NewScenarioStart
          onCancel={() => setCreating(false)}
          onCreate={(choice) => setCreating({ ...draftFromChoice(choice), boardId: filterBoard?.id ?? null, campaign: filterBoard && !filterBoard.isDefault ? filterBoard.name : null })}
        />
      ) : (
        <section className="scenario-gallery" aria-label="Mis escenarios">
          {scenarios.length === 0 && (
            <div className="scenario-studio-empty">
              <b>Aún no hay escenarios</b>
              <span>Crea el primero para responder automáticamente.</span>
            </div>
          )}
          <div className="scenario-tabs" role="tablist" aria-label="Tipo de escenario">
            <button type="button" role="tab" aria-selected={tab === "normal"} className={tab === "normal" ? "selected" : ""} onClick={() => chooseTab("normal")}>Escenarios <em>{visible.length - templateCount}</em></button>
            <button type="button" role="tab" aria-selected={tab === "template"} className={tab === "template" ? "selected" : ""} onClick={() => chooseTab("template")}>📨 De plantillas <em>{templateCount}</em></button>
          </div>
          {tab === "template" && scenarios.length > 0 && (
            <p className="scenario-tab-hint">Solo los inicia la respuesta del cliente a su plantilla de WhatsApp; los mensajes normales nunca los activan.</p>
          )}
          {filterBoard && visible.length === 0 && (
            <div className="scenario-studio-empty">
              <b>«{filterBoard.name}» aún no tiene escenarios</b>
              <span>Crea uno con «＋ Nuevo escenario»: quedará en este dashboard. También aparecen aquí los que mueven leads a sus columnas.</span>
            </div>
          )}
          {visible.length > 0 && tabScenarios.length === 0 && (
            <div className="scenario-studio-empty">
              <b>{tab === "template" ? "Aún no hay escenarios de plantilla" : "Aún no hay escenarios normales"}</b>
              <span>{tab === "template" ? "Crea uno y en «¿Cómo inicia?» elige «Cuando el cliente responde a una plantilla»." : "Crea uno nuevo para responder automáticamente."}</span>
            </div>
          )}
          {groups.map((group) => (
            <section key={group.key} className={`scenario-campaign-group${group.campaign ? "" : " generic"}`} aria-label={`Campaña ${group.label}`}>
              <h3>{group.campaign ? "📁" : "🗂"} {group.label} <em>{group.scenarios.length}</em></h3>
              <div className="scenario-campaign-cards">
          {group.scenarios.map((scenario) => (
            <article
              key={scenario.id}
              draggable
              className={`scenario-card-v2${draggingId === scenario.id ? " dragging" : ""}`}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/merlynsales-scenario", scenario.id);
                setDraggingId(scenario.id);
              }}
              onDragEnd={() => setDraggingId(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => void dropScenario(event, scenario.id)}
            >
              <span className="scenario-card-priority" title="Prioridad · arrastra para reordenar">
                ⠿ {scenarios.indexOf(scenario) + 1}
              </span>
              <button type="button" onClick={() => setOpenId(scenario.id)}>
                <span className={`scenario-card-status${scenario.isActive ? " on" : ""}`}>
                  {scenario.isActive ? "Activo" : "Pausado"}
                </span>
                <strong>{scenario.name}</strong>
                <small>
                  {scenario.steps.length} pasos ·{" "}
                  {scenario.steps.filter((step) => step.type === "send_options").length > 0
                    ? "con opciones · "
                    : ""}
                  Abrir en el lienzo →
                </small>
                <span className="scenario-card-triggers">
 {scenario.adFallback && <span className="scenario-card-template" title="Lo inicia el primer mensaje de este anuncio que nada más atiende">📣 Respaldo · {scenario.adFallback.adMatch}</span>}
                  {scenario.templateTrigger && <span className="scenario-card-template" title="Solo lo inicia una respuesta a esta plantilla">📨 {scenario.templateTrigger.templateName}{scenario.triggerExamples.length ? "" : " · cualquier respuesta"}</span>}
                  {scenario.triggerExamples.slice(0, 3).map((item) => (
                    <q key={item}>{item}</q>
                  ))}
                </span>
              </button>
              <label className="scenario-card-campaign" title="Campaña del escenario">
                <span aria-hidden="true">📁</span>
                <select
                  aria-label={`Campaña de ${scenario.name}`}
                  value={scenario.campaign || ""}
                  disabled={movingCampaignId === scenario.id}
                  onChange={(event) => void changeCampaign(scenario, event.target.value)}
                >
                  <option value="">Genérico</option>
                  {campaigns.map((name) => <option key={name} value={name}>{name}</option>)}
                  <option value="__new__">＋ Nueva campaña…</option>
                </select>
              </label>
              {onDuplicate && (
                <button
                  type="button"
                  className="scenario-card-clone"
                  disabled={Boolean(duplicatingId)}
                  title="Crear una copia pausada para modificarla"
                  onClick={() => void duplicate(scenario)}
                >
                  {duplicatingId === scenario.id ? "Clonando…" : "⧉ Clonar"}
                </button>
              )}
            </article>
          ))}
              </div>
            </section>
          ))}
          {savingOrder && (
            <small className="scenario-order-saving">Guardando orden…</small>
          )}
          {duplicateError && <p className="scenario-save-error" role="alert">{duplicateError}</p>}
        </section>
      )}
      {creating && creating !== "start" && (
        <FlowBuilder
          key="new"
          initialDraft={creating}
          columns={columns}
          entrepreneurPackages={entrepreneurPackages}
          whatsAppTemplates={whatsAppTemplates}
          campaigns={campaigns}
          boards={boards}
          reusableMedia={reusableMedia}
          onClose={() => setCreating(false)}
          onSave={async (draft) => {
            const saved = await onSave(draft);
            // Solo al guardar correctamente se abre el escenario creado.
            if (saved?.id) setOpenId(saved.id);
            setCreating(false);
            return saved;
          }}
        />
      )}
      {!creating && openScenario && (
        <FlowBuilder
          key={openScenario.id}
          initial={openScenario}
          columns={columns}
          entrepreneurPackages={entrepreneurPackages}
          whatsAppTemplates={whatsAppTemplates}
          campaigns={campaigns}
          reusableMedia={reusableMedia}
          onClose={() => setOpenId(null)}
          onSave={onSave}
          onDuplicate={onDuplicate ? () => duplicate(openScenario) : undefined}
          onDelete={async () => {
            if (!window.confirm(`¿Eliminar “${openScenario.name}”?`)) return;
            await onDelete(openScenario.id);
            setOpenId(null);
          }}
        />
      )}
    </section>
  );
}
