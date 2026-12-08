import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, X } from 'lucide-react';

interface ScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function ScannerModal({ isOpen, onClose, onDetected }: ScannerModalProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    handledRef.current = false;
    setCameraError(null);
    setManualCode('');

    const regionId = 'stockflow-qr-reader';
    let isCancelled = false;

    const startScanner = async () => {
      try {
        const instance = new Html5Qrcode(regionId);
        scannerRef.current = instance;
        await instance.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 260, height: 150 } },
          (decodedText) => {
            if (handledRef.current || isCancelled) return;
            handledRef.current = true;
            const cleaned = decodedText.trim();
            void stopScanner().then(() => {
              onClose();
              onDetected(cleaned);
            });
          },
          () => {
            // ignore continuous frame decode misses
          }
        );
      } catch (err) {
        if (!isCancelled) {
          const msg = err instanceof Error ? err.message : String(err);
          setCameraError(
            `ไม่สามารถเปิดกล้องได้ (${msg}) สามารถพิมพ์หรือใช้เครื่องสแกน USB ด้านล่างแทนได้`
          );
        }
      }
    };

    const stopScanner = async () => {
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        try {
          if (instance.isScanning) {
            await instance.stop();
          }
          instance.clear();
        } catch {
          // ignore cleanup errors
        }
      }
    };

    const timer = window.setTimeout(() => {
      void startScanner();
    }, 80);

    return () => {
      isCancelled = true;
      window.clearTimeout(timer);
      void stopScanner();
    };
  }, [isOpen, onClose, onDetected]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    onClose();
    onDetected(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-amber-600 shrink-0" />
            <h2 id="scanner-modal-title" className="text-lg font-semibold text-slate-900">
              สแกน Barcode / QR Code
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

        <div className="rounded-lg overflow-hidden bg-slate-900 border border-slate-200 min-h-[220px] flex items-center justify-center">
          <div id="stockflow-qr-reader" className="w-full" />
        </div>

        {cameraError ? (
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800">
            {cameraError}
          </div>
        ) : (
          <p className="text-xs text-slate-500 text-center">
            นำบาร์โค้ดหรือ QR Code สินค้ามาจ่อหน้ากล้อง ระบบจะค้นหาให้อัตโนมัติ
          </p>
        )}

        <form onSubmit={handleManualSubmit} className="pt-2 border-t border-slate-200 space-y-2">
          <label
            htmlFor="manual-barcode-input"
            className="flex items-center gap-1.5 text-xs font-medium text-slate-700"
          >
            <Keyboard className="w-3.5 h-3.5 text-slate-500" />
            <span>หรือกรอก / ยิงบาร์โค้ดด้วยเครื่องอ่าน USB</span>
          </label>
          <div className="flex gap-2">
            <input
              id="manual-barcode-input"
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="กรอกรหัสบาร์โค้ดแล้วกด Enter"
              className="flex-1 bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              ค้นหา
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
