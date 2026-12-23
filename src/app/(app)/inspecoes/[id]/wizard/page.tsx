"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CameraCapture, compressImage } from "@/components/CameraCapture";
import { RestorePhotosButton } from "@/components/inspection/RestorePhotosButton";
import { useOnline } from "@/lib/useOnline";
import { normalizeRecommendations, serializeRecommendations } from "@/lib/inspection-normalization";
import { missingRequiredFieldMeasurementPoints } from "@/modules/report/measurements/field-requirements";
import {
  StepStart,
  StepMeasurementMap,
  DocumentsPanel,
  inspectionPendencies,
  inspectionScopeText,
  REQUIRED_PHOTOS,
  EXTRA_PHOTOS,
  type FieldData,
} from "./flow";
import {
  saveDraft,
  getDraft,
  clearDraft,
  enqueuePhoto,
  getQueuedPhotos,
  removeQueuePhoto,
  getPendingSyncCount,
  type InspectionDraft,
} from "@/lib/offline";
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  AlertCircle,
  Loader2,
  Camera,
  Upload,
  Gauge,
  ClipboardCheck,
  Ruler,
  FileText,
  Send,
  X,
  Check,
  Clock,
  AlertTriangle,
  Plus,
  Trash2,
  FileOutput,
  Save,
} from "lucide-react";

/** Fotos que ficaram no Vercel Blob (suspenso): não abrem mais. */
const LOST_PHOTO = /\.blob\.vercel-storage\.com\//;

const STEPS = [
  { id: 1, title: "Início", description: "Vaso, tipo e exames", icon: FileText },
  { id: 2, title: "Fotos", description: "Fotos obrigatórias do laudo", icon: Camera },
  { id: 3, title: "Medições", description: "Espessura por ultrassom", icon: Ruler },
  { id: 4, title: "Condições", description: "Checklist e recomendações", icon: ClipboardCheck },
  { id: 5, title: "Documentos e envio", description: "Anexos, pendências e envio", icon: Send },
];

const STEP_COLORS = [
  "bg-blue-500",
  "bg-purple-500",
  "bg-amber-500",
  "bg-green-500",
  "bg-navy",
];

const inspectionSchema = z.object({
  type: z.enum(["INICIAL", "PERIODICA", "EXTRAORDINARIA"], {
    required_error: "Selecione o tipo de inspeção",
  }),
  initialNotes: z.string().optional(),
});

type InspectionFormData = z.infer<typeof inspectionSchema>;

const FIELD_CHECKLIST = [
  { key: "externalAccess", label: "Acesso seguro para manutenção, operação e inspeção" },
  { key: "externalClearance", label: "Saída ampla e permanentemente desobstruída" },
  { key: "identificationPlate", label: "Placa de identificação legível e visível" },
  { key: "safetyValve", label: "Válvula de segurança instalada e identificada" },
  { key: "pressureGauge", label: "Manômetro instalado e identificado" },
  { key: "tightnessTest", label: "Teste de estanqueidade realizado" },
  { key: "lighting", label: "Iluminação adequada para inspeção" },
] as const;

const RECOMMENDATION_TEMPLATES = [
  "Inspeção visual anual conforme NR-13, item 13.7.2",
  "Teste hidrostático periódico a cada 5 (cinco) anos, ou conforme critério do profissional habilitado",
  "Substituição da válvula de segurança a cada 3 (três) anos ou conforme recomendação do fabricante",
  "Calibração anual de manômetros, pressostatos e instrumentos de medição, por laboratório acreditado pelo INMETRO",
  "Realização de inspeção visual e, se aplicável, ensaio não destrutivo (END) nas soldas a cada inspeção periódica",
  "Manutenção do sistema de proteção contra corrosão (pintura, revestimento ou proteção catódica), com retoques ou reaplicação conforme necessário",
  "Capacitação e treinamento periódico dos operadores responsáveis pela operação e monitoramento do equipamento, conforme exigência da NR-13, item 13.3.4",
  "Manutenção de registro atualizado de todas as manutenções, inspeções, reparos e alterações realizadas no equipamento, arquivados por período mínimo de 10 (dez) anos",
];

