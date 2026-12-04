"use client";
export const dynamic = "force-dynamic";

import { useState, useEffect, useCallback, useMemo } from "react";
import Header from "@/components/Header";
import StatusBadge, { getStatusBorder } from "@/components/StatusBadge";
import type { TravelRequest, ReimbursementRequest, InvoiceUpload } from "@/types";
import { receiptList } from "@/lib/receipts";

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo",
  });
}
function formatDateShort(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}
function formatCurrency(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const REIMB_STATUS: Record<string, { label: string; color: string }> = {
  pending:  { label: "Pendente",    color: "bg-amber-100 text-amber-800" },
  approved: { label: "Aprovado ✓",  color: "bg-blue-100 text-blue-800" },
  rejected: { label: "Recusado",    color: "bg-red-100 text-red-800" },
  paid:     { label: "Pago ✓",      color: "bg-green-100 text-green-800" },
};
const INV_STATUS: Record<string, { label: string; color: string }> = {
  pending:  { label: "Pendente",        color: "bg-amber-100 text-amber-800" },
  received: { label: "Recebido ✓",      color: "bg-blue-100 text-blue-800" },
  rejected: { label: "Recusado",        color: "bg-red-100 text-red-800" },
  paid:     { label: "Pago ✓",          color: "bg-green-100 text-green-800" },
};

type Tab = "travels" | "reimbursements" | "invoices";
type PayFilter = "all" | "pending" | "topay" | "paid";
type SortKey = "date_desc" | "date_asc" | "amount_desc" | "amount_asc" | "person";

const MONTH_NAMES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

function getMonthKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function getMonthLabel(key: string) {
  const [year, month] = key.split("-");
  return `${MONTH_NAMES[parseInt(month) - 1]} ${year}`;
}
function groupByMonth<T extends { createdAt: string }>(items: T[]): { key: string; label: string; items: T[] }[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = getMonthKey(item.createdAt);
    const g = map.get(k) ?? [];
    g.push(item);
    map.set(k, g);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, items]) => ({ key, label: getMonthLabel(key), items }));
}

function MonthSection({ label, count, total, defaultOpen, children }: {
  label: string; count: number; total?: string; defaultOpen: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-sm">
      <button onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-5 py-3 bg-slate-50 hover:bg-slate-100 transition">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-slate-700">📅 {label}</span>
          <span className="text-xs text-slate-400">{count} item{count !== 1 ? "s" : ""}{total ? ` · ${total}` : ""}</span>
        </div>
        <span className="text-slate-400 text-sm">{open ? "▲" : "▼"}</span>
      </button>
      {open && <div className="divide-y divide-slate-100">{children}</div>}
    </div>
  );
}

