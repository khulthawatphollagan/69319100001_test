import { Timestamp } from 'firebase/firestore';

export type TransactionType = 'IN' | 'OUT';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: 'owner' | 'admin';
  createdAt: Timestamp;
}

export interface Product {
  id: string;
  ownerId: string;
  barcode: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  minStock: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockTransaction {
  id: string;
  ownerId: string;
  productId: string;
  barcode: string;
  productName: string;
  type: TransactionType;
  quantity: number;
  staff: string;
  note: string;
  timestamp?: Timestamp;
}

export interface ProductFormValues {
  barcode: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  minStock: number;
}

export interface StockAdjustmentValues {
  type: TransactionType;
  quantity: number;
  staff: string;
  note: string;
}

// Validation constants synchronized verbatim with firebase-blueprint.json and firestore.rules
export const BLUEPRINT_LIMITS = {
  UID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  UID_MAX_LENGTH: 128,
  BARCODE_PATTERN: /^[a-zA-Z0-9_\-.]+$/,
  BARCODE_MIN_LENGTH: 1,
  BARCODE_MAX_LENGTH: 64,
  NAME_MIN_LENGTH: 1,
  NAME_MAX_LENGTH: 160,
  CATEGORY_MAX_LENGTH: 80,
  STAFF_MIN_LENGTH: 1,
  STAFF_MAX_LENGTH: 80,
  NOTE_MAX_LENGTH: 240,
  MAX_PRICE_OR_STOCK: 10000000,
  MAX_TX_QUANTITY: 1000000,
} as const;
