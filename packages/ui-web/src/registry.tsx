import { defineRegistry, useBoundProp, type EventHandle } from '@json-render/react';
import { catalog, COMPONENT_TYPES } from '@weather-sdui/sdui-contract';
import { useId } from 'react';

/** json-render fills in `{ "$state": ... }` before a component runs; this says so to TypeScript. */
type Resolved<P> = { [K in keyof P]: Exclude<P[K], { $state: string }> };
const resolved = <P,>(props: P) => props as Resolved<P>;

const handler = (handle: EventHandle) => (handle.bound ? () => handle.emit() : undefined);

/**
 * json-render's registry for this catalog: one React component per type, written the
 * json-render way (`props`, `children`, `on`, `bindings`). defineRegistry checks that every
 * catalog component has one.
 */
export const { registry } = defineRegistry(catalog, {
  components: {
    Stack: ({ props, children }) => (
      <div className={`ui-stack ui-stack-${props.direction ?? 'vertical'} ui-gap-${props.gap ?? 'md'} ui-align-${props.align ?? 'start'}`}>
        {children}
      </div>
    ),
    Grid: ({ props, children }) => <div className={`ui-grid ui-grid-${props.minWidth ?? 'wide'}`}>{children}</div>,
    Hero: ({ props }) => {
      const p = resolved(props);
      return (
        <section className="ui-hero" aria-label={p.title}>
          <h1>{p.title}</h1>
          {p.value && <p className="ui-hero-value">{p.value}</p>}
          {p.summary && <p className="ui-hero-summary">{p.summary}</p>}
          {p.caption && <p className="ui-hero-caption">{p.caption}</p>}
        </section>
      );
    },
    Heading: ({ props }) => {
      const p = resolved(props);
      return (
        <header className="ui-heading">
          <h2>{p.text}</h2>
          {p.subtitle && <p>{p.subtitle}</p>}
        </header>
      );
    },
    Text: ({ props }) => <p className={`ui-text ui-tone-${props.tone ?? 'default'}`}>{resolved(props).text}</p>,
    Stat: ({ props }) => {
      const p = resolved(props);
      return (
        <div className="ui-stat">
          <p className="ui-stat-label">{p.label}</p>
          <p className="ui-stat-value">{p.value}</p>
          {p.detail && <p className="ui-stat-detail">{p.detail}</p>}
        </div>
      );
    },
    ForecastCard: ({ props }) => <ForecastCard {...resolved(props)} />,
    TextField: ({ props, bindings, on }) => (
      <TextField
        label={props.label}
        value={typeof props.value === 'string' ? props.value : undefined}
        placeholder={props.placeholder}
        maxLength={props.maxLength}
        path={bindings?.value}
        submit={handler(on('submit'))}
      />
    ),
    Button: ({ props, on }) => (
      <button type="button" className={`ui-button ui-button-${props.emphasis ?? 'primary'}`} onClick={handler(on('press'))}>
        {props.label}
      </button>
    ),
    Alert: ({ props }) => {
      const p = resolved(props);
      return (
        <div className={`ui-alert ui-alert-${p.tone}`} role={p.tone === 'danger' ? 'alert' : 'status'}>
          <p className="ui-alert-title">{p.title}</p>
          {p.message && <p>{p.message}</p>}
        </div>
      );
    },
  },
  // The screen's actions run through ScreenRenderer's handlers (JSONUIProvider), which have the
  // app's router and GraphQL client. These are never called.
  actions: { navigate: async () => {}, toast: async () => {}, callMutation: async () => {} },
});

export const registeredTypes = COMPONENT_TYPES.filter((type) => Object.hasOwn(registry, type));

function ForecastCard(props: { day: string; date: string; high: string; low: string; summary: string; rainChance?: string | undefined }) {
  const id = useId();
  return (
    <article className="ui-forecast" aria-labelledby={id}>
      <h3 id={id}>
        {props.day} <span>{props.date}</span>
      </h3>
      <p className="ui-forecast-summary">{props.summary}</p>
      <p className="ui-forecast-temps">
        <span aria-label={`High ${props.high}`}>{props.high}</span>
        <span aria-label={`Low ${props.low}`}>{props.low}</span>
      </p>
      {props.rainChance && <p className="ui-forecast-rain">Rain {props.rainChance}</p>}
    </article>
  );
}

interface FieldProps {
  label: string;
  value: string | undefined;
  placeholder: string | undefined;
  maxLength: number | undefined;
  /** The state path from `$bindState`. Without one the field cannot be changed. */
  path: string | undefined;
  submit: (() => void) | undefined;
}

function TextField({ label, value, placeholder, maxLength, path, submit }: FieldProps) {
  const id = useId();
  const [current, setCurrent] = useBoundProp<string>(value, path);
  return (
    <div className="ui-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={current ?? ''}
        placeholder={placeholder}
        maxLength={maxLength}
        readOnly={!path}
        onChange={(event) => setCurrent(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit?.();
        }}
      />
    </div>
  );
}
