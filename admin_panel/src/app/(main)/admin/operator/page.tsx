import OperatorClient from './_components/operator-client';
import OperationalSwitchLink from '../_components/operational-switch-link';

export default async function Page({ searchParams }: { searchParams: Promise<{ gorunum?: string }> }) {
  const { gorunum } = await searchParams;
  return <><OperationalSwitchLink/><OperatorClient ekstruzyon={gorunum === "ekstruzyon"} /></>;
}
