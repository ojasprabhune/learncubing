import { useEffect, useRef, useState } from 'react'
import { WrongPassword } from '../store/server.ts'
import { closePassword, logIn } from '../store/store.ts'

export function Login() {
  const box = useRef<HTMLDialogElement>(null)
  const [password, setPassword] = useState('')
  const [state, setState] = useState<'idle' | 'checking' | 'slow'>('idle')
  const [problem, setProblem] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => { box.current?.showModal(); field.current?.focus() }, [])

  const submit = async () => {
    if (!password.trim() || state !== 'idle') return
    setProblem(null)
    setState('checking')
    const slow = setTimeout(() => setState('slow'), 2500)
    try {
      await logIn(password.trim())
      closePassword(true)
    } catch (e) {
      setProblem(e instanceof WrongPassword ? "That's not the password." : "Couldn't reach the server. Try again in a moment.")
      setState('idle')
    } finally {
      clearTimeout(slow)
    }
  }

  return (
    <dialog ref={box} aria-labelledby="login" onClose={() => closePassword()} onClick={(e) => { if (e.target === box.current) box.current.close() }}>
      <form className="cell" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <div className="row"><h2 id="login">Log in to save</h2><button type="button" className="link" onClick={() => box.current?.close()}>Cancel</button></div>
        <label htmlFor="password">Your lifefolders password</label>
        <div className="join"><input ref={field} id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setProblem(null) }} aria-describedby="login-status" /></div>
        <button className="solid" disabled={!password.trim() || state !== 'idle'}>{state === 'idle' ? 'Log in' : 'Checking'}</button>
        <p id="login-status" role="status" className={problem ? 'bad' : 'dim'}>{problem ?? (state === 'slow' ? 'The server was asleep. It takes about 15 seconds to wake.' : 'You can look around and practice without it.')}</p>
      </form>
    </dialog>
  )
}
