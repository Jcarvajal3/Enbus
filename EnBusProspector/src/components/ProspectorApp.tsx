"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Loader2,
  MapPin,
  MessageCircle,
  Moon,
  Phone,
  Plus,
  Search,
  Settings,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Upload,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  suggestTemplateKey,
  type MeetingType,
  type PhoneType,
} from "@/lib/phone";

type LeadStatus =
  | "Nuevo"
  | "Contactado"
  | "Interesado"
  | "Reunión Agendada"
  | "Piloto Activo"
  | "Descartado";

interface Lead {
  id: number;
  company: string;
  category: string;
  phone_raw: string;
  phone_clean: string;
  phone_type: PhoneType;
  address: string;
  city: string;
  website: string;
  rating: string;
  meeting_type: MeetingType;
  status: LeadStatus;
  notes: string;
  next_follow_up: string | null;
  contacted_at: string | null;
  source: string;
  created_at: string;
}

interface Template {
  id: number;
  key: string;
  name: string;
  target_type: string;
  body: string;
}

interface SettingsData {
  mi_nombre: string;
  link_agenda_presencial: string;
  link_agenda_videollamada: string;
}

interface Stats {
  total: number;
  whatsapp: number;
  presencial: number;
  videollamada: number;
  contactados: number;
  vencidos: number;
}

const STATUS_OPTIONS: LeadStatus[] = [
  "Nuevo",
  "Contactado",
  "Interesado",
  "Reunión Agendada",
  "Piloto Activo",
  "Descartado",
];

const QUICK_SEARCHES = [
  "agencia de viajes Mérida",
  "línea de autobuses Barinas",
  "transporte ejecutivo Caracas",
  "cooperativa de transporte Valencia",
];

const STATUS_BADGE: Record<LeadStatus, string> = {
  Nuevo: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  Contactado: "bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300",
  Interesado: "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300",
  "Reunión Agendada": "bg-purple-100 text-purple-700 dark:bg-purple-950/70 dark:text-purple-300",
  "Piloto Activo": "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
  Descartado: "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300",
};

