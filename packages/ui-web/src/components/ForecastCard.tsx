import { useId } from 'react';
import { resolved, type CatalogComponent, type Resolved } from './types.js';

export const ForecastCard: CatalogComponent<'ForecastCard'> = ({ props }) => <Card {...resolved(props)} />;

// A named component, because it uses a hook.
function Card(props: Resolved<Parameters<CatalogComponent<'ForecastCard'>>[0]['props']>) {
  const id = useId();
  return (
    <article className="ui-forecast ui-data" aria-labelledby={id}>
      <h3 id={id}>
        {props.day} <span>{props.date}</span>
      </h3>
      <p className="ui-forecast-summary">{props.summary}</p>
      <p className="ui-forecast-temps">
        {/* Hidden words, not aria-label: screen readers ignore aria-label on a plain span. */}
        <span>
          <span className="ui-hidden">High </span>
          {props.high}
        </span>
        <span>
          <span className="ui-hidden">Low </span>
          {props.low}
        </span>
      </p>
      {props.rainChance && <p className="ui-forecast-rain">Rain {props.rainChance}</p>}
    </article>
  );
}
