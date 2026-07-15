# Déploiement du Fichier Formateurs sur Azure

## Ce dont tu as besoin avant de commencer
- Un compte GitHub (tu en as un ✅)
- Un abonnement Azure actif (tu en as un ✅)
- Une clé API Anthropic (Claude) — à créer sur https://console.anthropic.com si tu n'en as pas.
  ⚠️ Cette clé est facturée séparément par Anthropic à l'usage (au token), indépendamment de ton abonnement Claude.ai. Pour 50-100 CV, le coût est très faible (quelques centimes à quelques euros au total), mais garde un œil sur ta facturation Anthropic.

## Étape 1 — Mettre le code sur GitHub
1. Crée un nouveau dépôt GitHub (public ou privé, peu importe).
2. Ajoute tous les fichiers de ce dossier (`index.html`, `script.js`, `staticwebapp.config.json`, et le dossier `api/`) à la racine du dépôt.
3. Pousse (commit + push) sur la branche `main`.

## Étape 2 — Créer la Storage Account (base de données + photos)
1. Dans le Portail Azure, recherche "Comptes de stockage" → "Créer".
2. Choisis ton abonnement et un groupe de ressources (crée-en un nouveau si besoin, ex. `rg-fichier-formateurs`).
3. Nom du compte : unique, ex. `stfichierformateurs`.
4. Région : la plus proche de toi (ex. France Central).
5. Performances : **Standard**. Redondance : **LRS** (la moins chère, largement suffisante ici).
6. Crée la ressource.
7. Une fois créée : va dans **Clés d'accès** (menu de gauche) → copie la **chaîne de connexion** (Connection string) de la clé 1. Garde-la de côté, tu en auras besoin à l'étape 4.

## Étape 3 — Créer la Static Web App
1. Dans le Portail Azure, recherche "Static Web Apps" → "Créer".
2. Abonnement + groupe de ressources : les mêmes que l'étape 2.
3. Nom : ex. `fichier-formateurs`.
4. Plan d'hébergement : **Gratuit (Free)**.
5. Source de déploiement : **GitHub** → connecte-toi et autorise Azure à accéder à ton compte.
6. Sélectionne l'organisation, le dépôt et la branche `main` créés à l'étape 1.
7. Détails de build :
   - Emplacement de l'application (App location) : `/`
   - Emplacement de l'API (Api location) : `api`
   - Emplacement de sortie (Output location) : *(laisser vide)*
8. Crée la ressource. Azure ajoute automatiquement un fichier de workflow GitHub Actions dans ton dépôt et lance un premier déploiement (quelques minutes).

## Étape 4 — Configurer les variables (mot de passe, clé API, connexion au stockage)
1. Une fois la Static Web App créée, va dans **Configuration** (menu de gauche).
2. Ajoute ces 4 variables d'application (bouton "+ Ajouter") :

| Nom | Valeur |
|---|---|
| `APP_PASSWORD` | Le mot de passe que tu veux utiliser pour accéder au fichier |
| `SESSION_SECRET` | Une chaîne aléatoire longue et unique (ex. générée par ton gestionnaire de mots de passe) — sert uniquement à sécuriser les sessions de connexion |
| `ANTHROPIC_API_KEY` | Ta clé API Anthropic (commence par `sk-ant-...`) |
| `AZURE_STORAGE_CONNECTION_STRING` | La chaîne de connexion copiée à l'étape 2 |

3. Clique sur **Enregistrer**.

## Étape 5 — Ouvrir l'application
1. Retourne dans la page **Vue d'ensemble** de la Static Web App.
2. Copie l'**URL** affichée (ex. `https://xxxxx.azurestaticapps.net`).
3. Ouvre-la dans ton navigateur : tu dois voir l'écran "Accès protégé". Saisis le mot de passe défini à l'étape 4.
4. Teste l'ajout d'un CV pour vérifier que tout fonctionne (import, extraction, sauvegarde).

## En cas de problème
- **"Mot de passe incorrect"** : vérifie que la variable `APP_PASSWORD` est bien enregistrée dans la Configuration (Étape 4), et qu'il n'y a pas d'espace en trop.
- **Erreur pendant l'analyse du CV** : vérifie la variable `ANTHROPIC_API_KEY` et que ton compte Anthropic a du crédit actif.
- **Erreur de sauvegarde des fiches** : vérifie la variable `AZURE_STORAGE_CONNECTION_STRING`.
- Le déploiement se refait automatiquement à chaque `git push` sur la branche `main` (visible dans l'onglet "Actions" de ton dépôt GitHub).

## Changer le mot de passe plus tard
Modifie simplement la valeur de `APP_PASSWORD` dans la Configuration de la Static Web App, puis "Enregistrer". Prend effet immédiatement, sans redéploiement.

## Coût estimé (usage 50-100 CV, petite équipe)
- Static Web App (Free) : 0 €
- Stockage (Table + Blob, quelques Mo) : quelques centimes/mois
- API Anthropic : à l'usage, de l'ordre de quelques centimes par CV analysé
