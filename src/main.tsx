/**
 * Arquivo: main.tsx
 *
 * Objetivo:
 * Ponto de entrada da aplicação React.
 *
 * Responsabilidades:
 * - importar o CSS global (Tailwind + fontes);
 * - montar o componente raiz (App) no elemento #root do index.html.
 *
 * Links:
 * - ver src/App.tsx (componente raiz)
 * - ver src/index.css (estilos globais e import do Tailwind)
 * - ver index.html (elemento #root)
 */

import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
