'use client';

import Link from 'next/link';
import { useState } from 'react';

import { LayoutGrid } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { usePanelTheme } from '@/lib/panel-theme/provider';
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
  const { shell } = usePanelTheme();
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [query, setQuery] = useState('');
  const search = query.trim().toLocaleLowerCase('tr');
  const links = desktop && launcherOpen ? [...new Map(groups.flatMap((group) => group.items.map((item) => [item.url, item] as const))).values()]
    .filter((item) => item.title.toLocaleLowerCase('tr').includes(search)) : [];
  return (
    <nav data-panel-navigation={template} aria-label={desktop ? 'Masaüstü bölüm şeridi' : 'Üst bölüm menüsü'}>
      {desktop && shell.desktopNavigation === 'launcher' && (
        <Dialog open={launcherOpen} onOpenChange={setLauncherOpen}>
          <DialogTrigger asChild><Button type="button" variant="outline"><LayoutGrid aria-hidden />Masaüstü</Button></DialogTrigger>
          <DialogContent className="max-h-svh overflow-auto sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>Masaüstü</DialogTitle>
              <DialogDescription>Erişebildiğiniz panel bölümlerinden birini açın.</DialogDescription>
            </DialogHeader>
            <Input aria-label="Bölüm ara" placeholder="Bölüm ara" value={query} onChange={(event) => setQuery(event.target.value)} />
            <div className="grid gap-2 sm:grid-cols-3">
              {links.map((item) => (
                <Button asChild key={item.url} variant="outline" className="justify-start">
                  <Link href={item.url} onClick={() => setLauncherOpen(false)}><MenuSymbol icon={item.icon} menuKey={item.key} />{item.title}</Link>
                </Button>
              ))}
            </div>
            {!links.length && <p className="text-sm text-muted-foreground">Eşleşen bölüm bulunamadı.</p>}
          </DialogContent>
        </Dialog>
      )}
      {groups.map((group) => (
        <Popover key={group.id} open={open === group.id} onOpenChange={(value) => setOpen(value ? group.id : null)}>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" aria-label={group.label ?? 'Bölümler'} className="justify-start">
              <MenuSymbol icon={group.items[0]?.icon} menuKey={group.items[0]?.key ?? 'dashboard'} />
              <span>{group.label ?? 'Bölümler'}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent side={desktop ? (shell.sidebarSide === 'left' ? 'right' : 'left') : 'bottom'} align="start" className="max-h-[70dvh] overflow-auto">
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
