import { type ReactNode, useEffect, useState } from 'react'
import icon from '@branding/icon.svg'
import { api } from '../../api'

const LICENSE_URL = 'https://www.apache.org/licenses/LICENSE-2.0'
const PROJECT_URL = 'https://github.com/fmarcelinoPT/arbor'
const SUPPORT_URL = 'https://buymeacoffee.com/fmarcelino'

/** A link that opens in the system browser instead of navigating the window. */
function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault()
        void api.openExternal(href)
      }}
    >
      {children}
    </a>
  )
}

export function AboutDialog({ onClose, onOpenChangelog }: { onClose: () => void; onOpenChangelog: () => void }) {
  const [version, setVersion] = useState('')

  useEffect(() => {
    void api.appVersion().then(setVersion)
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog about" role="dialog" aria-modal="true" aria-labelledby="about-title">
        <img className="about-icon" src={icon} alt="" width={88} height={88} />
        <h2 id="about-title">Arbor</h2>
        <p className="about-version">Version {version}</p>
        <p>A Git client for platforms made of many repositories.</p>
        <p>
          Created by <strong>Filipe Marcelino</strong>.
        </p>
        <p className="about-legal">
          Copyright 2026 Filipe Marcelino. Licensed under the{' '}
          <ExternalLink href={LICENSE_URL}>Apache License 2.0</ExternalLink>
          .
        </p>
        <p className="about-legal">Built with Electron, React and .NET.</p>
        <p className="about-legal">
          <ExternalLink href={PROJECT_URL}>Source code</ExternalLink>
          {' · '}
          <ExternalLink href={SUPPORT_URL}>Support Arbor</ExternalLink>
        </p>
        <div className="actions">
          <button onClick={onOpenChangelog}>What's new</button>
          <button className="primary" autoFocus onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
