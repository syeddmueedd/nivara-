"use client";

import { useState } from "react";
import { PIPELINE_STEPS } from "@/lib/constants";
import { Reveal } from "@/components/motion/reveal";

/**
 * "How it works", told two ways depending on space.
 *
 * On a narrow viewport every step is simply a full card, revealed as it
 * scrolls into view — nothing to operate, nothing to miss.
 *
 * On a wide viewport it becomes a real `tablist`: click, or move focus with
 * the arrow keys, and the active step expands while the others recede. This
 * is the "slide" interaction from the brief, built on the ARIA tab pattern
 * rather than a bespoke carousel, so keyboard and screen-reader users get the
 * same control a mouse user does — nothing here is hover-only.
 */
export function PipelineSlider() {
  const [active, setActive] = useState(0);
  const count = PIPELINE_STEPS.length;

  function move(delta: number) {
    setActive((current) => (current + delta + count) % count);
  }

  return (
    <div>
      {/* -------------------------------------------------------- mobile/tablet */}
      <ol className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:hidden">
        {PIPELINE_STEPS.map((step, index) => (
          // Reveal wraps the <li>'s content, not the <li> itself — an <ol>
          // only permits <li> as a direct child, and Reveal renders its own
          // wrapping element.
          <li
            key={step.title}
            className="h-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] transition-shadow hover:shadow-md hover:shadow-slate-900/[0.06]"
          >
            <Reveal mode="scroll" index={index} staggerMs={90}>
              <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 font-mono text-sm font-semibold text-brand-700 ring-1 ring-inset ring-brand-100">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-4 text-base font-semibold text-slate-900">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.body}</p>
            </Reveal>
          </li>
        ))}
      </ol>

      {/* --------------------------------------------------------------- desktop */}
      <Reveal mode="scroll" className="mt-12 hidden lg:block">
        <div role="tablist" aria-label="How NIVARA works, by step" className="flex gap-2">
          {PIPELINE_STEPS.map((step, index) => {
            const isActive = active === index;
            return (
              <button
                key={step.title}
                type="button"
                role="tab"
                id={`pipeline-tab-${index}`}
                aria-selected={isActive}
                aria-controls={`pipeline-panel-${index}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActive(index)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowRight") {
                    event.preventDefault();
                    move(1);
                  } else if (event.key === "ArrowLeft") {
                    event.preventDefault();
                    move(-1);
                  }
                }}
                className={`flex-1 rounded-xl border px-4 py-3 text-left transition-all duration-300 ease-nivara ${
                  isActive
                    ? "border-brand-200 bg-brand-50"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`font-mono text-xs font-semibold ${
                    isActive ? "text-brand-700" : "text-slate-500"
                  }`}
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span
                  className={`mt-1 block text-sm font-medium ${
                    isActive ? "text-slate-900" : "text-slate-600"
                  }`}
                >
                  {step.title}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-brand-500 transition-all duration-300 ease-nivara"
            style={{ width: `${((active + 1) / count) * 100}%` }}
          />
        </div>

        {PIPELINE_STEPS.map((step, index) => (
          <div
            key={step.title}
            role="tabpanel"
            id={`pipeline-panel-${index}`}
            aria-labelledby={`pipeline-tab-${index}`}
            hidden={active !== index}
            className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm shadow-slate-900/[0.03]"
          >
            <p className="text-xl font-semibold tracking-tight text-slate-900">{step.title}</p>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600">{step.body}</p>
          </div>
        ))}
      </Reveal>
    </div>
  );
}
