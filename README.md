# URBNMIND Studio par Adriano Bosso

Boutique streetwear de démonstration inspirée de la vidéo fournie. Interface française, design responsive, photos locales et aucun paiement réel.

[Ouvrir la boutique en ligne](https://urbnmind-studio-bosso.etherealpastry8.chatgpt.site/)

## Utilisation

Node.js 20 ou supérieur. Aucune installation de dépendance nécessaire.

```sh
npm run dev
npm test
npm run check
```

Ouvrir http://127.0.0.1:4173. Le port peut être modifié via la variable `PORT`.

## Fonctionnalités

- Catalogue de six références illustratives ; filtres Femme, Homme, Unisexe ; recherche sans distinction d’accents ; tri des prix.
- Fiches produit avec choix obligatoire de taille et guide indicatif.
- Favoris, panier persistant et synchronisation entre les onglets d’une même origine.
- Quantités limitées à dix par variante, suppression des lignes, calcul en centimes.
- Simulation de commande explicite, sans collecte de données personnelles ni appel à un paiement.
- Menu mobile, navigation clavier, fenêtres modales natives, labels accessibles et respect des préférences de réduction des animations.

## Architecture

`dist/` est le site statique prêt à héberger. `catalog.js` porte les références et la logique testable ; `app.js` gère l’interface. `server.mjs` est seulement un serveur de développement local. `.openai/hosting.json` décrit le déploiement Sites. Aucun secret n’est conservé dans le projet.

Les prix, tailles, coloris et visuels sont illustratifs. Le guide des tailles n’est pas une fiche technique marchande. Les pastilles de couleurs sont décoratives et ne sélectionnent pas de variante réelle. Les photos sont enregistrées localement ; les polices sont téléchargées par le navigateur depuis Google Fonts.

## Avant toute vente réelle

Remplacer le catalogue par les produits autorisés à la vente, leurs photos, stocks et mesures. Ajouter les informations du vendeur, conditions de vente, livraison, retours et confidentialité adaptées. Connecter un backend de commande et un prestataire de paiement : les prix et stocks doivent être validés côté serveur, jamais acceptés depuis le navigateur.

## Validation

Six tests automatisés vérifient la restauration d’un stockage corrompu, les variantes inconnues, le plafonnement des quantités, le calcul du panier, les filtres combinés, le tri et la présence des images. Le parcours taille → panier → quantité → simulation a également été vérifié dans le navigateur.

Voir `AUDIT.md` pour les constats sur la vidéo et les améliorations.
