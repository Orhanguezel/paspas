'use client';

import Link from 'next/link';
import { Settings } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ADMIN_LOCALE_OPTIONS, useAdminTranslations } from '@/i18n';
import { usePanelTheme } from '@/lib/panel-theme/provider';
import { persistPreference } from '@/lib/preferences/preferences-storage';
import { usePreferencesStore } from '@/stores/preferences/preferences-provider';

import { useAdminSettings } from '../admin-settings-provider';

export function LayoutControls() {
  const { canManage } = usePanelTheme();
  const { saveAdminConfig } = useAdminSettings();
  const locale = usePreferencesStore((state) => state.adminLocale);
  const setLocale = usePreferencesStore((state) => state.setAdminLocale);
  const t = useAdminTranslations(locale || undefined);
  if (!canManage) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="icon" aria-label="Panel ayarları"><Settings aria-hidden /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="space-y-4">
        <Button asChild variant="outline" size="sm" className="w-full">
          <Link href="/admin/tema">Tema yönetimi</Link>
        </Button>
        <div className="space-y-1">
          <Label htmlFor="sidebar-locale">{t('admin.sidebar.preferences.language')}</Label>
          <Select value={locale || 'tr'} onValueChange={(value) => {
            setLocale(value);
            void persistPreference('admin_locale', value);
            saveAdminConfig();
          }}>
            <SelectTrigger id="sidebar-locale" size="sm" className="w-full">
              <SelectValue placeholder={t('admin.sidebar.preferences.languagePlaceholder')} />
            </SelectTrigger>
            <SelectContent>{ADMIN_LOCALE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}</SelectContent>
          </Select>
        </div>
      </PopoverContent>
    </Popover>
  );
}
