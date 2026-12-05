import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import Database from 'better-sqlite3';

function postgresQuery(client, sql, parameters = []) {
	let index = 0;
	let query = sql
		.replace(/\?/g, () => `$${++index}`)
		.replace(/\s+COLLATE NOCASE/gi, '')
		.replace(/GROUP_CONCAT\(DISTINCT\s+([^)]*)\)/gi, "STRING_AGG(DISTINCT $1, ',')");
	const ignoreConflict = /^\s*INSERT\s+OR\s+IGNORE\s+INTO/i.test(query);
	query = query.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO/i, 'INSERT INTO');
	if (ignoreConflict) query += ' ON CONFLICT DO NOTHING';
	return client.query(query, parameters);
}

function createPostgresDatabase(pool) {
	const transactionContext = new AsyncLocalStorage();
	const prepare = (sql) => ({
		get: async (...parameters) => (await postgresQuery(transactionContext.getStore() || pool, sql, parameters)).rows[0],
		all: async (...parameters) => (await postgresQuery(transactionContext.getStore() || pool, sql, parameters)).rows,
		run: async (...parameters) => {
			const result = await postgresQuery(transactionContext.getStore() || pool, sql, parameters);
			return { changes: result.rowCount };
		},
	});
	return {
		prepare,
		transaction: (callback) => async (...args) => {
			const client = await pool.connect();
			try {
				await client.query('BEGIN');
				const result = await transactionContext.run(client, () => callback(...args));
				await client.query('COMMIT');
				return result;
			} catch (error) {
				await client.query('ROLLBACK');
				throw error;
			} finally {
				client.release();
			}
		},
	};
}

let pool;
let usingPostgres = false;

if (process.env.DATABASE_URL) {
	try {
		const { Pool } = await import('pg');
		const connectionUrl = new URL(process.env.DATABASE_URL);
		for (const option of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey']) {
			connectionUrl.searchParams.delete(option);
		}
		const ssl = { rejectUnauthorized: true };
		if (process.env.SUPABASE_DB_SSL_CA_BASE64) {
			ssl.ca = Buffer.from(process.env.SUPABASE_DB_SSL_CA_BASE64, 'base64').toString('utf8');
		} else if (process.env.SUPABASE_DB_SSL_CA_PATH && !process.env.VERCEL) {
			const caPath = path.resolve(process.env.SUPABASE_DB_SSL_CA_PATH);
			try {
				ssl.ca = fs.readFileSync(caPath, 'utf8');
			} catch (error) {
				throw new Error(`Supabase CA certificate not found at ${caPath}. Download it from Database > Settings > SSL Configuration.`, { cause: error });
			}
		}
		pool = new Pool({ connectionString: connectionUrl.toString(), ssl, max: 5, connectionTimeoutMillis: 8000 });
		await pool.query('SELECT 1');
		usingPostgres = true;
		console.log('[db] PostgreSQL (Supabase) connecté.');
	} catch (error) {
		pool = undefined;
		usingPostgres = false;
		console.warn(`[db] PostgreSQL indisponible (${error.message}).`);
		console.warn('[db] Repli automatique sur la base SQLite locale (data/eventbridge.sqlite).');
	}
}

export const isPostgres = usingPostgres;

const dataDirectory = path.resolve('data');
const databasePath = process.env.DB_PATH || path.join(dataDirectory, 'eventbridge.sqlite');
let sqlite;
if (!usingPostgres) {
	fs.mkdirSync(path.dirname(databasePath), { recursive: true });
	sqlite = new Database(databasePath);
	sqlite.pragma('foreign_keys = ON');
}

export const db = usingPostgres ? createPostgresDatabase(pool) : {
	prepare: (sql) => sqlite.prepare(sql),
	transaction: (callback) => async (...args) => {
		sqlite.exec('BEGIN');
		try {
			const result = await callback(...args);
			sqlite.exec('COMMIT');
			return result;
		} catch (error) {
			sqlite.exec('ROLLBACK');
			throw error;
		}
	},
};

