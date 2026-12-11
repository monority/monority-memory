# ADR-0009 — Distribution : Desktop autonome, Cloud et IA monétisables

- **Statut :** Accepté (modèle tarifaire détaillé à définir)
- **Date :** 2026-12-11
- **Décision liée :** D6 (`monority-memory-setup.md` §11.2)
- **Remplace :** —

## Contexte

Le produit doit financer son infrastructure Cloud et ses coûts IA sans détruire la valeur de la version locale, qui constitue la promesse principale et le gage de confiance.

## Décision

Orientation retenue :

- **Desktop gratuit ou autonome** ;
- **fonctionnalités Cloud monétisables** ;
- **services IA monétisables**.

La valeur locale du produit ne doit **pas** être artificiellement supprimée pour imposer un abonnement. Le modèle commercial précis reste à définir à partir des coûts réels et des usages.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| Abonnement obligatoire | Revenu récurrent simple | Contredit la promesse locale, rejet probable |
| Achat unique | Simple | Ne finance pas le Cloud récurrent |
| Desktop gratuit + Cloud/IA payants | Adoption large, coûts alignés | Conversion à démontrer |
| Open source du cœur | Confiance | Modèle économique à trouver |

## Conséquences

### Positives
- L'utilisateur peut posséder sa mémoire sans payer.
- Les coûts variables (stockage, IA) sont portés par ceux qui les consomment.

### Négatives / coûts
- La conversion locale → payant n'est pas garantie.
- Les quotas et la mesure des coûts deviennent nécessaires.

### Neutres
- Le modèle tarifaire (abonnement, usage, offres pro) reste ouvert.

## Preuves et suivi

À arbitrer en Phase 5 sur la base des coûts mesurés et des usages observés. Toute décision tarifaire fera l'objet d'un nouvel ADR.
