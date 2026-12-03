'use client';

import { ProfileForm } from './_components/ProfileForm';
import { PasswordForm } from './_components/PasswordForm';
import { useAdminT } from '@/app/(main)/admin/_components/common/useAdminT';
import { Button } from '@/components/ui/button';
import { useGoogleLoginStatusQuery } from '@/integrations/endpoints/users/auth_public.endpoints';

export default function ProfilePage() {
  const t = useAdminT();
  const { currentData: google } = useGoogleLoginStatusQuery(undefined, { refetchOnMountOrArgChange: true });

  return (
    <div className="flex-1 space-y-6 pb-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('admin.sidebar.user.account')}</h1>
        <p className="text-muted-foreground">
          {t('admin.profile.subtitle') || 'Profil bilgilerinizi ve şifrenizi buradan güncelleyebilirsiniz.'}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileForm />
        <PasswordForm />
        {google?.available && <section className="space-y-3 rounded-lg border bg-card p-5">
          <h2 className="font-semibold">Google ile giriş</h2>
          {google.linkedEmail ? <p className="break-all text-sm">{google.linkedEmail}</p> : <Button asChild variant="outline" size="sm">
            <a href="/api/auth/google/baslat?bagla=1">Google hesabını bağla</a>
          </Button>}
        </section>}
      </div>
    </div>
  );
}
