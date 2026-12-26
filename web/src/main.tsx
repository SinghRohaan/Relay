import { createRoot } from 'react-dom/client'
import '@fontsource-variable/funnel-display/index.css'
import '@fontsource-variable/funnel-sans/index.css'
import '@fontsource-variable/anek-tamil/standard.css'
import './app.css'
import { Gate } from './Gate.tsx'
createRoot(document.getElementById('root')!).render(<Gate />)
