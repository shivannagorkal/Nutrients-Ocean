import { pool } from '../db/index.js';
import { AppError } from '../utils/appError.js';
import { recordAudit } from './audit.service.js';

export class MembersService {
  static async listMembers() {
    const res = await pool.query('SELECT id, name, email, role, created_at, updated_at FROM members ORDER BY name ASC;');
    return res.rows;
  }

  static async createMember(data, userEmail) {
    const name = data.name.trim();
    const email = data.email && data.email.trim() ? data.email.trim() : null;
    const role = data.role || 'Partner';

    const existing = await pool.query('SELECT id FROM members WHERE LOWER(name) = LOWER($1);', [name]);
    if (existing.rows.length > 0) {
      throw new AppError('A member with this name already exists', 409, 'DUPLICATE_MEMBER');
    }

    const res = await pool.query(
      `INSERT INTO members (name, email, role)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, role, created_at, updated_at;`,
      [name, email, role]
    );

    const record = res.rows[0];
    await recordAudit({
      userEmail,
      action: 'create',
      entity: 'members',
      entityId: record.id,
      after: record,
    });

    return record;
  }

  static async updateMember(id, data, userEmail) {
    const existingRes = await pool.query('SELECT * FROM members WHERE id = $1;', [id]);
    if (existingRes.rows.length === 0) {
      throw new AppError('Member not found', 404, 'MEMBER_NOT_FOUND');
    }
    const existing = existingRes.rows[0];

    const updatedName = data.name !== undefined ? data.name.trim() : existing.name;
    const updatedEmail =
      data.email !== undefined ? (data.email && data.email.trim() ? data.email.trim() : null) : existing.email;
    const updatedRole = data.role !== undefined ? data.role : existing.role;

    if (updatedName.toLowerCase() !== existing.name.toLowerCase()) {
      const dup = await pool.query('SELECT id FROM members WHERE LOWER(name) = LOWER($1) AND id <> $2;', [
        updatedName,
        id,
      ]);
      if (dup.rows.length > 0) {
        throw new AppError('A member with this name already exists', 409, 'DUPLICATE_MEMBER');
      }
    }

    const res = await pool.query(
      `UPDATE members
       SET name = $1, email = $2, role = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING id, name, email, role, created_at, updated_at;`,
      [updatedName, updatedEmail, updatedRole, id]
    );

    const updated = res.rows[0];
    await recordAudit({
      userEmail,
      action: 'update',
      entity: 'members',
      entityId: id,
      before: existing,
      after: updated,
    });

    return updated;
  }
}

export default MembersService;
