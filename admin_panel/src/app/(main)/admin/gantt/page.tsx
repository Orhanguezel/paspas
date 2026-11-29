import { ProductionNavigation } from "../_components/production-navigation";
import GanttClient from './_components/gantt-client';

export default function Page() {
  return <><ProductionNavigation view="gantt" /><GanttClient /></>;
}
