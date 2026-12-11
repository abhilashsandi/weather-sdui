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
        <span aria-label={`High ${props.high}`}>{props.high}</span>
        <span aria-label={`Low ${props.low}`}>{props.low}</span>
      </p>
      {props.rainChance && <p className="ui-forecast-rain">Rain {props.rainChance}</p>}
    </article>
  );
}
