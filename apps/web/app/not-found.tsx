import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <>
      <h1 className="page-title">There is no such page</h1>
      <p className="lead">Choose a page from the menu above.</p>
    </>
  );
}
