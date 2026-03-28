"use client";

import { FormEvent, useEffect, useState } from "react";

import { Button, Card, Field, Select } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type Role = {
  id: string;
  key: string;
  name: string;
  description: string;
};

type Member = {
  id: string;
  user: {
    id: string;
    email: string;
    name: string;
  };
  role: Role;
};

type Invitation = {
  id: string;
  email: string | null;
  inviteType: "EMAIL" | "LINK";
  createdAt: string;
};

export default function TeamPage() {
  const { activeWorkspaceId, session } = useSession();
  const [roles, setRoles] = useState<Role[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);

  const load = async () => {
    if (!activeWorkspaceId) {
      return;
    }

    const [rolesData, membersData, invitationData] = await Promise.all([
      apiFetch<Role[]>(`/workspaces/${activeWorkspaceId}/roles`),
      apiFetch<Member[]>(`/workspaces/${activeWorkspaceId}/members`),
      apiFetch<Invitation[]>(`/workspaces/${activeWorkspaceId}/invitations`)
    ]);

    setRoles(rolesData);
    setMembers(membersData);
    setInvitations(invitationData);
  };

  useEffect(() => {
    void load();
  }, [activeWorkspaceId]);

  const createInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const response = await apiFetch<{ inviteUrl: string }>(`/workspaces/${activeWorkspaceId}/invitations`, {
      method: "POST",
      csrfToken: session.csrfToken,
      body: {
        email: form.get("email") || undefined,
        inviteType: form.get("inviteType"),
        roleId: form.get("roleId")
      }
    });
    setInviteUrl(response.inviteUrl);
    formElement.reset();
    await load();
  };

  const createRole = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    await apiFetch(`/workspaces/${activeWorkspaceId}/roles`, {
      method: "POST",
      csrfToken: session.csrfToken,
      body: {
        key: form.get("key"),
        name: form.get("name"),
        description: form.get("description"),
        permissions: String(form.get("permissions"))
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      }
    });
    formElement.reset();
    await load();
  };

  const updateMemberRole = async (membershipId: string, roleId: string) => {
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    await apiFetch(`/workspaces/${activeWorkspaceId}/members/${membershipId}/role`, {
      method: "POST",
      csrfToken: session.csrfToken,
      body: { roleId }
    });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Members</p>
          <div className="mt-6 space-y-4">
            {members.map((member) => (
              <div key={member.id} className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border)] bg-white p-4">
                <div>
                  <p className="font-medium text-ink">{member.user.name}</p>
                  <p className="mt-1 text-sm text-[var(--muted)]">{member.user.email}</p>
                </div>
                <div className="flex items-center gap-3">
                  <select
                    className="rounded-2xl border border-[var(--border)] bg-white px-3 py-2 text-sm"
                    defaultValue={member.role.id}
                    onChange={(event) => updateMemberRole(member.id, event.target.value)}
                  >
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Invite member</p>
          <form className="mt-6 space-y-4" onSubmit={createInvite}>
            <Field label="Email (optional for share link)" name="email" type="email" />
            <Select label="Invite type" name="inviteType" defaultValue="EMAIL">
              <option value="EMAIL">Email</option>
              <option value="LINK">Share link</option>
            </Select>
            <Select label="Role" name="roleId">
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </Select>
            {inviteUrl ? <p className="text-sm text-emerald-700 break-all">{inviteUrl}</p> : null}
            <Button type="submit">Create invitation</Button>
          </form>
        </Card>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_0.95fr]">
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Roles</p>
          <div className="mt-6 space-y-4">
            {roles.map((role) => (
              <div key={role.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="font-medium text-ink">{role.name}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">{role.description}</p>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Create custom role</p>
          <form className="mt-6 space-y-4" onSubmit={createRole}>
            <Field label="Key" name="key" placeholder="showrunner" required />
            <Field label="Name" name="name" required />
            <Field label="Description" name="description" required />
            <Field label="Comma-separated permissions" name="permissions" placeholder="workspace.view,studio.manage" required />
            <Button type="submit">Save role</Button>
          </form>
        </Card>
      </div>
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Recent invitations</p>
        <div className="mt-6 space-y-4">
          {invitations.map((invite) => (
            <div key={invite.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
              <p className="font-medium text-ink">{invite.email ?? "Share link invitation"}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">{invite.inviteType} · {new Date(invite.createdAt).toLocaleString()}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
