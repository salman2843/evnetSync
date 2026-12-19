import FilterChips from './FilterChips.jsx';
import Select from './Select.jsx';

// Tabs on a wide screen, a native select on a phone. The planner gets the same
// choice either way, but mobile spends one compact row instead of two tab rows.
// Only one branch is displayed, so only one is in the tab order.
// Options are strings or { value, label, count } objects; a count appears in
// both the tabs and the select option label.
export default function ChoiceFilter({ id, label, options, value, onChange, className = '' }) {
  const normalized = options.map((option) =>
    typeof option === 'string' ? { value: option, label: option } : option
  );
  const current = normalized.find((option) => option.value === value) || normalized[0];

  return (
    <div className={className}>
      <Select
        id={id}
        label={label}
        value={current?.value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        className="sm:hidden"
      >
        {normalized.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
            {option.count !== undefined ? ` (${option.count})` : ''}
          </option>
        ))}
      </Select>

      <div className="hidden sm:flex sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2">
        <span className="shrink-0 text-[0.68rem] font-medium uppercase tracking-[0.14em] text-muted">
          {label}
        </span>
        <FilterChips
          label={label}
          options={normalized}
          value={current?.value}
          onChange={onChange}
        />
      </div>
    </div>
  );
}
