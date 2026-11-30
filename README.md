# URBNMIND Studio par Adriano Bosso

Boutique streetwear en français avec catalogue, recherche, filtres, tailles, favoris et panier. La démonstration fonctionne sur téléphone et propose une commande simulée.

- [Ouvrir la démonstration sur GitHub Pages](https://bossozephyrin-star.github.io/urbnmind-studio/)
- [Ouvrir la démonstration sur Sites](https://urbnmind-studio-bosso.etherealpastry8.chatgpt.site/)

Node.js 22.17 ou supérieur. Aucune dépendance à installer.

```sh
npm run dev
npm run check
npm test
```

Ouvrir `http://127.0.0.1:4173`. Sans configuration, le serveur démarre en démonstration.

| Dossier | Contenu |
| --- | --- |
| `dist/` | Interface, catalogue de démonstration et ressources statiques |
| `server/` | Catalogue marchand, commandes, stock et Stripe Checkout |
| `docs/` | Guide de configuration, exemple de catalogue et analyse de la vidéo |
| `tests/` | Tests du catalogue et du parcours de paiement côté serveur |

Le serveur crée une session Stripe avec les prix du catalogue, réserve les tailles en base SQLite et vérifie les notifications signées avant de confirmer une commande. Les coordonnées de livraison et le paiement sont collectés dans Stripe.

GitHub Pages publie les fichiers statiques de `dist/` à chaque mise à jour de `main`. Les ventes nécessitent un hébergement Node.js en HTTPS doté d’un volume persistant. [Configurer la boutique et le paiement](docs/vente.md)
