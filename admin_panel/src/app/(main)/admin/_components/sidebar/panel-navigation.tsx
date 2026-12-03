'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Grid2X2, Search, Settings2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { MenuSymbol } from '@/lib/panel-theme/icons/menu-symbol';
import { usePanelTheme } from '@/lib/panel-theme/provider';
import { panelDesignValue } from '@panel-theme/admin-theme-design';
import type { NavGroup, NavMainItem } from '@/navigation/sidebar/sidebar-items';
import { usePersonalMenu } from './personal-menu-context';

const desktopHref = '/admin/masaustu';

function GroupMenus({ groups, rail = false }: { groups: readonly NavGroup[]; rail?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerOpen = useRef(false);
  const { resolved, shell, firmaBulmaPrism } = usePanelTheme();
  const pathname = usePathname();
  const closeDelay = Number(panelDesignValue(resolved.theme.design, 'motion.hoverClose', resolved.mode));
  const cancelClose = () => { if (closeTimer.current) clearTimeout(closeTimer.current); };
  const scheduleClose = () => { cancelClose(); closeTimer.current = setTimeout(() => setOpen(null), closeDelay); };
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  return groups.map((group) => {
    const name = group.label ?? 'Bölümler';
    return (
      <Popover key={group.id} open={open === group.id} onOpenChange={(value) => { cancelClose(); setOpen(value ? group.id : null); }}>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size={rail ? 'icon' : 'sm'} aria-label={name} title={rail ? name : undefined}
            className={rail ? 'panel-rail-trigger' : undefined}
            data-route-active={firmaBulmaPrism && group.items.some(item => item.url === pathname || item.subItems?.some(sub => sub.url === pathname)) || undefined}
            onPointerEnter={rail ? (event) => {
              if (event.pointerType !== 'mouse') return;
              cancelClose();
              pointerOpen.current = true;
              setOpen(group.id);
            } : undefined}
            onPointerLeave={rail ? scheduleClose : undefined}
            onKeyDown={rail ? () => { pointerOpen.current = false; } : undefined}>
            {firmaBulmaPrism && !rail && name}
            <MenuSymbol icon={group.icon} menuKey={group.menuKey} size={firmaBulmaPrism ? rail ? 25 : 13 : undefined} />
            {!firmaBulmaPrism && !rail && name}
          </Button>
        </PopoverTrigger>
        <PopoverContent side={rail ? (shell.sidebarSide === 'right' ? 'left' : 'right') : 'bottom'} align="start"
          className="max-h-[80dvh] overflow-auto"
          onOpenAutoFocus={rail ? (event) => { if (pointerOpen.current) event.preventDefault(); } : undefined}
          onPointerEnter={rail ? cancelClose : undefined} onPointerLeave={rail ? scheduleClose : undefined}>
          {group.items.map((item) => (
            <div key={item.key} className="grid gap-1">
              <Link prefetch={false} href={item.url} className="panel-menu-link" onClick={() => setOpen(null)}>
                <MenuSymbol icon={item.icon} menuKey={item.key} /><span>{item.title}</span>
              </Link>
              {item.subItems?.filter((sub) => sub.url !== item.url).map((sub) => (
                <Link key={sub.url} prefetch={false} href={sub.url} className="panel-menu-link panel-menu-sub-link" onClick={() => setOpen(null)}>
                  <MenuSymbol icon={sub.icon} menuKey={sub.key} /><span>{sub.title}</span>
                </Link>
              ))}
            </div>
          ))}
        </PopoverContent>
      </Popover>
    );
  });
}

export function PanelNavigation({ groups, onCustomize }: { groups: readonly NavGroup[]; onCustomize: () => void }) {
  return (
    <nav data-panel-navigation="top" aria-label="Üst bölüm menüsü">
      <GroupMenus groups={groups} />
      <Button variant="outline" size="sm" onClick={onCustomize}>
        <MenuSymbol icon={Settings2} menuKey="personal-menu" />Kişisel menüm
      </Button>
    </nav>
  );
}

export function PrismRail() {
  const { resolved } = usePanelTheme();
  const menu = usePersonalMenu();
  if (resolved.theme.template !== 'desktop') return null;
  return (
    <nav className="panel-desktop-rail" aria-label="Masaüstü bölüm şeridi">
      <Link href={desktopHref} className="panel-rail-trigger" aria-label="Masaüstü" title="Masaüstü">
        <MenuSymbol icon={Grid2X2} menuKey="masaustu" size={26} />
      </Link>
      <GroupMenus groups={menu.groups} rail />
    </nav>
  );
}

export function PrismTopNavigation({ inHeader = false }: { inHeader?: boolean }) {
  const { resolved, firmaBulmaPrism } = usePanelTheme();
  const menu = usePersonalMenu();
  if (resolved.theme.template !== 'desktop' || firmaBulmaPrism !== inHeader) return null;
  return (
    <nav className="panel-top-navigation" aria-label="Bölüm menüsü">
      {!inHeader && <Link href={desktopHref} className="panel-menu-link">
        <MenuSymbol icon={Grid2X2} menuKey="masaustu" size={18} />Masaüstü
      </Link>}
      <GroupMenus groups={menu.groups} />
      {!inHeader && <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={menu.openEditor}>
        <MenuSymbol icon={Settings2} menuKey="personal-menu" size={18} />Menüyü düzenle
      </Button>}
    </nav>
  );
}

export function PrismMenuSearch() {
  const menu = usePersonalMenu();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase('tr');
  const results = term ? menu.groups.flatMap(group => group.items
    .flatMap(item => [{ url: item.url, title: item.title }, ...(item.subItems ?? [])])
    .filter(item => item.title.toLocaleLowerCase('tr').includes(term))) : [];
  const unique = [...new Map(results.map(item => [item.url, item])).values()];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="hidden lg:inline-flex" aria-label="Menüde ara">
          <MenuSymbol icon={Search} menuKey="desktop-search" size={18} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start">
        <Input aria-label="Menüde ara" placeholder="Bölüm veya sayfa adı" value={query} onChange={(event) => setQuery(event.target.value)} />
        {term && <div className="mt-2 max-h-80 overflow-y-auto">
          {unique.length ? unique.map(item => <Link key={item.url} href={item.url} className="panel-menu-link" onClick={() => setOpen(false)}>{item.title}</Link>)
            : <p className="p-2 text-sm text-muted-foreground">Eşleşen sayfa bulunamadı.</p>}
        </div>}
      </PopoverContent>
    </Popover>
  );
}

