import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { BLUEPRINT_LIMITS, type Product, type ProductFormValues } from '../types/inventory';
import { validateProductInput } from '../lib/inventoryService';

interface ProductModalProps {
  isOpen: boolean;
  editingProduct: Product | null;
  prefillBarcode: string;
  existingCategories: string[];
  onClose: () => void;
  onSubmit: (values: ProductFormValues, editingId: string | null) => Promise<void>;
}

export function ProductModal({
  isOpen,
  editingProduct,
  prefillBarcode,
  existingCategories,
  onClose,
  onSubmit,
}: ProductModalProps) {
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('0');
  const [stock, setStock] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSubmitting(false);
    if (editingProduct) {
      setBarcode(editingProduct.barcode || '');
      setName(editingProduct.name || '');
      setCategory(editingProduct.category || '');
      setPrice(String(editingProduct.price ?? 0));
      setStock(String(editingProduct.stock ?? 0));
      setMinStock(String(editingProduct.minStock ?? 5));
    } else {
      setBarcode(prefillBarcode || '');
      setName('');
      setCategory('');
      setPrice('0');
      setStock('0');
      setMinStock('5');
    }
  }, [isOpen, editingProduct, prefillBarcode]);

  if (!isOpen) return null;

  const isEdit = Boolean(editingProduct);

  const handleGenerateSku = () => {
    const stamp = Date.now().toString().slice(-8);
    setBarcode(`SKU-${stamp}`);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const values: ProductFormValues = {
      barcode: barcode.trim(),
      name: name.trim(),
      category: category.trim(),
      price: Number(price),
      stock: Number(stock),
      minStock: Number(minStock),
    };

    const validationError = validateProductInput(values, isEdit);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(values, editingProduct ? editingProduct.id : null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลสินค้าได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5 shadow-lg">
        <div className="flex items-center justify-between gap-4">
          <h2 id="product-modal-title" className="text-lg font-semibold text-slate-900">
            {isEdit ? 'แก้ไขข้อมูลสินค้า' : 'เพิ่มสินค้าใหม่'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="prod-barcode" className="block text-xs font-medium text-slate-700">
                รหัสบาร์โค้ด / SKU *
              </label>
              {!isEdit && (
                <button
                  type="button"
                  onClick={handleGenerateSku}
                  className="inline-flex items-center gap-1 text-xs text-indigo-700 hover:text-indigo-800 font-medium"
                >
                  <RefreshCw className="w-3 h-3" />
                  สร้างรหัสอัตโนมัติ
                </button>
              )}
            </div>
            <input
              id="prod-barcode"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH}
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="เช่น 8850123456789"
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>

          <div>
            <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700 mb-1">
              ชื่อสินค้า *
            </label>
            <input
              id="prod-name"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.NAME_MAX_LENGTH}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="เช่น น้ำดื่ม 600 มล."
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-category" className="block text-xs font-medium text-slate-700 mb-1">
                หมวดหมู่
              </label>
              <input
                id="prod-category"
                type="text"
                list="category-suggestions"
                maxLength={BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="เครื่องดื่ม"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
              />
              <datalist id="category-suggestions">
                {existingCategories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="prod-price" className="block text-xs font-medium text-slate-700 mb-1">
                ราคาขาย (บาท)
              </label>
              <input
                id="prod-price"
                type="number"
                min={0}
                max={BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK}
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-stock" className="block text-xs font-medium text-slate-700 mb-1">
                {isEdit ? 'จำนวนคงเหลือปัจจุบัน' : 'จำนวนเริ่มต้น *'}
              </label>
              <input
                id="prod-stock"
                type="number"
                min={0}
                max={BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK}
                step={1}
                required
                disabled={isEdit}
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full bg-white disabled:bg-slate-100 disabled:text-slate-500 border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="prod-min-stock" className="block text-xs font-medium text-slate-700 mb-1">
                จุดแจ้งเตือนใกล้หมด *
              </label>
              <input
                id="prod-min-stock"
                type="number"
                min={0}
                max={BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK}
                step={1}
                required
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
              />
            </div>
          </div>

          {isEdit && (
            <p className="text-xs text-slate-500">
              หมายเหตุ: การปรับเพิ่มหรือลดจำนวนสินค้าทำผ่านปุ่มรับเข้า / เบิกจ่าย เพื่อบันทึกประวัติความเคลื่อนไหว
            </p>
          )}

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
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {submitting ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
