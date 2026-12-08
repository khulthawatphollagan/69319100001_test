import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  type Product,
  type StockAdjustmentValues,
  type TransactionType,
} from '../types/inventory';
import { validateStockAdjustment } from '../lib/inventoryService';

interface StockModalProps {
  isOpen: boolean;
  product: Product | null;
  initialType: TransactionType;
  onClose: () => void;
  onSubmit: (productId: string, values: StockAdjustmentValues) => Promise<void>;
}

const LAST_STAFF_STORAGE_KEY = 'stockflow_last_staff';

export function StockModal({
  isOpen,
  product,
  initialType,
  onClose,
  onSubmit,
}: StockModalProps) {
  const [type, setType] = useState<TransactionType>(initialType);
  const [quantity, setQuantity] = useState('1');
  const [staff, setStaff] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setType(initialType);
    setQuantity('1');
    setNote('');
    setError(null);
    setSubmitting(false);
    try {
      const savedStaff = localStorage.getItem(LAST_STAFF_STORAGE_KEY);
      setStaff(savedStaff || '');
    } catch {
      setStaff('');
    }
  }, [isOpen, initialType, product?.id]);

  if (!isOpen || !product) return null;

  const numericQty = Number(quantity) || 0;
  const projectedStock =
    type === 'IN' ? product.stock + numericQty : product.stock - numericQty;

  const handleQuickAdd = (amount: number) => {
    const current = Math.max(0, Number(quantity) || 0);
    setQuantity(String(current === 1 && amount > 1 ? amount : current + amount));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const values: StockAdjustmentValues = {
      type,
      quantity: Number(quantity),
      staff: staff.trim(),
      note: note.trim(),
    };

    const validationError = validateStockAdjustment(values);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (type === 'OUT' && values.quantity > product.stock) {
      setError(`สินค้าคงเหลือไม่เพียงพอ (เหลือเพียง ${product.stock.toLocaleString()} ชิ้น)`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      try {
        localStorage.setItem(LAST_STAFF_STORAGE_KEY, values.staff);
      } catch {
        // ignore storage restrictions
      }
      await onSubmit(product.id, values);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถปรับปรุงยอดสต็อกได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5 shadow-lg">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {type === 'IN' ? (
              <ArrowDownLeft className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <ArrowUpRight className="w-5 h-5 text-rose-600 shrink-0" />
            )}
            <h2 id="stock-modal-title" className="text-lg font-semibold text-slate-900">
              {type === 'IN' ? 'รับสินค้าเข้าคลัง' : 'เบิกจ่ายสินค้าออก'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setType('IN');
              setError(null);
            }}
            className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              type === 'IN'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            รับเข้า (+ IN)
          </button>
          <button
            type="button"
            onClick={() => {
              setType('OUT');
              setError(null);
            }}
            className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              type === 'OUT'
                ? 'bg-white text-rose-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            เบิกจ่าย (- OUT)
          </button>
        </div>

        {/* Product Context Summary */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-slate-900 truncate">{product.name}</span>
            <span className="text-xs font-mono text-slate-500 shrink-0">{product.barcode}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
            <span>
              คงเหลือปัจจุบัน:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {product.stock.toLocaleString()}
              </strong>{' '}
              ชิ้น
            </span>
            <span>
              หลังทำรายการ:{' '}
              <strong
                className={`font-mono tabular-nums ${
                  projectedStock < 0
                    ? 'text-red-600'
                    : projectedStock <= product.minStock
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {projectedStock.toLocaleString()}
              </strong>{' '}
              ชิ้น
            </span>
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="stock-qty" className="block text-xs font-medium text-slate-700">
                จำนวน (ชิ้น) *
              </label>
              <div className="flex items-center gap-1">
                {[1, 5, 10, 24].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handleQuickAdd(amt)}
                    className="px-2 py-0.5 text-xs font-mono tabular-nums text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                  >
                    +{amt}
                  </button>
                ))}
              </div>
            </div>
            <input
              id="stock-qty"
              type="number"
              min={1}
              max={BLUEPRINT_LIMITS.MAX_TX_QUANTITY}
              step={1}
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>

          <div>
            <label htmlFor="stock-staff" className="block text-xs font-medium text-slate-700 mb-1">
              ชื่อพนักงานผู้ทำรายการ *
            </label>
            <input
              id="stock-staff"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.STAFF_MAX_LENGTH}
              value={staff}
              onChange={(e) => setStaff(e.target.value)}
              placeholder="เช่น พนักงาน A"
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>

          <div>
            <label htmlFor="stock-note" className="block text-xs font-medium text-slate-700 mb-1">
              หมายเหตุ
            </label>
            <input
              id="stock-note"
              type="text"
              maxLength={BLUEPRINT_LIMITS.NOTE_MAX_LENGTH}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                type === 'IN' ? 'เช่น รับของจากซัพพลายเออร์' : 'เช่น ขายหน้าร้าน / เบิกเติมเชลฟ์'
              }
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                type === 'IN'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {submitting
                ? 'กำลังบันทึก...'
                : type === 'IN'
                ? 'ยืนยันรับเข้า'
                : 'ยืนยันเบิกจ่าย'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
