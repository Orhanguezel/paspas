import IsYukleriClient from './_components/is-yukleri-client';
import { ProductionNavigation } from '../_components/production-navigation';

export default async function Page({ searchParams }: { searchParams: Promise<{ gorunum?: string }> }) {
  const board = (await searchParams).gorunum === 'pano';
  return <><ProductionNavigation view={board ? 'board' : 'list'} /><IsYukleriClient board={board} /></>;
}
