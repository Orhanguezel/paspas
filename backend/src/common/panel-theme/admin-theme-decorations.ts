// Preserves the existing light dashboard while making its formerly inline colours editable.
export const PANEL_DECORATION_DEFAULTS = {
  'dashboard-action': '#ffe17b', 'dashboard-on-action': '#172238', 'dashboard-action-border': '#ffd452',
  'dashboard-focus': '#376ddf', 'dashboard-shadow': '#132f5c05', 'dashboard-edit-line': '#8ba6cc',
  'dashboard-error-border': '#e8af51', 'dashboard-error-soft': '#fff7df', 'dashboard-error-ink': '#785010',
  'dashboard-hero-text': '#122236', 'dashboard-photo-button': '#ffffffe8',
  'dashboard-company-soft': '#fff3cb', 'dashboard-company-ink': '#a17b13',
  'dashboard-employee-soft': '#e7f1ff', 'dashboard-employee-ink': '#2768cb',
  'dashboard-success-soft': '#e7f7ee', 'dashboard-success-ink': '#2b9265',
  'dashboard-finance-soft': '#f1eaff', 'dashboard-finance-ink': '#8554c4',
  'dashboard-complete': '#4abb80', 'dashboard-pending': '#f4bb46',
  'dashboard-date-soft': '#fff4c6', 'dashboard-date-ink': '#8b6817',
  'dashboard-status-soft': '#e7f1ff', 'dashboard-status-ink': '#275aab',
  'dashboard-quick': '#ffda65', 'dashboard-on-quick': '#182332', 'dashboard-edit-border': '#a9bbd5',
  'dashboard-safety': '#172c51', 'dashboard-on-safety': '#ffffff',
  'dashboard-document': '#c99517', 'dashboard-visit': '#42a878', 'dashboard-read': '#8394ad', 'dashboard-unread': '#c7910c',
  'dashboard-hero-start': 'rgba(240,248,255,.94)', 'dashboard-hero-middle': 'rgba(242,248,255,.68)', 'dashboard-hero-end': 'rgba(245,249,255,.12)',
} as const;
export function panelDecorationRoles(colors: Record<string, string>): Record<keyof typeof PANEL_DECORATION_DEFAULTS, string> {
  return { 'dashboard-action': colors.primary, 'dashboard-on-action': colors['primary-foreground'], 'dashboard-action-border': colors.border, 'dashboard-focus': colors.ring, 'dashboard-shadow': colors.border, 'dashboard-edit-line': colors.border,
    'dashboard-error-border': colors['state-warning-border'], 'dashboard-error-soft': colors['state-warning-soft'], 'dashboard-error-ink': colors['state-warning'], 'dashboard-hero-text': colors.foreground, 'dashboard-photo-button': colors.card,
    'dashboard-company-soft': colors['state-warning-soft'], 'dashboard-company-ink': colors['state-warning'], 'dashboard-employee-soft': colors['state-info-soft'], 'dashboard-employee-ink': colors['state-info'], 'dashboard-success-soft': colors['state-success-soft'], 'dashboard-success-ink': colors['state-success'], 'dashboard-finance-soft': colors.accent, 'dashboard-finance-ink': colors.primary,
    'dashboard-complete': colors['state-success'], 'dashboard-pending': colors['state-warning'], 'dashboard-date-soft': colors['state-warning-soft'], 'dashboard-date-ink': colors['state-warning'], 'dashboard-status-soft': colors['state-info-soft'], 'dashboard-status-ink': colors['state-info'], 'dashboard-quick': colors.primary, 'dashboard-on-quick': colors['primary-foreground'], 'dashboard-edit-border': colors.border, 'dashboard-safety': colors.primary, 'dashboard-on-safety': colors['primary-foreground'], 'dashboard-document': colors['state-warning'], 'dashboard-visit': colors['state-success'], 'dashboard-read': colors['muted-foreground'], 'dashboard-unread': colors['state-warning'], 'dashboard-hero-start': colors.card, 'dashboard-hero-middle': colors.muted, 'dashboard-hero-end': colors.background };
}
