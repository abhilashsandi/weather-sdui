import type { PageInfo } from '../admin';

interface Props {
  /** The page block of the live version, or of the newest one when nothing is live. */
  page: PageInfo;
  live: boolean;
  busy: boolean;
  onHide(hidden: boolean): void;
  onTakeDown(): void;
  onDelete(): void;
}

/**
 * A studio page's place in the apps: shown in the menus, hidden from them (its address still
 * works), taken down (in no app, versions kept), or deleted for good once it is down.
 */
export function PagePanel({ page, live, busy, onHide, onTakeDown, onDelete }: Props) {
  return (
    <section className="page-panel" aria-labelledby="page-panel-heading">
      <h2 id="page-panel-heading">In the apps</h2>
      <p>
        A studio page at <code>{page.path}</code>, with data from <code>{page.dataFrom}</code>.{' '}
        {!live
          ? 'It is not live, so no app shows it. Publish a version to put it back, or delete it.'
          : page.hidden
            ? 'It is hidden from the menus; its address still works, such as for a link from another page.'
            : `It is in the menus as "${page.title}".`}{' '}
        Change its address or title in the layout&apos;s <code>page</code> block.
      </p>
      <div className="row-actions">
        {live ? (
          <>
            <button type="button" className="button button-small" disabled={busy} onClick={() => onHide(!page.hidden)}>
              {page.hidden ? 'Show in menus' : 'Hide from menus'}
            </button>
            <button type="button" className="button button-small" disabled={busy} onClick={onTakeDown}>
              Take down
            </button>
          </>
        ) : (
          <button type="button" className="button button-small button-danger" disabled={busy} onClick={onDelete}>
            Delete page
          </button>
        )}
      </div>
    </section>
  );
}
