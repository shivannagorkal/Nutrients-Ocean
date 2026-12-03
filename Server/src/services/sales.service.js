import crypto from 'crypto';
import { pool } from '../db/index.js';
import { AppError } from '../utils/appError.js';
import { recordAudit } from './audit.service.js';

// Get current month date range in IST (YYYY-MM-DD)
export function getDefaultDateRange() {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();

  return {
    from: `${y}-${m}-01`,
    to: `${y}-${m}-${String(lastDay).padStart(2, '0')}`,
  };
}

export class SalesService {
  /**
   * Create a new sale
   */
  static async createSale(data, userEmail) {
    const {
      sale_date,
      product_id,
      quantity,
      price_per_item,
      total_amount,
      payment_method,
      received_by,
      delivery_fee = 0,
      tip_amount = 0,
      notes,
    } = data;

    // Verify product exists
    const prodRes = await pool.query(
      'SELECT id, name, default_price FROM products WHERE id = $1 AND is_active = true;',
      [product_id]
    );
    if (prodRes.rows.length === 0) {
      throw new AppError('Product not found or is inactive', 400, 'PRODUCT_NOT_FOUND');
    }
    const product = prodRes.rows[0];
    const isMixed = product.name.toLowerCase() === 'other';

    // Section 9: "notes required (min 3 chars) when product is “Other”"
    if (isMixed && (!notes || notes.trim().length < 3)) {
      throw new AppError(
        'Notes are required (minimum 3 characters) when product is "Other"',
        400,
        'VALIDATION_ERROR',
        [{ field: 'notes', message: 'Notes must be at least 3 characters when product is Other' }]
      );
    }

    // Verify received_by member exists
    const memberRes = await pool.query('SELECT id, name FROM members WHERE id = $1;', [received_by]);
    if (memberRes.rows.length === 0) {
      throw new AppError('Received by member not found', 400, 'MEMBER_NOT_FOUND');
    }

    const insertQuery = `
      INSERT INTO sales (
        sale_date, product_id, quantity, price_per_item, total_amount,
        payment_method, received_by, delivery_fee, tip_amount, notes, is_mixed, source, created_by
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'app', $12)
      RETURNING *;
    `;

    const res = await pool.query(insertQuery, [
      sale_date,
      product_id,
      quantity,
      price_per_item !== undefined && price_per_item !== null ? price_per_item : null,
      total_amount,
      payment_method,
      received_by,
      Number(delivery_fee) || 0,
      Number(tip_amount) || 0,
      notes ? notes.trim() : null,
      isMixed,
      userEmail,
    ]);

    const createdRecord = res.rows[0];

    // Format money as numbers
    createdRecord.price_per_item = createdRecord.price_per_item ? parseFloat(createdRecord.price_per_item) : null;
    createdRecord.total_amount = parseFloat(createdRecord.total_amount);
    createdRecord.delivery_fee = parseFloat(createdRecord.delivery_fee) || 0;
    createdRecord.tip_amount = parseFloat(createdRecord.tip_amount) || 0;

    // Audit log
    await recordAudit({
      userEmail,
      action: 'create',
      entity: 'sales',
      entityId: createdRecord.id,
      after: createdRecord,
    });

    return createdRecord;
  }

