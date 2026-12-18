import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './theme/theme.css'
import './theme-light.css'
import './theme/auth.css'
import './theme/compacto.css'
import './theme/responsive.css'
import './theme/movil.css'
import { aplicarTema, temaInicial } from './theme/theme.js'
import App from './App.jsx'

aplicarTema(temaInicial())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