export default function ProspectorApp() {
  const [dark, setDark] = useState(false);
  const [activeTab, setActiveTab] = useState<"crm" | "templates" | "settings">("crm");

  // Data
  const [leads, setLeads] = useState<Lead[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [stats, setStats] = useState<Stats>({
    total: 0,
    whatsapp: 0,
    presencial: 0,
    videollamada: 0,
    contactados: 0,
    vencidos: 0,
  });
  const [templates, setTemplates] = useState<Template[]>([]);
  const [settings, setSettings] = useState<SettingsData>({
    mi_nombre: "Adrian",
    link_agenda_presencial: "https://cal.com/adrian-enbus/reunion-presencial",
    link_agenda_videollamada: "https://cal.com/adrian-enbus/videollamada-15min",
  });

  // Filters
  const [filterStatus, setFilterStatus] = useState<string>("Todos");
  const [filterMeeting, setFilterMeeting] = useState<string>("Todos");
  const [filterCity, setFilterCity] = useState<string>("Todas");
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Scraper state
  const [scrapeQuery, setScrapeQuery] = useState("agencia de viajes Mérida");
  const [scrapeLimit, setScrapeLimit] = useState(20);
  const [isScraping, setIsScraping] = useState(false);

  // Per-row selected template key overrides
  const [rowTemplateKey, setRowTemplateKey] = useState<Record<number, string>>({});

  // Manual lead modal
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualForm, setManualForm] = useState({
    company: "",
    category: "Cooperativa de transporte",
    phone_raw: "",
    address: "",
    city: "Mérida",
    website: "",
    rating: "4.5",
  });

  // Toast feedback
  const [toast, setToast] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [loadingLeads, setLoadingLeads] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingTplId, setSavingTplId] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((type: "ok" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  // Theme sync
  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("enbus_prospector_theme") : null;
    if (saved === "dark") {
      setDark(true);
      document.documentElement.classList.add("dark");
    }
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("enbus_prospector_theme", next ? "dark" : "light");
  };

  const fetchLeads = useCallback(async () => {
    setLoadingLeads(true);
    try {
      const qs = new URLSearchParams();
      if (filterStatus !== "Todos") qs.set("status", filterStatus);
      if (filterMeeting !== "Todos") qs.set("meeting_type", filterMeeting);
      if (filterCity !== "Todas") qs.set("city", filterCity);
      if (searchTerm.trim()) qs.set("q", searchTerm.trim());

      const res = await fetch(`/api/leads?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error cargando prospectos");
      setLeads(data.leads || []);
      setCities(data.cities || []);
      if (data.stats) setStats(data.stats);
    } catch (e) {
      showToast("error", e instanceof Error ? e.message : "Error cargando prospectos");
    } finally {
      setLoadingLeads(false);
    }
  }, [filterStatus, filterMeeting, filterCity, searchTerm, showToast]);

  const fetchTemplatesAndSettings = useCallback(async () => {
    try {
      const [tplRes, setRes] = await Promise.all([
        fetch("/api/templates"),
        fetch("/api/settings"),
      ]);
      const tplData = await tplRes.json();
      const setData = await setRes.json();
      if (tplData.templates) setTemplates(tplData.templates);
      if (setData.settings) setSettings(setData.settings);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    fetchTemplatesAndSettings();
  }, [fetchTemplatesAndSettings]);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const updateLeadField = async (
    id: number,
    payload: Partial<Pick<Lead, "status" | "meeting_type" | "notes" | "next_follow_up" | "contacted_at">>
  ) => {
    try {
      const res = await fetch(`/api/leads/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error actualizando");
      setLeads((prev) => prev.map((l) => (l.id === id ? data.lead : l)));
      // Refrescar KPIs si cambió estado, tipo o seguimiento
      if ("status" in payload || "meeting_type" in payload || "next_follow_up" in payload) {
        fetchLeads();
      }
    } catch (e) {
      showToast("error", e instanceof Error ? e.message : "No se pudo actualizar");
    }
  };

  const deleteLead = async (id: number) => {
    try {
      const res = await fetch(`/api/leads/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error eliminando");
      setLeads((prev) => prev.filter((l) => l.id !== id));
      showToast("ok", "Prospecto eliminado.");
      fetchLeads();
    } catch {
      showToast("error", "No se pudo eliminar el prospecto.");
    }
  };

  const handleScrape = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scrapeQuery.trim()) return;
    setIsScraping(true);
    try {
      const res = await fetch("/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: scrapeQuery.trim(), limit: scrapeLimit }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error en scraping");
      showToast(
        "ok",
        `Google Maps: ${data.scraped} encontrados · ${data.inserted} nuevos guardados (${data.duplicates} duplicados omitidos).`
      );
      await fetchLeads();
    } catch (err) {
      showToast(
        "error",
        err instanceof Error
          ? err.message
          : "Google Maps no respondió. Puedes usar el botón Importar CSV como respaldo."
      );
    } finally {
      setIsScraping(false);
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const csvText = await file.text();
      const res = await fetch("/api/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error importando CSV");
      showToast(
        "ok",
        `CSV importado: ${data.inserted} nuevos prospectos (${data.duplicates} duplicados omitidos).`
      );
      await fetchLeads();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error importando CSV");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(manualForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error creando prospecto");
      showToast("ok", "Prospecto agregado correctamente.");
      setShowManualModal(false);
      setManualForm({
        company: "",
        category: "Cooperativa de transporte",
        phone_raw: "",
        address: "",
        city: "Mérida",
        website: "",
        rating: "4.5",
      });
      await fetchLeads();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error creando prospecto");
    }
  };

  const getWhatsAppUrlForLead = (lead: Lead): string => {
    const chosenKey =
      rowTemplateKey[lead.id] ||
      suggestTemplateKey(lead.category, lead.company, lead.meeting_type);
    const tpl =
      templates.find((t) => t.key === chosenKey) || templates[0];
    const body = tpl?.body || "Hola {{empresa}}, soy {{mi_nombre}} de EnBus (enbusve.com).";
    const message = buildWhatsAppMessage(body, {
      empresa: lead.company,
      ciudad: lead.city,
      meetingType: lead.meeting_type,
      miNombre: settings.mi_nombre,
      linkPresencial: settings.link_agenda_presencial,
      linkVideollamada: settings.link_agenda_videollamada,
    });
    return buildWhatsAppUrl(lead.phone_clean, message);
  };

  const handleWhatsAppClick = async (lead: Lead) => {
    const nowIso = new Date().toISOString();
    await updateLeadField(lead.id, {
      status: "Contactado",
      contacted_at: nowIso,
    });
    showToast("ok", `${lead.company} marcado como Contactado.`);
  };

  const saveTemplate = async (tpl: Template) => {
    setSavingTplId(tpl.id);
    try {
      const res = await fetch(`/api/templates/${tpl.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: tpl.name, body: tpl.body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error guardando plantilla");
      showToast("ok", `Plantilla "${tpl.name}" guardada.`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error guardando plantilla");
    } finally {
      setSavingTplId(null);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error guardando configuración");
      setSettings(data.settings);
      showToast("ok", "Configuración guardada correctamente.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error guardando configuración");
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="min-h-screen pb-14">
      {/* HEADER */}
      <header className="sticky top-0 z-30 border-b border-[#e8e4da] bg-[#f6f4ef]/90 backdrop-blur-md dark:border-slate-800 dark:bg-[#090f1e]/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0c1730] text-[#ffc757] shadow-sm dark:bg-[#ffc757] dark:text-[#0c1730]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight">
                  EnBus <span className="text-[#ff7648]">Prospector</span>
                </h1>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                  Local · 100% Gratis
                </span>
              </div>
              <p className="text-xs text-[#566278] dark:text-slate-400">
                Captación B2B de cooperativas, agencias y traslados en Venezuela para enbusve.com
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/api/export-csv"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#d6d0c3] bg-white px-3 py-2 text-xs font-bold text-[#0c1730] shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Exportar CSV
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Cambiar modo oscuro/claro"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#d6d0c3] bg-white text-[#0c1730] transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-slate-800"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* TOAST */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 max-w-md">
          <div
            className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-xl ${
              toast.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100"
                : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100"
            }`}
          >
            {toast.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-2 opacity-60 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-6 sm:px-6">
        {/* KPI STRIP */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <KpiCard label="Total Prospectos" value={stats.total} icon={<Users className="h-4 w-4" />} />
          <KpiCard
            label="Listos WhatsApp"
            value={stats.whatsapp}
            accent="text-emerald-600 dark:text-emerald-400"
            icon={<MessageCircle className="h-4 w-4" />}
          />
          <KpiCard
            label="Presencial (MRD/BNS)"
            value={stats.presencial}
            accent="text-amber-600 dark:text-amber-400"
            icon={<MapPin className="h-4 w-4" />}
          />
          <KpiCard
            label="Videollamada"
            value={stats.videollamada}
            accent="text-blue-600 dark:text-blue-400"
            icon={<Video className="h-4 w-4" />}
          />
          <KpiCard
            label="En Seguimiento"
            value={stats.contactados}
            icon={<CheckCircle2 className="h-4 w-4" />}
          />
          <KpiCard
            label="Seguimientos Vencidos"
            value={stats.vencidos}
            accent={stats.vencidos > 0 ? "text-rose-600 dark:text-rose-400" : undefined}
            highlightDanger={stats.vencidos > 0}
            icon={<AlertTriangle className="h-4 w-4" />}
          />
        </section>

        {/* NAV TABS */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#e8e4da] pb-3 dark:border-slate-800">
          <TabButton
            active={activeTab === "crm"}
            onClick={() => setActiveTab("crm")}
            icon={<Building2 className="h-4 w-4" />}
            label="Extractor & Mini-CRM"
          />
          <TabButton
            active={activeTab === "templates"}
            onClick={() => setActiveTab("templates")}
            icon={<MessageCircle className="h-4 w-4" />}
            label="Plantillas de WhatsApp"
          />
          <TabButton
            active={activeTab === "settings"}
            onClick={() => setActiveTab("settings")}
            icon={<Settings className="h-4 w-4" />}
            label="Configuración y Agendas"
          />
        </div>

        {/* ================= TAB 1: EXTRACTOR & MINI-CRM ================= */}
        {activeTab === "crm" && (
          <div className="space-y-6">
            {/* EXTRACTOR CARD */}
            <section className="rounded-2xl border border-[#e8e4da] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">
                    Extractor de Prospectos (Google Maps + Respaldo CSV)
                  </h2>
                  <p className="text-xs text-[#566278] dark:text-slate-400">
                    Limpia teléfonos de Venezuela automáticamente a <code>584XXXXXXXXX</code>, detecta fijos como &quot;Solo llamada&quot; y segmenta Mérida/Barinas como Presencial.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#d6d0c3] bg-[#f6f4ef] px-3 py-2 text-xs font-bold text-[#0c1730] transition hover:bg-[#edeae2] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importar CSV (Instant Data Scraper)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#d6d0c3] bg-white px-3 py-2 text-xs font-bold text-[#0c1730] transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Nuevo Manual
                  </button>
                </div>
              </div>

              <form onSubmit={handleScrape} className="flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={scrapeQuery}
                    onChange={(e) => setScrapeQuery(e.target.value)}
                    placeholder='Ej: "agencia de viajes Mérida", "línea de autobuses Barinas"'
                    className="w-full rounded-xl border border-[#d6d0c3] bg-white py-2.5 pr-3 pl-10 text-sm font-medium outline-none focus:border-[#2a62e0] focus:ring-2 focus:ring-[#2a62e0]/20 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <select
                  value={scrapeLimit}
                  onChange={(e) => setScrapeLimit(Number(e.target.value))}
                  aria-label="Límite de resultados"
                  className="rounded-xl border border-[#d6d0c3] bg-white px-3.5 py-2.5 text-sm font-semibold outline-none dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value={20}>Límite: 20</option>
                  <option value={50}>Límite: 50</option>
                  <option value={100}>Límite: 100</option>
                </select>
                <button
                  type="submit"
                  disabled={isScraping}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#ffc757] px-5 py-2.5 text-sm font-extrabold text-[#0c1730] transition hover:bg-[#ffbd3d] disabled:opacity-60"
                >
                  {isScraping ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Extrayendo de Maps...
                    </>
                  ) : (
                    <>
                      <Search className="h-4 w-4" />
                      Extraer de Google Maps
                    </>
                  )}
                </button>
              </form>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#566278] dark:text-slate-400">
                  Búsquedas sugeridas:
                </span>
                {QUICK_SEARCHES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setScrapeQuery(preset)}
                    className="rounded-full border border-[#e8e4da] bg-[#f6f4ef] px-2.5 py-1 text-[11px] font-semibold text-[#0c1730] transition hover:border-[#ffc757] hover:bg-[#fff4d6] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </section>

            {/* FILTERS BAR */}
            <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#e8e4da] bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
              <div className="relative min-w-[210px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filtrar por empresa, teléfono, nota..."
                  className="w-full rounded-xl border border-[#d6d0c3] bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-[#2a62e0] dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                aria-label="Filtrar por estado"
                className="rounded-xl border border-[#d6d0c3] bg-white px-3 py-2 text-xs font-bold outline-none dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="Todos">Estado: Todos</option>
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <select
                value={filterMeeting}
                onChange={(e) => setFilterMeeting(e.target.value)}
                aria-label="Filtrar por tipo de reunión"
                className="rounded-xl border border-[#d6d0c3] bg-white px-3 py-2 text-xs font-bold outline-none dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="Todos">Reunión: Todas</option>
                <option value="Presencial">Presencial (Mérida/Barinas)</option>
                <option value="Videollamada">Videollamada (Nacional)</option>
              </select>

              <select
                value={filterCity}
                onChange={(e) => setFilterCity(e.target.value)}
                aria-label="Filtrar por ciudad"
                className="rounded-xl border border-[#d6d0c3] bg-white px-3 py-2 text-xs font-bold outline-none dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="Todas">Ciudad: Todas</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <span className="ml-auto text-xs font-semibold text-[#566278] dark:text-slate-400">
                Mostrando {leads.length} prospecto(s)
              </span>
            </section>

            {/* LEADS TABLE */}
            <section className="overflow-hidden rounded-2xl border border-[#e8e4da] bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1080px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#e8e4da] bg-[#f6f4ef]/80 text-[11px] font-extrabold tracking-wider text-[#566278] uppercase dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
                      <th className="px-4 py-3">Empresa &amp; Rubro</th>
                      <th className="px-3 py-3">Teléfono (VE)</th>
                      <th className="px-3 py-3">Ciudad &amp; Reunión</th>
                      <th className="px-3 py-3">Estado</th>
                      <th className="px-3 py-3">Notas Rápidas</th>
                      <th className="px-3 py-3">Seguimiento</th>
                      <th className="px-4 py-3 text-right">WhatsApp 1-Clic</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e8e4da] dark:divide-slate-800">
                    {loadingLeads ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                          <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                          Cargando prospectos desde SQLite...
                        </td>
                      </tr>
                    ) : leads.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                          No hay prospectos con estos filtros. Prueba otra búsqueda o importa un CSV.
                        </td>
                      </tr>
                    ) : (
                      leads.map((lead) => {
                        const isOverdue =
                          Boolean(lead.next_follow_up) &&
                          lead.next_follow_up! < todayStr &&
                          lead.status !== "Descartado" &&
                          lead.status !== "Piloto Activo";

                        const selectedTplKey =
                          rowTemplateKey[lead.id] ||
                          suggestTemplateKey(lead.category, lead.company, lead.meeting_type);

                        const waUrl =
                          lead.phone_type === "whatsapp" && lead.phone_clean
                            ? getWhatsAppUrlForLead(lead)
                            : "";

                        return (
                          <tr
                            key={lead.id}
                            className={`transition hover:bg-[#faf8f4] dark:hover:bg-slate-800/40 ${
                              isOverdue ? "bg-rose-50/70 dark:bg-rose-950/20" : ""
                            }`}
                          >
                            {/* Empresa */}
                            <td className="max-w-[230px] px-4 py-3.5 align-top">
                              <div className="font-bold text-[#0c1730] dark:text-white">
                                {lead.company}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#566278] dark:text-slate-400">
                                <span>{lead.category || "Sin categoría"}</span>
                                {lead.rating && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                    <Star className="h-2.5 w-2.5 fill-current" />
                                    {lead.rating}
                                  </span>
                                )}
                              </div>
                              {lead.website && (
                                <a
                                  href={
                                    lead.website.startsWith("http")
                                      ? lead.website
                                      : `https://${lead.website}`
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2a62e0] hover:underline dark:text-sky-400"
                                >
                                  <Globe className="h-3 w-3" />
                                  Sitio web
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                            </td>

                            {/* Teléfono */}
                            <td className="px-3 py-3.5 align-top">
                              {lead.phone_type === "whatsapp" ? (
                                <div>
                                  <div className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                    {lead.phone_clean}
                                  </div>
                                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                                    WhatsApp OK
                                  </span>
                                </div>
                              ) : lead.phone_type === "solo_llamada" ? (
                                <div>
                                  <div className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                                    {lead.phone_raw || lead.phone_clean}
                                  </div>
                                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                                    <Phone className="h-2.5 w-2.5" />
                                    Solo llamada
                                  </span>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">Sin teléfono</span>
                              )}
                            </td>

                            {/* Ciudad & Reunión */}
                            <td className="max-w-[200px] px-3 py-3.5 align-top">
                              <div className="text-xs font-bold">{lead.city}</div>
                              {lead.address && (
                                <p
                                  className="mt-0.5 line-clamp-2 text-[11px] text-[#566278] dark:text-slate-400"
                                  title={lead.address}
                                >
                                  {lead.address}
                                </p>
                              )}
                              <select
                                value={lead.meeting_type}
                                onChange={(e) =>
                                  updateLeadField(lead.id, {
                                    meeting_type: e.target.value as MeetingType,
                                  })
                                }
                                aria-label={`Tipo de reunión para ${lead.company}`}
                                className={`mt-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold outline-none ${
                                  lead.meeting_type === "Presencial"
                                    ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                                    : "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
                                }`}
                              >
                                <option value="Presencial">Presencial</option>
                                <option value="Videollamada">Videollamada</option>
                              </select>
                            </td>

                            {/* Estado */}
                            <td className="px-3 py-3.5 align-top">
                              <select
                                value={lead.status}
                                onChange={(e) =>
                                  updateLeadField(lead.id, {
                                    status: e.target.value as LeadStatus,
                                  })
                                }
                                aria-label={`Estado de ${lead.company}`}
                                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none ${STATUS_BADGE[lead.status]}`}
                              >
                                {STATUS_OPTIONS.map((st) => (
                                  <option key={st} value={st} className="bg-white text-slate-900">
                                    {st}
                                  </option>
                                ))}
                              </select>
                              {lead.contacted_at && (
                                <div className="mt-1 text-[10px] text-[#566278] dark:text-slate-400">
                                  Contactado:{" "}
                                  {new Date(lead.contacted_at).toLocaleString("es-VE", {
                                    day: "2-digit",
                                    month: "short",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </div>
                              )}
                            </td>

                            {/* Notas rápidas */}
                            <td className="min-w-[190px] px-3 py-3.5 align-top">
                              <textarea
                                defaultValue={lead.notes}
                                rows={2}
                                placeholder="Nota rápida..."
                                onBlur={(e) => {
                                  if (e.target.value !== lead.notes) {
                                    updateLeadField(lead.id, { notes: e.target.value });
                                  }
                                }}
                                className="w-full resize-none rounded-lg border border-[#e8e4da] bg-[#faf8f4] p-2 text-xs outline-none focus:border-[#2a62e0] focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-900"
                              />
                            </td>

                            {/* Seguimiento */}
                            <td className="px-3 py-3.5 align-top">
                              <div className="flex flex-col gap-1">
                                <input
                                  type="date"
                                  value={lead.next_follow_up || ""}
                                  onChange={(e) =>
                                    updateLeadField(lead.id, {
                                      next_follow_up: e.target.value || null,
                                    })
                                  }
                                  aria-label={`Próximo seguimiento para ${lead.company}`}
                                  className={`rounded-lg border px-2 py-1 text-xs font-semibold outline-none ${
                                    isOverdue
                                      ? "border-rose-400 bg-rose-100 text-rose-800 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-200"
                                      : "border-[#d6d0c3] bg-white dark:border-slate-700 dark:bg-slate-950"
                                  }`}
                                />
                                {isOverdue && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-rose-600 dark:text-rose-400">
                                    <AlertTriangle className="h-3 w-3" />
                                    SEGUIMIENTO VENCIDO
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* WhatsApp 1-Clic */}
                            <td className="px-4 py-3.5 text-right align-top">
                              <div className="flex flex-col items-end gap-1.5">
                                {lead.phone_type === "whatsapp" && waUrl ? (
                                  <>
                                    <select
                                      value={selectedTplKey}
                                      onChange={(e) =>
                                        setRowTemplateKey((prev) => ({
                                          ...prev,
                                          [lead.id]: e.target.value,
                                        }))
                                      }
                                      aria-label={`Plantilla para ${lead.company}`}
                                      className="max-w-[165px] truncate rounded-lg border border-[#e8e4da] bg-[#f6f4ef] px-2 py-1 text-[10px] font-semibold dark:border-slate-700 dark:bg-slate-800"
                                    >
                                      {templates.map((t) => (
                                        <option key={t.key} value={t.key}>
                                          {t.target_type}
                                        </option>
                                      ))}
                                    </select>
                                    <div className="flex items-center gap-1.5">
                                      <a
                                        href={waUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={() => handleWhatsAppClick(lead)}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803d] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#166534]"
                                      >
                                        <MessageCircle className="h-3.5 w-3.5" />
                                        Enviar WhatsApp
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() => deleteLead(lead.id)}
                                        title="Eliminar prospecto"
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:hover:border-rose-900 dark:hover:bg-rose-950/50"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                      No WhatsApp
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => deleteLead(lead.id)}
                                      title="Eliminar prospecto"
                                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ================= TAB 2: PLANTILLAS ================= */}
        {activeTab === "templates" && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-[#e8e4da] bg-white p-4 text-xs text-[#566278] dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300">
              Variables disponibles:{" "}
              <code className="rounded bg-[#f6f4ef] px-1.5 py-0.5 font-bold text-[#0c1730] dark:bg-slate-800 dark:text-amber-300">
                {"{{empresa}}"}
              </code>{" "}
              <code className="rounded bg-[#f6f4ef] px-1.5 py-0.5 font-bold text-[#0c1730] dark:bg-slate-800 dark:text-amber-300">
                {"{{ciudad}}"}
              </code>{" "}
              <code className="rounded bg-[#f6f4ef] px-1.5 py-0.5 font-bold text-[#0c1730] dark:bg-slate-800 dark:text-amber-300">
                {"{{link_agenda}}"}
              </code>{" "}
              <code className="rounded bg-[#f6f4ef] px-1.5 py-0.5 font-bold text-[#0c1730] dark:bg-slate-800 dark:text-amber-300">
                {"{{mi_nombre}}"}
              </code>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {templates.map((tpl) => {
                const sampleMsg = buildWhatsAppMessage(tpl.body, {
                  empresa: "Expresos Los Andes C.A.",
                  ciudad: tpl.key === "nacional_videollamada" ? "Caracas" : "Mérida",
                  meetingType:
                    tpl.key === "nacional_videollamada" ? "Videollamada" : "Presencial",
                  miNombre: settings.mi_nombre,
                  linkPresencial: settings.link_agenda_presencial,
                  linkVideollamada: settings.link_agenda_videollamada,
                });

                return (
                  <div
                    key={tpl.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#e8e4da] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/80"
                  >
                    <div className="space-y-3">
                      <span className="inline-block rounded-full bg-[#fff4d6] px-2.5 py-1 text-[11px] font-bold text-[#8a5a00] dark:bg-amber-950/70 dark:text-amber-300">
                        {tpl.target_type}
                      </span>
                      <input
                        type="text"
                        value={tpl.name}
                        onChange={(e) =>
                          setTemplates((prev) =>
                            prev.map((t) =>
                              t.id === tpl.id ? { ...t, name: e.target.value } : t
                            )
                          )
                        }
                        className="w-full rounded-xl border border-[#d6d0c3] bg-white px-3 py-2 text-sm font-bold outline-none focus:border-[#2a62e0] dark:border-slate-700 dark:bg-slate-950"
                      />
                      <textarea
                        rows={7}
                        value={tpl.body}
                        onChange={(e) =>
                          setTemplates((prev) =>
                            prev.map((t) =>
                              t.id === tpl.id ? { ...t, body: e.target.value } : t
                            )
                          )
                        }
                        className="w-full rounded-xl border border-[#d6d0c3] bg-[#faf8f4] p-3 text-xs leading-relaxed outline-none focus:border-[#2a62e0] focus:bg-white dark:border-slate-700 dark:bg-slate-950"
                      />
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] leading-relaxed text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
                        <div className="mb-1 font-bold text-emerald-700 dark:text-emerald-400">
                          Vista previa WhatsApp:
                        </div>
                        {sampleMsg}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingTplId === tpl.id}
                      onClick={() => saveTemplate(tpl)}
                      className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0c1730] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#18264a] disabled:opacity-60 dark:bg-[#ffc757] dark:text-[#0c1730] dark:hover:bg-[#ffbd3d]"
                    >
                      {savingTplId === tpl.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Guardar Plantilla
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ================= TAB 3: CONFIGURACIÓN ================= */}
        {activeTab === "settings" && (
          <section className="mx-auto max-w-2xl rounded-2xl border border-[#e8e4da] bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
            <h2 className="text-lg font-extrabold">Configuración de Agendas y Perfil</h2>
            <p className="mt-1 text-xs text-[#566278] dark:text-slate-400">
              Estos datos se inyectan automáticamente en las plantillas de WhatsApp según si el prospecto es Presencial (Mérida/Barinas) o Videollamada (resto del país).
            </p>

            <form onSubmit={saveSettings} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase text-[#566278] dark:text-slate-400">
                  Tu Nombre ({"{{mi_nombre}}"})
                </label>
                <input
                  type="text"
                  value={settings.mi_nombre}
                  onChange={(e) => setSettings({ ...settings, mi_nombre: e.target.value })}
                  className="w-full rounded-xl border border-[#d6d0c3] bg-white px-3.5 py-2.5 text-sm font-medium outline-none focus:border-[#2a62e0] dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase text-[#566278] dark:text-slate-400">
                  Enlace de Agenda · Reunión Presencial (Mérida / Barinas)
                </label>
                <input
                  type="url"
                  value={settings.link_agenda_presencial}
                  onChange={(e) =>
                    setSettings({ ...settings, link_agenda_presencial: e.target.value })
                  }
                  placeholder="https://cal.com/tu-usuario/presencial"
                  className="w-full rounded-xl border border-[#d6d0c3] bg-white px-3.5 py-2.5 text-sm font-medium outline-none focus:border-[#2a62e0] dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase text-[#566278] dark:text-slate-400">
                  Enlace de Agenda · Videollamada Nacional (15 min)
                </label>
                <input
                  type="url"
                  value={settings.link_agenda_videollamada}
                  onChange={(e) =>
                    setSettings({ ...settings, link_agenda_videollamada: e.target.value })
                  }
                  placeholder="https://cal.com/tu-usuario/videollamada"
                  className="w-full rounded-xl border border-[#d6d0c3] bg-white px-3.5 py-2.5 text-sm font-medium outline-none focus:border-[#2a62e0] dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 rounded-xl bg-[#ffc757] px-5 py-2.5 text-sm font-extrabold text-[#0c1730] transition hover:bg-[#ffbd3d] disabled:opacity-60"
              >
                {savingSettings ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Calendar className="h-4 w-4" />
                )}
                Guardar Configuración
              </button>
            </form>
          </section>
        )}
      </main>

      {/* MANUAL LEAD MODAL */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-[#e8e4da] bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-extrabold">Agregar Prospecto Manual</h3>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold">Empresa *</label>
                <input
                  required
                  type="text"
                  value={manualForm.company}
                  onChange={(e) => setManualForm({ ...manualForm, company: e.target.value })}
                  placeholder="Ej: Expresos Mérida C.A."
                  className="w-full rounded-xl border border-[#d6d0c3] px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold">Categoría</label>
                  <input
                    type="text"
                    value={manualForm.category}
                    onChange={(e) => setManualForm({ ...manualForm, category: e.target.value })}
                    className="w-full rounded-xl border border-[#d6d0c3] px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Teléfono (VE)</label>
                  <input
                    type="text"
                    value={manualForm.phone_raw}
                    onChange={(e) => setManualForm({ ...manualForm, phone_raw: e.target.value })}
                    placeholder="0414-123-4567"
                    className="w-full rounded-xl border border-[#d6d0c3] px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold">Ciudad</label>
                  <input
                    type="text"
                    value={manualForm.city}
                    onChange={(e) => setManualForm({ ...manualForm, city: e.target.value })}
                    placeholder="Mérida, Barinas, Caracas..."
                    className="w-full rounded-xl border border-[#d6d0c3] px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Sitio Web</label>
                  <input
                    type="text"
                    value={manualForm.website}
                    onChange={(e) => setManualForm({ ...manualForm, website: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[#d6d0c3] px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Dirección</label>
                <input
                  type="text"
                  value={manualForm.address}
                  onChange={(e) => setManualForm({ ...manualForm, address: e.target.value })}
                  placeholder="Terminal de Pasajeros..."
                  className="w-full rounded-xl border border-[#d6d0c3] px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className="rounded-xl border border-[#d6d0c3] px-4 py-2 text-xs font-bold dark:border-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#ffc757] px-4 py-2 text-xs font-extrabold text-[#0c1730] hover:bg-[#ffbd3d]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Guardar Prospecto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon,
  accent,
  highlightDanger,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  accent?: string;
  highlightDanger?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border p-3.5 shadow-xs ${
        highlightDanger
          ? "border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40"
          : "border-[#e8e4da] bg-white dark:border-slate-800 dark:bg-slate-900/80"
      }`}
    >
      <div className="flex items-center justify-between text-[#566278] dark:text-slate-400">
        <span className="text-[11px] font-bold">{label}</span>
        {icon}
      </div>
      <div className={`mt-1.5 text-2xl font-extrabold tracking-tight ${accent || ""}`}>
        {value}
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
        active
          ? "bg-[#0c1730] text-white shadow-xs dark:bg-[#ffc757] dark:text-[#0c1730]"
          : "bg-white text-[#566278] hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