  /**
   * Internal helper to insert a single multi-item order using an active DB client.
   */
  static async _insertOrderWithClient(client, orderData, productMap, userEmail, orderIndex = 0) {
    const {
      sale_date,
      payment_method,
      received_by,
      customer_name = null,
      customer_phone = null,
      delivery_fee = 0,
      tip_amount = 0,
      notes = null,
      items = [],
      existingOrderGroupId = null,
      existingReceiptNumber = null,
      existingTimestamp = null,
    } = orderData;

    const orderGroupId = existingOrderGroupId || crypto.randomUUID();
    const d = new Date();
    const datePart = d.toISOString().slice(2, 10).replace(/-/g, '');
    const rand = Math.floor(100 + Math.random() * 900);
    const suffix = orderIndex > 0 ? `-${orderIndex + 1}` : '';
    const receiptNumber = existingReceiptNumber || `NO-SAL-${datePart}-${rand}${suffix}`;
    const deliveryFee = Number(delivery_fee) || 0;
    const tipAmount = Number(tip_amount) || 0;

    const insertedRecords = [];
    let itemsSubtotal = 0;

    for (const it of items) {
      const prod = productMap.get(it.product_id);
      const isMixed = prod.name.toLowerCase() === 'other';
      const qty = parseInt(it.quantity, 10) || 1;
      const pricePerItem =
        it.price_per_item !== undefined && it.price_per_item !== null
          ? Number(it.price_per_item)
          : Number(prod.default_price);
      const lineTotal =
        it.total_amount !== undefined && it.total_amount !== null
          ? Number(it.total_amount)
          : qty * pricePerItem;

      itemsSubtotal += lineTotal;

      const insertQuery = existingTimestamp
        ? `
          INSERT INTO sales (
            timestamp, sale_date, product_id, quantity, price_per_item, total_amount,
            payment_method, received_by, notes, is_mixed, source, created_by,
            order_group_id, receipt_number, customer_name, customer_phone,
            delivery_fee, tip_amount
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'app', $11, $12, $13, $14, $15, $16, $17)
          RETURNING *;
        `
        : `
          INSERT INTO sales (
            sale_date, product_id, quantity, price_per_item, total_amount,
            payment_method, received_by, notes, is_mixed, source, created_by,
            order_group_id, receipt_number, customer_name, customer_phone,
            delivery_fee, tip_amount
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'app', $10, $11, $12, $13, $14, $15, $16)
          RETURNING *;
        `;

      const baseParams = [
        sale_date,
        it.product_id,
        qty,
        pricePerItem,
        lineTotal,
        payment_method,
        received_by,
        it.notes ? it.notes.trim() : (notes ? notes.trim() : null),
        isMixed,
        userEmail,
        orderGroupId,
        receiptNumber,
        customer_name ? customer_name.trim() : null,
        customer_phone ? customer_phone.trim() : null,
        deliveryFee,
        tipAmount,
      ];

      const res = await client.query(
        insertQuery,
        existingTimestamp ? [existingTimestamp, ...baseParams] : baseParams
      );

      const record = res.rows[0];
      record.price_per_item = record.price_per_item ? parseFloat(record.price_per_item) : null;
      record.total_amount = parseFloat(record.total_amount);
      record.delivery_fee = parseFloat(record.delivery_fee) || 0;
      record.tip_amount = parseFloat(record.tip_amount) || 0;
      insertedRecords.push(record);
    }

    return {
      order_group_id: orderGroupId,
      receipt_number: receiptNumber,
      items_subtotal: itemsSubtotal,
      delivery_fee: deliveryFee,
      tip_amount: tipAmount,
      total_amount: itemsSubtotal + deliveryFee + tipAmount,
      items_count: insertedRecords.length,
      customer_name: customer_name ? customer_name.trim() : null,
      customer_phone: customer_phone ? customer_phone.trim() : null,
      records: insertedRecords,
    };
  }

  /**
   * Create a multi-item sale order
   */
  static async createSaleOrder(data, userEmail) {
    const result = await this.createSaleOrdersBatch({ orders: [data] }, userEmail);
    return result.orders[0];
  }

