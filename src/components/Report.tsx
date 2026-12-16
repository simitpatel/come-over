'use client';
import { useActionState } from 'react';
import { remove, sendReport, type State } from '@/app/actions';
export function ReportForm({ invite }: { invite: string }) {
  const [state, submit, pending] = useActionState(sendReport.bind(null, invite), {} as State);
  if (state.ok) return <p role="status">Thanks. We’ve got your report and will look at the invite.</p>;
  return <form action={submit}><p>Use this for scams, harassment, illegal activity, or someone’s details shared without permission. Your report sends us the invite link, which lets us open the invite. The host isn’t told.</p>
    <label className="field"><span>What’s wrong with it?</span><textarea name="reason" required maxLength={2000} rows={4} /></label>
    {state.error && <p role="alert" className="error">{state.error}</p>}
    <div className="actions"><button className="button" disabled={pending}>{pending ? 'Sending' : 'Send the report'}</button></div></form>;
}
export function TakeDown({ token }: { token: string }) {
  const [state, submit, pending] = useActionState(remove.bind(null, token), {} as State);
  if (state.ok) return <p role="status">The invite and its replies are deleted.</p>;
  return <form action={submit}><p>This deletes the invite and every reply. It can’t be undone.</p>{state.error && <p role="alert" className="error">{state.error}</p>}
    <div className="actions"><button className="button" disabled={pending}>Take it down</button></div></form>;
}
