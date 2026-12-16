"use client";

import { useEffect } from "react";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLocaleContext } from "@/i18n/LocaleProvider";

export type VardiyaOption = {
  id: string;
  vardiyaTipi: string;
  vardiyaAdi?:string|null;
  baslangic: string;
  bitis: string | null;
  planlananBitis?: string | null;
  planliCalisma?: boolean;
  devamEdiyor?: boolean;
};

type Props = {
  value: { vardiyaId: string } | null;
  onChange: (value: { vardiyaId: string } | null) => void;
  options: VardiyaOption[];
  acikVardiyaId?: string | null;
  disabled?: boolean;
  explicit?: boolean;
};

const dayFormat = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });
const clockFormat = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });

export function formatShiftWindow(shift: Pick<VardiyaOption, 'baslangic' | 'bitis' | 'planlananBitis'>) {
  const start = new Date(shift.baslangic);
  const endValue = shift.planlananBitis ?? shift.bitis;
  if (!Number.isFinite(+start)) return shift.baslangic;
  const startText = `${dayFormat.format(start)} ${clockFormat.format(start)}`;
  if (!endValue) return startText;
  const end = new Date(endValue);
  if (!Number.isFinite(+end)) return startText;
  const endDate = dayFormat.format(end) === dayFormat.format(start) ? '' : `${dayFormat.format(end)} `;
  return `${startText}–${endDate}${clockFormat.format(end)}`;
}

export function formatDailyShiftWindow(shift: VardiyaOption) {
  return formatShiftWindow(shift) + (shift.devamEdiyor ? " · Devam Ediyor" : "");
}

export function resolveDailyShift(options: VardiyaOption[], selected: VardiyaOption | null) {
  const hasValidId = (shift: VardiyaOption | null | undefined): shift is VardiyaOption =>
    typeof shift?.id === "string" && shift.id.length > 0 && shift.id === shift.id.trim();

  if (!Array.isArray(options) || !hasValidId(selected)) return undefined;
  const exact = options.find((option) => option?.id === selected.id);
  if (exact || !selected.id.startsWith("virtual:")) return exact;
  if (typeof selected.vardiyaTipi !== "string" || !selected.vardiyaTipi.trim() || selected.baslangic == null) return undefined;
  const start = +new Date(selected.baslangic);
  if (!Number.isFinite(start)) return undefined;
  return options.find((option) => hasValidId(option)
    && !option.id.startsWith("virtual:")
    && option.vardiyaTipi === selected.vardiyaTipi
    && option.baslangic != null && +new Date(option.baslangic) === start);
}

export function VardiyaSecici({ value, onChange, options, disabled = false, explicit = false }: Props) {
  const { t } = useLocaleContext();

  useEffect(() => {
    if (explicit || value || options.length === 0) return;
    const active = options[0];
    if (active) onChange({ vardiyaId: active.id });
  }, [explicit, onChange, options, value]);

  return (
    <div className="w-full space-y-2 rounded-xl border bg-muted/[var(--panel-appearance-color-opacity-dc934fe30)] p-3">
      <Label id={explicit ? "gunluk-vardiya-label" : undefined}>{explicit ? "Üretimin ait olduğu vardiya" : t("admin.erp.operator.shiftQuestion")}</Label>
      <Select
        disabled={disabled}
        value={value?.vardiyaId ?? ""}
        onValueChange={(vardiyaId) => onChange({ vardiyaId })}
      >
        <SelectTrigger aria-labelledby={explicit ? "gunluk-vardiya-label" : undefined} className="h-auto min-h-11 w-full rounded-xl bg-primary text-base text-primary-foreground">
          <SelectValue placeholder={explicit ? "Üretimin ait olduğu vardiyayı seçin" : t("admin.erp.operator.selectShift")} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id} className="min-h-11">
              {option.vardiyaAdi || t(option.vardiyaTipi === "gece" ? "admin.erp.operator.nightShift" : "admin.erp.operator.dayShift")}
              {" · "}{explicit ? formatDailyShiftWindow(option) : formatShiftWindow(option)}{explicit && option.planliCalisma === false ? " · Planlı çalışma yok" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
