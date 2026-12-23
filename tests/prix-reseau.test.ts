import assert from 'node:assert/strict';
import test from 'node:test';
import { prixReseauDepart } from '../src/prixReseau.ts';

test('prix fixes du 23/12, avec ou sans accents', () => {
  const attendu: [string, number][] = [
    ['Pass Flash', 150], ['Nuit Blanche', 600], ['Pass Journée', 400], ['Pass Week-end', 700],
    ['Pass Semaine Éco', 700], ['Pass Semaine Max', 1500], ['Pass Mensuel Découverte', 3225], ['Pass Mensuel Standard', 7200],
  ];
  for (const [nom, prix] of attendu) assert.equal(prixReseauDepart(nom), prix, nom);
  assert.equal(prixReseauDepart('PASS JOURNEE '), 400);
  assert.equal(prixReseauDepart('Forfait inconnu'), null);
});
