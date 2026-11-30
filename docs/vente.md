# Activer les ventes

## Préparer le catalogue

Copier `docs/shop.example.json` vers `shop.config.json`. Renseigner les références, photos dans `dist/assets/`, tailles disponibles, prix de vente en centimes d’euro, stocks, pays et frais de livraison. L’identifiant produit et la taille forment la clé de stock. Utiliser une référence stable pour chaque produit. Renseigner l’adresse d’assistance, le nom du vendeur et les liens HTTPS vers ses pages d’information.

Le stock de configuration initialise chaque référence et taille une seule fois. Après l’ouverture, conserver le fichier SQLite et ajouter les réassorts dans `stock.remaining` sur le serveur avec une transaction SQLite, via le volume persistant. Une mise à jour du fichier JSON ne remet pas le stock à zéro. Pour retirer définitivement une taille de la vente, la retirer du catalogue en conservant la base pour l’historique des commandes.

## Vérifier Stripe en mode test

1. Copier `.env.example` vers `.env`, définir `SHOP_MODE=test`, renseigner la clé serveur de test et le secret de signature du webhook de test.
2. Lancer `node --env-file=.env server.mjs`. En local, Stripe CLI peut transmettre les événements à `http://127.0.0.1:4173/api/stripe/webhook`.
3. Tester un paiement accepté, un paiement refusé, une annulation et une expiration avec les moyens de paiement de test de Stripe. Vérifier le total incluant la livraison, le statut de commande, la remise en stock et les coordonnées de livraison dans Stripe.

Les tests du dépôt exercent l’API locale avec un substitut de Stripe. Une transaction Stripe de test reste nécessaire pour valider la configuration du compte et du webhook. [Documentation Stripe sur les tests](https://docs.stripe.com/testing)

## Mettre en ligne

1. Héberger le serveur Node.js derrière HTTPS, configurer l’origine publique exacte dans `shop.config.json` et utiliser un fichier SQLite sur un volume persistant avec sauvegardes. Servir les ressources statiques depuis la même origine. Configurer une limite de requêtes à la périphérie pour la création de sessions de paiement.
2. Dans Stripe, enregistrer l’URL `/api/stripe/webhook` pour `checkout.session.completed` et `checkout.session.expired`. Renseigner les liens d’assistance et de conditions de vente dans les paramètres publics Stripe. Configurer les reçus et valider le traitement fiscal prévu pour les prix déclarés TTC.
3. Après les tests et la validation du catalogue, mettre `SHOP_MODE=live` et injecter la clé serveur de production et le secret du webhook de production via le gestionnaire de secrets. Les clés restent côté serveur. Utiliser une base distincte du test et démarrer avec `npm start`.
4. Quand une commande est payée, retrouver sa référence dans les métadonnées de Stripe et utiliser les coordonnées de livraison collectées par Stripe pour l’expédier. Les annulations libèrent les quantités réservées. Les remboursements et les expéditions sont traités par le vendeur, avec mise à jour manuelle du stock si nécessaire.

[Documentation Stripe sur Checkout et le traitement des commandes](https://docs.stripe.com/checkout/fulfillment)
