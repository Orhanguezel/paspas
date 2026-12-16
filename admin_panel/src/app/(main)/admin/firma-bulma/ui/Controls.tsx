import type { ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, HTMLAttributes, TableHTMLAttributes, ReactNode, Ref } from 'react';

/** Native behavior and refs are preserved; visual state belongs to controls.css. */
export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }) {
  return <button data-ui-control="button" className={className} {...props} />;
}
export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input data-ui-control="input" className={className} {...props} />;
}
export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) {
  return <select data-ui-control="select" className={className} {...props} />;
}
export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea data-ui-control="textarea" className={className} {...props} />;
}
export function Table({ className = '', ...props }: TableHTMLAttributes<HTMLTableElement> & { ref?: Ref<HTMLTableElement> }) {
  return <table data-ui-table="shared" className={className} {...props} />;
}
export function PageShell({ className = '', ...props }: HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> }) {
  return <main data-ui-page="shared" className={`sunplex-erp-page-shell ${className}`} {...props} />;
}
export function SectionPanel({ className = '', ...props }: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> }) {
  return <div data-ui-section="shared" className={className} {...props} />;
}
export function FormField({ label, htmlFor, hint, error, children, className = '', group = false }: { group?: boolean; label: ReactNode; htmlFor?: string; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return <div data-ui-field="shared" className={`grid min-w-0 gap-1.5 text-sm text-sunplex-secondary ${className}`}><>{group?<><span className="font-semibold">{label}</span>{children}</>:htmlFor?<><label htmlFor={htmlFor} className="font-semibold">{label}</label>{children}</>:<label className="grid min-w-0 gap-1.5"><span className="font-semibold">{label}</span>{children}</label>}</>{hint ? <span className="text-xs text-sunplex-muted-content">{hint}</span> : null}{error ? <span role="alert" className="text-xs text-sunplex-danger-ink">{error}</span> : null}</div>;
}
