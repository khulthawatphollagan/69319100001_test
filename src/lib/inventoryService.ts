import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BLUEPRINT_LIMITS,
  type ProductFormValues,
  type StockAdjustmentValues,
} from '../types/inventory';

export function validateProductInput(values: ProductFormValues, isEdit: boolean): string | null {
  const barcode = values.barcode.trim();
  const name = values.name.trim();
  const category = values.category.trim();

  if (barcode.length < BLUEPRINT_LIMITS.BARCODE_MIN_LENGTH || barcode.length > BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH) {
    return `รหัสบาร์โค้ดต้องมีความยาว 1–${BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH} ตัวอักษร`;
  }
  if (!BLUEPRINT_LIMITS.BARCODE_PATTERN.test(barcode)) {
    return 'รหัสบาร์โค้ดใช้ได้เฉพาะตัวอักษรภาษาอังกฤษ ตัวเลข และเครื่องหมาย _ - . เท่านั้น';
  }
  if (name.length < BLUEPRINT_LIMITS.NAME_MIN_LENGTH || name.length > BLUEPRINT_LIMITS.NAME_MAX_LENGTH) {
    return `ชื่อสินค้าต้องมีความยาว 1–${BLUEPRINT_LIMITS.NAME_MAX_LENGTH} ตัวอักษร`;
  }
  if (category.length > BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH) {
    return `หมวดหมู่ต้องไม่เกิน ${BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH} ตัวอักษร`;
  }
  if (!Number.isFinite(values.price) || values.price < 0 || values.price > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK) {
    return 'ราคาขายต้องอยู่ระหว่าง 0 ถึง 10,000,000 บาท';
  }
  if (!isEdit) {
    if (!Number.isInteger(values.stock) || values.stock < 0 || values.stock > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK) {
      return 'จำนวนเริ่มต้นต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป';
    }
  }
  if (!Number.isInteger(values.minStock) || values.minStock < 0 || values.minStock > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK) {
    return 'จุดแจ้งเตือนใกล้หมดต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป';
  }
  return null;
}

