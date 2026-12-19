import { PrintPortal } from '@/components/exam-paper/PrintPortal';

/** A plain A4 list with the school's name on top. Opens the print dialog as soon as it mounts. */
export function PrintTable({ school, title, subtitle, columns, rows, onDone }: {
  school: string; title: string; subtitle?: string; columns: string[]; rows: (string | number)[][]; onDone: () => void;
}) {
  const cell = { border: '1px solid #888', padding: '5px 8px', textAlign: 'left' as const };
  return (
    <PrintPortal onDone={onDone}>
      <div style={{ fontFamily: 'DM Sans, Arial, sans-serif', color: '#000' }}>
        <div style={{ textAlign: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{school}</div>
          <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
          {subtitle && <div style={{ fontSize: 12 }}>{subtitle}</div>}
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr>{columns.map((c) => <th key={c} style={{ ...cell, background: '#eee' }}>{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} style={{ breakInside: 'avoid' }}>{r.map((v, j) => <td key={j} style={cell}>{v}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </PrintPortal>
  );
}