export default function InspectionWizardPage() {
  const router = useRouter();
  const params = useParams();
  const inspectionId = params.id as string;

  const [currentStep, setCurrentStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [generationError, setGenerationError] = useState<any>(null);
  const [inspection, setInspection] = useState<any>(null);
  const [photos, setPhotos] = useState<any[]>([]);
  const [measurements, setMeasurements] = useState<any[]>([]);
  const [notes, setNotes] = useState("");
  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [fieldChecklist, setFieldChecklist] = useState<Record<string, boolean>>({});
  const [fieldData, setFieldData] = useState<FieldData>({});
  const setField = useCallback((key: string, value: string) => {
    setFieldData((prev) => {
      const next = { ...prev, [key]: value };
      // Texto do item "tipo de inspeção executada" acompanha os exames marcados.
      next.tipo_inspecao = inspectionScopeText(next);
      return next;
    });
  }, []);
  const [loadingInspection, setLoadingInspection] = useState(true);
  const [offlinePhotos, setOfflinePhotos] = useState<any[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const online = useOnline();

  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<InspectionFormData>({
    resolver: zodResolver(inspectionSchema),
    defaultValues: { type: "PERIODICA" },
  });

  const selectedType = watch("type") as string;
  const progress = (currentStep / STEPS.length) * 100;

  // Load inspection on mount
  useEffect(() => {
    loadInspection();
  }, [inspectionId]);

  // Recompute pending sync count whenever photos/measurements/notes change
  useEffect(() => {
    getPendingSyncCount().then(setPendingCount).catch(() => {});
  }, [photos, measurements, offlinePhotos]);

  async function loadInspection() {
    if (!inspectionId) return;
    setLoadingInspection(true);
    try {
      let insp: any = null;
      const res = await fetch(`/api/inspections/${inspectionId}`);
      const data = await res.json();
      if (res.ok) {
        insp = data.inspection;
      }

      // Prefer the local draft (may contain offline work) as the source of truth
      const draft = await getDraft(inspectionId);
      if (draft) {
        setTypeFromDraft(draft, insp);
      } else if (insp) {
        setInspection(insp);
        setPhotos(insp.photos || []);
        setMeasurements(insp.measurements || []);
        setNotes(insp.notes || "");
        setFieldChecklist(insp.fieldChecklist || {});
        setFieldData(insp.fieldData || {});
        setRecommendations(normalizeRecommendations(insp.recommendations));
        setValue("type", insp.type || "PERIODICA");
        setValue("initialNotes", insp.notes || "");
      } else if (!res.ok) {
        router.push("/inspecoes");
        return;
      }

      // Load offline queued photos for this inspection
      const queued = await getQueuedPhotos(inspectionId);
      setOfflinePhotos(queued.map((q) => ({ ...q, offline: true })));
    } catch (e) {
      console.error("Erro ao carregar inspeção", e);
      // Offline com draft salvo — ainda assim conseguimos trabalhar
      const draft = await getDraft(inspectionId);
      if (draft) {
        setPhysicalFromDraft(draft);
        const queued = await getQueuedPhotos(inspectionId);
        setOfflinePhotos(queued.map((q) => ({ ...q, offline: true })));
      } else {
        router.push("/inspecoes");
      }
    } finally {
      setLoadingInspection(false);
    }
  }

  function setTypeFromDraft(draft: InspectionDraft, insp?: any) {
    // Inspetão carregada da rede; usa o draft como override dos dados do wizard
    if (insp) setInspection(insp);
    setPhotos(insp?.photos || []);
    setMeasurements(draft.measurements || []);
    setNotes(draft.notes || "");
    setFieldChecklist(draft.fieldChecklist || {});
    setFieldData(draft.fieldData || insp?.fieldData || {});
    setRecommendations(normalizeRecommendations(draft.recommendations));
    setValue("type", (draft.type as any) || insp?.type || "PERIODICA");
    setValue("initialNotes", draft.notes || "");
  }

  function setPhysicalFromDraft(draft: InspectionDraft) {
    setMeasurements(draft.measurements || []);
    setNotes(draft.notes || "");
    setFieldChecklist(draft.fieldChecklist || {});
    setFieldData(draft.fieldData || {});
    setRecommendations(normalizeRecommendations(draft.recommendations));
    setValue("type", (draft.type as any) || "PERIODICA");
    setValue("initialNotes", draft.notes || "");
  }

  // Save a local draft whenever fields change (debounced) — offline-safe
  useEffect(() => {
    if (loadingInspection) return;
    const t = setTimeout(() => {
      saveDraft({
        id: inspectionId,
        inspectionId,
        type: selectedType,
        notes,
        recommendations,
        measurements,
        fieldChecklist,
        fieldData,
        updatedAt: Date.now(),
      }).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [selectedType, notes, recommendations, measurements, fieldChecklist, fieldData, loadingInspection, inspectionId]);

  // Manual save with feedback (RC3: "Salvar rascunho")
  const [draftSaved, setDraftSaved] = useState(false);
  async function saveDraftNow() {
    await saveDraft({
      id: inspectionId,
      inspectionId,
      type: selectedType,
      notes,
      recommendations,
      measurements,
      fieldChecklist,
      fieldData,
      updatedAt: Date.now(),
    }).catch(() => {});
    autoSave();
    setDraftSaved(true);
    setTimeout(() => setDraftSaved(false), 2000);
  }

  // Auto-save to network on step change (only when online)
  useEffect(() => {
    if (!loadingInspection && inspection) {
      autoSave();
    }
  }, [currentStep]);

  // Auto-flush queued photos when connection returns
  useEffect(() => {
    if (!online) return;
    flushOfflinePhotos();
  }, [online]);

  async function autoSave() {
      if (!inspectionId) return;
      if (!navigator.onLine) {
        console.log("[Offline] autoSave preservado como rascunho local");
        return;
      }
      try {
        await fetch(`/api/inspections/${inspectionId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: selectedType,
            notes: notes || null,
            fieldChecklist,
            fieldData,
            recommendations: serializeRecommendations(recommendations),
          }),
        });
      } catch (e) {
        console.error("Auto-save failed", e);
      }
    }

  async function flushOfflinePhotos() {
    if (!inspectionId) return;
    try {
      const queued = await getQueuedPhotos(inspectionId);
      if (queued.length === 0) return;

      for (const q of queued) {
        const blob = dataUrlToBlob(q.dataUrl);
        const file = new File([blob], `offline-${q.category}-${Date.now()}.jpg`, { type: "image/jpeg" });
        const formData = new FormData();
        formData.append("files", file);
        formData.append("category", q.category);
        if (q.caption) formData.append("caption", q.caption);

        const res = await fetch(`/api/inspections/${inspectionId}/photos`, {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Falha ao enviar foto");

        await removeQueuePhoto(q.id!);
        setPhotos((prev) => [...prev, ...data.photos]);
      }
      setOfflinePhotos([]);
      setPendingCount(await getPendingSyncCount());
      console.log(`[Sync] ${queued.length} foto(s) offline sincronizadas`);
    } catch (e) {
      console.error("[Sync] Falha ao sincronizar fotos:", e);
    }
  }

  function dataUrlToBlob(dataUrl: string): Blob {
    const [meta, b64] = dataUrl.split(",");
    const mime = meta.match(/data:(.*?);/)?.[1] || "image/jpeg";
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  async function enqueuePhotoLocal(blob: Blob, category: string) {
    const dataUrl: string = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const id = await enqueuePhoto({ inspectionId, category, dataUrl });
    setOfflinePhotos((prev) => [...prev, { id, inspectionId, category, dataUrl, offline: true, createdAt: Date.now() }]);
    setPendingCount(await getPendingSyncCount());
  }

  async function onSubmit(data: InspectionFormData) {
    setSaving(true);
    try {
      const res = await fetch(`/api/inspections/${inspectionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: data.type,
          notes: data.initialNotes || null,
        }),
      });
      if (!res.ok) throw new Error("Erro ao salvar");
      nextStep();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveMeasurements() {
    if (!inspectionId) throw new Error("Inspeção inválida.");
    const validMeasurements = measurements.filter((measurement) => measurement.point && Number.isFinite(Number(measurement.thicknessMm)) && Number(measurement.thicknessMm) > 0);
    const missingPoints = missingRequiredFieldMeasurementPoints(validMeasurements.map((m) => String(m.point)));
    if (missingPoints.length) throw new Error(`Medições incompletas. ${missingPoints.join(". ")}.`);
    if (new Set(validMeasurements.map((measurement) => measurement.point)).size !== validMeasurements.length) throw new Error("Não repita o mesmo ponto de medição.");
    if (!navigator.onLine) {
      console.log("[Offline] medições preservadas no rascunho local");
      return;
    }
    try {
      const res = await fetch(`/api/inspections/${inspectionId}/measurements/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ measurements: validMeasurements }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Erro ao salvar medições.");
        console.error("Erro ao salvar medições:", err);
      }
    } catch (e) {
      console.error("Erro ao salvar medições:", e);
      throw e;
    }
  }

  function nextStep() {
    if (currentStep < STEPS.length) {
      setCurrentStep(prev => prev + 1);
    }
  }

  function prevStep() {
    if (currentStep > 1) {
      setCurrentStep(prev => prev - 1);
    }
  }

  async function submitForReview() {
      setSaving(true);
      try {
        if (!navigator.onLine) {
          alert(
            "Você está offline. Seu rascunho foi salvo localmente no dispositivo e será enviado automaticamente quando a conexão voltar."
          );
          router.push(`/inspecoes/${inspectionId}`);
          return;
        }

        const alreadyApproved = inspection?.status === "APROVADA" || inspection?.status === "AGUARDANDO_APROVACAO";
        const blocking = inspectionPendencies({ inspection, photos, measurements, fieldData }).filter((p) => p.level === "erro");
        if (blocking.length) throw new Error(blocking.map((p) => p.text).join("\n"));

        // Garante que fotos da fila sejam enviadas antes de finalizar
        await flushOfflinePhotos();

        await saveMeasurements();

        const res = await fetch(`/api/inspections/${inspectionId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            // Inspeção já aprovada: só grava as correções (o laudo usa os dados atuais).
            ...(alreadyApproved ? {} : { status: "AGUARDANDO_APROVACAO", completedAt: new Date().toISOString() }),
            type: selectedType,
            notes: notes || null,
            fieldChecklist,
            fieldData,
            recommendations: serializeRecommendations(recommendations),
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error([err.error, ...(err.missingPoints || [])].filter(Boolean).join("\n") || "Erro ao enviar para revisão");
        }

        await clearDraft(inspectionId);
        router.push(alreadyApproved ? `/inspecoes/${inspectionId}` : `/inspecoes/${inspectionId}?enviada=1`);
      } catch (e: any) {
        alert(e.message);
      } finally {
        setSaving(false);
      }
    }

  async function handleGenerateReport() {
      setGeneratingReport(true);
      setGenerationError(null);
      try {
        if (!navigator.onLine) {
          alert(
            "A geração do laudo requer conexão. Seus dados estão salvos localmente — volte assim que houver internet."
          );
          return;
        }

        await flushOfflinePhotos();
        await saveMeasurements();
        await autoSave();

        const res = await fetch("/api/reports/pipeline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            inspectionId,
            equipmentId: inspection.equipment.id,
            options: {
              templateId: "DEFAULT_NR13",
              templateVersion: "1.0",
              includeSimulations: true,
            },
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setGenerationError(err);
          return;
        }

        const data = await res.json();
        // Usar o technicalReportId (ID real do banco) para redirecionar
        const redirectId = data.technicalReportId || data.reportId || data.report?.id;
        if (redirectId) {
          router.push(`/reports/${redirectId}`);
        } else {
          router.push(`/laudos`);
        }
      } catch (e: any) {
        setGenerationError({ error: e.message || "Não foi possível gerar o laudo." });
      } finally {
        setGeneratingReport(false);
      }
    }

  async function deletePhoto(photoId: string) {
    if (!confirm("Remover esta foto?")) return;
    try {
      const res = await fetch(`/api/inspections/${inspectionId}/photos?photoId=${encodeURIComponent(photoId)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Não foi possível remover a foto.");
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
    } catch (e: any) {
      alert(e.message);
    }
  }

  // Botão "Próximo" da barra inferior: valida o que a etapa exige antes de avançar.
  async function goNext() {
    if (currentStep === 3) {
      try {
        await saveMeasurements();
      } catch (e: any) {
        alert(e.message);
        return;
      }
    }
    nextStep();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Step builders
  function renderStepContent() {
    switch (currentStep) {
      case 1:
        return (
          <StepStart
            inspection={inspection}
            type={selectedType}
            setType={(t) => setValue("type", t as any)}
            fieldData={fieldData}
            setField={setField}
          />
        );
      case 2:
        return (
          <StepPhotos
            inspectionId={inspectionId}
            photos={photos}
            setPhotos={setPhotos}
            offlinePhotos={offlinePhotos}
            onEnqueuePhoto={enqueuePhotoLocal}
            onDeletePhoto={deletePhoto}
          />
        );
      case 3:
        return <StepMeasurementMap measurements={measurements} setMeasurements={setMeasurements} minThickness={inspection?.equipment?.minThicknessMm} />;
      case 4:
        return <StepObservations notes={notes} setNotes={setNotes} recommendations={recommendations} setRecommendations={setRecommendations} fieldChecklist={fieldChecklist} setFieldChecklist={setFieldChecklist} />;
      case 5:
        return (
          <div className="space-y-6">
            <DocumentsPanel inspectionId={inspectionId} photos={photos} setPhotos={setPhotos} onDelete={deletePhoto} />
            <StepReview
              inspection={inspection}
              selectedType={selectedType}
              photos={photos}
              measurements={measurements}
              notes={notes}
              recommendations={recommendations}
              pendencies={inspectionPendencies({ inspection, photos, measurements, fieldData })}
              onGoToStep={(step: number) => setCurrentStep(step)}
              onSubmitReview={submitForReview}
              onGenerateReport={handleGenerateReport}
              saving={saving}
              generatingReport={generatingReport}
            />
          </div>
        );
      default:
        return null;
    }
  }

  function renderGenerationError() {
    if (!generationError) return null;
    const fields = generationError.missingFields || [];
    return (
      <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-900" role="alert">
        <h3 className="font-semibold">Não foi possível gerar o laudo</h3>
        <p className="mt-1 text-sm">{generationError.error}</p>
        {fields.length > 0 && (
          <div className="mt-3 rounded-lg bg-white p-3 text-sm">
            <p className="font-medium">Preencha estes campos na ficha técnica:</p>
            <ul className="mt-2 list-disc pl-5">
              {fields.map((field: any) => <li key={field.key}>{field.label} ({field.unit})</li>)}
            </ul>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {generationError.editUrl && <Link href={generationError.editUrl} className="inline-flex min-h-10 items-center rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white">Preencher ficha técnica</Link>}
          <button type="button" onClick={handleGenerateReport} className="inline-flex min-h-10 items-center rounded-lg border border-rose-300 px-4 py-2 text-sm font-medium">Tentar novamente</button>
        </div>
      </div>
    );
  }

  if (loadingInspection) {
    return (
      <div className="max-w-4xl mx-auto p-8 flex flex-col items-center gap-4">
        <Loader2 className="w-8 h-8 text-navy animate-spin" />
        <p className="text-slate-600">Carregando inspeção...</p>
      </div>
    );
  }

  if (!inspection) {
    return (
      <div className="max-w-4xl mx-auto p-8 text-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
        <h2 className="text-lg font-semibold text-slate-800">Inspeção não encontrada</h2>
        <Link href="/inspecoes" className="mt-4 inline-flex min-h-11 items-center rounded-lg px-3 text-navy hover:underline">Voltar para inspeções</Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header with progress */}
      <div className="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-20">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#141e34]">
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-800">
                  Etapa {currentStep} de {STEPS.length}
                </span>
                <span className="text-sm text-slate-500">{STEPS[currentStep - 1].title}</span>
              </div>
              <span className="text-sm font-medium text-slate-600">{Math.round(progress)}%</span>
            </div>
            <div className="relative h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-navy rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
              {STEPS.map((step, idx) => (
                <div
                  key={step.id}
                  className="absolute top-1/2 transform -translate-y-1/2 w-2 h-2 rounded-full border-2 border-white transition-all"
                  style={{
                    left: `${(idx / (STEPS.length - 1)) * 100}%`,
                    backgroundColor: idx < currentStep ? STEP_COLORS[idx] :
                                     idx === currentStep - 1 ? "white" : "white",
                    borderColor: idx < currentStep ? STEP_COLORS[idx] :
                                  idx === currentStep - 1 ? STEP_COLORS[idx] : "#e2e8f0",
                  }}
                />
              ))}
            </div>
          </div>

          <div className="overflow-x-auto -mx-1 px-1">
            <div className="flex items-center justify-between text-xs text-slate-500 min-w-[420px]">
            {STEPS.map((step, idx) => (
              <div
                key={step.id}
                className={cn(
                  "flex flex-col items-center gap-1 relative",
                  idx < STEPS.length - 1 && "flex-1"
                )}
              >
                <div
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center transition-all mx-auto",
                    idx < currentStep - 1
                      ? "bg-navy text-white"
                      : idx === currentStep - 1
                      ? "bg-navy text-white ring-4 ring-navy/20"
                      : "bg-slate-200 text-slate-400"
                  )}
                >
                  {idx < currentStep - 1 ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <step.icon className="w-4 h-4" />
                  )}
                </div>
                <span className={cn(
                  "mt-1 text-center font-medium hidden sm:block",
                  idx === currentStep - 1 ? "text-navy" : "text-slate-500"
                )}>
                  {step.title}
                </span>
              </div>
            ))}
            </div>
          </div>
        </div>
      </div>

      {/* Wizard Content */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-6">
      {generationError && renderGenerationError()}
      {renderStepContent()}
        </div>
      </div>

      {/* Equipment Info Bar */}
      {inspection && (
        <div className="rounded-lg bg-slate-50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-medium text-slate-700">
              <strong>{inspection.equipment.tag}</strong> — {inspection.equipment.type.replace("_", " ")}
            </span>
            <span className="text-slate-600">{inspection.equipment.client.companyName}</span>
            <Badge variant="outline" className="text-xs">
              {inspection.status.replace("_", " ")}
            </Badge>
          </div>
        </div>
      )}

      {/* Sticky bottom action bar (RC3 — alvo de toque no celular) */}
      <div className="sticky bottom-0 z-20 mt-4 space-y-3 rounded-t-2xl border-t border-slate-200 bg-white/95 px-2 pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur sm:px-4">
        <div className="flex items-center justify-between gap-3">
          <Button variant="secondary" onClick={prevStep} disabled={currentStep === 1} className="flex-1 min-h-12">
            <ChevronLeft className="w-4 h-4 mr-1" />
            Voltar
          </Button>
          <Button variant="outline" onClick={saveDraftNow} className="flex-1 min-h-12">
            {draftSaved ? <Check className="w-4 h-4 mr-1" /> : <Save className="w-4 h-4 mr-1" />}
            {draftSaved ? "Salvo!" : "Salvar"}
          </Button>
          {currentStep < STEPS.length ? (
            <Button onClick={goNext} className="flex-1 min-h-12" disabled={saving}>
              Próximo
              <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          ) : (
            <Button onClick={submitForReview} className="flex-1 min-h-12" disabled={saving || generatingReport}>
              {saving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Send className="w-4 h-4 mr-1" />}
              Enviar
            </Button>
          )}
        </div>
        {draftSaved && (
          <p className="text-center text-xs font-medium text-emerald-600">Rascunho salvo localmente ✓</p>
        )}
        {!online && (
          <p className="text-center text-xs font-medium text-amber-600">
            Offline — autosave local ativo…
          </p>
        )}
      </div>
    </div>
  );
}

// ================================================================
// STEP 2: Fotografias
// ================================================================
function StepPhotos({ inspectionId, photos, setPhotos, offlinePhotos, onEnqueuePhoto, onDeletePhoto }: {
  inspectionId: string;
  photos: any[];
  setPhotos: (p: any[]) => void;
  offlinePhotos?: any[];
  onEnqueuePhoto?: (blob: Blob, category: string) => Promise<void>;
  onDeletePhoto: (photoId: string) => Promise<void>;
}) {
  const [uploading, setUploading] = useState(false);
  const online = useOnline();

  const [showExtras, setShowExtras] = useState(() => EXTRA_PHOTOS.some((e) => photos.some((p) => p.category === e.category)));
  const done = REQUIRED_PHOTOS.filter((slot) =>
    photos.some((p) => p.category === slot.category) || (offlinePhotos || []).some((p) => p.category === slot.category)
  ).length;

  async function handleUpload(files: File[], category: string) {
    setUploading(true);
    try {
      if (!online) {
        // Offline: queue each file blob locally
        if (onEnqueuePhoto) {
          for (const f of files) {
            const blob = await compressImage(f, 0.72, 1600);
            await onEnqueuePhoto(blob, category);
          }
          alert("Você está offline. As fotos foram salvas localmente e serão enviadas quando a conexão voltar.");
        }
        return;
      }

      const formData = new FormData();
      files.forEach(f => formData.append("files", f));
      formData.append("category", category);

      const res = await fetch(`/api/inspections/${inspectionId}/photos`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setPhotos([...photos, ...data.photos]);
    } catch (e: any) {
      alert(e.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleCameraUpload(blob: Blob, category: string) {
    setUploading(true);
    try {
      if (!online) {
        if (onEnqueuePhoto) {
          await onEnqueuePhoto(blob, category);
          alert("Você está offline. A foto foi salva localmente e será enviada quando a conexão voltar.");
        }
        return;
      }

      const file = new File([blob], `camera-${category}-${Date.now()}.jpg`, { type: "image/jpeg" });
      const formData = new FormData();
      formData.append("files", file);
      formData.append("category", category);

      const res = await fetch(`/api/inspections/${inspectionId}/photos`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setPhotos([...photos, ...data.photos]);
    } catch (e: any) {
      alert(e.message);
    } finally {
      setUploading(false);
    }
  }

  const zone = (slot: { category: string; label: string; hint?: string }, required: boolean) => (
    <PhotoCategoryDropZone
      key={slot.category}
      category={slot.category}
      label={slot.label}
      hint={slot.hint}
      required={required}
      photos={photos.filter((p) => p.category === slot.category)}
      pendingOffline={(offlinePhotos || []).filter((p) => p.category === slot.category).length}
      onUpload={(files) => handleUpload(files, slot.category)}
      uploading={uploading}
      inspectionId={inspectionId}
      onCameraUpload={(blob) => handleCameraUpload(blob, slot.category)}
      onDelete={onDeletePhoto}
    />
  );

  return (
    <div className="space-y-6">
      <RestorePhotosButton
        inspectionId={inspectionId}
        onDone={async () => {
          const res = await fetch(`/api/inspections/${inspectionId}`);
          const data = await res.json().catch(() => ({}));
          if (data?.inspection?.photos) setPhotos(data.inspection.photos);
        }}
      />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">Fotos do laudo</h3>
          <p className="text-sm text-slate-500">
            Tire na hora ou envie da galeria. Cada foto vai para o lugar certo do laudo.
          </p>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold",
            done === REQUIRED_PHOTOS.length ? "bg-emerald-100 text-emerald-700" : "bg-navy/10 text-navy"
          )}
        >
          <Camera className="w-4 h-4" />
          {done}/{REQUIRED_PHOTOS.length} obrigatórias
        </span>
      </div>

      {!online && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <Clock className="w-4 h-4 flex-shrink-0" />
          Você está offline. As fotos ficam salvas no aparelho e são enviadas sozinhas quando a conexão voltar.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {REQUIRED_PHOTOS.map((slot) => zone(slot, true))}
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowExtras((v) => !v)}
          aria-expanded={showExtras}
          className="flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Outras fotos (corrosão, solda, trinca, reparo) — só se houver
          <ChevronRight className={cn("w-4 h-4 transition-transform", showExtras && "rotate-90")} />
        </button>
        {showExtras && (
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {EXTRA_PHOTOS.map((slot) => zone(slot, false))}
          </div>
        )}
      </div>
    </div>
  );
}

function PhotoCategoryDropZone({
  category, label, hint, required, photos, pendingOffline = 0, onUpload, uploading, inspectionId, onCameraUpload, onDelete
}: {
  category: string; label: string; hint?: string; required?: boolean; photos: any[]; pendingOffline?: number;
  onUpload: (files: File[]) => void; uploading: boolean;
  inspectionId: string; onCameraUpload: (blob: Blob) => void; onDelete: (photoId: string) => Promise<void>;
}) {
  const hasPhoto = photos.length > 0 || pendingOffline > 0;
  const [dragActive, setDragActive] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) onUpload(files);
  };

  if (showCamera) {
    return (
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
        <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-b border-slate-200">
          <span className="text-sm font-medium text-slate-700">{label}</span>
          <button
            onClick={() => setShowCamera(false)}
            className="text-xs text-slate-500 hover:text-slate-700"
          >
            Fechar
          </button>
        </div>
        <CameraCapture
          onCapture={(blob) => {
            onCameraUpload(blob);
            setShowCamera(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className={cn(
      "relative rounded-xl border-2 p-4 transition-colors",
      dragActive ? "border-dashed border-navy bg-navy/5"
        : hasPhoto ? "border-solid border-emerald-300 bg-emerald-50/40"
        : required ? "border-dashed border-slate-300 hover:border-navy" : "border-dashed border-slate-200 hover:border-navy"
    )}
      onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      {/* Galeria / arquivo do computador (sem "capture": o celular oferece
          galeria, arquivos e câmera). A câmera direta fica no botão Câmera. */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) onUpload(files);
          e.target.value = "";
        }}
        className="hidden"
        aria-label={`Enviar fotos: ${label}`}
      />

      <div className="flex flex-col items-center text-center">
        {hasPhoto
          ? <CheckCircle className="w-8 h-8 text-emerald-600 mx-auto mb-1" />
          : <Camera className="w-8 h-8 text-slate-400 mx-auto mb-1" />}
        <p className="text-sm font-semibold text-slate-800">{label}</p>
        <p className="text-xs text-slate-500 min-h-4">{hint || " "}</p>
        {pendingOffline > 0 && <p className="mt-1 text-xs font-medium text-amber-700">{pendingOffline} aguardando envio</p>}

        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => setShowCamera(true)}
            className="inline-flex min-h-11 items-center gap-1 rounded-full bg-navy/10 px-4 py-2 text-sm font-medium text-navy transition-colors hover:bg-navy/20 active:scale-95"
            title="Abrir câmera"
          >
            <Camera className="w-4 h-4" />
            Câmera
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex min-h-11 items-center gap-1 rounded-full border border-navy/30 bg-white px-4 py-2 text-sm font-medium text-navy transition-colors hover:bg-navy/5 active:scale-95 disabled:opacity-50"
            title="Enviar fotos da galeria ou do computador"
          >
            <Upload className="w-4 h-4" />
            Enviar arquivo
          </button>
        </div>

        {photos.length > 0 && (
          <div className="mt-3 w-full">
            <div className="flex flex-wrap justify-center gap-1.5">
              {photos.slice(0, 4).map((p) => (
                <div key={p.id} className="relative">
                  {LOST_PHOTO.test(p.url) ? (
                    <span
                      className="flex h-14 w-14 items-center justify-center rounded-lg border-2 border-dashed border-rose-300 bg-rose-50 px-1 text-center text-[10px] font-semibold leading-tight text-rose-700"
                      title="Esta foto ficou no armazenamento antigo e não abre mais. Apague e envie de novo."
                    >
                      Foto perdida
                    </span>
                  ) : (
                    <img
                      src={p.url}
                      alt={`${label} ${p.caption ?? ""}`}
                      loading="lazy"
                      className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(p.id)}
                    className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white text-rose-600 shadow ring-1 ring-slate-200 hover:bg-rose-50"
                    aria-label={`Remover foto de ${label}`}
                    title="Remover foto"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {photos.length > 4 && (
                <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-xs font-medium text-slate-600">
                  +{photos.length - 4}
                </span>
              )}
            </div>
            <p className="mt-2 text-xs font-medium text-slate-600">{photos.length} foto(s)</p>
            {photos.some((p) => LOST_PHOTO.test(p.url)) && (
              <p className="mt-1 text-xs font-medium text-rose-700">
                {photos.filter((p) => LOST_PHOTO.test(p.url)).length} foto(s) ficaram no armazenamento antigo e não abrem mais: apague e envie de novo.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ================================================================
// STEP 5: Condições e recomendações
// ================================================================
function StepObservations({ notes, setNotes, recommendations, setRecommendations, fieldChecklist, setFieldChecklist }: {
  notes: string;
  setNotes: (n: string) => void;
  recommendations: string[];
  setRecommendations: (r: string[]) => void;
  fieldChecklist: Record<string, boolean>;
  setFieldChecklist: (value: Record<string, boolean>) => void;
}) {
  const recommendationList = normalizeRecommendations(recommendations);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-800">Checklist de campo NR-13</h3>
        <div className="grid gap-3 md:grid-cols-2">
          {FIELD_CHECKLIST.map((item) => (
            <label key={item.key} className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={Boolean(fieldChecklist[item.key])} onChange={(event) => setFieldChecklist({ ...fieldChecklist, [item.key]: event.target.checked })} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-navy" />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-800">Observações e Recomendações</h3>

        <div className="mb-4">
          <label className="mb-1 block text-sm font-medium text-slate-700">Observações Gerais</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
            placeholder="Observações gerais sobre o estado do equipamento..."
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Recomendações (uma por linha)
          </label>
          <textarea
            value={recommendationList.join("\n")}
            onChange={(e) => setRecommendations(e.target.value.split("\n").filter(Boolean))}
            rows={6}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand font-mono"
            placeholder="1. Inspeção visual anual conforme NR-13&#10;2. Teste hidrostático a cada 5 anos"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h4 className="mb-3 text-sm font-medium text-slate-800">Modelos de Recomendação (clique para adicionar)</h4>
        <div className="flex flex-wrap gap-2">
          {RECOMMENDATION_TEMPLATES.map((t, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                if (!recommendationList.includes(t)) {
                  setRecommendations([...recommendationList, t]);
                }
              }}
              disabled={recommendationList.includes(t)}
              className={cn(
                "inline-flex min-h-11 items-center px-4 py-2 text-sm rounded-full border transition-colors active:scale-95",
                recommendationList.includes(t)
                  ? "bg-navy text-white border-navy"
                  : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

    </div>
  );
}

// ================================================================
// STEP 6: Documentos, pendências e envio
// ================================================================
function StepReview({
  inspection, selectedType, photos, measurements, notes, recommendations,
  pendencies, onGoToStep, onSubmitReview, onGenerateReport, saving, generatingReport,
}: any) {
  const blocking = (pendencies || []).filter((p: any) => p.level === "erro");
  const warnings = (pendencies || []).filter((p: any) => p.level === "aviso");
  const fieldPhotos = photos.filter((p: any) => p.category !== "DOCUMENTO");
  const minThickness = measurements.length > 0
    ? Math.min(...measurements.map((m: any) => m.thicknessMm || Infinity))
    : null;
  const avgThickness = measurements.length > 0
    ? measurements.reduce((a: number, m: any) => a + (m.thicknessMm || 0), 0) / measurements.length
    : null;

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-semibold text-slate-800">Revisão final</h3>

      {(pendencies || []).length === 0 ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle className="h-5 w-5 flex-shrink-0" />
          Tudo pronto para enviar.
        </div>
      ) : (
        <div className="space-y-2">
          {[...blocking, ...warnings].map((p: any, i: number) => (
            <button
              key={i}
              type="button"
              onClick={() => onGoToStep(p.step)}
              className={cn(
                "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm",
                p.level === "erro" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-amber-200 bg-amber-50 text-amber-800"
              )}
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                {p.text}
              </span>
              <span className="whitespace-nowrap text-xs font-medium underline">Ir para etapa {p.step}</span>
            </button>
          ))}
          {blocking.length > 0 && (
            <p className="text-xs text-rose-700">Os itens em vermelho impedem o envio. Os amarelos podem ser completados depois, mas aparecem como “-” no laudo.</p>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h5 className="mb-2 text-sm font-medium text-slate-700">Informações Básicas</h5>
          <div className="space-y-1 text-sm text-slate-600">
            <p><strong>Tipo:</strong> {({ PERIODICA: "Periódica", EXTRAORDINARIA: "Extraordinária", INICIAL: "Inicial" } as Record<string, string>)[selectedType] || selectedType}</p>
            <p><strong>Equipamento:</strong> {inspection?.equipment?.tag}</p>
            <p><strong>Cliente:</strong> {inspection?.equipment?.client?.companyName}</p>
            <p><strong>Inspetor:</strong> {inspection?.inspector?.name}</p>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h5 className="mb-2 text-sm font-medium text-slate-700">Fotografias</h5>
          <div className="space-y-1 text-sm text-slate-600">
            <p><strong>Fotos:</strong> {fieldPhotos.length}</p>
            <p><strong>Documentos:</strong> {photos.length - fieldPhotos.length}</p>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h5 className="mb-2 text-sm font-medium text-slate-700">Medições</h5>
          <div className="space-y-1 text-sm text-slate-600">
            <p><strong>Pontos:</strong> {measurements.length}</p>
            <p><strong>Mínima:</strong> {minThickness !== null ? `${minThickness.toFixed(2)} mm` : "—"}</p>
            <p><strong>Média:</strong> {avgThickness !== null ? `${avgThickness.toFixed(2)} mm` : "—"}</p>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h5 className="mb-2 text-sm font-medium text-slate-700">Observações</h5>
          <div className="space-y-1 text-sm text-slate-600">
            <p><strong>Geral:</strong> {notes || "—"}</p>
            <p><strong>Recomendações:</strong> {recommendations.length} itens</p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row gap-3 justify-end">
          <Button onClick={onSubmitReview} disabled={saving || generatingReport || blocking.length > 0} className="flex-1 sm:flex-none">
            {saving ? (
              <><Loader2 className="w-4 h-4 animate-spin mr-2" />Enviando...</>
            ) : (
              <><Send className="w-4 h-4 mr-2" />{inspection?.status === "APROVADA" || inspection?.status === "AGUARDANDO_APROVACAO" ? "Salvar correções" : "Enviar para Aprovação"}</>
            )}
          </Button>
          <Button
            onClick={onGenerateReport}
            disabled={generatingReport || saving}
            className="flex-1 sm:flex-none"
          >
            {generatingReport ? (
              <><Loader2 className="w-4 h-4 animate-spin mr-2" />Gerando Laudo...</>
            ) : (
              <><FileOutput className="w-4 h-4 mr-2" />Gerar Laudo Técnico</>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
