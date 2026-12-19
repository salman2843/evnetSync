import ChoiceFilter from '../ui/ChoiceFilter.jsx';
import { ACTION_FILTERS } from '../../lib/actionFilters.js';

// Underline tabs on a wide screen, one native select on a phone. The counts
// ride along in both so mobile gets the same information without two tab rows.
export default function ActionFilters({ value, onChange, counts }) {
  return (
    <ChoiceFilter
      id="action-filter"
      label="Show"
      options={ACTION_FILTERS.map((filter) => ({
        value: filter.id,
        label: filter.label,
        count: counts[filter.id] || 0
      }))}
      value={value}
      onChange={onChange}
      className="w-full sm:w-auto"
    />
  );
}
