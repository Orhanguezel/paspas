// =============================================================
// FILE: src/app/(main)/admin/(admin)/db/_components/admin-db-auth-gate.tsx
// =============================================================
'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import { useStatusQuery } from '@/integrations/hooks';
import { useAdminT } from '@/app/(main)/admin/_components/common/useAdminT';

import { Card, CardContent } from '@/components/ui/card';

export type AdminDbAuthGateProps = {
  children: (ctx: { authed: boolean; adminSkip: boolean }) => React.ReactNode;
};

export const AdminDbAuthGate: React.FC<AdminDbAuthGateProps> = ({ children }) => {
  const router = useRouter();
  const t = useAdminT('admin.db');

  const { data: statusData, isLoading: statusLoading, isError: statusError } = useStatusQuery();

  const authed = !!statusData?.authenticated;

  // status bitmeden VEYA authed değilken admin endpoint'leri skip edilecek
  const adminSkip = statusLoading || !authed;

  useEffect(() => {
    if (statusLoading) return;
    if (statusError || !authed) router.push('/login');
  }, [statusLoading, statusError, authed, router]);

  // Loading state
  if (statusLoading || !statusData) {
    return (
      <div className="space-y-6">
        <Card className="border-none shadow-sm">
          <CardContent className="flex min-h-[var(--panel-appearance-min-h-273723a05)] flex-col items-center justify-center py-12">
            <Loader2 className="size-8 animate-spin text-primary mb-4" />
            <p className="text-sm font-medium animate-pulse">{t('auth.loading')}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Not authenticated — redirect handled by useEffect, render nothing
  if (!authed) return null;

  return <>{children({ authed, adminSkip })}</>;
};