  /**
   * Create multiple multi-item sale orders simultaneously in a single transaction
   */
  static async createSaleOrdersBatch(data, userEmail) {
    const { orders = [] } = data;
    if (!orders || orders.length === 0) {
      throw new AppError('Batch must contain at least one order', 400, 'EMPTY_BATCH');
    }

    // Collect all unique member IDs and product IDs across all orders
    const memberIds = [...new Set(orders.map((o) => o.received_by))];
    const memRes = await pool.query('SELECT id, name FROM members WHERE id = ANY($1::uuid[]);', [memberIds]);
    const memberSet = new Set(memRes.rows.map((m) => m.id));
    for (const mId of memberIds) {
      if (!memberSet.has(mId)) {
        throw new AppError('Received by member not found', 400, 'MEMBER_NOT_FOUND');
      }
    }

    const allProductIds = [...new Set(orders.flatMap((o) => (o.items || []).map((it) => it.product_id)))];
    if (allProductIds.length === 0) {
      throw new AppError('Order must contain at least one item', 400, 'EMPTY_ORDER');
    }

    const prodRes = await pool.query(
      'SELECT id, name, default_price FROM products WHERE id = ANY($1::uuid[]) AND is_active = true;',
      [allProductIds]
    );
    const productMap = new Map(prodRes.rows.map((p) => [p.id, p]));

    for (const order of orders) {
      if (!order.items || order.items.length === 0) {
        throw new AppError('Order must contain at least one item', 400, 'EMPTY_ORDER');
      }
      for (const it of order.items) {
        const prod = productMap.get(it.product_id);
        if (!prod) {
          throw new AppError(`Product with ID ${it.product_id} not found or is inactive`, 400, 'PRODUCT_NOT_FOUND');
        }
        const isMixed = prod.name.toLowerCase() === 'other';
        const itemNotes = it.notes || order.notes;
        if (isMixed && (!itemNotes || itemNotes.trim().length < 3)) {
          throw new AppError(
            'Notes are required (minimum 3 characters) when product is "Other"',
            400,
            'VALIDATION_ERROR'
          );
        }
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const createdOrders = [];
      let grandTotal = 0;
      let totalItems = 0;

      for (let i = 0; i < orders.length; i++) {
        const created = await this._insertOrderWithClient(client, orders[i], productMap, userEmail, i);
        createdOrders.push(created);
        grandTotal += created.total_amount;
        totalItems += created.items_count;
      }

      await client.query('COMMIT');

      for (const created of createdOrders) {
        await recordAudit({
          userEmail,
          action: 'create_order',
          entity: 'sales',
          entityId: created.order_group_id,
          after: {
            order_group_id: created.order_group_id,
            receipt_number: created.receipt_number,
            total_amount: created.total_amount,
            items_count: created.items_count,
            customer_name: created.customer_name,
            customer_phone: created.customer_phone,
          },
        });
      }

      return {
        orders_count: createdOrders.length,
        total_items: totalItems,
        total_amount: grandTotal,
        orders: createdOrders,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * List paginated sales
   */
  static async listSales(query) {
    const defaultRange = getDefaultDateRange();
    const from = query.from || defaultRange.from;
    const to = query.to || defaultRange.to;
    const page = parseInt(query.page || 1, 10);
    const pageSize = Math.min(parseInt(query.pageSize || 20, 10), 100);
    const offset = (page - 1) * pageSize;

    const conditions = ['s.deleted_at IS NULL', 's.sale_date >= $1', 's.sale_date <= $2'];
    const params = [from, to];
    let paramIdx = 3;

    if (query.product) {
      conditions.push(`s.product_id = $${paramIdx++}`);
      params.push(query.product);
    }
    if (query.payment) {
      conditions.push(`s.payment_method = $${paramIdx++}`);
      params.push(query.payment);
    }
    if (query.member) {
      conditions.push(`s.received_by = $${paramIdx++}`);
      params.push(query.member);
    }
    if (query.q) {
      conditions.push(`s.notes ILIKE $${paramIdx++}`);
      params.push(`%${query.q.trim()}%`);
    }

    // Whitelist sort column
    const sortFieldMap = {
      sale_date: 's.sale_date',
      created_at: 's.created_at',
      total_amount: 's.total_amount',
      quantity: 's.quantity',
    };
    let sortClause = 's.sale_date DESC, s.created_at DESC';
    if (query.sort) {
      const parts = query.sort.split(':');
      const col = parts[0];
      const dir = parts[1]?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
      if (sortFieldMap[col]) {
        sortClause = `${sortFieldMap[col]} ${dir}`;
      }
    }

    const whereClause = conditions.join(' AND ');

    // Count total rows
    const countRes = await pool.query(
      `SELECT COUNT(*)::int as total FROM sales s WHERE ${whereClause};`,
      params
    );
    const total = countRes.rows[0].total;

    // Fetch records with joined product and member names
    const dataQuery = `
      SELECT 
        s.id, s.timestamp, s.sale_date, s.product_id, s.quantity, 
        s.price_per_item, s.total_amount, s.payment_method, s.received_by,
        s.notes, s.is_mixed, s.source, s.created_by, s.created_at, s.updated_at,
        s.order_group_id, s.receipt_number, s.customer_name, s.customer_phone,
        s.delivery_fee, s.tip_amount,
        p.name as product_name,
        m.name as received_by_name
      FROM sales s
      JOIN products p ON s.product_id = p.id
      JOIN members m ON s.received_by = m.id
      WHERE ${whereClause}
      ORDER BY ${sortClause}
      LIMIT $${paramIdx++} OFFSET $${paramIdx++};
    `;

    const dataRes = await pool.query(dataQuery, [...params, pageSize, offset]);

    const records = dataRes.rows.map((r) => ({
      ...r,
      price_per_item: r.price_per_item ? parseFloat(r.price_per_item) : null,
      total_amount: parseFloat(r.total_amount),
      delivery_fee: parseFloat(r.delivery_fee) || 0,
      tip_amount: parseFloat(r.tip_amount) || 0,
    }));

    return {
      records,
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize) || 1,
      },
    };
  }

  /**
   * Get a single sale by ID
   */
  static async getSale(id) {
    const res = await pool.query(
      `SELECT s.*, p.name as product_name, m.name as received_by_name
       FROM sales s
       JOIN products p ON s.product_id = p.id
       JOIN members m ON s.received_by = m.id
       WHERE s.id = $1 AND s.deleted_at IS NULL;`,
      [id]
    );
    if (res.rows.length === 0) {
      throw new AppError('Sale record not found', 404, 'RECORD_NOT_FOUND');
    }
    const r = res.rows[0];
    return {
      ...r,
      price_per_item: r.price_per_item ? parseFloat(r.price_per_item) : null,
      total_amount: parseFloat(r.total_amount),
      delivery_fee: parseFloat(r.delivery_fee) || 0,
      tip_amount: parseFloat(r.tip_amount) || 0,
    };
  }

  /**
   * Update sale
   */
  static async updateSale(id, data, userEmail) {
    const existing = await this.getSale(id);

    // If product changed, verify and check notes rule
    let isMixed = existing.is_mixed;
    if (data.product_id && data.product_id !== existing.product_id) {
      const prodRes = await pool.query(
        'SELECT id, name FROM products WHERE id = $1 AND is_active = true;',
        [data.product_id]
      );
      if (prodRes.rows.length === 0) {
        throw new AppError('Product not found or is inactive', 400, 'PRODUCT_NOT_FOUND');
      }
      isMixed = prodRes.rows[0].name.toLowerCase() === 'other';
    }

    const finalNotes = data.notes !== undefined ? data.notes : existing.notes;
    if (isMixed && (!finalNotes || finalNotes.trim().length < 3)) {
      throw new AppError(
        'Notes are required (minimum 3 characters) when product is "Other"',
        400,
        'VALIDATION_ERROR',
        [{ field: 'notes', message: 'Notes must be at least 3 characters when product is Other' }]
      );
    }

    const updatedSaleDate = data.sale_date ? String(data.sale_date).slice(0, 10) : existing.sale_date;
    const updatedProductId = data.product_id || existing.product_id;
    const updatedQuantity = data.quantity || existing.quantity;
    const updatedPrice = data.price_per_item !== undefined ? data.price_per_item : existing.price_per_item;
    const updatedTotal = data.total_amount || existing.total_amount;
    const updatedPayment = data.payment_method || existing.payment_method;
    const updatedReceivedBy = data.received_by || existing.received_by;
    const updatedCustomerName =
      data.customer_name !== undefined
        ? (data.customer_name ? data.customer_name.trim() : null)
        : existing.customer_name;
    const updatedCustomerPhone =
      data.customer_phone !== undefined
        ? (data.customer_phone ? data.customer_phone.trim() : null)
        : existing.customer_phone;
    const updatedDeliveryFee =
      data.delivery_fee !== undefined ? (Number(data.delivery_fee) || 0) : (Number(existing.delivery_fee) || 0);
    const updatedTipAmount =
      data.tip_amount !== undefined ? (Number(data.tip_amount) || 0) : (Number(existing.tip_amount) || 0);

    const updateQuery = `
      UPDATE sales
      SET 
        sale_date = $1,
        product_id = $2,
        quantity = $3,
        price_per_item = $4,
        total_amount = $5,
        payment_method = $6,
        received_by = $7,
        notes = $8,
        is_mixed = $9,
        customer_name = $10,
        customer_phone = $11,
        delivery_fee = $12,
        tip_amount = $13,
        updated_at = NOW()
      WHERE id = $14 AND deleted_at IS NULL
      RETURNING *;
    `;

    const res = await pool.query(updateQuery, [
      updatedSaleDate,
      updatedProductId,
      updatedQuantity,
      updatedPrice,
      updatedTotal,
      updatedPayment,
      updatedReceivedBy,
      finalNotes ? finalNotes.trim() : null,
      isMixed,
      updatedCustomerName,
      updatedCustomerPhone,
      updatedDeliveryFee,
      updatedTipAmount,
      id,
    ]);

    const updatedRecord = res.rows[0];
    updatedRecord.price_per_item = updatedRecord.price_per_item ? parseFloat(updatedRecord.price_per_item) : null;
    updatedRecord.total_amount = parseFloat(updatedRecord.total_amount);
    updatedRecord.delivery_fee = parseFloat(updatedRecord.delivery_fee) || 0;
    updatedRecord.tip_amount = parseFloat(updatedRecord.tip_amount) || 0;

    await recordAudit({
      userEmail,
      action: 'update',
      entity: 'sales',
      entityId: id,
      before: existing,
      after: updatedRecord,
    });

    return updatedRecord;
  }

  /**
   * Soft delete sale
   */
  static async deleteSale(id, userEmail) {
    const existing = await this.getSale(id);

    await pool.query('UPDATE sales SET deleted_at = NOW() WHERE id = $1;', [id]);

    await recordAudit({
      userEmail,
      action: 'delete',
      entity: 'sales',
      entityId: id,
      before: existing,
    });

    return { ok: true };
  }

  /**
   * Update an entire multi-item order by order_group_id
   */
  static async updateSaleOrder(orderGroupId, data, userEmail) {
    const { received_by, items = [] } = data;
    if (!items || items.length === 0) {
      throw new AppError('Order must contain at least one item', 400, 'EMPTY_ORDER');
    }

    const memRes = await pool.query('SELECT id FROM members WHERE id = $1;', [received_by]);
    if (memRes.rows.length === 0) {
      throw new AppError('Received by member not found', 400, 'MEMBER_NOT_FOUND');
    }

    const productIds = [...new Set(items.map((it) => it.product_id))];
    const prodRes = await pool.query(
      'SELECT id, name, default_price FROM products WHERE id = ANY($1::uuid[]) AND is_active = true;',
      [productIds]
    );
    const productMap = new Map(prodRes.rows.map((p) => [p.id, p]));

    for (const it of items) {
      const prod = productMap.get(it.product_id);
      if (!prod) {
        throw new AppError(`Product with ID ${it.product_id} not found or is inactive`, 400, 'PRODUCT_NOT_FOUND');
      }
      const isMixed = prod.name.toLowerCase() === 'other';
      const itemNotes = it.notes || data.notes;
      if (isMixed && (!itemNotes || itemNotes.trim().length < 3)) {
        throw new AppError(
          'Notes are required (minimum 3 characters) when product is "Other"',
          400,
          'VALIDATION_ERROR'
        );
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const existingRes = await client.query(
        'SELECT * FROM sales WHERE order_group_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC;',
        [orderGroupId]
      );
      if (existingRes.rows.length === 0) {
        throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
      }

      const firstExisting = existingRes.rows[0];
      await client.query(
        'UPDATE sales SET deleted_at = NOW() WHERE order_group_id = $1 AND deleted_at IS NULL;',
        [orderGroupId]
      );

      const updatedOrder = await this._insertOrderWithClient(
        client,
        {
          ...data,
          existingOrderGroupId: orderGroupId,
          existingReceiptNumber: firstExisting.receipt_number,
          existingTimestamp: firstExisting.timestamp,
        },
        productMap,
        userEmail,
        0
      );

      await client.query('COMMIT');

      await recordAudit({
        userEmail,
        action: 'update_order',
        entity: 'sales',
        entityId: orderGroupId,
        before: { items_count: existingRes.rows.length, records: existingRes.rows },
        after: updatedOrder,
      });

      return updatedOrder;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Soft delete all items in a multi-item order by order_group_id
   */
  static async deleteSaleOrder(orderGroupId, userEmail) {
    const existingRes = await pool.query(
      'SELECT * FROM sales WHERE order_group_id = $1 AND deleted_at IS NULL;',
      [orderGroupId]
    );
    if (existingRes.rows.length === 0) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    }

    await pool.query(
      'UPDATE sales SET deleted_at = NOW() WHERE order_group_id = $1 AND deleted_at IS NULL;',
      [orderGroupId]
    );

    await recordAudit({
      userEmail,
      action: 'delete_order',
      entity: 'sales',
      entityId: orderGroupId,
      before: { items_count: existingRes.rows.length, records: existingRes.rows },
    });

    return { ok: true, deleted_items: existingRes.rows.length };
  }
}

export default SalesService;
