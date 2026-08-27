"use client";

import React from "react";

export type EatSafeTheme = "day" | "night";
export type SafetyStatus = "safe" | "caution" | "danger";

/** 판정 도장의 상태. 데이터의 판정값과 별개로, 근거가 없을 때를 위한 unknown을 함께 둔다. */
export type VerdictTone = "safe" | "ask" | "avoid" | "unknown";

/**
 * 도형 아이콘. 색만으로 판정을 전달하면 적록색맹 사용자와 흑백 화면에서 구분이 사라지므로
 * 색 + 도형 + 텍스트 3중 인코딩의 가운데 축을 여기서 담당한다.
 */
const verdictMarks: Record<VerdictTone, string> = { safe: "●", ask: "▲", avoid: "✖", unknown: "?" };

export function Card({ flush = false, className = "", children, ...rest }: React.HTMLAttributes<HTMLDivElement> & { flush?: boolean }) {
  return <div className={`es-card${flush ? " es-card--flush" : ""}${className ? ` ${className}` : ""}`} {...rest}>{children}</div>;
}

export function Button({ variant = "primary", icon, className = "", children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost"; icon?: React.ReactNode }) {
  return <button className={`es-btn es-btn--${variant}${className ? ` ${className}` : ""}`} {...rest}>{icon}{children}</button>;
}

export function StatusBadge({ status, label, icon }: { status: SafetyStatus; label: string; icon?: React.ReactNode }) {
  return <span className={`es-badge es-badge--${status}`}>{icon}{label}</span>;
}

/**
 * 서비스 이름이 "먹어도돼"라서 판정을 픽셀 도장으로 찍는다. 브랜드의 대담함은 이 컴포넌트에만 쓴다.
 * 애니메이션은 결과가 그려질 때 1회만 돌고, prefers-reduced-motion에서는 전역 규칙이 끈다.
 */
export function VerdictStamp({ tone, label, size = "md" }: { tone: VerdictTone; label: string; size?: "md" | "lg" }) {
  return (
    <span className={`verdict-stamp verdict-stamp--${size}`} data-verdict={tone}>
      <span className="verdict-stamp__mark" aria-hidden="true">{verdictMarks[tone]}</span>
      <span className="verdict-stamp__label">{label}</span>
    </span>
  );
}

/**
 * 판단한 뒤에 궁금해지는 정보(L2)를 담는 접이식 섹션. 기본은 접힌 상태이고,
 * 헤더에 무엇이 들어있는지 요약을 노출한다. 정보를 지우는 게 아니라 기본 노출만 바꾼다.
 */
export function Disclosure({ id, summary, hint, defaultOpen = false, children }: { id: string; summary: string; hint?: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div className="es-disclosure" data-open={open ? "true" : "false"}>
      <button className="es-disclosure__trigger" type="button" id={`${id}-trigger`} aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen((current) => !current)}>
        <span className="es-disclosure__summary">{summary}{hint && <small>{hint}</small>}</span>
        <span className="es-disclosure__chevron" aria-hidden="true">›</span>
      </button>
      <div className="es-disclosure__panel" id={`${id}-panel`} role="group" aria-labelledby={`${id}-trigger`} hidden={!open}>{children}</div>
    </div>
  );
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
