'use client';
import { useActionState } from 'react';
import { stopEmails, type State } from '@/app/actions';
export function Stop({ token, title }: { token: string; title: string }) {
  const [state, submit, pending] = useActionState(stopEmails.bind(null, token), {} as State);
  if (state.ok) return <p role="status">Done. You won’t get those emails any more.</p>;
  return <form action={submit}><p>Your reply to the invite stays as it is.</p>{state.error && <p role="alert" className="error">{state.error}</p>}
    <div className="actions"><button className="button" disabled={pending}>Stop emails about {title}</button><button className="button quiet" name="all" value="1" disabled={pending}>Stop all email from Come Over</button></div></form>;
}
