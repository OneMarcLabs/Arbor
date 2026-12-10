import { useCallback, useEffect, useState } from 'react'
import type { Account } from '../../../../shared/types'
import { errorMessage, rpc } from '../../api'
import { useUi } from '../../stores/ui'

export function AccountsView() {
  const { ask, confirm, showError } = useUi.getState()
  const [accounts, setAccounts] = useState<Account[]>([])

  const load = useCallback(() => {
    rpc<Account[]>('ListAccounts').then(setAccounts, (error) => showError(errorMessage(error)))
  }, [showError])

  useEffect(load, [load])

  const add = async () => {
    const values = await ask({
      title: 'Add GitLab account',
      fields: [
        { name: 'serverUrl', label: 'Server URL', initial: 'https://' },
        { name: 'token', label: 'Personal Access Token', type: 'password', hint: 'Needs the read_api and write_repository scopes. Stored by Git Credential Manager in your system keyring.' }
      ],
      confirmLabel: 'Connect'
    })
    if (!values) return
    try {
      showError(null)
      await rpc('AddAccount', values)
      load()
    } catch (error) {
      showError(errorMessage(error))
    }
  }

  const remove = async (account: Account) => {
    if (!(await confirm('Remove account', `Remove ${account.username} on ${account.serverUrl} and erase its stored token?`, 'Remove'))) return
    try {
      await rpc('RemoveAccount', { accountId: account.id })
      load()
    } catch (error) {
      showError(errorMessage(error))
    }
  }

  return (
    <div className="accounts">
      <div className="toolbar">
        <h2>Accounts</h2>
        <div className="spacer" />
        <button className="primary" onClick={() => void add()}>Add GitLab account</button>
      </div>
      <div className="account-list">
        {accounts.length === 0 && <div className="empty">No accounts yet. Add a GitLab server to use its repositories over HTTPS.</div>}
        {accounts.map((account) => (
          <div className="account-row" key={account.id}>
            <strong>{account.username}</strong>
            <span className="muted">{account.serverUrl}</span>
            <div className="spacer" />
            <button onClick={() => void remove(account)}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  )
}
