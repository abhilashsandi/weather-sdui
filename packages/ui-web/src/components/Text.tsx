import { resolved, type CatalogComponent } from './types.js';

export const Text: CatalogComponent<'Text'> = ({ props }) => <p className={`ui-text ui-tone-${props.tone ?? 'default'}`}>{resolved(props).text}</p>;
