import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserRoundCheck, Loader2, CheckCircle2 } from 'lucide-react';
import { weakStudentsApi } from '../api/weak-students.api';

const MIN = 5;
const MAX = 90;

/** The school-wide percentage below which a student is *suggested* to teachers as
 *  possibly needing extra help. It only drives suggestions — teachers still decide. */
export function WeakCutoffCard({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['weak-students', 'cutoff'], queryFn: () => weakStudentsApi.getCutoff() });
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => { if (data) setValue(String(data.cutoffPercent)); }, [data]);

  const save = useMutation({
    mutationFn: (n: number) => weakStudentsApi.setCutoff(n),
    onSuccess: () => { setSaved(true); qc.invalidateQueries({ queryKey: ['weak-students'] }); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not save'),
  });

  const onSave = () => {
    setError('');
    setSaved(false);
    const n = Number(value);
    if (value.trim() === '' || !Number.isInteger(n)) return setError('Enter a whole number.');
    if (n < MIN || n > MAX) return setError(`Choose a number between ${MIN} and ${MAX}.`);
    save.mutate(n);
  };

  const unchanged = data && Number(value) === data.cutoffPercent;

  return (
    <section className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 p-5 mt-4" aria-labelledby="weak-cutoff-title">
      <div className="flex items-center gap-2 mb-1">
        <UserRoundCheck className="w-5 h-5 text-orange-500" />
        <h2 id="weak-cutoff-title" className="text-base font-bold text-gray-900 dark:text-white">Weak-student cutoff</h2>
      </div>
      <p className="text-sm text-gray-500 dark:text-white/50 mb-4">
        Teachers are shown students whose average in a subject is below this percentage, as suggestions only. Each teacher decides who is actually on their weak list.
      </p>

      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-gray-600 dark:text-white/60">
            Below (%)
            <input type="number" inputMode="numeric" min={MIN} max={MAX} step={1} value={value} disabled={!canEdit}
              onChange={(e) => { setValue(e.target.value); setSaved(false); setError(''); }}
              className="mt-1 block h-11 w-28 px-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 dark:text-white text-sm disabled:opacity-60" />
          </label>
          {canEdit && (
            <button type="button" onClick={onSave} disabled={save.isPending || !!unchanged}
              className="h-11 px-5 rounded-xl bg-orange-500 text-white text-sm font-semibold hover:bg-orange-600 disabled:opacity-50 flex items-center gap-2">
              {save.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Save
            </button>
          )}
          {saved && (
            <p role="status" className="flex items-center gap-1.5 text-sm font-semibold text-green-700 h-11">
              <CheckCircle2 className="w-4 h-4" /> Saved
            </p>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
    </section>
  );
}
