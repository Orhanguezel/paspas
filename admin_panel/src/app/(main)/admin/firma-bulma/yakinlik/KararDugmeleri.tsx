"use client";

import { Button } from "@/components/ui/button";
import type { BankaDurumu, BankaKarari } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

type Props = { durum: BankaDurumu; subject: string; disabled: boolean; onDecide: (durum: BankaKarari) => void };

export function KararDugmeleri({ durum, subject, disabled, onDecide }: Props) {
  return (
    <div className="flex gap-1.5">
      {durum !== "onayli" ? (
        <Button
          type="button"
          size="sm"
          disabled={disabled}
          aria-label={`${subject} kaydını onayla`}
          onClick={() => onDecide("onayli")}
        >
          Onayla
        </Button>
      ) : null}
      {durum !== "pasif" ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          aria-label={`${subject} kaydını pasife al`}
          onClick={() => onDecide("pasif")}
        >
          Pasife al
        </Button>
      ) : null}
    </div>
  );
}
