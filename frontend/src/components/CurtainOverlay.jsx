export function CurtainOverlay({
  phase,
  mode,
  label,
  transitionId,
  durations,
}) {
  if (phase === 'idle') return null

  const isReduced = mode === 'reduced'
  const overlayClass = [
    'o-curtain-overlay',
    `is-${phase}`,
    isReduced ? 'is-reduced' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      key={transitionId}
      className={overlayClass}
      aria-hidden="true"
      style={{
        '--curtain-cover-ms': `${durations.coverMs}ms`,
        '--curtain-hold-ms': `${durations.holdMs}ms`,
        '--curtain-reveal-ms': `${durations.revealMs}ms`,
      }}
    >
      <div className="o-curtain-panel">
        {!isReduced && (
          <svg
            className="o-curtain-arc is-top"
            viewBox="0 0 1440 80"
            preserveAspectRatio="none"
            focusable="false"
            aria-hidden="true"
          >
            <path d="M0 80 Q720 -36 1440 80 L1440 80 L0 80 Z" />
          </svg>
        )}

        {!isReduced && (
          <div className="o-curtain-label-wrap">
            <div className="o-curtain-mask">
              <span className="o-curtain-title">{label}</span>
            </div>
            <span className="o-curtain-line" aria-hidden="true" />
          </div>
        )}

        {!isReduced && (
          <svg
            className="o-curtain-arc is-bottom"
            viewBox="0 0 1440 80"
            preserveAspectRatio="none"
            focusable="false"
            aria-hidden="true"
          >
            <path d="M0 0 L1440 0 Q720 116 0 0 Z" />
          </svg>
        )}
      </div>
    </div>
  )
}
