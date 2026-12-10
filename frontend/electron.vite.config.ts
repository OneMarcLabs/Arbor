import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// The application icon lives in resources/branding at the repository root, shared with packaging,
// and the changelog the app shows is the repository's own CHANGELOG.md.
const branding = resolve(__dirname, '../resources/branding')
const repositoryRoot = resolve(__dirname, '..')

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    plugins: [react()],
    resolve: { alias: { '@branding': branding, '@root': repositoryRoot } },
    server: { fs: { allow: ['.', branding, resolve(repositoryRoot, 'CHANGELOG.md')] } }
  }
})
