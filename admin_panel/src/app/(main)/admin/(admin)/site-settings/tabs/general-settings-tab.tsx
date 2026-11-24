import Link from 'next/link';
import { ArrowRight, Building2, ContactRound } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { settingDetailPath } from '@/navigation/settings-routes';

const companySettings = [
  {
    title: 'Firma profili',
    description: 'Ticari unvanı, adresi ve belgelerde kullanılan firma bilgilerini düzenleyin.',
    href: '/admin/firma-kurulumu#profil',
    icon: Building2,
  },
  {
    title: 'Panel iletişim bilgileri',
    description: 'Panelde kullanılan telefon, e-posta, adres ve WhatsApp bilgilerini düzenleyin.',
    href: settingDetailPath('contact_info', '*', 'general'),
    icon: ContactRound,
  },
];

export function GeneralSettingsTab() {
  return (
    <div className="space-y-3">
      {companySettings.map(({ title, description, href, icon: Icon }) => (
        <Card key={href} className="py-4">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 px-4 sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                <Icon aria-hidden="true" className="size-4" />
              </span>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">{title}</h3>
                <p className="text-sm text-muted-foreground">{description}</p>
              </div>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href={href} prefetch={false} aria-label={`${title} düzenle`}>
                Düzenle <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
