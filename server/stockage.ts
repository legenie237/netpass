// Stockage Netpass 2027 : base SQLite (node:sqlite) au lieu d'un gros fichier JSON réécrit à chaque vente.
// Chaque objet (vente, revendeur, session…) est une ligne : seules les lignes qui ont changé sont réécrites.
// Au premier démarrage, l'ancien fichier .data/geny-store.json est importé (et gardé tel quel en sauvegarde).
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Collections « dictionnaire » du magasin : une ligne par clé
export const COLLECTIONS = [
  'resellers',
  'vendors',
  'orders',
  'sessions',
  'withdrawals',
  'waChats',
  'priceGrids',
  'announcements',
  'processedWebhookEvents',
  'pauseLifts',
] as const;

export class Stockage {
  private db: DatabaseSync;
  private dernier = new Map<string, string>(); // "collection\u0000id" -> json enregistré

  constructor(cheminBase: string) {
    this.db = new DatabaseSync(cheminBase);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS entites (collection TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (collection, id));
      CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, json TEXT NOT NULL);
    `);
    try {
      fs.chmodSync(cheminBase, 0o600);
    } catch {}
  }

  estVide(): boolean {
    const a = this.db.prepare('SELECT COUNT(*) AS n FROM entites').get() as { n: number };
    const b = this.db.prepare('SELECT COUNT(*) AS n FROM reglages').get() as { n: number };
    return a.n === 0 && b.n === 0;
  }

  // Relit tout le magasin sous la même forme que l'ancien fichier JSON
  lireTout(): Record<string, any> {
    const brut: Record<string, any> = {};
    for (const c of COLLECTIONS) brut[c] = {};
    for (const r of this.db.prepare('SELECT collection, id, json FROM entites').iterate() as Iterable<any>) {
      if (!brut[r.collection]) brut[r.collection] = {};
      brut[r.collection][r.id] = JSON.parse(r.json);
      this.dernier.set(r.collection + '\u0000' + r.id, r.json);
    }
    for (const r of this.db.prepare('SELECT cle, json FROM reglages').iterate() as Iterable<any>) {
      brut[r.cle] = JSON.parse(r.json);
      this.dernier.set('\u0001' + r.cle, r.json);
    }
    return brut;
  }

  // Écrit seulement ce qui a changé depuis la dernière fois, en une transaction
  enregistrer(magasin: Record<string, any>): number {
    let ecrits = 0;
    const upsertE = this.db.prepare('INSERT INTO entites (collection, id, json) VALUES (?, ?, ?) ON CONFLICT(collection, id) DO UPDATE SET json = excluded.json');
    const delE = this.db.prepare('DELETE FROM entites WHERE collection = ? AND id = ?');
    const upsertR = this.db.prepare('INSERT INTO reglages (cle, json) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET json = excluded.json');
    const delR = this.db.prepare('DELETE FROM reglages WHERE cle = ?');
    const vus = new Set<string>();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const c of COLLECTIONS) {
        const dict = magasin[c];
        if (!dict || typeof dict !== 'object') continue;
        for (const [id, val] of Object.entries(dict)) {
          if (val === undefined) continue;
          const k = c + '\u0000' + id;
          vus.add(k);
          const json = JSON.stringify(val);
          if (this.dernier.get(k) !== json) {
            upsertE.run(c, id, json);
            this.dernier.set(k, json);
            ecrits++;
          }
        }
      }
      for (const [cle, val] of Object.entries(magasin)) {
        if ((COLLECTIONS as readonly string[]).includes(cle) || val === undefined) continue;
        const k = '\u0001' + cle;
        vus.add(k);
        const json = JSON.stringify(val);
        if (this.dernier.get(k) !== json) {
          upsertR.run(cle, json);
          this.dernier.set(k, json);
          ecrits++;
        }
      }
      for (const k of [...this.dernier.keys()]) {
        if (vus.has(k)) continue;
        if (k.startsWith('\u0001')) delR.run(k.slice(1));
        else {
          const i = k.indexOf('\u0000');
          delE.run(k.slice(0, i), k.slice(i + 1));
        }
        this.dernier.delete(k);
        ecrits++;
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      // On oublie l'état mémorisé : le prochain enregistrement réécrira tout
      this.dernier.clear();
      throw e;
    }
    return ecrits;
  }

  // Copie de secours cohérente (VACUUM INTO), pour les sauvegardes avant mise à jour
  sauvegarder(vers: string) {
    this.db.exec(`VACUUM INTO '${vers.replace(/'/g, "''")}'`);
  }

  fermer() {
    this.db.close();
  }
}