export async function initializeDatabase() {
	if (usingPostgres) {
		await pool.query('SELECT 1');
		return;
	}
	sqlite.exec(fs.readFileSync(path.resolve('server/schema.sql'), 'utf8'));
	const eventColumns = sqlite.prepare('PRAGMA table_info(evenement)').all().map((column) => column.name);
	if (!eventColumns.includes('date_fin')) sqlite.exec('ALTER TABLE evenement ADD COLUMN date_fin TEXT');
	const userColumns = sqlite.prepare('PRAGMA table_info(utilisateur)').all().map((column) => column.name);
	if (!userColumns.includes('prenom')) sqlite.exec('ALTER TABLE utilisateur ADD COLUMN prenom TEXT');
	if (!userColumns.includes('code_postal')) sqlite.exec('ALTER TABLE utilisateur ADD COLUMN code_postal TEXT');
	if (!userColumns.includes('ville')) sqlite.exec('ALTER TABLE utilisateur ADD COLUMN ville TEXT');
	if (!userColumns.includes('supabase_auth_id')) sqlite.exec('ALTER TABLE utilisateur ADD COLUMN supabase_auth_id TEXT');
	if (!userColumns.includes('derniere_connexion')) sqlite.exec('ALTER TABLE utilisateur ADD COLUMN derniere_connexion TEXT');
	if (!userColumns.includes('photo_url')) sqlite.exec('ALTER TABLE utilisateur ADD COLUMN photo_url TEXT');
	sqlite.exec(`UPDATE utilisateur SET prenom = 'Utilisateur'
		WHERE prenom IS NULL OR TRIM(prenom) = ''`);
	sqlite.exec(`CREATE TRIGGER IF NOT EXISTS utilisateur_prenom_required_insert
		BEFORE INSERT ON utilisateur WHEN NEW.prenom IS NULL OR TRIM(NEW.prenom) = ''
		BEGIN SELECT RAISE(ABORT, 'Le prénom est obligatoire.'); END`);
	sqlite.exec(`CREATE TRIGGER IF NOT EXISTS utilisateur_prenom_required_update
		BEFORE UPDATE OF prenom ON utilisateur WHEN NEW.prenom IS NULL OR TRIM(NEW.prenom) = ''
		BEGIN SELECT RAISE(ABORT, 'Le prénom est obligatoire.'); END`);
	if (!userColumns.includes('type_utilisateur')) {
		sqlite.exec("ALTER TABLE utilisateur ADD COLUMN type_utilisateur TEXT NOT NULL DEFAULT 'client' CHECK (type_utilisateur IN ('client', 'prestataire'))");
		sqlite.exec(`UPDATE utilisateur SET type_utilisateur = 'prestataire'
			WHERE EXISTS (SELECT 1 FROM prestataire WHERE prestataire.utilisateur_id = utilisateur.id)
			AND NOT EXISTS (SELECT 1 FROM client WHERE client.utilisateur_id = utilisateur.id)`);
	}
	// Un message chiffré (enveloppe JSON) dépasse l'ancienne limite de 4 000 caractères.
	const messageTable = sqlite.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'message'").get();
	if (messageTable.sql.includes('BETWEEN 1 AND 4000')) {
		sqlite.transaction(() => {
			sqlite.exec(`CREATE TABLE message_e2e (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				conversation_id INTEGER NOT NULL,
				expediteur_id INTEGER NOT NULL,
				contenu TEXT NOT NULL CHECK (LENGTH(contenu) BETWEEN 1 AND 100000),
				date_creation TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				lu_le TEXT,
				FOREIGN KEY (conversation_id) REFERENCES conversation(id) ON DELETE CASCADE,
				FOREIGN KEY (expediteur_id) REFERENCES utilisateur(id) ON DELETE CASCADE
			)`);
			sqlite.exec(`INSERT INTO message_e2e (id, conversation_id, expediteur_id, contenu, date_creation, lu_le)
				SELECT id, conversation_id, expediteur_id, contenu, date_creation, lu_le FROM message`);
			sqlite.exec('DROP TABLE message');
			sqlite.exec('ALTER TABLE message_e2e RENAME TO message');
		})();
	}
	const deviceColumns = sqlite.prepare('PRAGMA table_info(cle_appareil)').all().map((column) => column.name);
	if (!deviceColumns.includes('nom')) sqlite.exec('ALTER TABLE cle_appareil ADD COLUMN nom TEXT');
	if (!deviceColumns.includes('session_token')) sqlite.exec('ALTER TABLE cle_appareil ADD COLUMN session_token TEXT');
	if (!userColumns.includes('is_admin')) {
		sqlite.exec('ALTER TABLE utilisateur ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1))');
	}
	sqlite.exec(`UPDATE utilisateur SET type_utilisateur = 'prestataire'
		WHERE type_utilisateur <> 'prestataire'
		AND EXISTS (SELECT 1 FROM prestataire WHERE prestataire.utilisateur_id = utilisateur.id)`);

	// Migration vers le nouveau système de conversation
	const convColumns = sqlite.prepare('PRAGMA table_info(conversation)').all().map((column) => column.name);
	if (convColumns.includes('client_id')) {
		sqlite.exec(`CREATE TABLE IF NOT EXISTS conversation_participant (
			conversation_id INTEGER NOT NULL,
			utilisateur_id INTEGER NOT NULL,
			date_jointure TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (conversation_id, utilisateur_id),
			FOREIGN KEY (conversation_id) REFERENCES conversation(id) ON DELETE CASCADE,
			FOREIGN KEY (utilisateur_id) REFERENCES utilisateur(id) ON DELETE CASCADE
		)`);

		sqlite.exec(`INSERT OR IGNORE INTO conversation_participant (conversation_id, utilisateur_id)
			SELECT id, client_id FROM conversation`);
		sqlite.exec(`INSERT OR IGNORE INTO conversation_participant (conversation_id, utilisateur_id)
			SELECT id, prestataire_id FROM conversation`);

		// client_id/prestataire_id NOT NULL bloquaient toute nouvelle conversation : on recrée la table sans eux.
		// Clés étrangères coupées pendant l'opération, sinon DROP TABLE supprimerait messages et participants en cascade.
		sqlite.pragma('foreign_keys = OFF');
		sqlite.transaction(() => {
			sqlite.exec(`CREATE TABLE conversation_v2 (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				date_creation TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
			)`);
			sqlite.exec('INSERT INTO conversation_v2 (id, date_creation) SELECT id, date_creation FROM conversation');
			sqlite.exec('DROP TABLE conversation');
			sqlite.exec('ALTER TABLE conversation_v2 RENAME TO conversation');
		})();
		sqlite.pragma('foreign_keys = ON');
	}
	if (!sqlite.prepare('PRAGMA table_info(conversation)').all().some((column) => column.name === 'nom')) {
		sqlite.exec('ALTER TABLE conversation ADD COLUMN nom TEXT');
	}
	sqlite.exec(`CREATE TABLE IF NOT EXISTS blocage_utilisateur (
		bloqueur_id INTEGER NOT NULL,
		bloque_id INTEGER NOT NULL,
		date_creation TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
		PRIMARY KEY (bloqueur_id, bloque_id),
		CHECK (bloqueur_id <> bloque_id),
		FOREIGN KEY (bloqueur_id) REFERENCES utilisateur(id) ON DELETE CASCADE,
		FOREIGN KEY (bloque_id) REFERENCES utilisateur(id) ON DELETE CASCADE
	)`);

	const duplicateTelephone = sqlite.prepare(`SELECT 1 FROM utilisateur
		WHERE telephone IS NOT NULL GROUP BY telephone HAVING COUNT(*) > 1 LIMIT 1`).get();
	if (duplicateTelephone) {
		throw new Error('Impossible de garantir l’unicité des téléphones : corrigez les numéros en doublon dans la base avant de démarrer le serveur.');
	}
	sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS utilisateur_telephone_unique ON utilisateur (telephone)');
	sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS utilisateur_supabase_auth_id_unique ON utilisateur (supabase_auth_id) WHERE supabase_auth_id IS NOT NULL');
	const favoriteColumns = sqlite.prepare('PRAGMA table_info(favori_prestataire)').all().map((column) => column.name);
	if (favoriteColumns.includes('utilisateur_id')) {
		const migrateFavorites = db.transaction(async () => {
			await db.prepare('DROP TABLE IF EXISTS favori_prestataire_client').run();
			await db.prepare(`CREATE TABLE favori_prestataire_client (
				client_id INTEGER NOT NULL,
				prestataire_id INTEGER NOT NULL,
				date_creation TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				PRIMARY KEY (client_id, prestataire_id),
				FOREIGN KEY (client_id) REFERENCES client(utilisateur_id) ON DELETE CASCADE,
				FOREIGN KEY (prestataire_id) REFERENCES prestataire(utilisateur_id) ON DELETE CASCADE
			)`).run();
			await db.prepare(`INSERT INTO favori_prestataire_client (client_id, prestataire_id, date_creation)
				SELECT f.utilisateur_id, f.prestataire_id, f.date_creation
				FROM favori_prestataire f JOIN client c ON c.utilisateur_id = f.utilisateur_id`).run();
			await db.prepare('DROP TABLE favori_prestataire').run();
			await db.prepare('ALTER TABLE favori_prestataire_client RENAME TO favori_prestataire').run();
		});
		await migrateFavorites();
	}
	const providerColumns = sqlite.prepare('PRAGMA table_info(prestataire)').all().map((column) => column.name);
	for (const column of ['siret', 'site_web', 'adresse_postale', 'banniere_url', 'photo_url']) {
		if (!providerColumns.includes(column)) sqlite.exec(`ALTER TABLE prestataire ADD COLUMN ${column} TEXT`);
	}
	if (!providerColumns.includes('categorie_principale_id')) sqlite.exec('ALTER TABLE prestataire ADD COLUMN categorie_principale_id INTEGER');
	if (!sqlite.prepare('PRAGMA table_info(client)').all().some((column) => column.name === 'formule_abonnement')) {
		sqlite.exec("ALTER TABLE client ADD COLUMN formule_abonnement TEXT NOT NULL DEFAULT 'decouverte' CHECK (formule_abonnement IN ('decouverte', 'essentiel', 'serenite'))");
	}
	sqlite.exec(`INSERT OR IGNORE INTO user_preferences (user_id)
		SELECT id FROM utilisateur`);
	sqlite.exec(`UPDATE user_preferences SET provider_published = 1
		WHERE user_id IN (SELECT utilisateur_id FROM prestataire)`);
	sqlite.exec(`CREATE TABLE IF NOT EXISTS avis_prestataire (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		prestataire_id INTEGER NOT NULL,
		client_id INTEGER NOT NULL,
		note INTEGER NOT NULL CHECK (note BETWEEN 1 AND 5),
		commentaire TEXT NOT NULL CHECK (LENGTH(TRIM(commentaire)) BETWEEN 1 AND 4000),
		reponse TEXT,
		date_creation TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
		date_reponse TEXT,
		FOREIGN KEY (prestataire_id) REFERENCES prestataire(utilisateur_id) ON DELETE CASCADE,
		FOREIGN KEY (client_id) REFERENCES client(utilisateur_id) ON DELETE CASCADE,
		UNIQUE (prestataire_id, client_id)
	)`);
	sqlite.exec('CREATE INDEX IF NOT EXISTS avis_prestataire_owner_idx ON avis_prestataire (prestataire_id, date_creation DESC)');
}
