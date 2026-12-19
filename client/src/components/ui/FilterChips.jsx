// Single-choice filter tabs used by list screens. Keyboard users get the same
// control as touch users; the selected tab is announced with aria-pressed.
// Square underline tabs, no pill shapes. Options are strings or
// { value, label, count } objects when a count sits beside the label.
export default function FilterChips({ label, options, value, onChange, className = '' }) {
  const normalized = options.map((option) =>
    typeof option === 'string' ? { value: option, label: option } : option
  );

  return (
    <div
      role="group"
      aria-label={label}
      className={`flex flex-wrap items-center gap-x-5 border-b border-line ${className}`}
    >
      {normalized.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            aria-label={
              option.count !== undefined ? `${option.label}: ${option.count}` : undefined
            }
            onClick={() => onChange(option.value)}
            className={[
              '-mb-px inline-flex min-h-[44px] items-center gap-1.5 border-b-2 px-0.5 pb-1.5 pt-1.5 text-[0.82rem] font-medium',
              'transition-colors duration-150',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
              active
                ? 'border-brand text-brand'
                : 'border-transparent text-muted hover:border-line-strong hover:text-ink'
            ].join(' ')}
          >
            {option.label}
            {option.count !== undefined ? (
              <span
                className={`text-[0.72rem] font-medium tabular-nums ${
                  active ? 'text-brand/80' : 'text-muted'
                }`}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
