import type { Metadata } from 'next';
import Link from 'next/link';
import { adminOnServer, type DataSource } from '../../../src/admin';
import { NewPageForm } from '../../../src/NewPageForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'New page' };

export default async function NewPage() {
  let sources: DataSource[] = [];
  let problem = '';
  try {
    sources = (await adminOnServer<{ dataSources: DataSource[] }>('{ dataSources { screenId module title requires } }')).dataSources;
  } catch (error) {
    problem = error instanceof Error ? error.message : String(error);
  }
  return (
    <>
      <p className="studio-crumb">
        <Link href="/">Screens</Link> / New page
      </p>
      <h1 className="studio-title">New page</h1>
      {problem ? (
        <p className="studio-alert" role="alert">
          The data sources could not be loaded: {problem}
        </p>
      ) : (
        <NewPageForm sources={sources} />
      )}
    </>
  );
}
