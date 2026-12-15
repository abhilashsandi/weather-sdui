'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ComponentType } from '@weather-sdui/sdui-contract';
import { addElement } from '@weather-sdui/sdui-contract/studio';
import { adminFromBrowser, DELETE_PAGE, pretty, PROPOSE, PUBLISH, RETIRE, SAVE_DRAFT, SCREEN_PAGE, SET_PAGE_HIDDEN, TAKE_DOWN_PAGE, type PageInfo, type AssistantStatus, type RendererInfo, type AuditEntry, type Proposal, type ScreenSummary, type ScreenVersion } from '../admin';
import { AssistantBox } from './AssistantBox';
import { ChangeLog } from './ChangeLog';
import { DataPanel } from './DataPanel';
import { DiffView } from './DiffView';
import type { Reveal } from './JsonEditor';
import { LayoutPane, type LayoutView } from './LayoutPane';
import { PagePanel } from './PagePanel';
import { PreviewPane } from './PreviewPane';
import { rowsOf } from './state-rows';
import { StatusLine, type Status } from './StatusLine';
import { usePreview, type Parsed } from './usePreview';
import { VersionsTable } from './VersionsTable';

export interface PageData {
  renderer: RendererInfo;
  assistant: AssistantStatus;
  summary: ScreenSummary;
  versions: ScreenVersion[];
  audit: AuditEntry[];
}

const NAME_KEY = 'studio-editor-name';
const VIEW_KEY = 'studio-layout-view';

/** A change made with a button or the form, kept so Undo can take it back. */
interface Step {
  name: string;
  before: string;
  after: string;
}

/**
 * The editor for one screen: the layout JSON beside the app's real renderer filled with live
 * data, then versions, a comparison and the change log. This file holds the state and the
 * admin calls; the parts it draws are in this folder.
 */
