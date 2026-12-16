import {Suspense} from 'react';
import WorkRulesClient from './_components/work-rules-client';
export default function Page(){return <Suspense fallback={<p>Çalışma düzeni yükleniyor…</p>}><WorkRulesClient/></Suspense>;}
