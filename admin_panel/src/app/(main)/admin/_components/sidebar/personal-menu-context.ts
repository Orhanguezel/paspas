'use client';

import { createContext, useContext } from 'react';
import type { NavGroup, NavMainItem } from '@/navigation/sidebar/sidebar-items';

export const PersonalMenuContext = createContext<{
  groups: NavGroup[];
  favorites: NavMainItem[];
  visibleGroups: NavGroup[];
  favoriteKeys: string[];
  openEditor: () => void;
  toggleFavorite: (key: string) => void;
} | null>(null);

export function usePersonalMenu() {
  const context = useContext(PersonalMenuContext);
  if (!context) throw new Error('PersonalMenuProvider gerekli');
  return context;
}
