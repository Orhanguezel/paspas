import { Card } from '@/components/ui/card';

import type { PageContent } from './api';

export function PanelPageContent({ content }: { content: PageContent }) {
  return (
    <article className="mx-auto max-w-4xl space-y-5 break-words">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">{content.title}</h1>
        {content.description && <p className="whitespace-pre-wrap text-muted-foreground">{content.description}</p>}
      </header>
      {content.sections.map((section, index) => (
        <Card key={index} className="gap-3 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">{section.title}</h2>
          <p className="whitespace-pre-wrap">{section.text}</p>
        </Card>
      ))}
    </article>
  );
}
