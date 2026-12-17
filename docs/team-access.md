# CYFER Team Access

## Roles

- **Owner** creates the organization and owns billing. The owner can invite and remove admins or members.
- **Admin** can manage workspace settings, billing, and team-member access. An admin cannot remove the owner or another admin.
- **Member** uses products enabled for the organization and cannot manage billing or invite people.
- **CYFER Super Administrator** is a separate platform role granted out of band in `admin_users`; an organization owner cannot assign it.

Invitations create only the `member` role. Role elevation is not available from the workspace UI.

## Seat limits

Each organization counts active memberships and unaccepted invitations against its seat limit. The current implementation uses the highest seat limit among that organization’s active product subscriptions. Starter, Professional, and Business plans default to 1, 3, and 10 seats. Pending invitations reserve seats for seven days. A plan change can alter capacity; acceptance checks the current limit again.

## Invite and accept flow

1. An owner or admin opens **Dashboard → Team**, enters a work email, and sends an invitation.
2. CYFER creates a cryptographically random token, stores only its SHA-256 hash, and emails a link that expires after seven days.
3. The recipient registers or signs in with the invited address, confirms the address, then explicitly accepts the invitation.
4. PostgreSQL verifies the email, token, expiry, workspace status, and seat capacity in one transaction before adding the member.
5. A manager can revoke a pending invitation or remove an existing member. To resend a lost invite, revoke the pending record and create a new invitation. Sensitive changes are written to `audit_logs`.

The invitation link does not add someone to the workspace merely by opening it. A logged-in user can switch accounts from the acceptance page. The link must be used by the address that received it.

## Required setup and verification

Apply migrations `0001` through `0013` in order. Configure `NEXT_PUBLIC_APP_URL` with the canonical HTTPS URL, plus `RESEND_API_KEY` and a verified `EMAIL_FROM`. The service-role key is used only by server-side routes; normal invitation mutations run through authenticated, manager-checked RPCs.

Before inviting customers, use separate test accounts to verify: owner and admin permissions, an invite to a new account, an invite to an existing account, email mismatch rejection, expired and reused links, full-seat rejection, revoke, member removal, and cross-workspace isolation. Those PostgreSQL and email journeys remain unverified until the project and sender are configured.
