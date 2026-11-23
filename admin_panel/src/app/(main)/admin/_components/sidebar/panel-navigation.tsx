'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { MenuSymbol } from '@/lib/panel-theme/icons/menu-symbol';
import type { NavGroup } from '@/navigation/sidebar/sidebar-items';

export function PanelNavigation({ groups, template, onCustomize }: {
  groups: readonly NavGroup[];
  template: 'top' | 'desktop';
  onCustomize: () => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const desktop = template === 'desktop';
  return (
    <nav data-panel-navigation={template} aria-label={desktop ? 'Masaüstü bölüm şeridi' : 'Üst bölüm menüsü'}>
      {groups.map((group) => (
        <Popover key={group.id} open={open === group.id} onOpenChange={(value) => setOpen(value ? group.id : null)}>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" aria-label={group.label ?? 'Bölümler'} className="justify-start">
              <MenuSymbol icon={group.items[0]?.icon} menuKey={group.items[0]?.key ?? 'dashboard'} />
              <span>{group.label ?? 'Bölümler'}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent side={desktop ? 'right' : 'bottom'} align="start" className="max-h-[70dvh] overflow-auto">
            {group.items.map((item) => (
              <div key={item.key} className="grid gap-1">
                <Link prefetch={false} href={item.url} className="flex items-center gap-2 rounded-md p-2 text-sm hover:bg-accent" onClick={() => setOpen(null)}>
                  <MenuSymbol icon={item.icon} menuKey={item.key} />
                  <span>{item.title}</span>
                </Link>
                {item.subItems?.filter((sub) => sub.url !== item.url).map((sub) => (
                  <Link key={sub.url} prefetch={false} href={sub.url} className="rounded-md p-2 pl-8 text-sm hover:bg-accent" onClick={() => setOpen(null)}>
                    {sub.title}
                  </Link>
                ))}
              </div>
            ))}
          </PopoverContent>
        </Popover>
      ))}
      <Button variant="outline" size="sm" onClick={onCustomize}>Kişisel menüm</Button>
    </nav>
  );
}