function DesktopTile({ item }: { item: NavMainItem }) {
  return (
    <Link prefetch={false} href={item.url} className="panel-desktop-tile">
      <MenuSymbol icon={item.icon} menuKey={item.key} size={52} />
      <span>{item.title}</span>
    </Link>
  );
}

export function PanelDesktop() {
  const menu = usePersonalMenu();
  const [query, setQuery] = useState('');
  const filter = query.trim().toLocaleLowerCase('tr');
  const matches = (item: NavMainItem) => item.title.toLocaleLowerCase('tr').includes(filter);
  const groups = menu.groups.map((group) => ({
    ...group, items: group.label?.toLocaleLowerCase('tr').includes(filter) ? group.items : group.items.filter(matches),
  })).filter((group) => group.items.length);
  const favorites = menu.favorites.filter(matches);

  return (
    <div className="panel-desktop" data-panel-desktop-launcher>
      <h1 className="sr-only">Masaüstü</h1>
      <label className="panel-desktop-search">
        <MenuSymbol icon={Search} menuKey="desktop-search" size={22} />
        <Input aria-label="Masaüstünde menü ara" placeholder="Erişiminiz olan bölümlerde ara…" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <section className="panel-desktop-group">
        <div className="flex flex-wrap items-center justify-center gap-4">
          <h2 className="font-semibold">Kısayollarım</h2>
          <Button type="button" variant="ghost" size="sm" onClick={menu.openEditor}>
            <MenuSymbol icon={Settings2} menuKey="personal-menu" size={18} />Menüyü düzenle
          </Button>
        </div>
        <div className="panel-desktop-tiles">{favorites.map((item) => <DesktopTile item={item} key={item.key} />)}</div>
        {!favorites.length && <p className="text-center text-sm">{filter ? 'Eşleşen kısayol bulunamadı.' : 'Menüyü düzenle ile kısayol ekleyebilirsiniz.'}</p>}
      </section>
      <div className="panel-desktop-groups">
        {groups.map((group) => (
          <section className="panel-desktop-group" key={group.key}>
            <h2 className="font-semibold">{group.label ?? 'Diğer'}</h2>
            <div className="panel-desktop-tiles">{group.items.map((item) => <DesktopTile item={item} key={item.key} />)}</div>
          </section>
        ))}
      </div>
      {!groups.length && <p role="status" className="panel-desktop-group mt-4">Eşleşen bölüm bulunamadı.</p>}
    </div>
  );
}
