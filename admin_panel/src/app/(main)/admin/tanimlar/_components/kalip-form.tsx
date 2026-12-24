"use client";

import { type Ref, useId } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetForm,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { getApiErrorMessage } from "@/integrations/api-error";
import {
  useCreateKalipAdminMutation,
  useUpdateKalipAdminMutation,
} from "@/integrations/endpoints/admin/erp/tanimlar_admin.endpoints";
import type { KalipDto } from "@/integrations/shared/erp/tanimlar.types";

const schema = z.object({
  kod: z.string().min(1, "Zorunlu"),
  ad: z.string().min(1, "Zorunlu"),
  aciklama: z.string().optional(),
  isActive: z.boolean().default(true),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  returnFocus: () => HTMLElement | null;
}

export default function KalipForm({ open, onClose, returnFocus }: Props) {
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent scroll="body" returnFocus={returnFocus}>
        <KalipFormContent onClose={onClose} />
      </SheetContent>
    </Sheet>
  );
}

export function KalipFormContent({
  onClose,
  kalip,
  titleRef,
}: {
  onClose: () => void;
  kalip?: KalipDto;
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  const { t } = useLocaleContext();
  const fieldId = useId();
  const [create, createState] = useCreateKalipAdminMutation();
  const [update, updateState] = useUpdateKalipAdminMutation();
  const loading = createState.isLoading || updateState.isLoading;
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      kod: kalip?.kod ?? "",
      ad: kalip?.ad ?? "",
      aciklama: kalip?.aciklama ?? "",
      isActive: kalip?.isActive ?? true,
    },
  });

  async function onSubmit(values: FormValues) {
    const payload = { ...values, aciklama: values.aciklama || undefined };
    try {
      if (kalip) {
        await update({ id: kalip.id, body: payload }).unwrap();
      } else {
        await create(payload).unwrap();
      }
      toast.success(
        t(kalip ? "admin.erp.common.updated" : "admin.erp.common.created", {
          item: t("admin.erp.tanimlar.kaliplar.singular"),
        }),
      );
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? t("admin.erp.common.operationFailed2"));
    }
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle ref={titleRef}>
          {t(kalip ? "admin.erp.tanimlar.kaliplar.editItem" : "admin.erp.tanimlar.kaliplar.newItem")}
        </SheetTitle>
        <SheetDescription className="sr-only">{t("admin.erp.tanimlar.kaliplar.pageDescription")}</SheetDescription>
      </SheetHeader>
      <SheetForm onSubmit={handleSubmit(onSubmit)}>
        <SheetBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${fieldId}-kod`}>{t("admin.erp.tanimlar.kaliplar.form.kod")}</Label>
              <Input
                id={`${fieldId}-kod`}
                {...register("kod")}
                placeholder={t("admin.erp.tanimlar.kaliplar.form.kodPlaceholder")}
              />
              {errors.kod && <p className="text-destructive text-xs">{errors.kod.message}</p>}
            </div>
            <div className="flex items-center gap-2 sm:pt-5">
              <Switch
                id={`${fieldId}-active`}
                checked={watch("isActive")}
                onCheckedChange={(active) => setValue("isActive", active)}
              />
              <Label htmlFor={`${fieldId}-active`}>{t("admin.erp.tanimlar.kaliplar.form.aktif")}</Label>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${fieldId}-ad`}>{t("admin.erp.tanimlar.kaliplar.form.ad")}</Label>
            <Input id={`${fieldId}-ad`} {...register("ad")} />
            {errors.ad && <p className="text-destructive text-xs">{errors.ad.message}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${fieldId}-aciklama`}>{t("admin.erp.tanimlar.kaliplar.form.aciklama")}</Label>
            <Textarea id={`${fieldId}-aciklama`} {...register("aciklama")} rows={3} />
          </div>
        </SheetBody>
        <SheetFooter>
          <Button type="button" variant="outline" disabled={loading} onClick={onClose}>
            {t("admin.common.cancel")}
          </Button>
          <Button type="submit" disabled={loading}>
            {t(loading ? "admin.erp.common.saving" : "admin.common.save")}
          </Button>
        </SheetFooter>
      </SheetForm>
    </>
  );
}
