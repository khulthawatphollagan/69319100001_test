import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  History,
  LogOut,
  Menu,
  Package,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  adjustProductStock,
  createProduct,
  deleteProduct,
  ensureUserProfile,
  seedSampleProducts,
  updateProduct,
} from './lib/inventoryService';
import type {
  Product,
  ProductFormValues,
  StockAdjustmentValues,
  StockTransaction,
  TransactionType,
} from './types/inventory';
import { AuthGate } from './components/AuthGate';
import { ProductModal } from './components/ProductModal';
import { StockModal } from './components/StockModal';
import { ScannerModal } from './components/ScannerModal';
import { ConfirmModal } from './components/ConfirmModal';

type ActiveTab = 'inventory' | 'low-stock' | 'history';
type HistoryFilter = 'ALL' | 'IN' | 'OUT';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingTransactions, setLoadingTransactions] = useState(true);

  const [activeTab, setActiveTab] = useState<ActiveTab>('inventory');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('ALL');
  const [historySearch, setHistorySearch] = useState('');

  // Modals
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prefillBarcode, setPrefillBarcode] = useState('');

  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [stockInitialType, setStockInitialType] = useState<TransactionType>('IN');

  const [scannerOpen, setScannerOpen] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [unknownBarcodePrompt, setUnknownBarcodePrompt] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  // Auth subscription
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void ensureUserProfile(nextUser).catch((err) => {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        });
      } else {
        setProducts([]);
        setTransactions([]);
        setLoadingProducts(false);
        setLoadingTransactions(false);
      }
    });
    return unsubscribe;
  }, []);

  // Real-time Firestore listeners (gated on authReady + user.uid)
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;

    setLoadingProducts(true);
    setLoadingTransactions(true);

    const productsQuery = query(
      collection(db, 'products'),
      where('ownerId', '==', uid),
      limit(500)
    );

    const unsubProducts = onSnapshot(
      productsQuery,
      (snapshot) => {
        const list: Product[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<Product, 'id'>),
        }));
        list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'th'));
        setProducts(list);
        setLoadingProducts(false);
      },
      (error) => {
        setLoadingProducts(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'products');
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const transactionsQuery = query(
      collection(db, 'transactions'),
      where('ownerId', '==', uid),
      limit(200)
    );

    const unsubTransactions = onSnapshot(
      transactionsQuery,
      (snapshot) => {
        const list: StockTransaction[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<StockTransaction, 'id'>),
        }));
        list.sort((a, b) => {
          const timeA = a.timestamp?.toMillis?.() ?? Date.now();
          const timeB = b.timestamp?.toMillis?.() ?? Date.now();
          return timeB - timeA;
        });
        setTransactions(list);
        setLoadingTransactions(false);
      },
      (error) => {
        setLoadingTransactions(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'transactions');
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return () => {
      unsubProducts();
      unsubTransactions();
    };
  }, [authReady, uid]);

  if (fatalError) {
    throw fatalError;
  }

  // Computed metrics & filters
  const stats = useMemo(() => {
    const totalProducts = products.length;
    const totalItems = products.reduce((sum, p) => sum + (Number(p.stock) || 0), 0);
    const totalValue = products.reduce(
      (sum, p) => sum + (Number(p.stock) || 0) * (Number(p.price) || 0),
      0
    );
    const lowStockItems = products.filter(
      (p) => Number(p.stock) <= Number(p.minStock)
    );
    return { totalProducts, totalItems, totalValue, lowStockItems };
  }, [products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category && p.category.trim()) {
        set.add(p.category.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const kw = searchQuery.trim().toLowerCase();
    const onlyLow = activeTab === 'low-stock';

    return products.filter((p) => {
      const matchText =
        !kw ||
        (p.name || '').toLowerCase().includes(kw) ||
        (p.barcode || '').toLowerCase().includes(kw) ||
        (p.category || '').toLowerCase().includes(kw);
      const matchCategory =
        selectedCategory === 'ALL' || (p.category || '').trim() === selectedCategory;
      const matchLow = onlyLow ? Number(p.stock) <= Number(p.minStock) : true;
      return matchText && matchCategory && matchLow;
    });
  }, [products, searchQuery, selectedCategory, activeTab]);

  const filteredTransactions = useMemo(() => {
    const kw = historySearch.trim().toLowerCase();
    return transactions.filter((t) => {
      const matchType = historyFilter === 'ALL' || t.type === historyFilter;
      const matchText =
        !kw ||
        (t.productName || '').toLowerCase().includes(kw) ||
        (t.barcode || '').toLowerCase().includes(kw) ||
        (t.staff || '').toLowerCase().includes(kw) ||
        (t.note || '').toLowerCase().includes(kw);
      return matchType && matchText;
    });
  }, [transactions, historyFilter, historySearch]);

  // Handlers
  const openAddProductModal = (barcode = '') => {
    setEditingProduct(null);
    setPrefillBarcode(barcode);
    setProductModalOpen(true);
  };

  const openEditProductModal = (product: Product) => {
    setEditingProduct(product);
    setPrefillBarcode('');
    setProductModalOpen(true);
  };

  const openStockAdjustmentModal = (product: Product, type: TransactionType) => {
    setStockProduct(product);
    setStockInitialType(type);
    setStockModalOpen(true);
  };

  const handleProductSubmit = async (values: ProductFormValues, editingId: string | null) => {
    if (!uid) return;
    if (editingId) {
      await updateProduct(editingId, values);
      showToast(`อัปเดตข้อมูล "${values.name}" เรียบร้อยแล้ว`);
    } else {
      await createProduct(uid, values);
      showToast(`เพิ่มสินค้า "${values.name}" เข้าสู่คลังแล้ว`);
    }
  };

  const handleStockSubmit = async (productId: string, values: StockAdjustmentValues) => {
    if (!uid) return;
    await adjustProductStock(uid, productId, values);
    showToast(
      values.type === 'IN'
        ? `บันทึกรับเข้า +${values.quantity.toLocaleString()} ชิ้น เรียบร้อยแล้ว`
        : `บันทึกเบิกจ่าย -${values.quantity.toLocaleString()} ชิ้น เรียบร้อยแล้ว`
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await deleteProduct(target.id);
    showToast(`ลบสินค้า "${target.name}" ออกจากระบบแล้ว`);
  };

  const handleScannedBarcode = useCallback(
    (code: string) => {
      const found = products.find(
        (p) => (p.barcode || '').trim().toLowerCase() === code.trim().toLowerCase()
      );
      if (found) {
        setActiveTab('inventory');
        setSearchQuery(found.barcode);
        setSelectedCategory('ALL');
        openStockAdjustmentModal(found, 'OUT');
      } else {
        setUnknownBarcodePrompt(code);
      }
    },
    [products]
  );

  const handleSeedDemo = async () => {
    if (!uid || seeding) return;
    setSeeding(true);
    try {
      await seedSampleProducts(uid);
      showToast('เพิ่มสินค้าตัวอย่าง 6 รายการเรียบร้อยแล้ว');
    } finally {
      setSeeding(false);
    }
  };

  const handleExportInventoryCsv = () => {
    const header = ['รหัสบาร์โค้ด', 'ชื่อสินค้า', 'หมวดหมู่', 'ราคา (บาท)', 'คงเหลือ', 'ขั้นต่ำ'];
    const rows = filteredProducts.map((p) => [
      escapeCsvCell(p.barcode),
      escapeCsvCell(p.name),
      escapeCsvCell(p.category || '-'),
      escapeCsvCell(p.price),
      escapeCsvCell(p.stock),
      escapeCsvCell(p.minStock),
    ]);
    const csvContent = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportHistoryCsv = () => {
    const header = ['วัน-เวลา', 'บาร์โค้ด', 'ชื่อสินค้า', 'ประเภท', 'จำนวน', 'พนักงาน', 'หมายเหตุ'];
    const rows = filteredTransactions.map((t) => [
      escapeCsvCell(t.timestamp ? t.timestamp.toDate().toLocaleString('th-TH') : ''),
      escapeCsvCell(t.barcode),
      escapeCsvCell(t.productName),
      escapeCsvCell(t.type === 'IN' ? 'รับเข้า' : 'เบิกจ่าย'),
      escapeCsvCell(t.quantity),
      escapeCsvCell(t.staff),
      escapeCsvCell(t.note || '-'),
    ]);
    const csvContent = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stock-history-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  // Loading gate while Firebase Auth initializes
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-500">กำลังตรวจสอบสถานะการเข้าสู่ระบบ...</div>
      </div>
    );
  }

  // Unauthenticated gate
  if (!user) {
    return <AuthGate />;
  }

  const pageTitle =
    activeTab === 'inventory'
      ? 'คลังสินค้าคงเหลือ'
      : activeTab === 'low-stock'
      ? 'สินค้าใกล้หมด / ต้องสั่งซื้อเพิ่ม'
      : 'ประวัติการรับเข้า-เบิกจ่าย';

  const navItems: { id: ActiveTab; label: string; count?: number; icon: typeof Package }[] = [
    { id: 'inventory', label: 'คลังสินค้าคงเหลือ', count: stats.totalProducts, icon: Package },
    {
      id: 'low-stock',
      label: 'สินค้าใกล้หมด',
      count: stats.lowStockItems.length,
      icon: AlertTriangle,
    },
    { id: 'history', label: 'ประวัติรับเข้า-เบิกจ่าย', count: transactions.length, icon: History },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              StockFlow
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="ปิดเมนู"
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="space-y-1" aria-label="เมนูหลัก">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? 'text-indigo-700'
                          : item.id === 'low-stock' && (item.count ?? 0) > 0
                          ? 'text-red-600'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`text-xs font-mono tabular-nums ml-2 ${
                        item.id === 'low-stock' && item.count > 0
                          ? 'text-red-600 font-semibold'
                          : isActive
                          ? 'text-indigo-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {item.count.toLocaleString()}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="pt-4 border-t border-slate-200 space-y-2">
            <p className="px-3 text-xs font-medium text-slate-500">เครื่องมือด่วน</p>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setScannerOpen(true);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <ScanBarcode className="w-4 h-4 text-amber-600 shrink-0" />
              <span>สแกนบาร์โค้ดสินค้า</span>
            </button>
          </div>
        </div>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-800 flex items-center justify-center text-sm font-semibold shrink-0">
              {(user.displayName || user.email || 'S').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900 truncate">
                {user.displayName || 'ผู้ดูแลร้าน'}
              </p>
              <p className="text-xs text-slate-500 truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="เปิดเมนู"
                className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="text-slate-400 hidden sm:inline whitespace-nowrap">คลังร้านค้า</span>
                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
                <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                  {pageTitle}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ScanBarcode className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="hidden sm:inline">สแกนบาร์โค้ด</span>
                <span className="sm:hidden">สแกน</span>
              </button>
              <button
                type="button"
                onClick={() => openAddProductModal()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>เพิ่มสินค้าใหม่</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {/* 4-Column KPI Strip (single hairline surface) */}
          <section
            aria-label="สรุปภาพรวมสต็อก"
            className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
          >
            <div className="p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500">รายการสินค้าทั้งหมด</p>
              <p className="text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
                {stats.totalProducts.toLocaleString()}
              </p>
              <p className="text-xs text-slate-400">รหัสสินค้า (SKU) ในระบบ</p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500">จำนวนชิ้นคงเหลือรวม</p>
              <p className="text-2xl sm:text-3xl font-bold text-emerald-700 font-mono tabular-nums">
                {stats.totalItems.toLocaleString()}
              </p>
              <p className="text-xs text-slate-400">รวมทุกหมวดหมู่</p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500">มูลค่าสต็อกรวม (ราคาขาย)</p>
              <p className="text-2xl sm:text-3xl font-bold text-indigo-700 font-mono tabular-nums">
                ฿{stats.totalValue.toLocaleString('th-TH', { maximumFractionDigits: 2 })}
              </p>
              <p className="text-xs text-slate-400">คำนวณจากยอดคงเหลือปัจจุบัน</p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500">สินค้าใกล้หมด / ขาดสต็อก</p>
              <p
                className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
                  stats.lowStockItems.length > 0 ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {stats.lowStockItems.length.toLocaleString()}
              </p>
              <p className="text-xs text-slate-400">
                {stats.lowStockItems.length > 0
                  ? 'ต่ำกว่าหรือเท่ากับจุดสั่งซื้อ'
                  : 'สต็อกทุกรายการอยู่ในเกณฑ์ปกติ'}
              </p>
            </div>
          </section>

          {/* Low Stock Alert Strip */}
          {stats.lowStockItems.length > 0 && activeTab !== 'history' && (
            <section className="bg-red-50/70 border border-red-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-red-800 text-sm font-semibold">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>
                    รายการสินค้าที่ต้องสั่งซื้อเพิ่ม ({stats.lowStockItems.length} รายการ)
                  </span>
                </div>
                {activeTab !== 'low-stock' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('low-stock')}
                    className="text-xs font-medium text-red-700 hover:text-red-900 underline whitespace-nowrap"
                  >
                    กรองดูเฉพาะรายการใกล้หมด
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {stats.lowStockItems.slice(0, 12).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openStockAdjustmentModal(item, 'IN')}
                    className="inline-flex items-center gap-2 px-3 py-1.5 bg-white hover:bg-red-50 border border-red-200 rounded-lg text-xs text-slate-800 transition-colors whitespace-nowrap"
                  >
                    <span className="font-medium">{item.name}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-mono tabular-nums text-red-700 font-semibold">
                      เหลือ {item.stock}/{item.minStock}
                    </span>
                    <span className="text-emerald-700 font-medium">+ รับเข้า</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* View 1 & 2: Inventory Table */}
          {activeTab !== 'history' && (
            <section className="space-y-4">
              {/* Filter Toolbar */}
              <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                <div className="flex flex-1 flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ค้นหาด้วยชื่อสินค้า, หมวดหมู่ หรือรหัสบาร์โค้ด..."
                      className="w-full bg-white border border-slate-300 rounded-lg pl-10 pr-9 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="ล้างคำค้นหา"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <select
                    aria-label="กรองตามหมวดหมู่"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    <option value="ALL">ทุกหมวดหมู่</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center p-1 bg-slate-200/70 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setActiveTab('inventory')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        activeTab === 'inventory'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ทั้งหมด
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('low-stock')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        activeTab === 'low-stock'
                          ? 'bg-white text-red-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ใกล้หมด ({stats.lowStockItems.length})
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={filteredProducts.length === 0}
                    onClick={handleExportInventoryCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ส่งออก CSV</span>
                  </button>
                </div>
              </div>

              {/* Inventory Data Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs font-semibold">
                      <tr>
                        <th className="py-3 px-4 whitespace-nowrap">รหัสบาร์โค้ด</th>
                        <th className="py-3 px-4 whitespace-nowrap">ชื่อสินค้า</th>
                        <th className="py-3 px-4 whitespace-nowrap">หมวดหมู่</th>
                        <th className="py-3 px-4 text-right whitespace-nowrap">ราคา (บาท)</th>
                        <th className="py-3 px-4 text-right whitespace-nowrap">คงเหลือ / ขั้นต่ำ</th>
                        <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                        <th className="py-3 px-4 text-right whitespace-nowrap">จัดการสต็อก</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {loadingProducts ? (
                        Array.from({ length: 5 }).map((_, idx) => (
                          <tr key={idx} className="animate-pulse">
                            <td className="py-3.5 px-4"><div className="h-4 w-28 bg-slate-100 rounded" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-44 bg-slate-100 rounded" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-20 bg-slate-100 rounded" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-14 bg-slate-100 rounded ml-auto" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-16 bg-slate-100 rounded ml-auto" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-16 bg-slate-100 rounded" /></td>
                            <td className="py-3.5 px-4"><div className="h-7 w-40 bg-slate-100 rounded ml-auto" /></td>
                          </tr>
                        ))
                      ) : filteredProducts.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-14 px-6 text-center">
                            {products.length === 0 ? (
                              <div className="max-w-md mx-auto space-y-4">
                                <div className="space-y-1">
                                  <p className="text-base font-semibold text-slate-900">
                                    ยังไม่มีสินค้าในคลัง
                                  </p>
                                  <p className="text-sm text-slate-500">
                                    เริ่มต้นด้วยการเพิ่มสินค้าชิ้นแรก สแกนบาร์โค้ด หรือโหลดข้อมูลสินค้าตัวอย่างเพื่อทดลองใช้งาน
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center justify-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => openAddProductModal()}
                                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    <Plus className="w-4 h-4" />
                                    <span>เพิ่มสินค้าใหม่</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={seeding}
                                    onClick={handleSeedDemo}
                                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    <Sparkles className="w-4 h-4 text-indigo-600" />
                                    <span>
                                      {seeding ? 'กำลังเพิ่มตัวอย่าง...' : 'เพิ่มสินค้าตัวอย่าง (6 รายการ)'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <p className="text-sm font-medium text-slate-700">
                                  ไม่พบรายการสินค้าที่ตรงกับตัวกรอง
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSearchQuery('');
                                    setSelectedCategory('ALL');
                                    setActiveTab('inventory');
                                  }}
                                  className="text-xs font-medium text-indigo-700 hover:underline"
                                >
                                  ล้างตัวกรองทั้งหมด
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ) : (
                        filteredProducts.map((product) => {
                          const isOut = Number(product.stock) === 0;
                          const isLow = Number(product.stock) <= Number(product.minStock);

                          return (
                            <tr
                              key={product.id}
                              className={`hover:bg-slate-50/90 transition-colors ${
                                isLow ? 'bg-red-50/30' : ''
                              }`}
                            >
                              <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                                {product.barcode || '-'}
                              </td>
                              <td className="py-3 px-4 font-medium text-slate-900">
                                {product.name}
                              </td>
                              <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                                {product.category || '-'}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                                {Number(product.price || 0).toLocaleString('th-TH', {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                })}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                <span
                                  className={`font-semibold ${
                                    isLow ? 'text-red-700' : 'text-slate-900'
                                  }`}
                                >
                                  {Number(product.stock || 0).toLocaleString()}
                                </span>
                                <span className="text-slate-400">
                                  {' '}/ {Number(product.minStock || 0).toLocaleString()}
                                </span>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {isOut ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>หมดสต็อก</span>
                                  </span>
                                ) : isLow ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    <span>ใกล้หมด</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>ปกติ</span>
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openStockAdjustmentModal(product, 'IN')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors whitespace-nowrap"
                                  >
                                    <ArrowDownLeft className="w-3.5 h-3.5" />
                                    <span>รับเข้า</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openStockAdjustmentModal(product, 'OUT')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors whitespace-nowrap"
                                  >
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                    <span>เบิกจ่าย</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditProductModal(product)}
                                    aria-label={`แก้ไข ${product.name}`}
                                    className="p-1.5 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(product)}
                                    aria-label={`ลบ ${product.name}`}
                                    className="p-1.5 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* View 3: Transaction History Table */}
          {activeTab === 'history' && (
            <section className="space-y-4">
              <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="ค้นหาชื่อสินค้า, บาร์โค้ด, พนักงาน หรือหมายเหตุ..."
                    className="w-full bg-white border border-slate-300 rounded-lg pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center p-1 bg-slate-200/70 rounded-lg">
                    {(
                      [
                        { id: 'ALL', label: 'ทั้งหมด' },
                        { id: 'IN', label: 'รับเข้า' },
                        { id: 'OUT', label: 'เบิกจ่าย' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setHistoryFilter(opt.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          historyFilter === opt.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={filteredTransactions.length === 0}
                    onClick={handleExportHistoryCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ส่งออก CSV</span>
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs font-semibold">
                      <tr>
                        <th className="py-3 px-4 whitespace-nowrap">วัน-เวลา</th>
                        <th className="py-3 px-4 whitespace-nowrap">สินค้า</th>
                        <th className="py-3 px-4 whitespace-nowrap">ประเภท</th>
                        <th className="py-3 px-4 text-right whitespace-nowrap">จำนวน</th>
                        <th className="py-3 px-4 whitespace-nowrap">ผู้ทำรายการ</th>
                        <th className="py-3 px-4 whitespace-nowrap">หมายเหตุ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {loadingTransactions ? (
                        Array.from({ length: 4 }).map((_, idx) => (
                          <tr key={idx} className="animate-pulse">
                            <td className="py-3.5 px-4"><div className="h-4 w-32 bg-slate-100 rounded" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-44 bg-slate-100 rounded" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-16 bg-slate-100 rounded" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-12 bg-slate-100 rounded ml-auto" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-24 bg-slate-100 rounded" /></td>
                            <td className="py-3.5 px-4"><div className="h-4 w-36 bg-slate-100 rounded" /></td>
                          </tr>
                        ))
                      ) : filteredTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 px-6 text-center text-sm text-slate-500">
                            ยังไม่มีประวัติการรับเข้า-เบิกจ่ายในขณะนี้
                          </td>
                        </tr>
                      ) : (
                        filteredTransactions.map((tx) => {
                          const timeStr = tx.timestamp
                            ? tx.timestamp.toDate().toLocaleString('th-TH', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })
                            : 'กำลังบันทึก...';
                          const isIn = tx.type === 'IN';
                          return (
                            <tr key={tx.id} className="hover:bg-slate-50/90 transition-colors">
                              <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                {timeStr}
                              </td>
                              <td className="py-3 px-4">
                                <span className="font-medium text-slate-900">{tx.productName}</span>
                                <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                                <span className="text-xs font-mono text-slate-500">{tx.barcode}</span>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {isIn ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                                    <ArrowDownLeft className="w-3.5 h-3.5" />
                                    <span>รับเข้า</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                    <span>เบิกจ่าย</span>
                                  </span>
                                )}
                              </td>
                              <td
                                className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                  isIn ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {isIn ? '+' : '-'}
                                {Number(tx.quantity || 0).toLocaleString()}
                              </td>
                              <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                                {tx.staff || '-'}
                              </td>
                              <td className="py-3 px-4 text-xs text-slate-500">
                                {tx.note || '-'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Toast Banner */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border shadow-md text-sm font-medium flex items-center gap-2 ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          <span>{toast.message}</span>
        </div>
      )}

      {/* Modals */}
      <ProductModal
        isOpen={productModalOpen}
        editingProduct={editingProduct}
        prefillBarcode={prefillBarcode}
        existingCategories={categories}
        onClose={() => setProductModalOpen(false)}
        onSubmit={handleProductSubmit}
      />

      <StockModal
        isOpen={stockModalOpen}
        product={stockProduct}
        initialType={stockInitialType}
        onClose={() => setStockModalOpen(false)}
        onSubmit={handleStockSubmit}
      />

      <ScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleScannedBarcode}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="ยืนยันการลบสินค้า"
        message={
          deleteTarget
            ? `ต้องการลบสินค้า "${deleteTarget.name}" ออกจากระบบคลังสินค้าใช่หรือไม่? ประวัติการรับเข้า-เบิกจ่ายเดิมจะยังคงถูกเก็บรักษาไว้`
            : ''
        }
        confirmLabel="ลบสินค้า"
        confirmVariant="danger"
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        isOpen={Boolean(unknownBarcodePrompt)}
        title="ไม่พบสินค้าในระบบ"
        message={
          unknownBarcodePrompt
            ? `ไม่พบสินค้ารหัสบาร์โค้ด "${unknownBarcodePrompt}" ในคลังสินค้า ต้องการเพิ่มเป็นสินค้าใหม่พร้อมกรอกรหัสนี้ทันทีหรือไม่?`
            : ''
        }
        confirmLabel="เพิ่มสินค้าใหม่"
        confirmVariant="primary"
        onConfirm={() => {
          const code = unknownBarcodePrompt || '';
          setUnknownBarcodePrompt(null);
          openAddProductModal(code);
        }}
        onCancel={() => setUnknownBarcodePrompt(null)}
      />
    </div>
  );
}