export function validateStockAdjustment(values: StockAdjustmentValues): string | null {
  const staff = values.staff.trim();
  const note = values.note.trim();

  if (!Number.isInteger(values.quantity) || values.quantity < 1 || values.quantity > BLUEPRINT_LIMITS.MAX_TX_QUANTITY) {
    return 'จำนวนที่ปรับปรุงต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป';
  }
  if (staff.length < BLUEPRINT_LIMITS.STAFF_MIN_LENGTH || staff.length > BLUEPRINT_LIMITS.STAFF_MAX_LENGTH) {
    return `กรุณาระบุชื่อพนักงาน (ไม่เกิน ${BLUEPRINT_LIMITS.STAFF_MAX_LENGTH} ตัวอักษร)`;
  }
  if (note.length > BLUEPRINT_LIMITS.NOTE_MAX_LENGTH) {
    return `หมายเหตุต้องไม่เกิน ${BLUEPRINT_LIMITS.NOTE_MAX_LENGTH} ตัวอักษร`;
  }
  return null;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const displayName = (user.displayName || user.email?.split('@')[0] || 'เจ้าของร้าน')
        .trim()
        .slice(0, 100);
      await setDoc(userRef, {
        uid: user.uid,
        displayName: displayName || 'เจ้าของร้าน',
        role: 'owner',
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function createProduct(ownerId: string, values: ProductFormValues): Promise<string> {
  const path = 'products';
  const payload = {
    ownerId,
    barcode: values.barcode.trim().slice(0, BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH),
    name: values.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX_LENGTH),
    category: values.category.trim().slice(0, BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH),
    price: Math.round(Math.max(0, Number(values.price)) * 100) / 100,
    stock: Math.max(0, Math.floor(Number(values.stock))),
    minStock: Math.max(0, Math.floor(Number(values.minStock))),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = await addDoc(collection(db, path), payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProduct(productId: string, values: ProductFormValues): Promise<void> {
  const path = `products/${productId}`;
  const payload = {
    barcode: values.barcode.trim().slice(0, BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH),
    name: values.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX_LENGTH),
    category: values.category.trim().slice(0, BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH),
    price: Math.round(Math.max(0, Number(values.price)) * 100) / 100,
    minStock: Math.max(0, Math.floor(Number(values.minStock))),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'products', productId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export class InsufficientStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientStockError';
  }
}

export async function adjustProductStock(
  ownerId: string,
  productId: string,
  values: StockAdjustmentValues
): Promise<void> {
  const productRef = doc(db, 'products', productId);
  const qty = Math.max(1, Math.floor(Number(values.quantity)));
  const staff = values.staff.trim().slice(0, BLUEPRINT_LIMITS.STAFF_MAX_LENGTH);
  const note = values.note.trim().slice(0, BLUEPRINT_LIMITS.NOTE_MAX_LENGTH);

  try {
    await runTransaction(db, async (transaction) => {
      const prodDoc = await transaction.get(productRef);
      if (!prodDoc.exists()) {
        throw new InsufficientStockError('ไม่พบสินค้านี้ในระบบ');
      }

      const data = prodDoc.data();
      const currentStock = Number(data.stock || 0);
      const newStock = values.type === 'IN' ? currentStock + qty : currentStock - qty;

      if (newStock < 0) {
        throw new InsufficientStockError(`สินค้าคงเหลือไม่เพียงพอ (เหลือเพียง ${currentStock.toLocaleString()} ชิ้น)`);
      }
      if (newStock > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK) {
        throw new InsufficientStockError('จำนวนสต็อกรวมเกินขีดจำกัดที่กำหนด');
      }

      transaction.update(productRef, {
        stock: newStock,
        updatedAt: serverTimestamp(),
      });

      const txRef = doc(collection(db, 'transactions'));
      transaction.set(txRef, {
        ownerId,
        productId,
        barcode: String(data.barcode || '').slice(0, BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH),
        productName: String(data.name || '').slice(0, BLUEPRINT_LIMITS.NAME_MAX_LENGTH),
        type: values.type,
        quantity: qty,
        staff,
        note,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `products/${productId}`);
  }
}

export async function seedSampleProducts(ownerId: string): Promise<void> {
  const samples: ProductFormValues[] = [
    { barcode: '8850123456001', name: 'น้ำดื่มบริสุทธิ์ 600 มล.', category: 'เครื่องดื่ม', price: 7, stock: 48, minStock: 12 },
    { barcode: '8850123456002', name: 'กาแฟกระป๋องเอสเปรสโซ 180 มล.', category: 'เครื่องดื่ม', price: 15, stock: 8, minStock: 10 },
    { barcode: '8850123456003', name: 'นมสดพาสเจอร์ไรส์ 830 มล.', category: 'ผลิตภัณฑ์นม', price: 48, stock: 14, minStock: 6 },
    { barcode: '8850123456004', name: 'บะหมี่กึ่งสำเร็จรูป รสต้มยำกุ้ง', category: 'อาหารแห้ง', price: 7, stock: 3, minStock: 15 },
    { barcode: '8850123456005', name: 'ขนมปังกรอบเนยสด 120 กรัม', category: 'ขนมขบเคี้ยว', price: 25, stock: 22, minStock: 8 },
    { barcode: '8850123456006', name: 'น้ำยาล้างจานสูตรเข้มข้น 500 มล.', category: 'ของใช้ในบ้าน', price: 39, stock: 10, minStock: 5 },
  ];

  try {
    const batch = writeBatch(db);
    for (const item of samples) {
      const ref = doc(collection(db, 'products'));
      batch.set(ref, {
        ownerId,
        barcode: item.barcode,
        name: item.name,
        category: item.category,
        price: item.price,
        stock: item.stock,
        minStock: item.minStock,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}
