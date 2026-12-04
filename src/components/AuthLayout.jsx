import React from "react";
import { Link } from "react-router-dom";
import TechBackground from "./TechBackground";
import { useSoftUi } from "../utils/softUi";

export function AuthField({
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  minLength,
  required = true,
  inputMode,
  action,
}) {
  return (
    <label className="block">
      <span className="field-label flex items-center justify-between gap-2">
        <span>{label}</span>
        {action}
      </span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        minLength={minLength}
        inputMode={inputMode}
        className="input"
        required={required}
      />
    </label>
  );
}

export function AuthAlert({ tone, children }) {
  const classes =
    tone === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : tone === "info"
        ? "border-[#c5e7ef] bg-[#f3fbfd] text-[#026d84]"
        : "border-rose-200 bg-rose-50 text-rose-800";

  return (
    <div className={`mb-4 rounded-md border p-3 text-sm font-medium ${classes}`}>
      {children}
    </div>
  );
}

export default function AuthLayout({
  heroTitle = "SoluSphere",
  heroSubtitle,
  title,
  children,
  backLink,
  footer,
}) {
  const soft = useSoftUi();

  if (soft) {
    return (
      <div className="soft-auth">
        <div className="soft-auth-panel">
          {backLink && (
            <Link to={backLink.to} className="soft-link mb-4 inline-flex min-h-11 items-center text-sm">
              {backLink.label}
            </Link>
          )}
          <div className="mb-7 flex flex-col items-center text-center">
            <span className="soft-auth-logo">
              <img src="/icon.png" alt="" className="h-10 w-10 object-contain" />
            </span>
            <p className="mt-4 text-2xl font-extrabold tracking-tight">{heroTitle}</p>
            {heroSubtitle && <p className="mt-1 text-xs font-medium text-label">{heroSubtitle}</p>}
          </div>
          {title && <h1 className="sr-only">{title}</h1>}
          {children}
          {footer}
        </div>
      </div>
    );
  }

  return (
    <div className="tech-surface relative min-h-screen overflow-hidden">
      <TechBackground variant="hero" className="fixed inset-0" />

      <div className="relative z-10 flex min-h-screen w-full items-center justify-center px-4 py-8 sm:px-6">
        <div className="w-full min-w-0 max-w-md">
          {backLink && (
            <Link
              to={backLink.to}
              className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-200 hover:text-white"
            >
              {backLink.label}
            </Link>
          )}

          <div className="auth-glass">
            <div className="mb-5 flex items-center gap-3">
              <span className="auth-logo">
                <img src="/icon.png" alt="" className="h-6 w-6 object-contain" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-base font-bold text-heading">{heroTitle}</div>
                {heroSubtitle && <div className="truncate text-[11px] font-medium text-label">{heroSubtitle}</div>}
              </div>
            </div>
            {title && <h1 className="mb-4 text-xl font-bold text-heading">{title}</h1>}
            {children}
          </div>

          <div className="tech-footer">{footer}</div>
        </div>
      </div>
    </div>
  );
}
