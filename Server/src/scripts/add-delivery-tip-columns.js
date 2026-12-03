import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { query, pool } from '../db/index.js';

async function addDeliveryTipColumns() {
  try {
    console.log('Ensuring delivery_fee and tip_amount columns exist in sales table...');
    await query(`
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0.00;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS tip_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00;
    `);
    console.log('Columns delivery_fee and tip_amount verified successfully!');
  } catch (err) {
    console.error('Error adding delivery_fee and tip_amount columns:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

addDeliveryTipColumns();
