import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { QueryState } from '@/components/query-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useInviteUser, useUpdateUser, useUsers } from '@/features/users/api'

export function UsersPage() {
  const { t } = useTranslation()
  const users = useUsers()
  const invite = useInviteUser()
  const update = useUpdateUser()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'admin' | 'editor'>('editor')
  const error = invite.error ?? update.error

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t('users.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('users.description')}</p>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          invite.mutate(
            { email, role },
            { onSuccess: () => setEmail('') },
          )
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="invite-email">{t('users.email')}</Label>
          <Input
            id="invite-email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="invite-role">{t('users.role')}</Label>
          <select
            id="invite-role"
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={role}
            onChange={(event) => setRole(event.target.value as 'admin' | 'editor')}
          >
            <option value="editor">{t('users.roles.editor')}</option>
            <option value="admin">{t('users.roles.admin')}</option>
          </select>
        </div>
        <Button type="submit" disabled={invite.isPending}>
          {t('users.invite')}
        </Button>
      </form>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error instanceof Error ? error.message : t('users.error')}
        </p>
      ) : null}
      <QueryState query={users} isEmpty={(data) => data.users.length === 0}>
        {(data) => (
          <ul className="flex flex-col divide-y rounded-md border">
            {data.users.map((user) => (
              <li key={user.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="font-medium">{user.email}</span>
                <span className="text-sm text-muted-foreground">
                  {t(`users.statuses.${user.status}`)}
                </span>
                <select
                  aria-label={t('users.role')}
                  className="ml-auto h-9 rounded-md border bg-background px-2 text-sm"
                  value={user.role}
                  onChange={(event) =>
                    update.mutate({
                      id: user.id,
                      role: event.target.value as 'admin' | 'editor',
                    })
                  }
                >
                  <option value="editor">{t('users.roles.editor')}</option>
                  <option value="admin">{t('users.roles.admin')}</option>
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    update.mutate({ id: user.id, disabled: user.status !== 'disabled' })
                  }
                >
                  {user.status === 'disabled' ? t('users.enable') : t('users.disable')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </div>
  )
}
