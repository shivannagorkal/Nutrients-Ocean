import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { query, pool } from '../db/index.js';

async function addMemberRoleAndPartner() {
  try {
    console.log('Ensuring role column exists in members table...');
    await query(`
      ALTER TABLE members ADD COLUMN IF NOT EXISTS role VARCHAR(50) NOT NULL DEFAULT 'Partner';
    `);

    console.log('Adding partner Athman T K (if not already present)...');
    await query(
      `INSERT INTO members (name, email, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (name) DO NOTHING;`,
      ['Athman T K', null, 'Partner']
    );

    console.log('Member role column and partner Athman T K verified successfully!');
  } catch (err) {
    console.error('Error updating members table:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

addMemberRoleAndPartner();
