import { Snowflake } from 'lucide-react';

interface Props {
  active: boolean;
  onToggle: (on: boolean) => void;
}

/** Small circular button, bottom-left below the feedback button, to switch the winter look on/off. */
export function WinterToggle({ active, onToggle }: Props) {
  const label = active ? 'Turn off winter mode' : 'Turn on winter mode';
  return (
    <button
      type="button"
      className="tw-ambient-toggle"
      onClick={() => onToggle(!active)}
      aria-pressed={active}
      aria-label={label}
      title={label}
    >
      <Snowflake className="w-4 h-4" />
    </button>
  );
}
