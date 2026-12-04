import React, { useState } from "react";
import { Link } from "react-router-dom";
import { EyeIcon, EyeSlashIcon, XMarkIcon } from "@heroicons/react/24/outline";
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
  const soft = useSoftUi();
  const [shown, setShown] = useState(false);
  const canReveal = type === "password" && !soft;

  const input = (
    <input
      type={canReveal && shown ? "text" : type}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      minLength={minLength}
      inputMode={inputMode}
      className="input"
      required={required}
    />
  );

  return (
    <div className="block">
      <label>
        <span className="field-label flex items-center justify-between gap-2">
          <span>{label}</span>
          {action}
        </span>
        {!canReveal && input}
      </label>
      {canReveal && (
        <div className="auth-input-group">
          {React.cloneElement(input, { "aria-label": label })}
          <button
            type="button"
            className="auth-reveal"
            onClick={() => setShown((value) => !value)}
            aria-label={shown ? "Hide password" : "Show password"}
            aria-pressed={shown}
          >
            {shown ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
          </button>
        </div>
      )}
    </div>
  );
}

export function AuthAlert({ tone, children, onClose }) {
  const classes =
    tone === "success"
      ? "border-[#b7dcc8] bg-[#d1e7dd] text-[#0f5132]"
      : tone === "info"
        ? "border-[#b7dcc8] bg-[#d1e7dd] text-[#0f5132]"
        : "border-[#f1aeb5] bg-[#f8d7da] text-[#842029]";

  return (
    <div role={tone === "error" ? "alert" : "status"} className={`auth-alert mb-5 flex items-start gap-3 rounded-md border px-4 py-3.5 ${classes}`}>
      <div className="min-w-0 flex-1">{children}</div>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Dismiss" className="-mr-1 shrink-0 rounded p-0.5 opacity-60 hover:opacity-100">
          <XMarkIcon className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

export default function AuthLayout({
  heroTitle,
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
            <p className="mt-4 text-2xl font-extrabold tracking-tight">{heroTitle || "SoluSphere"}</p>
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
    <div className="auth-page tech-surface relative min-h-screen overflow-hidden">
      <TechBackground variant="hero" className="fixed inset-0" />

      <div className="relative z-10 flex min-h-screen w-full items-center justify-center px-4 py-8 sm:px-6">
        <div className="w-full min-w-0 max-w-[25rem]">
          {backLink && (
            <Link
              to={backLink.to}
              className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-200 hover:text-white"
            >
              {backLink.label}
            </Link>
          )}

          <div className="auth-card">
            <div className="mb-7 flex items-center justify-center gap-2.5">
              <img src="/icon.png" alt="" className="h-11 w-11 object-contain" />
              <span className="auth-wordmark">SoluSphere</span>
            </div>
            {heroTitle && (
              <div className="mb-6 text-center">
                <h1 className="text-xl font-semibold text-heading">{heroTitle}</h1>
                {heroSubtitle && <p className="mt-1 text-sm text-label">{heroSubtitle}</p>}
              </div>
            )}
            {title && !heroTitle && <h1 className="sr-only">{title}</h1>}
            {children}
          </div>

          <div className="tech-footer">{footer}</div>
        </div>
      </div>
    </div>
  );
}
