/**
 * The shape of a screen, shown until its first data arrives. It has no hooks and no json-render,
 * so a server component can use it: import it from `@weather-sdui/ui-web/skeleton`.
 */
export function ScreenSkeleton() {
  const blocks = (count: number, className: string) => Array.from({ length: count }, (_, index) => <div key={index} className={`${className} ui-data`} />);
  return (
    <div className="ui-screen ui-skeleton" aria-busy="true">
      <span className="ui-hidden" role="status">
        Loading
      </span>
      <div className="ui-hero ui-data" />
      <div className="ui-grid ui-grid-narrow">{blocks(5, 'ui-stat')}</div>
      <div className="ui-grid ui-grid-wide">{blocks(3, 'ui-forecast')}</div>
    </div>
  );
}
