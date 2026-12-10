function lineClass(line: string): string {
  if (line.startsWith('@@')) return 'hunk-line'
  if (line.startsWith('+') && !line.startsWith('+++')) return 'add-line'
  if (line.startsWith('-') && !line.startsWith('---')) return 'del-line'
  return ''
}

export function DiffText({ text }: { text: string }) {
  return (
    <pre className="diff">
      {text.split('\n').map((line, index) => (
        <div key={index} className={lineClass(line)}>
          {line || ' '}
        </div>
      ))}
    </pre>
  )
}
