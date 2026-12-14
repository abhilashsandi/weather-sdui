'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

interface Props {
  persona: string;
  personas: { id: string; label: string; description: string }[];
}

/**
 * The demo sign-in: choose who you are. It stands in for the identity provider's sign-in page.
 * The BFF signs the choice into an httpOnly cookie; the page is then drawn again for that persona.
 */
export function PersonaSwitch({ persona, personas }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState('');
  if (personas.length === 0) return null;

  async function choose(id: string) {
    setProblem('');
    const response = await fetch('/api/auth/sign-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ persona: id }) }).catch(() => undefined);
    if (!response?.ok) return setProblem('Could not sign in. Try again.');
    startTransition(() => router.refresh());
  }

  return (
    <div className="persona-switch">
      <label htmlFor="persona">Signed in as</label>
      <select id="persona" value={persona} disabled={pending} onChange={(event) => void choose(event.target.value)}>
        {personas.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}: {option.description}
          </option>
        ))}
      </select>
      {problem ? (
        <span role="alert" className="persona-problem">
          {problem}
        </span>
      ) : null}
    </div>
  );
}
