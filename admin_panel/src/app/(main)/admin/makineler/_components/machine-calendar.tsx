"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  useMachineCalendarQuery,
  useSaveMachineCalendarMutation,
  useSaveCalendarExceptionMutation,
  useCancelCalendarExceptionMutation,
  useMachineCalendarWindowsQuery,
  type CalendarData,
  type Week,
} from "@/integrations/endpoints/admin/erp/machine_calendar.endpoints";
const DAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const order = [1, 2, 3, 4, 5, 6, 0];
const today = () => new Date(Date.now() + 180 * 60000).toISOString().slice(0, 10);
const now = () => new Date(Date.now() + 180 * 60000 + 60000).toISOString().slice(0, 16);
function summary(week: Week | undefined, data: CalendarData) {
  if (!week) return "Çalışma düzeni seçilmeli";
  if (!week.days)
    return week.legacy24
      ? "Pzt–Cum · 24 saat (aktarılan düzen)"
      : week.legacyStart && week.legacyEnd
        ? `Pzt–Cum · ${week.legacyStart}–${week.legacyEnd} (aktarılan düzen)`
        : "Çalışma düzeni seçilmeli";
  const groups = new Map<string, string[]>();
  for (const d of order) {
    const shifts =
      week.days[d]
        .map((id) => {
          const s = data.shifts.find((s) => s.id === id);
          return s ? `${s.ad} ${s.baslangic_saati}–${s.bitis_saati}` : "Tanım bulunamadı";
        })
        .join(" + ") || "Kapalı";
    groups.set(shifts, [...(groups.get(shifts) ?? []), ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"][d]]);
  }
  return [...groups]
    .map(([s, days]) => `${days.join(", ") === "Pzt, Sal, Çar, Per, Cum" ? "Pzt–Cum" : days.join(", ")} · ${s}`)
    .join(" / ");
}
function message(e: unknown) {
  return (e as { data?: { error?: { message?: string } } })?.data?.error?.message ?? "İşlem tamamlanamadı.";
}
export function MachineCalendarButton({ id, name }: { id: string; name: string }) {
  const { data, isError } = useMachineCalendarQuery();
  const [open, setOpen] = useState(false);
  const current = data?.versions
    .filter(
      (v) =>
        v.makine_id === id &&
        v.gecerli_baslangic <= new Date(Date.now() + 180 * 60000).toISOString().slice(0, 23).replace("T", " ") &&
        (!v.gecerli_bitis ||
          v.gecerli_bitis > new Date(Date.now() + 180 * 60000).toISOString().slice(0, 23).replace("T", " ")),
    )
    .at(-1);
  return (
    <div className="min-w-52 max-w-md space-y-2 whitespace-normal">
      <p className="text-sm font-medium">
        {data ? summary(current?.haftalik, data) : isError ? "Takvim yüklenemedi" : "Yükleniyor…"}
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={!data}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        Düzenle
      </Button>
      {data && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            className="w-[calc(100%-1rem)] max-w-4xl sm:max-w-4xl max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <DialogHeader className="min-w-0">
              <DialogTitle className="break-words pr-5">{name} · Çalışma düzeni</DialogTitle>
              <DialogDescription>Gün ve vardiyaları seçin. Saatler Türkiye saatidir.</DialogDescription>
            </DialogHeader>
            {open && <CalendarEditor id={id} data={data} current={current?.haftalik} close={() => setOpen(false)} />}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
function CalendarEditor({
  id,
  data,
  current,
  close,
}: {
  id: string;
  data: CalendarData;
  current?: Week;
  close: () => void;
}) {
  const [days, setDays] = useState<string[][]>(
    () => current?.days?.map((x) => [...x]) ?? Array.from({ length: 7 }, () => []),
  );
  const [closedConfirmed,setClosedConfirmed]=useState(false);
  const [immediate, setImmediate] = useState(true);
  const [from, setFrom] = useState(now),
    [until, setUntil] = useState(""),
    [restore, setRestore] = useState("");
  const selectedWeek=restore?data.versions.find(v=>v.id===restore)?.haftalik:{days};
  const allClosed=!!selectedWeek?.days&&!selectedWeek.days.flat().length;

  const [save, { isLoading: saving }] = useSaveMachineCalendarMutation();
  const shifts = data.shifts.filter((s) => s.is_active === 1);
  async function submit() {
    try {
      await save({
        id,
        body: {
          effective: immediate ? new Date().toISOString() : new Date(from + ":00+03:00").toISOString(),
          until: until ? new Date(until + ":00+03:00").toISOString() : null,
          ...(restore ? { restore } : { days }),
          revision: data.revision,
          closedConfirmed,
        },
      }).unwrap();
      toast.success("Çalışma düzeni kaydedildi. Açık işler yeniden hesaplandı.");
      close();
    } catch (e) {
      toast.error(message(e));
    }
  }
  return (
    <div className="min-w-0 w-full space-y-6 text-base">
      <p className="rounded-lg bg-muted p-3">
        <strong>Mevcut düzen:</strong> {summary(current, data)}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="min-w-0 space-y-2">
          Geçerli olacağı tarih ve saat (Türkiye)
          <Input
            className="min-w-0 max-w-full"
            type="datetime-local"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setImmediate(false);
            }}
          />
          {immediate ? (
            <span className="block text-sm text-muted-foreground">Kaydedildiği andan itibaren geçerli</span>
          ) : (
            <Button
              variant="outline"
              onClick={() => {
                setImmediate(true);
                setFrom(now());
              }}
            >
              Şimdi uygula
            </Button>
          )}
        </label>
        <label className="min-w-0 space-y-2">
          Geçici düzenin bitişi (isteğe bağlı)
          <Input
            className="min-w-0 max-w-full"
            type="datetime-local"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
          <span className="block text-sm text-muted-foreground">Bittiğinde önceki geçerli düzene dönülür.</span>
        </label>
      </div>
      <div className="min-w-0 max-w-full overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="p-3 text-left">İş günü</th>
              {shifts.map((s) => (
                <th key={s.id} className="min-w-36 p-3">
                  {s.ad}
                  <span className="block font-normal">
                    {s.baslangic_saati}–{s.bitis_saati}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {order.map((d) => (
              <tr key={d} className="border-t">
                <th className="p-3 text-left">{DAYS[d]}</th>
                {shifts.map((s) => (
                  <td key={s.id} className="p-3 text-center">
                    <input
                      type="checkbox"
                      className="size-6 accent-primary"
                      aria-label={`${DAYS[d]} ${s.ad}`}
                      checked={days[d].includes(s.id)}
                      onChange={(e) => {
                        setRestore("");
                        setDays((prev) =>
                          prev.map((ids, i) =>
                            i === d ? (e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id)) : ids,
                          ),
                        );
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setDays((p) => p.map((x, d) => (d >= 1 && d <= 5 ? [...p[1]] : x)))}>
          Pazartesiyi hafta içine uygula
        </Button>
        <Button variant="outline" onClick={() => setDays((p) => p.map(() => [...p[1]]))}>
          Pazartesiyi tüm günlere uygula
        </Button>
      </div>
      <p className="rounded-lg border p-4 leading-relaxed">
        <strong>Kaydedilecek düzen:</strong> {summary(selectedWeek,data)}
      </p>
      <p className="text-sm text-muted-foreground">
        Boş gün kapalıdır. Gece vardiyası başladığı iş gününe aittir. Tatil ve bakım kapamaları önceliklidir. Geçmiş
        üretim, stok ve vardiya kayıtları korunur.
      </p>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">Önceki ayara geri dön / tarihçe</summary>
        <select
          aria-label="Geri dönülecek ayar"
          className="my-3 w-full rounded border p-3 bg-background"
          value={restore}
          onChange={(e) => setRestore(e.target.value)}
        >
          <option value="">Yeni seçimleri kullan</option>
          {data.versions
            .filter((v) => v.makine_id === id)
            .slice()
            .reverse()
            .map((v) => (
              <option key={v.id} value={v.id}>
                {v.gecerli_baslangic} · {summary(v.haftalik, data)}
              </option>
            ))}
        </select>
        <p>Geri dönüş seçilen geçerlilik saatinden başlar. Arada kaydedilen üretim korunur.</p>
      </details>
      {allClosed&&<label className="flex items-start gap-3 rounded-lg border p-4"><input type="checkbox" className="mt-1 size-5 shrink-0" checked={closedConfirmed} onChange={e=>setClosedConfirmed(e.target.checked)}/><span>Bu makineyi haftanın tamamında kapalı planlamak istiyorum.</span></label>}
      <Button className="w-full sm:w-auto" disabled={saving || !from || (allClosed&&!closedConfirmed) || (!shifts.length && !restore)} onClick={submit}>
        Düzeni kaydet ve açık işleri hesapla
      </Button>
      <CalendarExceptions machines={[{ id, name: "Bu makine" }]} fixed={id} />
      <CalendarWindows id={id} />
    </div>
  );
}
export function CalendarWindows({ id }: { id: string }) {
  const [from, setFrom] = useState(today);
  const { data } = useMachineCalendarWindowsQuery({ id, from });
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">Gerçek açık saatleri göster (14 gün)</summary>
      <Input aria-label="Açık saatler başlangıcı" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      <div className="mt-3 space-y-2">
        {data?.days.map((d) => (
          <div key={d.date} className="grid gap-1 border-b py-2 sm:grid-cols-[8rem_1fr]">
            <strong>{d.date}</strong>
            <span>{d.intervals.map((w) => `${w.start} → ${w.end}`).join(" / ") || "Kapalı"}</span>
          </div>
        ))}
      </div>
    </details>
  );
}
export function CalendarExceptions({ machines, fixed }: { machines: { id: string; name: string }[]; fixed?: string }) {
  const { data } = useMachineCalendarQuery();
  const [selected, setSelected] = useState<string[]>(fixed ? [fixed] : []),
    [start, setStart] = useState(today),
    [end, setEnd] = useState(today),
    [shifts, setShifts] = useState<string[]>([]),
    [hours, setHours] = useState<{ start: string; end: string }[]>([]),
    [description, setDescription] = useState("");
  const [save, { isLoading }] = useSaveCalendarExceptionMutation(),
    [cancel] = useCancelCalendarExceptionMutation();
  if (!data) return null;
  async function submit() {
    try {
      await save({ machines: selected, start, end, shifts, hours, description, revision: data!.revision }).unwrap();
      toast.success("Takvim istisnası kaydedildi.");
    } catch (e) {
      toast.error(message(e));
    }
  }
  return (
    <details className="rounded-lg border p-4">
      <summary className="cursor-pointer text-lg font-semibold">Takvim İstisnaları</summary>
      <div className="mt-4 space-y-4">
        <p>{data.precedence}</p>
        {!fixed && (
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-2">Makineler</legend>
            {machines.map((m) => (
              <label key={m.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={selected.includes(m.id)}
                  onChange={(e) => setSelected((p) => (e.target.checked ? [...p, m.id] : p.filter((x) => x !== m.id)))}
                />
                {m.name}
              </label>
            ))}
          </fieldset>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            İlk iş günü
            <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            Son iş günü (dahil)
            <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-2">Çalışacak vardiyalar · boş bırakılırsa kapalı</legend>
          {data.shifts
            .filter((s) => s.is_active === 1)
            .map((s) => (
              <label key={s.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={shifts.includes(s.id)}
                  onChange={(e) => setShifts((p) => (e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)))}
                />
                {s.ad} {s.baslangic_saati}–{s.bitis_saati}
              </label>
            ))}
        </fieldset>
        {hours.map((h, i) => (
          <div className="flex flex-wrap items-center gap-2" key={i}>
            <Input
              aria-label="Özel saat başlangıcı"
              type="time"
              className="w-36"
              value={h.start}
              onChange={(e) => setHours((p) => p.map((x, n) => (n === i ? { ...x, start: e.target.value } : x)))}
            />
            <span>→</span>
            <Input
              aria-label="Özel saat bitişi"
              type="time"
              className="w-36"
              value={h.end}
              onChange={(e) => setHours((p) => p.map((x, n) => (n === i ? { ...x, end: e.target.value } : x)))}
            />
            <Button variant="ghost" onClick={() => setHours((p) => p.filter((_, n) => n !== i))}>
              Kaldır
            </Button>
          </div>
        ))}
        <Button variant="outline" onClick={() => setHours((p) => [...p, { start: "08:00", end: "16:00" }])}>
          Özel saat aralığı ekle
        </Button>
        <Input
          placeholder="Açıklama (isteğe bağlı)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          Bitiş saati başlangıçtan küçükse ertesi güne taşar. Kapalı iş günü, önceki iş gününde başlayan gece
          vardiyasının kuyruğunu kesmez. Gerçek kapanan saatleri aşağıdaki açık saatler görünümünden kontrol edin.
        </p>
        <Button disabled={isLoading || !selected.length} onClick={submit}>
          {!shifts.length && !hours.length ? "Seçili günleri kapat" : "İstisnayı kaydet"}
        </Button>
        <div className="space-y-3">
          {data.exceptions
            .filter((e) => !fixed || e.makine_id === fixed)
            .map((e) => (
              <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3">
                <span>
                  {machines.find((m) => m.id === e.makine_id)?.name ?? e.makine_id} · {e.baslangic}–{e.bitis} ·{" "}
                  {e.aciklama || (!e.vardiyalar.length && !e.saatler.length ? "Kapalı" : "Ek çalışma")}
                </span>
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      await cancel(e.id).unwrap();
                      toast.success("İstisna kaldırıldı; normal düzen geçerli.");
                    } catch (err) {
                      toast.error(message(err));
                    }
                  }}
                >
                  İstisnayı kaldır
                </Button>
              </div>
            ))}
        </div>
      </div>
    </details>
  );
}
