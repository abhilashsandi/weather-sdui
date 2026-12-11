import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminOnServer, SCREEN_PAGE, type AssistantStatus, type AuditEntry, type RendererInfo, type ScreenSummary, type ScreenVersion } from '../../../src/admin';
import { ScreenEditor } from '../../../src/editor/ScreenEditor';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: `Edit ${(await params).id}` };
}

export default async function ScreenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await adminOnServer<{ renderer: RendererInfo; assistant: AssistantStatus; screen: ScreenSummary | null; versions: ScreenVersion[]; audit: AuditEntry[] }>(SCREEN_PAGE, { id });
  if (!data.screen) notFound();
  return (
    <>
      <p className="studio-crumb">
        <Link href="/">Screens</Link> / {id}
      </p>
      <ScreenEditor initial={{ renderer: data.renderer, assistant: data.assistant, summary: data.screen, versions: data.versions, audit: data.audit }} />
    </>
  );
}
