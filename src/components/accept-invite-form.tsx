"use client";

import { useActionState } from "react";
import { acceptOrganizationInviteAction } from "@/app/actions/team";

export function AcceptInviteForm({ token, locale }: { token: string; locale: "en" | "fr" }) {
  const [state, action, pending] = useActionState(acceptOrganizationInviteAction, undefined);
  const fr = locale === "fr";
  return <>
    <form action={action} className="auth-form">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="locale" value={locale} />
      {state?.message && <p className="auth-message" role="status">{state.message}</p>}
      <button className="button button-primary auth-submit" type="submit" disabled={pending}>
        {pending ? (fr ? "Veuillez patienter…" : "Please wait…") : (fr ? "Accepter l’invitation" : "Accept invitation")}
      </button>
    </form>
  </>;
}
