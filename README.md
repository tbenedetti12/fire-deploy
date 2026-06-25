# FIRE Engine

Application de simulation patrimoniale et FIRE (React + Vite + Tailwind).

## Lancer en local

```bash
npm install
npm run dev
```

Ouvre l'URL affichée dans le terminal (en général http://localhost:5173).

## Déployer sur Vercel via GitHub

1. **Créer le repo GitHub**
   - Crée un nouveau dépôt vide sur github.com (ex. `fire-engine`)
   - Depuis ce dossier :
     ```bash
     git init
     git add .
     git commit -m "Initial commit"
     git branch -M main
     git remote add origin https://github.com/TON-PSEUDO/fire-engine.git
     git push -u origin main
     ```

2. **Connecter à Vercel**
   - Va sur vercel.com → "Add New" → "Project"
   - Importe le repo `fire-engine`
   - Vercel détecte automatiquement Vite (Framework Preset : "Vite")
     - Build Command : `npm run build`
     - Output Directory : `dist`
   - Clique "Deploy"

3. C'est en ligne. Chaque `git push` sur `main` redéploie automatiquement.

## Structure

- `src/FireEngine.jsx` — le composant applicatif complet (moteur de calcul + interface)
- `src/main.jsx` — point d'entrée React
- `src/index.css` — Tailwind
- `tailwind.config.js` / `postcss.config.js` — configuration Tailwind
"# fire-deploy" 
"# fire-deploy" 
