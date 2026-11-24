import { expect, test } from 'bun:test';

import { createPanelCatalog } from './admin-theme';
import { compilePanelContrast, panelContrast } from './admin-theme-contrast';

test('translucent info labels remain readable over the Brutalist dark card', () => {
  const colors = createPanelCatalog().themes.brutalist.modes.dark!.colors;
  const variables = compilePanelContrast(colors, 'dark');
  const ink = variables['--panel-info-soft-ink'];

  for (const backdrop of [colors.background, colors.card, colors.popover]) {
    expect(panelContrast(ink, colors['state-info-soft'], backdrop)).toBeGreaterThanOrEqual(4.5);
  }
});
