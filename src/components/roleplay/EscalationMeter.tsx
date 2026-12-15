"use client";

import {
  ESCALATION_LABELS,
  ESCALATION_STAGES,
  type EscalationPublic,
  type EscalationStage,
} from "@/lib/escalationMeter";

type Props = {
  escalation: EscalationPublic | null;
};

/**
 * Tension/Trust strip for the Room 412 Phone — Stranger → Intimate → Room 412 Key.
 */
export function EscalationMeter({ escalation }: Props) {
  if (!escalation) return null;

  const activeIdx = ESCALATION_STAGES.indexOf(escalation.stage);

  return (
    <div
      className="border-b border-[rgba(232,184,125,0.08)] px-5 py-3"
      data-testid="escalation-meter"
      data-stage={escalation.stage}
      data-score={escalation.score}
    >
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="hush-eyebrow">Tension / Trust</p>
        <p className="text-[11px] text-[rgba(244,236,228,0.55)]">
          {escalation.pointsToNext === null
            ? escalation.fantasyDiscount
              ? "Fantasy credits discounted"
              : ESCALATION_LABELS[escalation.stage]
            : `${escalation.pointsToNext} to ${ESCALATION_LABELS[nextLabel(escalation.stage)]}`}
        </p>
      </div>

      <div
        className="relative mb-2.5 h-1.5 overflow-hidden rounded-full bg-[rgba(232,184,125,0.12)]"
        aria-hidden
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#8a3a4a] via-[#c47a4a] to-[#e8b87d] transition-[width] duration-500"
          style={{
            width: `${Math.round(overallFill(escalation) * 100)}%`,
          }}
        />
      </div>

      <ol className="m-0 flex list-none justify-between gap-1 p-0">
        {ESCALATION_STAGES.map((id, i) => {
          const reached = i <= activeIdx;
          return (
            <li
              key={id}
              className={`min-w-0 flex-1 text-center text-[10px] uppercase tracking-[0.14em] ${
                reached
                  ? "font-medium text-[#e8b87d]"
                  : "text-[rgba(244,236,228,0.35)]"
              }`}
              data-reached={reached ? "true" : "false"}
            >
              <span className="block truncate">{ESCALATION_LABELS[id]}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function nextLabel(stage: EscalationStage): EscalationStage {
  const i = ESCALATION_STAGES.indexOf(stage);
  return ESCALATION_STAGES[Math.min(i + 1, ESCALATION_STAGES.length - 1)]!;
}

/** Combined fill across the three stages for the bar. */
function overallFill(escalation: EscalationPublic): number {
  const idx = ESCALATION_STAGES.indexOf(escalation.stage);
  if (idx < 0) return 0;
  if (idx >= ESCALATION_STAGES.length - 1) return 1;
  const segment = 1 / (ESCALATION_STAGES.length - 1);
  return Math.min(1, idx * segment + escalation.fill * segment);
}
