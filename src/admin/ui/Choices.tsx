import { useId } from 'react';

/** One choice of a few, each with a word on what it means. */
export default function Choices<T extends string>({ legend, value, onChange, choices }: {
  legend: string;
  value: T;
  onChange: (value: T) => void;
  choices: { id: T; label: string; hint?: string }[];
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="pb-1.5 text-sm font-semibold">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {choices.map(choice => (
          <label key={choice.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-forest/25 px-3 py-2.5 text-sm hover:border-forest/50 has-checked:border-forest has-checked:bg-mint has-focus-visible:outline-2 has-focus-visible:outline-forest">
            <input type="radio" name={name} checked={value === choice.id} onChange={() => onChange(choice.id)} className="mt-0.5 size-4 shrink-0 accent-forest" />
            <span><span className="font-semibold">{choice.label}</span>{choice.hint && <><br /><span className="text-ink-soft">{choice.hint}</span></>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
