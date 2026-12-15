import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { Holiday } from './components/Holiday.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Holiday />
    <App />
  </StrictMode>,
)
