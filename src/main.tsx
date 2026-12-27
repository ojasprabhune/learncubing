import { createRoot } from 'react-dom/client'
import { App } from './ui/App.tsx'
import './ui/style.css'

createRoot(document.getElementById('root')!).render(<App />)

if (import.meta.env.PROD) void navigator.serviceWorker?.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {})
