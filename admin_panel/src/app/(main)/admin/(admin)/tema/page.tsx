import type { Metadata } from 'next';
import { ThemeEditor } from './theme-editor';

export const metadata: Metadata = { title: 'Tema Yönetimi' };

export default function PanelThemePage() {
  return <ThemeEditor />;
}
