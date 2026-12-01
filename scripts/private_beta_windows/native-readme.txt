NIGHTMERIT — COPIE NATIVE WINDOWS ISOLÉE (candidat à valider sur PC)

Ce mode explicite utilise le profil DONNEES-FICTIVES/profil de CE dossier,
un navigateur fourni avec son profil séparé, et le port local __NATIVE_PORT__.
Il ne lit pas les profils habituels et ne recherche pas une autre instance.
Le manifeste doit inclure candidate/AstroPilot.exe, browser/chrome.exe et les
fichiers du lanceur. Extraire une nouvelle copie complète ; ne pas remplacer
un ancien kit ou un profil. Ce lanceur ne signe pas le programme.

1. PREPARER-NAVIGATEUR-NATIF.cmd : accorde aux deux SID AppContainer Windows
   uniquement lecture/exécution sur browser et ses descendants. Les ACL avant
   et après sont conservées dans RESULTATS-NATIFS. Aucun droit d’écriture, droit
   sur les parents ou le profil, élévation ou désactivation du sandbox.
   En cas de refus Windows, conserver le message ; ne pas retirer les protections.
2. VERIFIER-COPIE-NATIVE.cmd : contrôle chemins, manifeste, droits et port,
   sans créer le profil ni lancer NightMerit ou Chromium.
3. Dans une copie vide, GERER-MES-DONNEES.cmd ouvre l’assistant. Sélectionner
   la sauvegarde fictive et confirmer après contrôle. Dans une copie restaurée,
   ce même bouton permet de consulter/sauvegarder le profil ; il ne le refuse
   pas et ne restaure pas par-dessus.
4. Fermer le navigateur puis Entrée dans la console pour arrêter cette copie.
5. LANCER-TEST-WINDOWS.cmd ouvre l’application sur son profil restauré.
   Vérifier les plans, compteurs et archives en lecture, sans actualiser la météo.
   Arrêter puis rouvrir pour contrôler la persistance, puis arrêter à nouveau.

Un profil non reconnu est conservé et bloque le lancement. Un port occupé
n’entraîne aucun arrêt de l’autre programme. Les liens/jonctions sont refusés.
La bannière d’identité est liée à l’identité réelle du dossier ; déplacer une
copie ouverte rend les opérations indisponibles. Fermer avant de déplacer.
Le mode Sandbox reste le mode de génération par défaut, distinct de celui-ci.
Les données stables/partagées ne sont pas prises en charge par ce mode natif.
