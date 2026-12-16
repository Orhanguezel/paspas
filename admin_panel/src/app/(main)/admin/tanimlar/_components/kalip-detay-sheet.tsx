"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Pencil, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { getApiErrorMessage } from "@/integrations/api-error";
import {
  useDeleteKalipAdminMutation,
  useSetUyumluMakinelerAdminMutation,
} from "@/integrations/endpoints/admin/erp/tanimlar_admin.endpoints";
import type { MakineDto } from "@/integrations/shared/erp/makine_havuzu.types";
import type { KalipDto } from "@/integrations/shared/erp/tanimlar.types";

import { KalipFormContent } from "./kalip-form";

interface Props {
  open: boolean;
  onClose: () => void;
  returnFocus: () => HTMLElement | null;
  kalip: KalipDto;
  makineler: MakineDto[];
  machineIds: string[];
  machineLoading: boolean;
  machineError: boolean;
  onRefreshMachines: () => PromiseLike<unknown>;
}

export default function KalipDetaySheet({
  open,
  onClose,
  returnFocus,
  kalip,
  makineler,
  machineIds,
  machineLoading,
  machineError,
  onRefreshMachines,
}: Props) {
  const { t } = useLocaleContext();
  const checkboxId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [setUyumluMakineler] = useSetUyumluMakinelerAdminMutation();
  const [deleteKalip, { isLoading: deleting }] = useDeleteKalipAdminMutation();
  const selectedIds = draft ?? machineIds;
  const dirty = draft !== null && (draft.length !== machineIds.length || draft.some((id) => !machineIds.includes(id)));

  useEffect(() => {
    if (open) titleRef.current?.focus();
  }, [open]);

  function close() {
    setEditing(false);
    setDraft(null);
    onClose();
  }

  async function saveMachines() {
    if (!dirty || saving || machineError) return;
    setSaving(true);
    try {
      await setUyumluMakineler({ kalipId: kalip.id, body: { makineIds: selectedIds } }).unwrap();
      await onRefreshMachines();
      setDraft(null);
      toast.success(t("admin.erp.tanimlar.kaliplar.matrix.saved"));
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? t("admin.erp.common.operationFailed2"));
    } finally {
      setSaving(false);
    }
  }

  async function removeKalip() {
    try {
      await deleteKalip(kalip.id).unwrap();
      setConfirmDelete(false);
      close();
      toast.success(t("admin.erp.common.deleted"));
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? t("admin.erp.common.deleteFailed"));
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) close();
      }}
    >
      <SheetContent scroll="body" returnFocus={returnFocus}>
        {editing ? (
          <KalipFormContent kalip={kalip} titleRef={titleRef} onClose={() => setEditing(false)} />
        ) : (
          <>
            <SheetHeader>
              <SheetTitle ref={titleRef}>{kalip.ad}</SheetTitle>
              <SheetDescription className="font-mono">{kalip.kod}</SheetDescription>
            </SheetHeader>
            <SheetBody className="space-y-5">
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Badge variant={kalip.isActive ? "default" : "secondary"}>
                    {t(kalip.isActive ? "admin.erp.common.active" : "admin.erp.common.inactive")}
                  </Badge>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" disabled={saving} onClick={() => setEditing(true)}>
                      <Pencil className="size-4" /> {t("admin.erp.tanimlar.kaliplar.editItem")}
                    </Button>
                    <AlertDialog
                      open={confirmDelete}
                      onOpenChange={(next) => {
                        if (!deleting) setConfirmDelete(next);
                      }}
                    >
                      <AlertDialogTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          aria-label={t("admin.erp.tanimlar.kaliplar.deleteTitle")}
                          disabled={saving}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t("admin.erp.tanimlar.kaliplar.deleteTitle")}</AlertDialogTitle>
                          <AlertDialogDescription>
                            {kalip.kod} · {kalip.ad}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel disabled={deleting}>{t("admin.common.cancel")}</AlertDialogCancel>
                          <Button variant="destructive" disabled={deleting} onClick={() => void removeKalip()}>
                            {t("admin.common.delete")}
                          </Button>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
                {kalip.aciklama && (
                  <p className="whitespace-pre-wrap break-words text-muted-foreground text-sm">{kalip.aciklama}</p>
                )}
              </section>
              <section className="space-y-3 border-t pt-4">
                <div>
                  <h2 className="font-semibold">{t("admin.erp.tanimlar.kaliplar.matrix.title")}</h2>
                  <p className="text-muted-foreground text-sm">{t("admin.erp.tanimlar.kaliplar.matrix.description")}</p>
                </div>
                {machineLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : machineError ? (
                  <div className="space-y-2 text-muted-foreground text-sm">
                    <p>{t("admin.erp.tanimlar.kaliplar.matrix.loadFailed")}</p>
                    <Button size="sm" variant="outline" onClick={() => void onRefreshMachines()}>
                      {t("admin.erp.tanimlar.kaliplar.refresh")}
                    </Button>
                  </div>
                ) : makineler.length === 0 ? (
                  <p className="text-muted-foreground text-sm">{t("admin.erp.tanimlar.kaliplar.matrix.noMachines")}</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {makineler.map((makine) => (
                      <label
                        key={makine.id}
                        htmlFor={`${checkboxId}-${makine.id}`}
                        className="flex min-w-0 items-center gap-3 rounded-lg border px-3 py-2.5 hover:bg-accent"
                      >
                        <Checkbox
                          id={`${checkboxId}-${makine.id}`}
                          checked={selectedIds.includes(makine.id)}
                          disabled={saving}
                          onCheckedChange={(checked) =>
                            setDraft((previous) => {
                              const current = previous ?? machineIds;
                              return checked === true
                                ? [...current, makine.id]
                                : current.filter((id) => id !== makine.id);
                            })
                          }
                        />
                        <span className="min-w-0 break-words">
                          <span className="block font-medium font-mono text-sm">{makine.kod}</span>
                          <span className="block text-muted-foreground text-xs">
                            {t(
                              makine.calisir24Saat
                                ? "admin.erp.tanimlar.kaliplar.matrix.machine24h"
                                : "admin.erp.tanimlar.kaliplar.matrix.machineShift",
                            )}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </section>
            </SheetBody>
            <SheetFooter>
              {!machineLoading && !machineError && (
                <span className="self-center text-muted-foreground text-sm sm:mr-auto" aria-live="polite">
                  {selectedIds.length} {t("admin.erp.tanimlar.kaliplar.matrix.machineCount")}
                </span>
              )}
              <Button disabled={!dirty || saving || machineLoading || machineError} onClick={() => void saveMachines()}>
                <Save className="size-4" />
                {t(saving ? "admin.erp.common.saving" : "admin.common.save")}
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
