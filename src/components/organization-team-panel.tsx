"use client";

import { useActionState } from "react";
import { inviteOrganizationMemberAction, mutateOrganizationTeamAction } from "@/app/actions/team";

type TeamRow = {
  user_id: string | null;
  invitation_id: string | null;
  email: string;
  full_name: string;
  role: "owner" | "admin" | "member";
  created_at: string;
  expires_at: string | null;
  pending: boolean;
};
type TeamSnapshot = { seat_limit: number; seat_usage: number; members: TeamRow[] };

function dateLabel(value: string | null, locale: "en" | "fr") {
  if (!value || Number.isNaN(new Date(value).getTime())) return "";
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium" }).format(new Date(value));
}

function MemberAccessForm({
  organizationId, targetId, intent, locale, label,
}: { organizationId: string; targetId: string; intent: "remove_member" | "revoke_invite"; locale: "en" | "fr"; label: string }) {
  const [state, action, pending] = useActionState(mutateOrganizationTeamAction, undefined);
  return <form action={action} className="team-row-action">
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="targetId" value={targetId} />
    <input type="hidden" name="intent" value={intent} />
    <input type="hidden" name="locale" value={locale} />
    {state?.message && <span role="status">{state.message}</span>}
    <button className="button button-small button-outline" type="submit" disabled={pending}>{pending ? (locale === "fr" ? "Veuillez patienter…" : "Please wait…") : label}</button>
  </form>;
}

export function OrganizationTeamPanel({
  organizationId, actorId, actorRole, locale, snapshot, unavailable,
}: {
  organizationId: string; actorId: string; actorRole: "owner" | "admin"; locale: "en" | "fr";
  snapshot: TeamSnapshot | null; unavailable: boolean;
}) {
  const [inviteState, inviteAction, invitePending] = useActionState(inviteOrganizationMemberAction, undefined);
  const fr = locale === "fr";
  const team = snapshot && Array.isArray(snapshot.members) ? snapshot : null;
  const hasSeat = Boolean(team && team.seat_usage < team.seat_limit);
  const roleLabel = (role: TeamRow["role"]) => fr
    ? ({ owner: "Propriétaire", admin: "Administrateur", member: "Membre" }[role])
    : ({ owner: "Owner", admin: "Admin", member: "Member" }[role]);

  return <section className="workspace-section team-section" id="team">
    <div className="workspace-section-heading"><div><p className="eyebrow">{fr ? "ACCÈS À L’ÉQUIPE" : "TEAM ACCESS"}</p><h2>{fr ? "Membres et invitations" : "Members and invitations"}</h2></div>
      {team && <span>{team.seat_usage} / {team.seat_limit} {fr ? "places" : "seats"}</span>}
    </div>
    <p>{fr ? "Invitez vos collègues comme membres. Les propriétaires et administrateurs gèrent les accès ; les places dépendent de l’offre active la plus élevée de cet espace." : "Invite colleagues as team members. Owners and admins manage access; workspace seats follow the highest active plan in this workspace."}</p>
    {unavailable || !team ? <p className="workspace-empty-note">{fr ? "La gestion d’équipe requiert la migration Supabase 0013 et un rôle propriétaire ou administrateur." : "Team management requires Supabase migration 0013 and an owner or admin role."}</p> : <>
      <div className="team-member-list">
        {team.members.map((member, index) => {
          const targetId = member.pending ? member.invitation_id : member.user_id;
          const canRemove = member.pending
            ? Boolean(targetId)
            : Boolean(targetId && member.user_id !== actorId && (member.role === "member" || (actorRole === "owner" && member.role === "admin")));
          return <article className="team-member-row" key={targetId ?? member.email + index}>
            <div><strong>{member.full_name || member.email}</strong><span>{member.email} · {member.pending ? (fr ? "Invitation en attente" : "Invitation pending") : roleLabel(member.role)}</span>
              <small>{member.pending ? (fr ? `Expire le ${dateLabel(member.expires_at, locale)}` : `Expires ${dateLabel(member.expires_at, locale)}`) : (fr ? `Membre depuis le ${dateLabel(member.created_at, locale)}` : `Member since ${dateLabel(member.created_at, locale)}`)}</small>
            </div>
            {canRemove && targetId && <MemberAccessForm organizationId={organizationId} targetId={targetId} intent={member.pending ? "revoke_invite" : "remove_member"} locale={locale} label={member.pending ? (fr ? "Retirer" : "Revoke") : (fr ? "Retirer l’accès" : "Remove access")} />}
          </article>;
        })}
        {team.members.length === 0 && <p className="workspace-empty-note">{fr ? "Aucun membre pour le moment." : "No team members yet."}</p>}
      </div>
      {hasSeat ? <form action={inviteAction} className="team-invite-form">
        <input type="hidden" name="organizationId" value={organizationId} />
        <input type="hidden" name="locale" value={locale} />
        <label>{fr ? "E-mail professionnel" : "Work email"}<input type="email" name="email" autoComplete="email" maxLength={254} required /></label>
        <button className="button button-primary" type="submit" disabled={invitePending}>{invitePending ? (fr ? "Envoi…" : "Sending…") : (fr ? "Inviter un membre" : "Invite a member")}</button>
        {inviteState?.message && <p className="team-action-message" role="status">{inviteState.message}</p>}
      </form> : <p className="workspace-empty-note">{fr ? "Aucune place disponible. Retirez un membre ou choisissez une offre avec plus de places." : "No seats available. Remove a member or choose a plan with more seats."}</p>}
    </>}
  </section>;
}