export function ScreenEditor({ initial }: { initial: PageData }) {
  const router = useRouter();
  const screenId = initial.summary.screenId;
  const [data, setData] = useState(initial);
  const [text, setText] = useState(() => pretty(initial.versions[0]?.template ?? {}));
  // The newest version when the text was loaded; a save checks that nobody saved since.
  const [base, setBase] = useState(initial.summary.latestVersion);
  const [openVersion, setOpenVersion] = useState(initial.versions[0]?.version ?? 1);
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Dallas');
  // A variant is previewed as the persona of the same name (weather.home~expert as Expert); the rest as a guest.
  const [persona, setPersona] = useState(() => screenId.split('~')[1] ?? 'everyday');
  const [status, setStatus] = useState<Status>();
  const [busy, setBusy] = useState(false);
  // What the comparison shows: a version or the editor against live, or the editor before and after a proposal.
  const [compare, setCompare] = useState<{ label: string; text: string; before?: { label: string; text: string } } | undefined>();
  const [asking, setAsking] = useState(false);
  const [reveal, setReveal] = useState<Reveal>();
  const [view, setView] = useState<LayoutView>('json');
  // The element picked in the outline.
  const [selected, setSelected] = useState<string>();
  const [steps, setSteps] = useState<Step[]>([]);
  // The editor's text right now, for code that resumes after a call and must not overwrite newer typing.
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    setName(localStorage.getItem(NAME_KEY) ?? '');
    if (localStorage.getItem(VIEW_KEY) === 'outline') setView('outline');
  }, []);
  const editor = name.trim() || 'studio user';

  const live = data.versions.find((v) => v.live);
  // A studio page's route: from the live version while it is live, else from the newest.
  const pageInfo = ((live ?? data.versions[0])?.template as { page?: PageInfo } | undefined)?.page;
  const liveText = useMemo(() => pretty(live?.template ?? {}), [live]);
  const parsed = useMemo<Parsed>(() => {
    try {
      return { value: JSON.parse(text) as unknown };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The JSON cannot be read.' };
    }
  }, [text]);
  const preview = usePreview(parsed, city, editor, persona);
  // While the layout has a problem the preview is empty; the form keeps offering the last data.
  const state = preview.screen?.spec.state;
  const lastState = useRef(state);
  if (state) lastState.current = state;
  const stateRows = useMemo(() => (lastState.current ? rowsOf(lastState.current) : []), [state]);
  const dirty = text !== pretty(data.versions.find((v) => v.version === openVersion)?.template ?? {});
  const canSave = !busy && !('error' in parsed) && preview.problems.length === 0 && !preview.checking;

  // Leaving the page with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /** After publish, roll back or retire, the button that had focus is gone; the result takes focus. */
  const focusStatus = () => requestAnimationFrame(() => document.getElementById('studio-status')?.focus());

  async function reload() {
    const fresh = await adminFromBrowser<{ renderer: RendererInfo; assistant: AssistantStatus; screen: ScreenSummary; versions: ScreenVersion[]; audit: AuditEntry[] }>(
      SCREEN_PAGE,
      { id: screenId },
      editor,
    );
    const next = { renderer: fresh.renderer, assistant: fresh.assistant, summary: fresh.screen, versions: fresh.versions, audit: fresh.audit };
    setData(next);
    return next;
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      setStatus({ tone: 'danger', text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      if ('error' in parsed) throw new Error('Fix the JSON before saving.');
      const sent = text;
      const { saveDraft } = await adminFromBrowser<{ saveDraft: { version: ScreenVersion | null; problems: string[]; conflict: boolean } }>(
        SAVE_DRAFT,
        { id: screenId, t: parsed.value, base, note },
        editor,
      );
      if (saveDraft.conflict) {
        setStatus({ tone: 'danger', text: 'Someone saved a newer version while you were editing. Reload to see it; your text stays in the editor.', action: { label: 'Reload versions', run: reloadNewest } });
        return;
      }
      if (!saveDraft.version) {
        setStatus({ tone: 'danger', text: `Not saved. Fix these first: ${saveDraft.problems.join('; ')}` });
        return;
      }
      const next = await reload();
      setBase(next.summary.latestVersion);
      setOpenVersion(saveDraft.version.version);
      setNote('');
      if (textRef.current === sent) {
        setText(pretty(saveDraft.version.template));
        setStatus({ tone: 'success', text: next.summary.liveVersion > 0 ? `Saved version ${saveDraft.version.version} as a draft. The app still shows version ${next.summary.liveVersion}.` : `Saved version ${saveDraft.version.version} as a draft. Nothing is live yet.` });
      } else {
        // Typed while the save ran: keep it, unsaved.
        setStatus({ tone: 'success', text: `Saved version ${saveDraft.version.version} as a draft. What you typed during the save is still in the editor, not saved yet.` });
      }
    });

  const publish = (version: number) =>
    run(async () => {
      // Only a version that was published before is a rollback; an older draft is published for the first time.
      const target = data.versions.find((v) => v.version === version);
      const rollback = target?.status === 'published' && version < (live?.version ?? 0);
      await adminFromBrowser(PUBLISH, { id: screenId, v: version, note: rollback ? 'Rolled back' : '' }, editor);
      await reload();
      focusStatus();
      setStatus({ tone: 'success', text: rollback ? `Rolled back. The app now shows version ${version}.` : `Published. The app now shows version ${version}.` });
    });

  const retire = (version: number) =>
    run(async () => {
      await adminFromBrowser(RETIRE, { id: screenId, v: version }, editor);
      await reload();
      focusStatus();
      setStatus({ tone: 'success', text: `Retired version ${version}. No app is served it from now on.` });
    });

  const hide = (hidden: boolean) =>
    run(async () => {
      const { setPageHidden } = await adminFromBrowser<{ setPageHidden: ScreenSummary }>(SET_PAGE_HIDDEN, { id: screenId, hidden }, editor);
      await reload();
      focusStatus();
      setStatus({
        tone: 'success',
        text: hidden
          ? `Hidden from the menus, as version ${setPageHidden.liveVersion}. Its address still works.`
          : `Back in the menus, as version ${setPageHidden.liveVersion}.`,
      });
    });

  const takeDown = () => {
    if (!window.confirm(`Take ${screenId} down? It leaves the apps' menus and its address finds nothing. Its versions are kept: publishing one puts it back.`)) return;
    void run(async () => {
      await adminFromBrowser(TAKE_DOWN_PAGE, { id: screenId }, editor);
      await reload();
      focusStatus();
      setStatus({ tone: 'success', text: 'Taken down. No app shows the page now. Publish a version to put it back.' });
    });
  };

  const remove = () => {
    if (!window.confirm(`Delete ${screenId} and all its versions? This cannot be undone. The change log is kept.`)) return;
    void run(async () => {
      await adminFromBrowser(DELETE_PAGE, { id: screenId }, editor);
      router.push('/');
      router.refresh();
    });
  };

  const reloadNewest = () =>
    run(async () => {
      const next = await reload();
      setBase(next.summary.latestVersion);
      setStatus({ tone: 'info', text: `Version ${next.summary.latestVersion} is the newest. Your text is still in the editor; save again to make version ${next.summary.latestVersion + 1}.` });
    });

  async function propose(instruction: string) {
    if ('error' in parsed) return;
    const before = text;
    setAsking(true);
    setStatus({ tone: 'info', text: 'Asking Gemini…' });
    try {
      const { proposeChange: proposal } = await adminFromBrowser<{ proposeChange: Proposal }>(PROPOSE, { id: screenId, t: parsed.value, instruction }, editor);
      if (proposal.problems.length > 0) {
        setStatus({ tone: 'danger', text: `Gemini's proposal was refused by the contract check, so the editor is unchanged: ${proposal.problems.slice(0, 3).join('; ')}` });
      } else if (proposal.operations.length === 0) {
        setStatus({ tone: 'info', text: `Gemini made no change: ${proposal.summary}` });
      } else {
        const after = pretty(proposal.template);
        if (textRef.current !== before) {
          // The layout was edited while Gemini worked: keep those edits, and offer the proposal.
          setCompare({ label: `Gemini's proposal`, text: after, before: { label: 'Before', text: before } });
          setStatus({
            tone: 'info',
            text: `${proposal.summary} You changed the layout while Gemini was working, so the editor keeps your text. The proposal, made from the text before your changes, is in the comparison.`,
            action: { label: "Use Gemini's version", run: () => { setText(after); setNote(`Gemini: ${instruction}`.slice(0, 200)); setStatus({ tone: 'info', text: "The editor now holds Gemini's version; your later edits were replaced." }); } },
          });
          return;
        }
        setText(after);
        setCompare({ label: `Gemini's proposal`, text: after, before: { label: 'Before', text: before } });
        setNote(`Gemini: ${instruction}`.slice(0, 200));
        setStatus({
          tone: 'success',
          text: `${proposal.summary} (${proposal.operations.length} ${proposal.operations.length === 1 ? 'edit' : 'edits'} by ${proposal.model}). Check the preview and the comparison, then save it as a draft.`,
          action: {
            label: 'Undo',
            run: () => {
              setText(before);
              setCompare(undefined);
              setNote('');
              setStatus({ tone: 'info', text: 'Gemini\'s change was undone.' });
            },
          },
        });
      }
    } catch (error) {
      setStatus({ tone: 'danger', text: error instanceof Error ? error.message : String(error) });
    } finally {
      setAsking(false);
    }
  }

  const show = (next: LayoutView) => {
    setView(next);
    localStorage.setItem(VIEW_KEY, next);
  };

  /** Puts a changed layout in the editor, as a step Undo can take back. */
  function change(template: unknown, name: string) {
    const after = pretty(template);
    const before = textRef.current;
    if (after === before) return after;
    setText(after);
    setSteps((all) => {
      const last = all.at(-1);
      // Typing in one field is one step, not one for each letter.
      if (last?.name === name && name.startsWith('set ') && last.after === before) return [...all.slice(0, -1), { ...last, after }];
      return [...all, { name, before, after }].slice(-50);
    });
    return after;
  }

  // Only while the text is still what the last step made: later typing is never thrown away.
  const lastStep = steps.at(-1);
  const canUndo = lastStep !== undefined && lastStep.after === text;
  const undo = () => {
    if (!canUndo) return;
    setText(lastStep.before);
    setSteps((all) => all.slice(0, -1));
  };

  /** Selects an element in the JSON, as `pretty` writes it: its name six spaces in, up to the brace that closes it. */
  function revealIn(json: string, id: string) {
    const start = json.indexOf(`\n      ${JSON.stringify(id)}: {`, json.indexOf('\n    "elements": {'));
    if (start < 0) return;
    setReveal({ from: start + 1, to: json.indexOf('\n      }', start) + '\n      }'.length });
  }

  /** Puts a component at the end of the page, with example props, and shows it. */
  function add(type: ComponentType) {
    if ('error' in parsed) return;
    const result = addElement(parsed.value, type);
    if ('problem' in result) {
      setStatus({ tone: 'danger', text: `Nothing was added. ${result.problem}` });
      return;
    }
    revealIn(change(result.template, `add ${result.id}`), result.id);
    setSelected(result.id);
    setStatus({
      tone: 'info',
      text:
        view === 'outline'
          ? `Added "${result.id}" at the end of the page. Change it below, or move it up.`
          : `Added "${result.id}" at the end of the page. To move it, use the outline, or move its name in a "children" list.`,
    });
  }

  function showInJson(id: string) {
    if ('error' in parsed) return;
    const json = pretty(parsed.value);
    setText(json);
    show('json');
    revealIn(json, id);
  }

  const open = (version: ScreenVersion) => {
    if (dirty && !window.confirm(`Open version ${version.version}? Your unsaved changes will be lost.`)) return;
    setText(pretty(version.template));
    setOpenVersion(version.version);
    setStatus({ tone: 'info', text: `Opened version ${version.version}. Saving creates a new version from it.` });
  };

  return (
    <>
      <div className="editor-head">
        <div>
          <h1 className="studio-title">{screenId}</h1>
          <p className="studio-muted">
            {data.summary.liveVersion > 0 ? `Live: version ${data.summary.liveVersion}` : 'Not live yet: publish a version to add the page to the apps'} · Newest: version {data.summary.latestVersion} · Editing a copy of version {openVersion}
            {dirty && ' (changed)'} · Renderer {data.renderer.current}; apps on {data.renderer.supported.join(', ')} are supported
          </p>

        </div>
        <label className="studio-field">
          Your name, for the history
          <input
            value={name}
            maxLength={60}
            placeholder="studio user"
            onChange={(event) => {
              setName(event.target.value);
              localStorage.setItem(NAME_KEY, event.target.value);
            }}
          />
        </label>
      </div>

      {pageInfo ? <PagePanel page={pageInfo} live={data.summary.liveVersion > 0} busy={busy} onHide={hide} onTakeDown={takeDown} onDelete={remove} /> : null}

      <AssistantBox status={data.assistant} busy={asking || busy} ready={!('error' in parsed)} onPropose={propose} />

      <StatusLine status={status} />

      <div className="editor-grid">
        <LayoutPane
          view={view}
          onView={show}
          outline={{
            template: 'error' in parsed ? undefined : parsed.value,
            selected,
            onSelect: setSelected,
            onChange: change,
            canUndo,
            onUndo: undo,
            onShowJson: showInJson,
            data: stateRows,
          }}
          text={text}
          onText={setText}
          reveal={reveal}
          canAdd={!('error' in parsed)}
          onAdd={add}
          note={note}
          onNote={setNote}
          problems={preview.problems}
          canSave={canSave}
          onSave={save}
          onCompare={() => setCompare({ label: 'Editor', text })}
        />
        <PreviewPane preview={preview} city={city} onCity={setCity} persona={persona} onPersona={setPersona} editor={editor} onNotice={(message) => setStatus({ tone: 'info', text: message })} />
      </div>

      <DataPanel rows={stateRows} />

      {compare && (
        <section aria-labelledby="compare-heading" className="studio-section">
          <div className="section-head">
            <h2 id="compare-heading">{compare.before ? `${compare.label} compared with the editor before it` : `${compare.label} compared with live (version ${data.summary.liveVersion})`}</h2>
            <button type="button" className="link-button" onClick={() => setCompare(undefined)}>
              Close
            </button>
          </div>
          <DiffView
            before={compare.before?.text ?? liveText}
            after={compare.label === 'Editor' ? text : compare.text}
            beforeLabel={compare.before?.label ?? `Live, version ${data.summary.liveVersion}`}
            afterLabel={compare.label}
          />
        </section>
      )}

      <VersionsTable
        versions={data.versions}
        liveVersion={data.summary.liveVersion}
        busy={busy}
        onOpen={open}
        onCompare={(version) => setCompare({ label: `Version ${version.version}`, text: pretty(version.template) })}
        onPublish={publish}
        onRetire={retire}
      />
      <ChangeLog entries={data.audit} />
    </>
  );
}
