"use client";

import { Scanner } from "@yudiel/react-qr-scanner";
import { Modal } from "./ui";

interface QRScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (decodedText: string) => void;
}

export function QRScanner({ isOpen, onClose, onScan }: QRScannerProps) {
  if (!isOpen) return null;

  return (
    <Modal title="Scan Asset QR Code" open={isOpen} onClose={onClose}>
      <div className="p-4">
        <p className="mb-4 text-sm text-slate-400">
          Point your camera at the asset tag or QR code. The scanner will automatically capture it.
        </p>
        <div className="overflow-hidden rounded-xl border border-line bg-black">
          <Scanner 
            onScan={(result) => {
              if (result && result.length > 0) {
                onScan(result[0].rawValue);
              }
            }}
            onError={(error) => console.error("QR Scan Error:", error)}
          />
        </div>
        <div className="mt-4 flex justify-end">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
