import React, { useEffect, useState } from 'react';
import Drawer from './Drawer';
import { useMetadata } from '../api/meta';
import {
  useUpdateSale,
  useCreateSaleOrder,
  useCreateSaleOrdersBatch,
  SaleRecord,
} from '../api/sales';
import { getTodayISTDate } from '../api/today';
import { useAuth } from '../context/AuthContext';
import { AlertCircle, CheckCircle2, Plus, Minus, Trash2, ShoppingBag, User, Layers } from 'lucide-react';

interface OrderLineItem {
  id: string;
  product_id: string;
  quantity: number;
  price_per_item: number;
  total_amount: number;
  notes: string;
}

interface OrderEntry {
  id: string;
  payment_method: 'UPI' | 'Cash';
  received_by: string;
  customer_name: string;
  customer_phone: string;
  notes: string;
  items: OrderLineItem[];
}

interface SaleDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: SaleRecord | null;
  defaultDate?: string;
  onSuccessToast?: (msg: string) => void;
}

export default function SaleDrawer({
  isOpen,
  onClose,
  initialData,
  defaultDate,
  onSuccessToast,
}: SaleDrawerProps) {
  const { user } = useAuth();
  const { data: meta } = useMetadata();
  const updateSaleMutation = useUpdateSale();
  const createSaleOrderMutation = useCreateSaleOrder();
  const createSaleOrdersBatchMutation = useCreateSaleOrdersBatch();

  const todayIST = defaultDate || getTodayISTDate();

  const [saleDate, setSaleDate] = useState(todayIST);
  const [orders, setOrders] = useState<OrderEntry[]>([]);
  const [addAnother, setAddAnother] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const createEmptyItem = (seed: string): OrderLineItem => {
    const defaultProduct = meta?.products[0];
    return {
      id: `item-${seed}`,
      product_id: defaultProduct ? defaultProduct.id : '',
      quantity: 1,
      price_per_item: defaultProduct ? defaultProduct.default_price : 0,
      total_amount: defaultProduct ? defaultProduct.default_price : 0,
      notes: '',
    };
  };

  const createEmptyOrder = (seed: string): OrderEntry => {
    const userMember = meta?.members.find((m) => m.name === user?.member);
    return {
      id: `order-${seed}`,
      payment_method: 'UPI',
      received_by: userMember ? userMember.id : meta?.members[0]?.id || '',
      customer_name: '',
      customer_phone: '',
      notes: '',
      items: [createEmptyItem(`${seed}-1`)],
    };
  };

  useEffect(() => {
    if (!isOpen) return;

    setErrorMessage('');
    setSuccessMessage('');
    setIsSubmitting(false);

    if (initialData) {
      setSaleDate(initialData.sale_date ? String(initialData.sale_date).slice(0, 10) : todayIST);
      setOrders([
        {
          id: initialData.id,
          payment_method: initialData.payment_method,
          received_by: initialData.received_by,
          customer_name: initialData.customer_name || '',
          customer_phone: initialData.customer_phone || '',
          notes: initialData.notes || '',
          items: [
            {
              id: initialData.id,
              product_id: initialData.product_id,
              quantity: Number(initialData.quantity) || 1,
              price_per_item: Number(initialData.price_per_item) || 0,
              total_amount: Number(initialData.total_amount) || 0,
              notes: initialData.notes || '',
            },
          ],
        },
      ]);
    } else {
      setSaleDate(todayIST);
      setOrders([createEmptyOrder(`${Date.now()}-1`)]);
    }
  }, [initialData, isOpen, meta, user, todayIST]);

  const handleAddOrder = () => {
    const lastOrder = orders[orders.length - 1];
    const newOrder = createEmptyOrder(`${Date.now()}-${orders.length + 1}`);
    if (lastOrder) {
      newOrder.received_by = lastOrder.received_by;
      newOrder.payment_method = lastOrder.payment_method;
    }
    setOrders((prev) => [...prev, newOrder]);
  };

  const handleRemoveOrder = (orderIndex: number) => {
    if (orders.length <= 1) return;
    setOrders((prev) => prev.filter((_, idx) => idx !== orderIndex));
  };

  const updateOrderField = <K extends keyof OrderEntry>(
    orderIndex: number,
    field: K,
    value: OrderEntry[K]
  ) => {
    setOrders((prev) =>
      prev.map((ord, idx) => (idx === orderIndex ? { ...ord, [field]: value } : ord))
    );
  };

  const handleAddItem = (orderIndex: number) => {
    setOrders((prev) =>
      prev.map((ord, idx) => {
        if (idx !== orderIndex) return ord;
        return {
          ...ord,
          items: [...ord.items, createEmptyItem(`${Date.now()}-${ord.items.length + 1}`)],
        };
      })
    );
  };

  const handleRemoveItem = (orderIndex: number, itemIndex: number) => {
    setOrders((prev) =>
      prev.map((ord, idx) => {
        if (idx !== orderIndex || ord.items.length <= 1) return ord;
        return {
          ...ord,
          items: ord.items.filter((_, i) => i !== itemIndex),
        };
      })
    );
  };

  const handleProductChange = (orderIndex: number, itemIndex: number, productId: string) => {
    const product = meta?.products.find((p) => p.id === productId);
    setOrders((prev) =>
      prev.map((ord, oIdx) => {
        if (oIdx !== orderIndex) return ord;
        return {
          ...ord,
          items: ord.items.map((it, iIdx) => {
            if (iIdx !== itemIndex) return it;
            const unitPrice = product ? product.default_price : it.price_per_item;
            return {
              ...it,
              product_id: productId,
              price_per_item: unitPrice,
              total_amount: it.quantity * unitPrice,
            };
          }),
        };
      })
    );
  };

  const handleQuantityChange = (orderIndex: number, itemIndex: number, qty: number) => {
    const validQty = Math.max(1, qty);
    setOrders((prev) =>
      prev.map((ord, oIdx) => {
        if (oIdx !== orderIndex) return ord;
        return {
          ...ord,
          items: ord.items.map((it, iIdx) => {
            if (iIdx !== itemIndex) return it;
            return {
              ...it,
              quantity: validQty,
              total_amount: validQty * it.price_per_item,
            };
          }),
        };
      })
    );
  };

  const handlePriceChange = (orderIndex: number, itemIndex: number, price: number) => {
    const validPrice = Math.max(0, price);
    setOrders((prev) =>
      prev.map((ord, oIdx) => {
        if (oIdx !== orderIndex) return ord;
        return {
          ...ord,
          items: ord.items.map((it, iIdx) => {
            if (iIdx !== itemIndex) return it;
            return {
              ...it,
              price_per_item: validPrice,
              total_amount: it.quantity * validPrice,
            };
          }),
        };
      })
    );
  };

  const handleItemNotesChange = (orderIndex: number, itemIndex: number, notes: string) => {
    setOrders((prev) =>
      prev.map((ord, oIdx) => {
        if (oIdx !== orderIndex) return ord;
        return {
          ...ord,
          items: ord.items.map((it, iIdx) => (iIdx === itemIndex ? { ...it, notes } : it)),
        };
      })
    );
  };

  const grandTotal = orders.reduce(
    (sum, ord) => sum + ord.items.reduce((s, it) => s + (Number(it.total_amount) || 0), 0),
    0
  );
  const totalItems = orders.reduce((sum, ord) => sum + ord.items.length, 0);
  const totalUnits = orders.reduce(
    (sum, ord) => sum + ord.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0),
    0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    for (let oIdx = 0; oIdx < orders.length; oIdx++) {
      const ord = orders[oIdx];
      const orderPrefix = orders.length > 1 ? `Order #${oIdx + 1}: ` : '';

      if (!ord.received_by) {
        setErrorMessage(`${orderPrefix}Please select who received payment`);
        return;
      }
      if (ord.items.length === 0) {
        setErrorMessage(`${orderPrefix}Order must contain at least one item`);
        return;
      }

      for (let iIdx = 0; iIdx < ord.items.length; iIdx++) {
        const it = ord.items[iIdx];
        if (!it.product_id) {
          setErrorMessage(`${orderPrefix}Please select a product for item #${iIdx + 1}`);
          return;
        }
        const prod = meta?.products.find((p) => p.id === it.product_id);
        const effectiveNotes = it.notes || ord.notes;
        if (prod?.name.toLowerCase() === 'other' && (!effectiveNotes || effectiveNotes.trim().length < 3)) {
          setErrorMessage(
            `${orderPrefix}Item #${iIdx + 1} (${prod.name}) requires notes (min 3 characters)`
          );
          return;
        }
      }
    }

    setIsSubmitting(true);
    try {
      if (initialData) {
        const ord = orders[0];
        const item = ord.items[0];
        const payload = {
          sale_date: saleDate,
          product_id: item.product_id,
          quantity: Number(item.quantity),
          price_per_item: Number(item.price_per_item),
          total_amount: Number(item.total_amount),
          payment_method: ord.payment_method,
          received_by: ord.received_by,
          customer_name: ord.customer_name.trim() || null,
          customer_phone: ord.customer_phone.trim() || null,
          notes: item.notes || ord.notes || null,
        };
        await updateSaleMutation.mutateAsync({ id: initialData.id, data: payload });
        onSuccessToast?.('Sale record updated successfully');
        onClose();
      } else {
        const orderPayloads = orders.map((ord) => ({
          sale_date: saleDate,
          payment_method: ord.payment_method,
          received_by: ord.received_by,
          customer_name: ord.customer_name.trim() || null,
          customer_phone: ord.customer_phone.trim() || null,
          notes: ord.notes.trim() || null,
          items: ord.items.map((it) => ({
            product_id: it.product_id,
            quantity: Number(it.quantity),
            price_per_item: Number(it.price_per_item),
            total_amount: Number(it.total_amount),
            notes: it.notes || null,
          })),
        }));

        let toastMsg = '';
        if (orderPayloads.length === 1) {
          const result: any = await createSaleOrderMutation.mutateAsync(orderPayloads[0]);
          toastMsg = `Order #${result.receipt_number || 'SAVED'} recorded (${result.items_count || totalItems} items • ₹${grandTotal.toFixed(2)})`;
        } else {
          const result: any = await createSaleOrdersBatchMutation.mutateAsync(orderPayloads);
          toastMsg = `${result.orders_count || orderPayloads.length} orders recorded (${result.total_items || totalItems} items • ₹${grandTotal.toFixed(2)})`;
        }

        onSuccessToast?.(toastMsg);

        if (addAnother) {
          setSuccessMessage(`${toastMsg}. Ready for next entry.`);
          setOrders([createEmptyOrder(`${Date.now()}-1`)]);
        } else {
          onClose();
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to save order record');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={initialData ? 'Edit Sale Record' : 'Record Stall Order(s)'}
      subtitle={
        initialData
          ? `ID: ${initialData.id.slice(0, 8)}...`
          : 'Single or Simultaneous Multi-Order Entry'
      }
      width="max-w-xl"
    >
      <form onSubmit={handleSubmit}>
        <fieldset disabled={isSubmitting} className="space-y-4 disabled:opacity-75 disabled:pointer-events-none">
        {errorMessage && (
          <div className="p-3 bg-red-50 text-red-700 rounded-xl text-xs flex items-center gap-2 border border-red-200">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs flex items-center gap-2 border border-emerald-200">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Shared Sale Date & Add Another Order Button */}
        <div className="flex items-end justify-between gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Sale Date</label>
            <input
              type="date"
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
              className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              required
            />
          </div>
          {!initialData && (
            <button
              type="button"
              onClick={handleAddOrder}
              className="px-3 py-2 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Layers className="h-3.5 w-3.5" /> + Add Another Order
            </button>
          )}
        </div>

        {/* Orders List */}
        <div className="space-y-4">
          {orders.map((ord, orderIndex) => {
            const orderSubtotal = ord.items.reduce(
              (sum, it) => sum + (Number(it.total_amount) || 0),
              0
            );
            const orderUnits = ord.items.reduce(
              (sum, it) => sum + (Number(it.quantity) || 0),
              0
            );

            return (
              <div
                key={ord.id}
                className={`rounded-2xl border p-3.5 space-y-3 ${
                  orders.length > 1
                    ? 'border-indigo-200/80 bg-indigo-50/20'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {/* Order Card Header (shown clearly when multi-order or always for clarity) */}
                {!initialData && (
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-black bg-slate-900 text-white">
                        Order #{orderIndex + 1}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {ord.items.length} item{ord.items.length > 1 ? 's' : ''} ({orderUnits} unit
                        {orderUnits > 1 ? 's' : ''})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-emerald-700">
                        ₹{orderSubtotal.toFixed(2)}
                      </span>
                      {orders.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveOrder(orderIndex)}
                          className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 p-1 rounded-lg transition-colors"
                          title="Remove Order"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Payment Method & Received By */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Payment Method
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => updateOrderField(orderIndex, 'payment_method', 'UPI')}
                        className={`text-xs py-2 px-3 rounded-lg font-bold border transition-colors ${
                          ord.payment_method === 'UPI'
                            ? 'bg-emerald-100 border-emerald-400 text-emerald-800 shadow-sm'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => updateOrderField(orderIndex, 'payment_method', 'Cash')}
                        className={`text-xs py-2 px-3 rounded-lg font-bold border transition-colors ${
                          ord.payment_method === 'Cash'
                            ? 'bg-sky-100 border-sky-400 text-sky-800 shadow-sm'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        Cash
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Payment Received By
                    </label>
                    <select
                      value={ord.received_by}
                      onChange={(e) => updateOrderField(orderIndex, 'received_by', e.target.value)}
                      className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      required
                    >
                      <option value="">Select Partner / Member</option>
                      {meta?.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Customer Details (Optional) */}
                <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200 space-y-2">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                    <User className="h-3 w-3 text-slate-400" /> Customer Details (Optional)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={ord.customer_name}
                      onChange={(e) => updateOrderField(orderIndex, 'customer_name', e.target.value)}
                      placeholder="Customer Name"
                      className="w-full text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    <input
                      type="tel"
                      value={ord.customer_phone}
                      onChange={(e) => updateOrderField(orderIndex, 'customer_phone', e.target.value)}
                      placeholder="Mobile (e.g. 9876543210)"
                      className="w-full text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Order Items */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <ShoppingBag className="h-3.5 w-3.5 text-emerald-600" />
                      Order Items ({ord.items.length})
                    </label>
                    {!initialData && (
                      <button
                        type="button"
                        onClick={() => handleAddItem(orderIndex)}
                        className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg inline-flex items-center gap-1 transition-colors"
                      >
                        <Plus className="h-3 w-3" /> Add Item
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {ord.items.map((it, itemIdx) => {
                      const selectedProd = meta?.products.find((p) => p.id === it.product_id);
                      const isOther = selectedProd?.name.toLowerCase() === 'other';

                      return (
                        <div
                          key={it.id || itemIdx}
                          className="p-2.5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-2 w-full min-w-0 box-border overflow-hidden"
                        >
                          <div className="flex items-center gap-2 w-full min-w-0">
                            <span className="shrink-0 text-[11px] font-bold text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded">
                              #{itemIdx + 1}
                            </span>

                            <div className="flex-1 min-w-0">
                              <select
                                value={it.product_id}
                                onChange={(e) =>
                                  handleProductChange(orderIndex, itemIdx, e.target.value)
                                }
                                className="w-full min-w-0 text-xs px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-semibold truncate block"
                                required
                              >
                                <option value="">Select Product</option>
                                {meta?.products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} {p.default_price > 0 ? `(₹${p.default_price})` : ''}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {ord.items.length > 1 && !initialData && (
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(orderIndex, itemIdx)}
                                className="shrink-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 p-1.5 rounded-lg transition-colors border border-transparent hover:border-rose-200"
                                title="Remove item"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>

                          {/* Quantity & Unit Price & Subtotal */}
                          <div className="grid grid-cols-3 gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-100 text-xs w-full min-w-0">
                            <div className="min-w-0">
                              <span className="text-[10px] text-slate-500 font-medium block mb-0.5">
                                Quantity
                              </span>
                              <div className="inline-flex items-center bg-white border border-slate-200 rounded-md overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuantityChange(orderIndex, itemIdx, it.quantity - 1)
                                  }
                                  className="px-1.5 py-1 text-slate-500 hover:bg-slate-100"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="px-1.5 py-0.5 font-bold text-center min-w-[18px]">
                                  {it.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuantityChange(orderIndex, itemIdx, it.quantity + 1)
                                  }
                                  className="px-1.5 py-1 text-slate-500 hover:bg-slate-100"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </div>

                            <div className="min-w-0">
                              <span className="text-[10px] text-slate-500 font-medium block mb-0.5">
                                Price (₹)
                              </span>
                              <input
                                type="number"
                                step="any"
                                value={it.price_per_item}
                                onChange={(e) =>
                                  handlePriceChange(
                                    orderIndex,
                                    itemIdx,
                                    parseFloat(e.target.value) || 0
                                  )
                                }
                                className="w-full min-w-0 text-xs px-2 py-1 bg-white border border-slate-200 rounded-md font-semibold"
                              />
                            </div>

                            <div className="text-right min-w-0">
                              <span className="text-[10px] text-slate-500 font-medium block mb-0.5">
                                Line Total
                              </span>
                              <span className="text-xs font-bold text-emerald-700 whitespace-nowrap">
                                ₹{(it.total_amount || 0).toFixed(2)}
                              </span>
                            </div>
                          </div>

                          {isOther && (
                            <div>
                              <input
                                type="text"
                                value={it.notes}
                                onChange={(e) =>
                                  handleItemNotesChange(orderIndex, itemIdx, e.target.value)
                                }
                                placeholder="Description / Notes (Required for 'Other')"
                                className="w-full text-xs px-2.5 py-1.5 bg-amber-50 border border-amber-300 rounded-md text-amber-900 placeholder-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
                                required
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {!initialData && (
                    <button
                      type="button"
                      onClick={() => handleAddItem(orderIndex)}
                      className="w-full mt-2 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50/80 hover:bg-emerald-100 border border-dashed border-emerald-300 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Another Item to Order #{orderIndex + 1}
                    </button>
                  )}
                </div>

                {/* Order Notes */}
                <div>
                  <input
                    type="text"
                    value={ord.notes}
                    onChange={(e) => updateOrderField(orderIndex, 'notes', e.target.value)}
                    placeholder="Order Notes (Optional, e.g. Less sugar, extra berries)"
                    className="w-full text-xs px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {!initialData && (
          <button
            type="button"
            onClick={handleAddOrder}
            className="w-full py-2 text-xs font-bold text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 border border-dashed border-indigo-300 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
          >
            <Layers className="h-3.5 w-3.5" /> + Add Another Simultaneous Order
          </button>
        )}

        {/* Action Footer (scrolls with form) */}
        <div className="pt-3 pb-1 border-t border-slate-100">
          <div className="p-3 bg-slate-100/90 rounded-xl border border-slate-200 flex items-center justify-between mb-2.5">
            <div>
              <span className="text-xs text-slate-500 font-medium">
                {orders.length > 1 ? `All ${orders.length} Orders` : 'Order Total'}
              </span>
              <div className="text-xs font-bold text-slate-700">
                {orders.length} order{orders.length > 1 ? 's' : ''} • {totalItems} item
                {totalItems > 1 ? 's' : ''} ({totalUnits} unit{totalUnits > 1 ? 's' : ''})
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 font-medium">Grand Total</span>
              <div className="text-lg font-black text-emerald-700">₹{grandTotal.toFixed(2)}</div>
            </div>
          </div>

          {!initialData && (
            <div className="flex items-center gap-2 mb-2.5">
              <input
                type="checkbox"
                id="addAnotherOrder"
                checked={addAnother}
                onChange={(e) => setAddAnother(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <label
                htmlFor="addAnotherOrder"
                className="text-xs text-slate-600 select-none cursor-pointer"
              >
                Keep drawer open to add more orders after saving
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || grandTotal <= 0}
            className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md hover:shadow transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isSubmitting
              ? 'Saving...'
              : initialData
              ? `Update Sale • ₹${grandTotal.toFixed(2)}`
              : orders.length > 1
              ? `Save ${orders.length} Orders (${totalItems} items) • ₹${grandTotal.toFixed(2)}`
              : `Save Order (${totalItems} item${totalItems > 1 ? 's' : ''}) • ₹${grandTotal.toFixed(2)}`}
          </button>
        </div>
        </fieldset>
      </form>
    </Drawer>
  );
}
