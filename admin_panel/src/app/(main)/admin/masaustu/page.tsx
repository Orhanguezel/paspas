import type { Metadata } from 'next';
import { PanelDesktop } from '../_components/sidebar/panel-navigation';

export const metadata: Metadata = { title: 'Masaüstü' };

export default function AdminDesktopPage() {
  return <PanelDesktop />;
}
