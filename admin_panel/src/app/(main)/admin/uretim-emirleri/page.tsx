import { ProductionNavigation } from "../_components/production-navigation";
import UretimEmirleriClient from './_components/uretim-emirleri-client';

export default function Page() {
  return <><ProductionNavigation view="orders" /><UretimEmirleriClient /></>;
}
