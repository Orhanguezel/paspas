import type { Metadata } from 'next';

import { PanelPagesEditor } from './panel-pages-editor';

export const metadata: Metadata = { title: 'Özel ERP Sayfaları' };

export default function PanelPages() {
  return <PanelPagesEditor />;
}
