import { useEffect, useRef, useState } from 'react'
import { bonusOpen } from '../course/plan.ts'
import { askPassword, closeSettings, edit, exportFile, importFile, logOut, set, useSetting, useStore } from '../store/store.ts'
import { Choice, Title } from './bits.tsx'

/** Opens over whatever you're doing, so closing it puts you right back. */
export function Settings() {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current?.showModal() }, [])
  // The browser reports the closing a moment later. Don't wait for it, or reopening right away gets closed too.
  const close = () => { box.current?.close(); closeSettings() }
  const { progress: p, canSave, waiting, offline } = useStore()
  const pause = useSetting('pause', 0.4)
  const [draft, setDraft] = useState(pause)
  const [message, setMessage] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const [leaving, setLeaving] = useState(false)
  const [stuck, setStuck] = useState(false)
  const last = Number(p.settings.lastBackup ?? 0)
  return (
    <dialog ref={box} className="sheet" aria-label="Settings" onClose={closeSettings} onClick={(e) => { if (e.target === box.current) close() }}>
    <button className="x" aria-label="Close" onClick={close}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 1 15 15M15 1 1 15" /></svg></button>
    <div className="settings">
      <Title>Settings</Title>
      <section className="cell when"><strong>{canSave ? 'Logged in' : 'Looking around'}</strong><span className="dim">{!canSave ? 'Nothing you do is saved' : !waiting ? 'Everything is saved' : offline ? `${waiting} not sent yet. The server can't be reached.` : `${waiting} to send`}</span></section>

      <Item name="Account" about={canSave ? 'Your progress is saved to lifefolders. Logging out here logs you out there too, in this browser.' : 'Anyone can look around and practice. Saving takes your lifefolders password.'}>
        <div className="choice">{canSave
          ? <button disabled={leaving} onClick={async () => { setLeaving(true); setStuck(!(await logOut())); setLeaving(false) }}>{leaving ? 'Logging out' : 'Log out'}</button>
          : <button onClick={() => void askPassword()}>Log in</button>}</div>
        {stuck && <p role="status" className="bad">Some results haven't reached the server, and logging out would lose them. Try again when you're connected.</p>}
      </Item>
      <Item name="Time between turns" about="How long auto-play waits before each turn of a setup.">
        <div className="slider"><input type="range" min={0} max={1.5} step={0.05} value={draft} aria-label="Time between turns, in seconds" onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={() => set('pause', draft)} onKeyUp={() => set('pause', draft)} onBlur={() => draft !== pause && set('pause', draft)} /><output>{draft.toFixed(2)} s</output></div>
      </Item>
      <Item name="Bonus stage" about="COLL and Winter Variation open on their own once you average 15 seconds over 12 solves.">
        <Choice label="Bonus stage" value={bonusOpen(p) ? 'open' : 'wait'} options={[['wait', 'Wait for 15'], ['open', 'Open now']]} onChange={(v) => set('bonus', v === 'open')} />
      </Item>
      <Item name="Backup" about={last ? `Last exported ${new Date(last).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. Importing adds to what's here and never overwrites it.` : "A copy of your progress as a file. Importing adds to what's here and never overwrites it."}>
        <div className="choice"><button onClick={exportFile}>Export</button><button onClick={() => edit(() => file.current?.click())}>Import</button></div>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try { const n = await importFile(f); setMessage(n ? `Added ${n} saved things.` : 'Everything in that file was already here.') } catch (err) { setMessage(err instanceof SyntaxError ? "That file isn't a Learn Cubing backup." : (err as Error).message) }
        }} />
        {message && <p role="status">{message}</p>}
      </Item>
      <Item name="Starting point" about="Change which cases count as already known."><a className="link" href="#/known" onClick={close}>Mark what I know</a></Item>
    </div>
    </dialog>
  )
}

export function Item({ name, about, children }: { name: string; about: string; children: React.ReactNode }) {
  return <section className="item"><div className="cell"><h2>{name}</h2><p className="dim">{about}</p></div><div className="cell">{children}</div></section>
}
