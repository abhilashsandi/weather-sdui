import { diffLines } from 'diff';

interface Props {
  before: string;
  after: string;
  beforeLabel: string;
  afterLabel: string;
}

/** A line-by-line comparison of two layouts. Unchanged runs are shortened to keep it readable. */
export function DiffView({ before, after, beforeLabel, afterLabel }: Props) {
  const parts = diffLines(before, after);
  const changed = parts.some((part) => part.added || part.removed);
  return (
    <div className="diff">
      <p className="diff-legend">
        <span className="diff-del">− {beforeLabel}</span> <span className="diff-add">+ {afterLabel}</span>
      </p>
      {!changed ? (
        <p className="studio-muted">No differences.</p>
      ) : (
        <pre className="diff-body" role="region" tabIndex={0} aria-label="Changes">
          {parts.map((part, index) => {
            const lines = part.value.replace(/\n$/, '').split('\n');
            if (part.added || part.removed) {
              const sign = part.added ? '+' : '−';
              return (
                <span key={index} className={part.added ? 'diff-add' : 'diff-del'}>
                  {lines.map((line) => `${sign} ${line}`).join('\n')}
                  {'\n'}
                </span>
              );
            }
            const shown = lines.length > 6 ? [...lines.slice(0, 2), `  … ${lines.length - 4} unchanged lines`, ...lines.slice(-2)] : lines;
            return (
              <span key={index} className="diff-same">
                {shown.map((line) => `  ${line}`).join('\n')}
                {'\n'}
              </span>
            );
          })}
        </pre>
      )}
    </div>
  );
}
