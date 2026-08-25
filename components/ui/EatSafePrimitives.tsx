import React from "react";

export type EatSafeTheme = "day" | "night";
export type SafetyStatus = "safe" | "caution" | "danger";

export function Card({ flush = false, className = "", children, ...rest }: React.HTMLAttributes<HTMLDivElement> & { flush?: boolean }) {
  return <div className={`es-card${flush ? " es-card--flush" : ""}${className ? ` ${className}` : ""}`} {...rest}>{children}</div>;
}

export function Button({ variant = "primary", icon, className = "", children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost"; icon?: React.ReactNode }) {
  return <button className={`es-btn es-btn--${variant}${className ? ` ${className}` : ""}`} {...rest}>{icon}{children}</button>;
}

export function StatusBadge({ status, label, icon }: { status: SafetyStatus; label: string; icon?: React.ReactNode }) {
  return <span className={`es-badge es-badge--${status}`}>{icon}{label}</span>;
}

export function AllergenChip({ name, icon }: { name: string; icon?: React.ReactNode }) {
  return <span className="es-chip">{icon && <span className="es-chip__dot">{icon}</span>}{name}</span>;
}

export function IconTile({ tone = "primary", children }: { tone?: "primary" | "accent" | "cool"; children: React.ReactNode }) {
  return <span className={`es-tile es-tile--${tone}`}>{children}</span>;
}

export interface EatSafeStep {
  icon: React.ReactNode;
  label: string;
  tone?: "primary" | "accent" | "cool";
}

export function StepIndicator({ steps }: { steps: EatSafeStep[] }) {
  return <div className="es-steps">{steps.map((step, index) => <React.Fragment key={`${step.label}-${index}`}><div className="es-step"><IconTile tone={step.tone ?? (["primary", "accent", "cool"] as const)[index % 3]}>{step.icon}</IconTile><span className="es-step__num">{index + 1}</span><span className="es-step__label">{step.label}</span></div>{index < steps.length - 1 && <span className="es-steps__line" aria-hidden="true" />}</React.Fragment>)}</div>;
}

export function MenuRow({ thumb, title, description, status, statusLabel, allergens = [], onClick }: { thumb: React.ReactNode; title: string; description: string; status: SafetyStatus; statusLabel: string; allergens?: string[]; onClick?: () => void }) {
  return <button className="es-row" type="button" onClick={onClick} disabled={!onClick}><span className="es-row__thumb">{thumb}</span><span className="es-row__body"><span className="es-row__title">{title} <StatusBadge status={status} label={statusLabel} /></span><span className="es-row__desc">{description}</span>{allergens.length > 0 && <span className="es-row__chips">{allergens.map((allergen) => <AllergenChip key={allergen} name={allergen} />)}</span>}</span></button>;
}
