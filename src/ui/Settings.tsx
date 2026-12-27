import { useRef, useState } from 'react'
import { bonusOpen } from '../course/plan.ts'
import { exportFile, importFile, set, useSetting, useStore } from '../store/store.ts'
import { Choice, Title } from './bits.tsx'

export function Settings() {
  const { progress: p, events } = useStore()
  const pause = useSetting('pause', 0.4)
  const [draft, setDraft] = useState(pause)
  const [message, setMessage] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const last = Number(p.settings.lastBackup ?? 0)
  return (
    <div className="settings">
      <Title>Settings</Title>
      <section className="cell when"><strong>{events.length ? 'Saved in this browser' : 'Nothing saved yet'}</strong><span className="dim">No account. Back up to keep it safe.</span></section>

      <Item name="Time between turns" about="How long auto-play waits before each turn of a setup.">
        <div className="slider"><input type="range" min={0} max={1.5} step={0.05} value={draft} aria-label="Time between turns, in seconds" onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={() => set('pause', draft)} onKeyUp={() => set('pause', draft)} onBlur={() => draft !== pause && set('pause', draft)} /><output>{draft.toFixed(2)} s</output></div>
      </Item>
      <Item name="Bonus stage" about="COLL and Winter Variation open on their own once you average 15 seconds over 12 solves.">
        <Choice label="Bonus stage" value={bonusOpen(p) ? 'open' : 'wait'} options={[['wait', 'Wait for 15'], ['open', 'Open now']]} onChange={(v) => set('bonus', v === 'open')} />
      </Item>
      <Item name="Backup" about={last ? `Last saved ${new Date(last).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. Importing adds to what's here and never overwrites it.` : "Not saved yet. Importing adds to what's here and never overwrites it."}>
        <div className="choice"><button onClick={exportFile}>Export</button><button onClick={() => file.current?.click()}>Import</button></div>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try { const n = await importFile(f); setMessage(n ? `Added ${n} saved things.` : 'Everything in that file was already here.') } catch (err) { setMessage(err instanceof SyntaxError ? "That file isn't a Learn Cubing backup." : (err as Error).message) }
        }} />
        {message && <p role="status">{message}</p>}
      </Item>
      <Item name="Starting point" about="Change which cases count as already known."><a className="link" href="#/known">Mark what I know</a></Item>
    </div>
  )
}

export function Item({ name, about, children }: { name: string; about: string; children: React.ReactNode }) {
  return <section className="item"><div className="cell"><h2>{name}</h2><p className="dim">{about}</p></div><div className="cell">{children}</div></section>
}
