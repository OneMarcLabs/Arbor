import { useEffect, useMemo, useRef, useState } from 'react'
import changelogText from '@root/CHANGELOG.md?raw'
import { api } from '../../api'
import { inlineTokens, isCurrentRelease, parseChangelog } from './changelog'

function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineTokens(text).map((token, index) => {
        if (token.kind === 'code') return <code key={index}>{token.text}</code>
        if (token.kind === 'strong') return <strong key={index}>{token.text}</strong>
        if (token.kind === 'link' && /^https?:\/\//.test(token.url)) {
          return (
            <a key={index} href={token.url} onClick={(event) => {
              event.preventDefault()
              void api.openExternal(token.url)
            }}>
              {token.text}
            </a>
          )
        }
        return <span key={index}>{token.text}</span>
      })}
    </>
  )
}

/** The changelog bundled with the app, so it always describes the installed version and works offline. */
export function ChangelogDialog({ onClose }: { onClose: () => void }) {
  const releases = useMemo(() => parseChangelog(changelogText), [])
  const [version, setVersion] = useState('')
  const current = useRef<HTMLElement>(null)

  useEffect(() => {
    void api.appVersion().then(setVersion)
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => {
    current.current?.scrollIntoView({ block: 'start' })
  }, [version])

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog wide changelog" role="dialog" aria-modal="true" aria-labelledby="changelog-title">
        <h2 id="changelog-title">What's new</h2>
        <div className="changelog-body">
          {releases.map((release) => {
            const isCurrent = version !== '' && isCurrentRelease(release, version)
            return (
              <section key={release.version} ref={isCurrent ? current : undefined} className={isCurrent ? 'current' : ''}>
                <h3>
                  {release.version === 'Unreleased' ? 'Unreleased' : `Arbor ${release.version}`}
                  {release.date && <span className="changelog-date">{release.date}</span>}
                  {isCurrent && <span className="chip">Installed</span>}
                </h3>
                {release.sections.map((section) => (
                  <div key={section.title}>
                    <h4>{section.title}</h4>
                    <ul>
                      {section.items.map((item, index) => (
                        <li key={index}>
                          <Inline text={item} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            )
          })}
        </div>
        <div className="actions">
          <button className="primary" autoFocus onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