function exportCSV(rows: string[][], filename: string) {
  const content = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob(["﻿" + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ── Barra de ações em lote ────────────────────────────────────────────────
function BulkActionBar({
  count, total, dueDate, onDueDateChange,
  onAction, onGeneratePdf, saving, onClear,
  hasPending, hasApproved, hasReceived, type,
}: {
  count: number; total: number; dueDate: string;
  onDueDateChange: (v: string) => void;
  onAction: (status: string) => void;
  onGeneratePdf: () => void;
  saving: boolean; onClear: () => void;
  hasPending: boolean; hasApproved: boolean; hasReceived: boolean;
  type: "reimbursements" | "invoices";
}) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 bg-white border-t-2 border-orange-200 shadow-xl px-4 py-3">
      <div className="max-w-5xl mx-auto flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="bg-orange-500 text-white text-xs font-bold px-2.5 py-1 rounded-full">{count}</span>
          <span className="text-sm font-semibold text-slate-700">selecionado{count !== 1 ? "s" : ""}</span>
          <span className="text-sm text-slate-400">·</span>
          <span className="text-sm font-bold text-slate-800">{formatCurrency(total)}</span>
        </div>

        <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
          <span className="text-xs text-slate-500 whitespace-nowrap">📅 Previsão:</span>
          <input
            type="date" value={dueDate}
            onChange={e => onDueDateChange(e.target.value)}
            className="border-0 bg-transparent text-sm focus:outline-none text-slate-700"
          />
        </div>

        <div className="flex gap-2 ml-auto flex-wrap">
          {type === "reimbursements" ? (
            <>
              {hasPending && (
                <button onClick={() => onAction("approved")} disabled={saving}
                  className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl transition flex items-center gap-1.5">
                  {saving ? <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin inline-block" /> : "✓"} Aprovar
                </button>
              )}
              {hasPending && (
                <button onClick={() => onAction("rejected")} disabled={saving}
                  className="bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl transition flex items-center gap-1.5">
                  {saving ? <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin inline-block" /> : "✗"} Recusar
                </button>
              )}
              {(hasPending || hasApproved) && (
                <button onClick={() => onAction("paid")} disabled={saving}
                  title="Marca como pago direto, mesmo sem aprovar antes"
                  className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl transition flex items-center gap-1.5">
                  {saving ? <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin inline-block" /> : "💸"} Marcar pago
                </button>
              )}
            </>
          ) : (
            <>
              {hasPending && (
                <button onClick={() => onAction("received")} disabled={saving}
                  className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl transition flex items-center gap-1.5">
                  {saving ? <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin inline-block" /> : "✓"} Confirmar recebimento
                </button>
              )}
              {hasPending && (
                <button onClick={() => onAction("rejected")} disabled={saving}
                  className="bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl transition flex items-center gap-1.5">
                  {saving ? <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin inline-block" /> : "✗"} Recusar
                </button>
              )}
              {(hasPending || hasReceived) && (
                <button onClick={() => onAction("paid")} disabled={saving}
                  title="Marca como paga direto, mesmo sem confirmar recebimento antes"
                  className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl transition flex items-center gap-1.5">
                  {saving ? <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin inline-block" /> : "💰"} Marcar pago
                </button>
              )}
            </>
          )}
          {type === "reimbursements" && (
            <button onClick={onGeneratePdf} disabled={saving}
              className="bg-slate-700 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl transition flex items-center gap-1.5">
              📄 Gerar PDF
            </button>
          )}
          <button onClick={onClear}
            className="text-sm text-slate-400 hover:text-slate-600 border border-slate-200 rounded-xl px-3 py-2 transition">
            ✕ Limpar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>("travels");
  const [payFilter, setPayFilter] = useState<PayFilter>("all");
  const [travels, setTravels] = useState<TravelRequest[]>([]);
  const [reimbursements, setReimbursements] = useState<ReimbursementRequest[]>([]);
  const [invoices, setInvoices] = useState<InvoiceUpload[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState<SortKey>("date_desc");

  // ── Seleção em lote ──
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDueDate, setBulkDueDate] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);

  const fetchAll = useCallback(async () => {
    const [t, r, i] = await Promise.all([
      fetch("/api/requests").then((res) => res.ok ? res.json() : []),
      fetch("/api/reembolso/all").then((res) => res.ok ? res.json() : []),
      fetch("/api/notas-fiscais/all").then((res) => res.ok ? res.json() : []),
    ]);
    setTravels(Array.isArray(t) ? t : []);
    setReimbursements(Array.isArray(r) ? r : []);
    setInvoices(Array.isArray(i) ? i : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 30000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  // Limpa seleção ao mudar aba
  useEffect(() => { setPayFilter("all"); setSelectedIds(new Set()); }, [tab]);

  function matchesFilter(name: string, email: string, createdAt: string) {
    const q = search.toLowerCase();
    if (q && !name.toLowerCase().includes(q) && !email.toLowerCase().includes(q)) return false;
    if (dateFrom && createdAt < dateFrom) return false;
    if (dateTo && createdAt > dateTo + "T23:59:59") return false;
    return true;
  }

  function applySort<T extends { createdAt: string; requester: { name: string } }>(items: T[], getAmount?: (item: T) => number): T[] {
    return [...items].sort((a, b) => {
      // Agrupa por pessoa (A–Z); dentro da pessoa, mais recentes primeiro
      if (sort === "person") {
        const byName = a.requester.name.localeCompare(b.requester.name, "pt-BR", { sensitivity: "base" });
        if (byName !== 0) return byName;
        return b.createdAt.localeCompare(a.createdAt);
      }
      if (sort === "date_desc") return b.createdAt.localeCompare(a.createdAt);
      if (sort === "date_asc")  return a.createdAt.localeCompare(b.createdAt);
      if (getAmount) {
        if (sort === "amount_desc") return getAmount(b) - getAmount(a);
        if (sort === "amount_asc")  return getAmount(a) - getAmount(b);
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }

  const filteredTravels = useMemo(
    () => applySort(travels.filter((r) => matchesFilter(r.requester.name, r.requester.email, r.createdAt))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [travels, search, dateFrom, dateTo, sort]
  );

  const filteredReimb = useMemo(() => {
    let items = reimbursements.filter((r) => matchesFilter(r.requester.name, r.requester.email, r.createdAt));
    if (payFilter === "pending") items = items.filter((r) => r.status === "pending");
    if (payFilter === "topay") items = items.filter((r) => r.status === "approved");
    if (payFilter === "paid")  items = items.filter((r) => r.status === "paid");
    return applySort(items, (r) => r.expense.amount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reimbursements, search, dateFrom, dateTo, payFilter, sort]);

  const filteredInv = useMemo(() => {
    let items = invoices.filter((i) => matchesFilter(i.requester.name, i.requester.email, i.createdAt));
    if (payFilter === "pending") items = items.filter((i) => i.status === "pending");
    if (payFilter === "topay") items = items.filter((i) => i.status === "received");
    if (payFilter === "paid")  items = items.filter((i) => i.status === "paid");
    return applySort(items, (i) => i.invoice.amount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoices, search, dateFrom, dateTo, payFilter, sort]);

  const reimbTotal = filteredReimb.reduce((s, r) => s + r.expense.amount, 0);
  const invTotal   = filteredInv.reduce((s, i) => s + i.invoice.amount, 0);

  const toPayReimb = reimbursements.filter((r) => r.status === "approved").length;
  const toPayInv   = invoices.filter((i) => i.status === "received").length;

  // ── Helpers de seleção ──
  function toggleSelect(id: string) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function selectAll() {
    if (tab === "reimbursements") {
      // Pagos também são selecionáveis — necessário para gerar PDF de itens já pagos.
      // As ações em lote são seguras: o servidor ignora itens pagos.
      setSelectedIds(new Set(filteredReimb.map(r => r.id)));
    } else if (tab === "invoices") {
      const selectable = filteredInv.filter(i => i.status !== "paid").map(i => i.id);
      setSelectedIds(new Set(selectable));
    }
  }

  function clearSelection() {
    setSelectedIds(new Set());
    setBulkDueDate("");
  }

  async function handleGeneratePdf() {
    const ids = Array.from(selectedIds);
    const res = await fetch("/api/reembolso/pdf/selection", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const match = disposition.match(/filename="(.+)"/);
    const filename = match?.[1] ?? "reembolsos.pdf";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  async function handleBatchPdf(batchId: string) {
    const res = await fetch(`/api/reembolso/pdf/${batchId}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const match = disposition.match(/filename="(.+)"/);
    const filename = match?.[1] ?? "reembolsos.pdf";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  async function handleBulkAction(status: string) {
    setBulkSaving(true);
    const ids = Array.from(selectedIds);
    const url = tab === "reimbursements" ? "/api/reembolso/bulk" : "/api/notas-fiscais/bulk";
    await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, status, ...(bulkDueDate ? { paymentDueDate: bulkDueDate } : {}) }),
    });
    clearSelection();
    setBulkSaving(false);
    fetchAll();
  }

  // Info da seleção para a barra
  const selectedReimb   = filteredReimb.filter(r => selectedIds.has(r.id));
  const selectedInv     = filteredInv.filter(i => selectedIds.has(i.id));
  const selectedTotal   = tab === "reimbursements"
    ? selectedReimb.reduce((s, r) => s + r.expense.amount, 0)
    : selectedInv.reduce((s, i) => s + i.invoice.amount, 0);
  const hasPending      = tab === "reimbursements"
    ? selectedReimb.some(r => r.status === "pending")
    : selectedInv.some(i => i.status === "pending");
  const hasApproved     = selectedReimb.some(r => r.status === "approved");
  const hasReceived     = selectedInv.some(i => i.status === "received");
  const showBulkBar     = selectedIds.size > 0 && (tab === "reimbursements" || tab === "invoices");

  const tabs = [
    { key: "travels"        as Tab, label: "Viagens",      count: travels.length,       pending: travels.filter((r) => r.status === "pending").length },
    { key: "reimbursements" as Tab, label: "Reembolsos",   count: reimbursements.length, pending: reimbursements.filter((r) => r.status === "pending").length },
    { key: "invoices"       as Tab, label: "Notas Fiscais", count: invoices.length,      pending: invoices.filter((i) => i.status === "pending").length },
  ];

  function handleExport() {
    if (tab === "reimbursements") {
      exportCSV(
        [["Nome", "Email", "Descrição", "Categoria", "Data", "Valor", "Status", "Observação", "Enviado em"],
         ...filteredReimb.map((r) => [r.requester.name, r.requester.email, r.expense.description, r.expense.category, r.expense.date, r.expense.amount.toFixed(2), r.status, r.adminNote ?? "", formatDateShort(r.createdAt)])],
        `reembolsos-${new Date().toISOString().slice(0,10)}.csv`
      );
    } else if (tab === "invoices") {
      exportCSV(
        [["Nome", "Email", "Número NF", "Data Emissão", "Valor", "Status", "Enviado em"],
         ...filteredInv.map((i) => [i.requester.name, i.requester.email, i.invoice.invoiceNumber ?? "", i.invoice.invoiceDate ?? "", i.invoice.amount.toFixed(2), i.status, formatDateShort(i.createdAt)])],
        `notas-fiscais-${new Date().toISOString().slice(0,10)}.csv`
      );
    } else {
      exportCSV(
        [["Nome", "Email", "Destino", "Evento", "Tipo", "Data ida", "Status", "Enviado em"],
         ...filteredTravels.map((r) => [r.requester.name, r.requester.email, r.travel.destination, r.travel.eventName ?? "", r.travel.type, r.travel.departureDate ?? "", r.status, formatDateShort(r.createdAt)])],
        `viagens-${new Date().toISOString().slice(0,10)}.csv`
      );
    }
  }

  // Group reimbursements by batchId for PDF button
  const reimbGroups = useMemo(() => {
    const groups: Map<string, ReimbursementRequest[]> = new Map();
    const singles: ReimbursementRequest[] = [];
    for (const r of filteredReimb) {
      if (r.batchId) {
        const g = groups.get(r.batchId) ?? [];
        g.push(r);
        groups.set(r.batchId, g);
      } else {
        singles.push(r);
      }
    }
    return { groups, singles };
  }, [filteredReimb]);

  // Selectables count for UI
  const selectableCount = tab === "reimbursements"
    ? filteredReimb.length
    : filteredInv.filter(i => i.status !== "paid").length;
  const allSelected = selectableCount > 0 && selectedIds.size >= selectableCount;

  return (
    <div className="min-h-screen bg-slate-50">
      <Header isAdmin title="Painel Admin" />
      <main className={`max-w-5xl mx-auto px-4 py-8 ${showBulkBar ? "pb-24" : ""}`}>

        {/* Resumo financeiro global */}
        {!loading && (
          <div className="grid grid-cols-3 gap-3 mb-6">
            <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4">
              <p className="text-xs font-semibold text-amber-600 uppercase tracking-wide mb-1">Pendente de aprovação</p>
              <p className="text-xl font-bold text-amber-700">
                {formatCurrency(
                  reimbursements.filter(r => r.status === "pending").reduce((s, r) => s + r.expense.amount, 0) +
                  invoices.filter(i => i.status === "pending").reduce((s, i) => s + i.invoice.amount, 0)
                )}
              </p>
              <p className="text-xs text-amber-500 mt-0.5">{reimbursements.filter(r => r.status === "pending").length + invoices.filter(i => i.status === "pending").length} item(ns)</p>
            </div>
            <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4">
              <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-1">A pagar</p>
              <p className="text-xl font-bold text-blue-700">
                {formatCurrency(
                  reimbursements.filter(r => r.status === "approved").reduce((s, r) => s + r.expense.amount, 0) +
                  invoices.filter(i => i.status === "received").reduce((s, i) => s + i.invoice.amount, 0)
                )}
              </p>
              <p className="text-xs text-blue-500 mt-0.5">{toPayReimb + toPayInv} item(ns) aprovados</p>
            </div>
            <div className="bg-green-50 border border-green-100 rounded-2xl p-4">
              <p className="text-xs font-semibold text-green-600 uppercase tracking-wide mb-1">Total pago</p>
              <p className="text-xl font-bold text-green-700">
                {formatCurrency(
                  reimbursements.filter(r => r.status === "paid").reduce((s, r) => s + r.expense.amount, 0) +
                  invoices.filter(i => i.status === "paid").reduce((s, i) => s + i.invoice.amount, 0)
                )}
              </p>
              <p className="text-xs text-green-500 mt-0.5">{reimbursements.filter(r => r.status === "paid").length + invoices.filter(i => i.status === "paid").length} pagamento(s) realizados</p>
            </div>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4 mb-8">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`rounded-2xl p-5 text-left transition-all bg-white border-2 ${tab === t.key ? "border-orange-500 shadow-md" : "border-slate-200 hover:border-orange-300"}`}>
              <p className="text-3xl font-bold text-slate-800">{t.count}</p>
              <p className="text-sm font-semibold text-slate-600 mt-1">{t.label}</p>
              {t.pending > 0 && <p className="text-xs text-amber-600 mt-1 font-medium">{t.pending} pendente(s)</p>}
              {t.key === "reimbursements" && toPayReimb > 0 && <p className="text-xs text-blue-600 mt-0.5 font-medium">{toPayReimb} a pagar</p>}
              {t.key === "invoices" && toPayInv > 0 && <p className="text-xs text-blue-600 mt-0.5 font-medium">{toPayInv} a pagar</p>}
            </button>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex bg-slate-100 rounded-xl p-1 mb-5">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all ${tab === t.key ? "bg-white shadow text-slate-800" : "text-slate-500 hover:text-slate-700"}`}>
              {t.label}
              {t.pending > 0 && <span className="ml-1.5 bg-orange-500 text-white text-xs rounded-full px-1.5 py-0.5">{t.pending}</span>}
            </button>
          ))}
        </div>

        {/* Filtro A pagar / Pago */}
        {(tab === "reimbursements" || tab === "invoices") && (
          <div className="flex gap-2 mb-4">
            {(["all", "pending", "topay", "paid"] as PayFilter[]).map((f) => {
              const labels: Record<PayFilter, string> = { all: "Todos", pending: "⏳ Pendentes", topay: "A pagar", paid: "Pagos" };
              const counts: Record<PayFilter, number> = tab === "reimbursements"
                ? { all: reimbursements.length, pending: reimbursements.filter((r) => r.status === "pending").length, topay: toPayReimb, paid: reimbursements.filter((r) => r.status === "paid").length }
                : { all: invoices.length,       pending: invoices.filter((i) => i.status === "pending").length,       topay: toPayInv,   paid: invoices.filter((i) => i.status === "paid").length };
              return (
                <button key={f} onClick={() => setPayFilter(f)}
                  className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all border ${payFilter === f ? "bg-orange-500 text-white border-orange-500" : "bg-white text-slate-600 border-slate-200 hover:border-orange-300"}`}>
                  {labels[f]} {counts[f] > 0 && <span className="opacity-70">({counts[f]})</span>}
                </button>
              );
            })}
          </div>
        )}

        {/* Filtros de data/busca */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4 flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-48">
            <label className="block text-xs font-medium text-slate-500 mb-1">Buscar por nome ou email</label>
            <input value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Ex: João, joao@empresa.com..."
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">De</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Até</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="block text-xs font-medium text-slate-500">Ano</label>
            <div className="flex gap-1">
              {[new Date().getFullYear(), new Date().getFullYear() - 1].map((y) => {
                const isActive = dateFrom === `${y}-01-01` && dateTo === `${y}-12-31`;
                return (
                  <button key={y} type="button"
                    onClick={() => isActive ? (setDateFrom(""), setDateTo("")) : (setDateFrom(`${y}-01-01`), setDateTo(`${y}-12-31`))}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition ${isActive ? "bg-orange-500 text-white border-orange-500" : "bg-white text-slate-600 border-slate-200 hover:border-orange-300"}`}>
                    {y}
                  </button>
                );
              })}
            </div>
          </div>
          {(search || dateFrom || dateTo) && (
            <button onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); }}
              className="text-sm text-slate-400 hover:text-slate-600 transition">✕ Limpar</button>
          )}
        </div>

        {/* Total + ações + seleção em lote */}
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="text-sm text-slate-500">
            {tab === "reimbursements" && filteredReimb.length > 0 && (
              <span>
                {filteredReimb.length} item(ns) · Total: <span className="font-semibold text-slate-800">{formatCurrency(reimbTotal)}</span>
                {payFilter === "all" && (
                  <> · Pendentes: <span className="font-semibold text-amber-700">{formatCurrency(reimbursements.filter(r => r.status === "pending").reduce((s,r) => s + r.expense.amount, 0))}</span>
                   · A pagar: <span className="font-semibold text-blue-700">{formatCurrency(reimbursements.filter(r => r.status === "approved").reduce((s,r) => s + r.expense.amount, 0))}</span>
                   · Pagos: <span className="font-semibold text-green-700">{formatCurrency(reimbursements.filter(r => r.status === "paid").reduce((s,r) => s + r.expense.amount, 0))}</span></>
                )}
              </span>
            )}
            {tab === "invoices" && filteredInv.length > 0 && (
              <span>
                {filteredInv.length} item(ns) · Total: <span className="font-semibold text-slate-800">{formatCurrency(invTotal)}</span>
                {payFilter === "all" && (
                  <> · Pendentes: <span className="font-semibold text-amber-700">{formatCurrency(invoices.filter(i => i.status === "pending").reduce((s, i) => s + i.invoice.amount, 0))}</span>
                   · A pagar: <span className="font-semibold text-blue-700">{formatCurrency(invoices.filter(i => i.status === "received").reduce((s, i) => s + i.invoice.amount, 0))}</span>
                   · Pagas: <span className="font-semibold text-green-700">{formatCurrency(invoices.filter(i => i.status === "paid").reduce((s, i) => s + i.invoice.amount, 0))}</span></>
                )}
              </span>
            )}
            {tab === "travels" && filteredTravels.length > 0 && (
              <span>{filteredTravels.length} solicitação(ões)</span>
            )}
          </div>
          <div className="flex gap-2 items-center flex-wrap">
            {/* Botão selecionar tudo — só em reembolsos e NF */}
            {(tab === "reimbursements" || tab === "invoices") && selectableCount > 0 && (
              <button
                onClick={allSelected ? clearSelection : selectAll}
                className={`text-sm font-medium border rounded-lg px-3 py-1.5 transition ${allSelected ? "bg-orange-50 text-orange-600 border-orange-300" : "bg-white text-slate-600 border-slate-200 hover:border-orange-300"}`}>
                {allSelected ? `✓ ${selectedIds.size} selecionados` : `Selecionar todos (${selectableCount})`}
              </button>
            )}
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}
              className="border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-orange-500 bg-white">
              <option value="date_desc">↓ Mais recentes</option>
              <option value="date_asc">↑ Mais antigos</option>
              <option value="amount_desc">↓ Maior valor</option>
              <option value="amount_asc">↑ Menor valor</option>
              <option value="person">👤 Por pessoa (A–Z)</option>
            </select>
            <button onClick={handleExport} className="text-sm text-green-600 hover:text-green-700 font-medium border border-green-200 rounded-lg px-3 py-1.5 transition">
              ↓ Exportar CSV
            </button>
            <button onClick={fetchAll} className="text-sm text-orange-500 hover:text-orange-600 font-medium">Atualizar</button>
          </div>
        </div>

        {loading && <SkeletonList />}

        {/* Viagens */}
        {tab === "travels" && !loading && (
          <div className="space-y-3">
            {filteredTravels.length === 0 && <Empty />}
            {groupByMonth(filteredTravels).map((group, gi) => (
              <MonthSection key={group.key} label={group.label} count={group.items.length} defaultOpen={gi === 0}>
                {group.items.map((req) => (
                  <div key={req.id} className="relative bg-white hover:bg-slate-50 transition-all group flex overflow-hidden">
                    <div className={`w-1.5 flex-shrink-0 ${getStatusBorder(req.status)}`} />
                    <a href={`/admin/solicitacao/${req.id}`} className="block px-5 py-4 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <StatusBadge status={req.status} />
                            <span className="text-xs text-slate-400">{req.travel.type === "flight" ? "✈ Passagem" : req.travel.type === "event" ? "🎟 Ingresso" : "✈🎟 Ambos"}</span>
                          </div>
                          <p className="font-semibold text-slate-800">{req.requester.name} <span className="font-normal text-slate-400 text-sm">→ {req.travel.destination}{req.travel.eventName ? ` · ${req.travel.eventName}` : ""}</span></p>
                          <p className="text-sm text-slate-400 mt-0.5">{req.requester.email}{req.travel.departureDate ? ` · ${req.travel.departureDate}` : ""} · {formatDate(req.createdAt)}</p>
                        </div>
                        <span className="text-slate-300 group-hover:text-orange-400 transition mt-1 pr-6">→</span>
                      </div>
                    </a>
                    <DeleteButton onDelete={async () => { await fetch(`/api/requests/${req.id}`, { method: "DELETE" }); fetchAll(); }} />
                  </div>
                ))}
              </MonthSection>
            ))}
          </div>
        )}

        {/* Reembolsos */}
        {tab === "reimbursements" && !loading && (
          <div className="space-y-3">
            {filteredReimb.length === 0 && <Empty />}
            {groupByMonth(filteredReimb).map((group, gi) => {
              const monthTotal = formatCurrency(group.items.reduce((s, r) => s + r.expense.amount, 0));
              const batchMap = new Map<string, ReimbursementRequest[]>();
              const singles: ReimbursementRequest[] = [];
              for (const r of group.items) {
                if (r.batchId) { const g = batchMap.get(r.batchId) ?? []; g.push(r); batchMap.set(r.batchId, g); }
                else singles.push(r);
              }
              return (
                <MonthSection key={group.key} label={group.label} count={group.items.length} total={monthTotal} defaultOpen={gi === 0}>
                  {/* Lotes */}
                  {Array.from(batchMap.entries()).map(([batchId, items]) => {
                    const batchSelectable = items; // pagos também — permite gerar PDF de lotes já pagos
                    const batchAllSelected = batchSelectable.length > 0 && batchSelectable.every(r => selectedIds.has(r.id));
                    function toggleBatch() {
                      setSelectedIds(prev => {
                        const next = new Set(prev);
                        if (batchAllSelected) batchSelectable.forEach(r => next.delete(r.id));
                        else batchSelectable.forEach(r => next.add(r.id));
                        return next;
                      });
                    }
                    return (
                    <div key={batchId} className="border-b border-slate-100 last:border-0">
                      <div className="px-5 py-2.5 bg-blue-50 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {batchSelectable.length > 0 && (
                            <input
                              type="checkbox"
                              checked={batchAllSelected}
                              onChange={toggleBatch}
                              title="Selecionar lote"
                              className="w-4 h-4 rounded accent-orange-500 cursor-pointer flex-shrink-0"
                            />
                          )}
                          <div>
                            <span className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Lote · {items.length} despesas</span>
                            <span className="ml-2 text-xs text-slate-500">{items[0].requester.name} · {formatCurrency(items.reduce((s, r) => s + r.expense.amount, 0))}</span>
                          </div>
                        </div>
                        <button type="button" onClick={() => handleBatchPdf(batchId)}
                          className="text-xs font-semibold text-blue-600 hover:text-blue-700 border border-blue-200 bg-white rounded-lg px-3 py-1 transition hover:bg-blue-50">
                          📄 Gerar PDF
                        </button>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {items.map((req) => (
                          <ReimbursementCard key={req.id} req={req} onUpdate={fetchAll} nested
                            selected={selectedIds.has(req.id)} onToggle={toggleSelect} />
                        ))}
                      </div>
                    </div>
                    );
                  })}
                  {/* Individuais */}
                  {singles.map((req) => (
                    <ReimbursementCard key={req.id} req={req} onUpdate={fetchAll} nested
                      selected={selectedIds.has(req.id)} onToggle={toggleSelect} />
                  ))}
                </MonthSection>
              );
            })}
          </div>
        )}

        {/* Notas Fiscais */}
        {tab === "invoices" && !loading && (
          <div className="space-y-3">
            {filteredInv.length === 0 && <Empty />}
            {groupByMonth(filteredInv).map((group, gi) => {
              const monthTotal = formatCurrency(group.items.reduce((s, i) => s + i.invoice.amount, 0));
              return (
                <MonthSection key={group.key} label={group.label} count={group.items.length} total={monthTotal} defaultOpen={gi === 0}>
                  {group.items.map((inv) => (
                    <InvoiceCard key={inv.id} inv={inv} onUpdate={fetchAll} nested
                      selected={selectedIds.has(inv.id)} onToggle={toggleSelect} />
                  ))}
                </MonthSection>
              );
            })}
          </div>
        )}
      </main>

      {/* Barra de ações em lote */}
      {showBulkBar && (
        <BulkActionBar
          count={selectedIds.size}
          total={selectedTotal}
          dueDate={bulkDueDate}
          onDueDateChange={setBulkDueDate}
          onAction={handleBulkAction}
          onGeneratePdf={handleGeneratePdf}
          saving={bulkSaving}
          onClear={clearSelection}
          hasPending={hasPending}
          hasApproved={hasApproved}
          hasReceived={hasReceived}
          type={tab as "reimbursements" | "invoices"}
        />
      )}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex">
      <div className="w-1.5 flex-shrink-0 bg-slate-200 animate-pulse" />
      <div className="p-5 flex-1 space-y-2.5">
        <div className="flex gap-2">
          <div className="h-5 w-20 rounded-full bg-slate-200 animate-pulse" />
          <div className="h-5 w-16 rounded-full bg-slate-200 animate-pulse" />
        </div>
        <div className="h-4 w-3/4 rounded bg-slate-200 animate-pulse" />
        <div className="h-3 w-1/2 rounded bg-slate-200 animate-pulse" />
      </div>
    </div>
  );
}

function SkeletonList() {
  return (
    <div className="space-y-3">
      {[0,1,2,3,4].map((i) => <SkeletonCard key={i} />)}
    </div>
  );
}

function Empty() {
  return (
    <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
      <p className="text-4xl mb-3">📭</p>
      <p className="text-slate-500">Nenhum item aqui.</p>
    </div>
  );
}

function DeleteButton({ onDelete }: { onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  if (confirm) return (
    <div className="absolute top-3 right-3 flex gap-1 z-10">
      <button onClick={onDelete} className="text-xs bg-red-500 text-white px-2 py-1 rounded-lg font-medium">Confirmar</button>
      <button onClick={() => setConfirm(false)} className="text-xs bg-slate-200 text-slate-600 px-2 py-1 rounded-lg font-medium">Cancelar</button>
    </div>
  );
  return (
    <button onClick={() => setConfirm(true)} className="absolute top-3 right-3 text-slate-300 hover:text-red-400 transition text-lg leading-none z-10" title="Excluir">🗑</button>
  );
}

function ReimbursementCard({ req, onUpdate, nested, selected, onToggle }: {
  req: ReimbursementRequest; onUpdate: () => void; nested?: boolean;
  selected?: boolean; onToggle?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(req.adminNote ?? "");
  const [dueDate, setDueDate] = useState(req.paymentDueDate ?? "");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const s = REIMB_STATUS[req.status] ?? { label: req.status, color: "bg-slate-100 text-slate-600" };
  // Pagos também são selecionáveis (para gerar PDF); ações em lote ignoram pagos no servidor
  const canSelect = true;

  async function handleUpload(files: FileList) {
    setUploading(true);
    const fd = new FormData();
    for (const file of Array.from(files)) fd.append("file", file);
    await fetch(`/api/reembolso/${req.id}/upload`, { method: "POST", body: fd });
    setUploading(false);
    onUpdate();
  }

  async function handleRemoveReceipt(filename: string) {
    setUploading(true);
    await fetch(`/api/reembolso/${req.id}/upload`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename }),
    });
    setUploading(false);
    onUpdate();
  }

  const receipts = receiptList(req.expense);

  async function updateStatus(status: string) {
    setSaving(true);
    await fetch(`/api/reembolso/${req.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, adminNote: note, paymentDueDate: dueDate }),
    });
    setSaving(false);
    onUpdate();
  }

  return (
    <div className={`relative bg-white ${nested ? "" : "rounded-2xl border border-slate-200 shadow-sm"} overflow-hidden flex ${selected ? "bg-orange-50" : ""}`}>
      <div className={`w-1.5 flex-shrink-0 ${getStatusBorder(req.status)}`} />

      {/* Checkbox */}
      {onToggle && canSelect && (
        <div className="flex items-start justify-center pt-5 px-3">
          <input
            type="checkbox"
            checked={!!selected}
            onChange={(e) => { e.stopPropagation(); onToggle(req.id); }}
            className="w-4 h-4 rounded accent-orange-500 cursor-pointer"
          />
        </div>
      )}
      {onToggle && !canSelect && <div className="w-10" />}

      <div className="flex-1 min-w-0">
        {!nested && <DeleteButton onDelete={async () => { await fetch(`/api/reembolso/${req.id}`, { method: "DELETE" }); onUpdate(); }} />}
        <button onClick={() => setOpen((v) => !v)} className="w-full text-left p-5 hover:bg-slate-50 transition">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${s.color}`}>{s.label}</span>
                <span className="text-xs text-slate-400">💸 Reembolso</span>
              </div>
              <p className="font-semibold text-slate-800">{req.requester.name} <span className="font-normal text-slate-400 text-sm">· {req.expense.description}</span></p>
              <p className="text-sm text-slate-400">{req.requester.email} · {formatCurrency(req.expense.amount)} · {req.expense.date}</p>
              {req.paymentDueDate && (
                <p className="text-xs text-blue-500 mt-0.5 font-medium">📅 Previsão: {new Date(req.paymentDueDate + "T12:00:00").toLocaleDateString("pt-BR")}</p>
              )}
            </div>
            <span className={`text-slate-300 ${nested ? "" : "pr-6"}`}>{open ? "▲" : "▼"}</span>
          </div>
        </button>

        {open && (
          <div className="border-t border-slate-100 px-5 pb-5 pt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><span className="text-slate-400">Categoria:</span> <span className="text-slate-700 capitalize">{req.expense.category}</span></div>
              <div><span className="text-slate-400">Data:</span> <span className="text-slate-700">{req.expense.date}</span></div>
              <div><span className="text-slate-400">Valor:</span> <span className="text-slate-700 font-semibold">{formatCurrency(req.expense.amount)}</span></div>
              <div><span className="text-slate-400">Enviado:</span> <span className="text-slate-700">{formatDate(req.createdAt)}</span></div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {receipts.map((f, i) => (
                <span key={f} className="inline-flex items-center gap-1.5">
                  <a href={`/api/files/${f}`} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-orange-500 hover:text-orange-600 font-medium">
                    📎 {receipts.length > 1 ? `Comprovante ${i + 1}` : "Ver comprovante"}
                  </a>
                  <button type="button" disabled={uploading} onClick={() => handleRemoveReceipt(f)}
                    className="text-xs text-red-400 hover:text-red-600 disabled:opacity-50" title="Remover este anexo">✕</button>
                </span>
              ))}
              <label className={`inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer border rounded-lg px-3 py-1.5 transition ${uploading ? "text-slate-400 border-slate-200" : "text-blue-600 border-blue-200 hover:bg-blue-50"}`}>
                {uploading ? "Enviando..." : "📎 Adicionar comprovante"}
                <input type="file" accept="image/*,.pdf" multiple className="hidden"
                  disabled={uploading}
                  onChange={(e) => { if (e.target.files?.length) handleUpload(e.target.files); e.target.value = ""; }} />
              </label>
            </div>

            {req.status !== "paid" && (
              <>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2}
                  placeholder="Observação (opcional)..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 resize-none" />

                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-500 whitespace-nowrap">📅 Previsão de pagamento</label>
                  <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
                    className="border border-slate-200 rounded-xl px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
                </div>

                <div className="flex gap-2 flex-wrap">
                  <button onClick={() => updateStatus("approved")} disabled={saving || req.status === "approved"}
                    className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-sm font-semibold px-4 py-2 rounded-xl transition min-w-24 flex items-center justify-center gap-1.5">
                    {saving ? <span className="inline-block w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" /> : "✓ Aprovar"}
                  </button>
                  <button onClick={() => updateStatus("rejected")} disabled={saving || req.status === "rejected"}
                    className="bg-red-500 hover:bg-red-600 disabled:bg-red-300 text-white text-sm font-semibold px-4 py-2 rounded-xl transition min-w-24 flex items-center justify-center gap-1.5">
                    {saving ? <span className="inline-block w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" /> : "✗ Recusar"}
                  </button>
                  {req.status === "approved" && (
                    <button onClick={() => updateStatus("paid")} disabled={saving}
                      className="bg-green-600 hover:bg-green-700 disabled:bg-green-300 text-white text-sm font-semibold px-4 py-2 rounded-xl transition min-w-36 flex items-center justify-center gap-1.5">
                      {saving ? <><span className="inline-block w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Salvando...</> : "💸 Marcar como pago"}
                    </button>
                  )}
                </div>
              </>
            )}

            {req.paymentDueDate && req.status !== "paid" && (
              <div className="flex items-center gap-2 text-sm text-blue-700 bg-blue-50 border border-blue-100 rounded-xl px-4 py-2.5">
                <span>📅</span>
                <span>Previsão de pagamento: <strong>{new Date(req.paymentDueDate + "T12:00:00").toLocaleDateString("pt-BR")}</strong></span>
              </div>
            )}

            {req.status === "paid" && (
              <div className="bg-green-50 border border-green-200 rounded-xl p-3 flex items-center gap-2">
                <span className="text-green-600 text-lg">✓</span>
                <p className="text-sm text-green-700 font-medium">Reembolso pago</p>
              </div>
            )}

            {req.adminNote && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <p className="text-xs font-semibold text-slate-500 mb-1">Observação</p>
                <p className="text-sm text-slate-700">{req.adminNote}</p>
              </div>
            )}

            {req.history && req.history.length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Histórico</p>
                <div className="space-y-1">
                  {req.history.map((h, i) => (
                    <p key={i} className="text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{h.action}</span> por {h.by} · {formatDate(h.date)}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function InvoiceCard({ inv, onUpdate, nested, selected, onToggle }: {
  inv: InvoiceUpload; onUpdate: () => void; nested?: boolean;
  selected?: boolean; onToggle?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(inv.adminNote ?? "");
  const [dueDate, setDueDate] = useState(inv.paymentDueDate ?? "");
  const [saving, setSaving] = useState(false);
  const s = INV_STATUS[inv.status] ?? { label: inv.status, color: "bg-slate-100 text-slate-600" };
  const canSelect = inv.status !== "paid";

  async function updateStatus(status: string) {
    setSaving(true);
    await fetch(`/api/notas-fiscais/${inv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, adminNote: note, paymentDueDate: dueDate }),
    });
    setSaving(false);
    onUpdate();
  }

  return (
    <div className={`relative bg-white ${nested ? "" : "rounded-2xl border border-slate-200 shadow-sm"} overflow-hidden flex ${selected ? "bg-orange-50" : ""}`}>
      <div className={`w-1.5 flex-shrink-0 ${getStatusBorder(inv.status)}`} />

      {/* Checkbox */}
      {onToggle && canSelect && (
        <div className="flex items-start justify-center pt-5 px-3">
          <input
            type="checkbox"
            checked={!!selected}
            onChange={(e) => { e.stopPropagation(); onToggle(inv.id); }}
            className="w-4 h-4 rounded accent-orange-500 cursor-pointer"
          />
        </div>
      )}
      {onToggle && !canSelect && <div className="w-10" />}

      <div className="flex-1 min-w-0">
        <DeleteButton onDelete={async () => { await fetch(`/api/notas-fiscais/${inv.id}`, { method: "DELETE" }); onUpdate(); }} />
        <button onClick={() => setOpen((v) => !v)} className="w-full text-left p-5 hover:bg-slate-50 transition">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${s.color}`}>{s.label}</span>
                <span className="text-xs text-slate-400">🧾 Nota Fiscal</span>
              </div>
              <p className="font-semibold text-slate-800">{inv.requester.name} <span className="font-normal text-slate-400 text-sm">· {inv.invoice.description}</span></p>
              <p className="text-sm text-slate-400">{formatCurrency(inv.invoice.amount)} · {formatDate(inv.createdAt)}</p>
              {inv.paymentDueDate && (
                <p className="text-xs text-blue-500 mt-0.5 font-medium">📅 Previsão: {new Date(inv.paymentDueDate + "T12:00:00").toLocaleDateString("pt-BR")}</p>
              )}
            </div>
            <span className="text-slate-300 pr-6">{open ? "▲" : "▼"}</span>
          </div>
        </button>

        {open && (
          <div className="border-t border-slate-100 px-5 pb-5 pt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              {inv.invoice.invoiceNumber && <div><span className="text-slate-400">Número da NF:</span> <span className="text-slate-700 font-semibold">{inv.invoice.invoiceNumber}</span></div>}
              {inv.invoice.invoiceDate && <div><span className="text-slate-400">Data de emissão:</span> <span className="text-slate-700">{new Date(inv.invoice.invoiceDate + "T12:00:00").toLocaleDateString("pt-BR")}</span></div>}
              <div><span className="text-slate-400">Valor:</span> <span className="text-slate-700 font-semibold">{formatCurrency(inv.invoice.amount)}</span></div>
              <div><span className="text-slate-400">Enviado:</span> <span className="text-slate-700">{formatDate(inv.createdAt)}</span></div>
            </div>

            {inv.invoice.invoiceFile && (
              <div className="flex items-center gap-4 flex-wrap">
                <a href={`/api/notas-fiscais/${inv.id}/file`} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-orange-600 bg-orange-50 hover:bg-orange-100 border border-orange-200 px-3 py-2 rounded-xl transition">
                  📎 Ver anexo da NF
                </a>
              </div>
            )}

            {inv.status !== "paid" && (
              <>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2}
                  placeholder="Observação para o solicitante (opcional)..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 resize-none" />

                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-500 whitespace-nowrap">📅 Previsão de pagamento</label>
                  <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
                    className="border border-slate-200 rounded-xl px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
                </div>

                <div className="flex gap-2 flex-wrap">
                  {inv.status === "pending" && (
                    <>
                      <button onClick={() => updateStatus("received")} disabled={saving}
                        className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-sm font-semibold px-4 py-2 rounded-xl transition min-w-44 flex items-center justify-center gap-1.5">
                        {saving ? <span className="inline-block w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" /> : "✓ Confirmar recebimento"}
                      </button>
                      <button onClick={() => updateStatus("rejected")} disabled={saving}
                        className="bg-red-500 hover:bg-red-600 disabled:bg-red-300 text-white text-sm font-semibold px-4 py-2 rounded-xl transition min-w-24 flex items-center justify-center gap-1.5">
                        {saving ? <span className="inline-block w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" /> : "✗ Recusar"}
                      </button>
                    </>
                  )}
                  {inv.status === "received" && (
                    <button onClick={() => updateStatus("paid")} disabled={saving}
                      className="bg-green-600 hover:bg-green-700 disabled:bg-green-300 text-white text-sm font-semibold px-4 py-2 rounded-xl transition min-w-36 flex items-center justify-center gap-1.5">
                      {saving ? <><span className="inline-block w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Salvando...</> : "💰 Marcar como pago"}
                    </button>
                  )}
                </div>
              </>
            )}

            {inv.paymentDueDate && inv.status !== "paid" && (
              <div className="flex items-center gap-2 text-sm text-blue-700 bg-blue-50 border border-blue-100 rounded-xl px-4 py-2.5">
                <span>📅</span>
                <span>Previsão de pagamento: <strong>{new Date(inv.paymentDueDate + "T12:00:00").toLocaleDateString("pt-BR")}</strong></span>
              </div>
            )}

            {inv.status === "paid" && (
              <div className="bg-green-50 border border-green-200 rounded-xl p-3 flex items-center gap-2">
                <span className="text-green-600 text-lg">✓</span>
                <p className="text-sm text-green-700 font-medium">Nota fiscal paga</p>
              </div>
            )}

            {inv.adminNote && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <p className="text-xs font-semibold text-slate-500 mb-1">Observação</p>
                <p className="text-sm text-slate-700">{inv.adminNote}</p>
              </div>
            )}

            {inv.history && inv.history.length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Histórico</p>
                <div className="space-y-1">
                  {inv.history.map((h, i) => (
                    <p key={i} className="text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{h.action}</span> por {h.by} · {formatDate(h.date)}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
