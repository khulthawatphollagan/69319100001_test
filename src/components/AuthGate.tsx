import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, Barcode, History, PackageCheck, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

export function AuthGate() {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'ไม่สามารถเข้าสู่ระบบได้';
      setErrorMsg(msg);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            StockFlow
          </span>
          <span className="text-sm text-slate-500 whitespace-nowrap shrink-0">
            ระบบจัดการคลังสินค้าร้านค้าปลีก
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-sm font-medium text-indigo-700">
              คลังสินค้า Real-time · สแกนบาร์โค้ด · บันทึกรับเข้า-เบิกจ่าย
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
              ควบคุมสต็อกหน้าร้านและหลังร้านให้ตรงกันทุกเครื่องแบบทันที
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              จัดการรายการสินค้า แจ้งเตือนเมื่อใกล้หมดจุดสั่งซื้อ สแกนบาร์โค้ดผ่านกล้องหรือเครื่องอ่าน และบันทึกประวัติรับเข้า-เบิกจ่ายอย่างแม่นยำด้วยฐานข้อมูลคลาวด์
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-slate-200">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-slate-900 font-medium text-sm">
                  <PackageCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>อัปเดต Real-time</span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  ยอดคงเหลือซิงก์อัตโนมัติระหว่างเครื่องแคชเชียร์และคลังสินค้า
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-slate-900 font-medium text-sm">
                  <Barcode className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>สแกนบาร์โค้ดเร็ว</span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  รองรับกล้องมือถือ เว็บแคม และเครื่องยิงบาร์โค้ด USB
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-slate-900 font-medium text-sm">
                  <History className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>ตรวจสอบย้อนหลังได้</span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  ทุกการรับเข้าและเบิกจ่ายถูกบันทึกพร้อมชื่อพนักงานและเวลา
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
              <div className="space-y-2">
                <h2 className="text-xl font-semibold text-slate-900">เข้าสู่ระบบร้านค้า</h2>
                <p className="text-sm text-slate-500">
                  ใช้บัญชี Google ของร้านเพื่อเข้าถึงคลังสินค้าและซิงก์ข้อมูลข้ามอุปกรณ์
                </p>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{loading ? 'กำลังเชื่อมต่อ...' : 'เข้าสู่ระบบด้วย Google'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <div className="flex items-start gap-2.5 pt-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  ข้อมูลสต็อกและประวัติการทำรายการถูกแยกเก็บอย่างปลอดภัยตามบัญชีร้านค้าของคุณ
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-6">
        <div className="max-w-6xl mx-auto flex justify-between items-center text-xs text-slate-500">
          <span>StockFlow Retail Inventory</span>
          <span>ซิงก์ข้อมูลบนคลาวด์แบบปลอดภัย</span>
        </div>
      </footer>
    </div>
  );
}
