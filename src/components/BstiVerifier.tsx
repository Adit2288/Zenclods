import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowRight, Camera, CheckCircle2, ScanBarcode, Search } from 'lucide-react';
import { calculateOverpricing } from '../shared/logic';
import type { BstiProduct, PrefillComplaintPayload } from '../shared/types';
import { ModalSheet } from './MonochromePrimitives';

interface BstiVerifierProps {
  products: BstiProduct[];
  onPrefillComplaint: (payload: PrefillComplaintPayload) => void;
}

export function BstiVerifier({ products, onPrefillComplaint }: BstiVerifierProps) {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<BstiProduct | null>(products[0] ?? null);
  const [notFound, setNotFound] = useState(false);
  const [sellingPrice, setSellingPrice] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'active' | 'simulated'>('idle');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraStatus('idle');
  };

  useEffect(() => {
    if (!scannerOpen) {
      stopCamera();
      return;
    }

    let cancelled = false;
    async function startCam() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('simulated');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraStatus('active');
      } catch {
        setCameraStatus('simulated');
      }
    }
    startCam();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [scannerOpen]);

  const handleLookup = (codeToSearch: string) => {
    const cleaned = codeToSearch.trim();
    if (!cleaned) return;
    const match = products.find((p) => p.barcode === cleaned);
    if (match) {
      setSelectedProduct(match);
      setNotFound(false);
      setSellingPrice('');
    } else {
      setSelectedProduct(null);
      setNotFound(true);
    }
  };

  const handleSimulatedScan = (product: BstiProduct) => {
    setBarcodeInput(product.barcode);
    setSelectedProduct(product);
    setNotFound(false);
    setSellingPrice('');
    setScannerOpen(false);
  };

  const priceNum = Number(sellingPrice);
  const assessment =
    selectedProduct && Number.isFinite(priceNum) && priceNum > 0
      ? calculateOverpricing(selectedProduct.registeredMrp, priceNum)
      : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Lookup & Scanner Column */}
        <div className="space-y-5 rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6 lg:col-span-5">
          <div>
            <h2 className="text-lg font-semibold text-white">BSTI Barcode &amp; MRP Verifier</h2>
            <p className="mt-1 text-xs text-[#8A8A8A]">
              Scan a retail barcode or enter the 13-digit EAN number to verify Bangladesh Standards
              and Testing Institution (BSTI) approval and official MRP.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLookup(barcodeInput);
            }}
            className="space-y-3"
          >
            <div>
              <label htmlFor="bsti-barcode-input" className="block text-xs font-medium text-[#D4D4D4]">
                Barcode Number (EAN-13)
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="bsti-barcode-input"
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="e.g., 8941100101234"
                  className="min-w-0 flex-1 rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-[#E5E5E5] shrink-0"
                >
                  <Search className="h-3.5 w-3.5" />
                  Verify
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#262626] bg-black px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:border-white"
            >
              <Camera className="h-4 w-4" />
              Open Camera / Simulated Barcode Scanner
            </button>
          </form>

          <div className="border-t border-[#1F1F1F] pt-4">
            <p className="text-xs font-medium text-[#A3A3A3]">Quick Sample Barcodes</p>
            <div className="mt-2.5 space-y-1.5">
              {products.slice(0, 5).map((p) => (
                <button
                  key={p.barcode}
                  type="button"
                  onClick={() => {
                    setBarcodeInput(p.barcode);
                    handleLookup(p.barcode);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                    selectedProduct?.barcode === p.barcode
                      ? 'border-white bg-white text-black'
                      : 'border-[#1F1F1F] bg-black text-[#D4D4D4] hover:border-[#525252]'
                  }`}
                >
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="font-mono text-[11px] tabular-nums shrink-0">{p.barcode}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Product Detail & Price Comparison Column */}
        <div className="rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6 lg:col-span-7">
          {notFound ? (
            <div className="py-10 text-center">
              <AlertTriangle className="mx-auto h-7 w-7 text-white" />
              <h3 className="mt-3 text-base font-semibold text-white">
                Unregistered or Unknown Barcode
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs text-[#8A8A8A]">
                Barcode <span className="font-mono text-white">{barcodeInput}</span> was not found
                in the BSTI registered product catalog. Uncertified goods can be reported directly to
                DNCRP.
              </p>
              <button
                type="button"
                onClick={() =>
                  onPrefillComplaint({
                    target: 'COMPLAINT',
                    barcode: barcodeInput,
                    productName: 'Unregistered Retail Product',
                    description: `Product with barcode ${barcodeInput} did not match any verified BSTI license record.`,
                  })
                }
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
              >
                Report Unregistered Product to DNCRP
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : selectedProduct ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1F1F1F] pb-5">
                <div>
                  <p className="text-xs text-[#8A8A8A]">
                    {selectedProduct.brand} · {selectedProduct.category} · {selectedProduct.unit}
                  </p>
                  <h3 className="mt-1 text-xl font-bold text-white">{selectedProduct.name}</h3>
                  <p className="mt-1 font-mono text-xs text-[#A3A3A3]">
                    EAN {selectedProduct.barcode} · BSTI {selectedProduct.bstiLicense} ·{' '}
                    {selectedProduct.bstiStatus}
                  </p>
                </div>
                <div className="rounded-xl border border-[#262626] bg-black px-4 py-3 text-right">
                  <p className="text-[11px] text-[#737373]">Official BSTI MRP</p>
                  <p className="mt-0.5 font-mono text-2xl font-bold text-white tabular-nums">
                    BDT {selectedProduct.registeredMrp}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-xl border border-[#1F1F1F] bg-black p-3.5">
                  <span className="text-[#737373]">Manufacturer</span>
                  <p className="mt-1 font-medium text-white">{selectedProduct.manufacturer}</p>
                </div>
                <div className="rounded-xl border border-[#1F1F1F] bg-black p-3.5">
                  <span className="text-[#737373]">Registry Updated</span>
                  <p className="mt-1 font-mono text-white">{selectedProduct.lastUpdated}</p>
                </div>
              </div>

              {/* Retail Price Checker */}
              <div className="rounded-xl border border-[#262626] bg-black p-5">
                <label
                  htmlFor="bsti-selling-price"
                  className="block text-xs font-semibold text-white"
                >
                  Compare Against Shop Selling Price (BDT)
                </label>
                <p className="mt-0.5 text-xs text-[#737373]">
                  Enter the price demanded by the retailer to check for illegal overcharging under
                  CRPA 2009 Section 40.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <input
                    id="bsti-selling-price"
                    type="number"
                    min="1"
                    step="1"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    placeholder={`e.g., ${selectedProduct.registeredMrp + 35}`}
                    className="w-44 rounded-lg border border-[#333333] bg-[#0A0A0A] px-3.5 py-2.5 font-mono text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setSellingPrice(String(selectedProduct.registeredMrp + 37))}
                    className="rounded-lg border border-[#262626] px-3 py-2 text-xs text-[#A3A3A3] hover:border-white hover:text-white"
                  >
                    Test Overprice (+BDT 37)
                  </button>
                </div>

                {assessment && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`mt-4 rounded-xl border p-4 ${
                      assessment.isOverpriced
                        ? 'border-white bg-white text-black'
                        : 'border-[#262626] bg-[#0A0A0A] text-white'
                    }`}
                  >
                    {assessment.isOverpriced ? (
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <div>
                              <p className="text-xs font-bold uppercase tracking-wide">
                                Overpricing Alert · {assessment.severity}
                              </p>
                              <p className="mt-1 text-xs text-[#1F1F1F]">
                                Shop price BDT {priceNum} exceeds registered MRP BDT{' '}
                                {selectedProduct.registeredMrp} by{' '}
                                <strong className="font-mono">
                                  BDT {assessment.differenceBdt} (+{assessment.percentAboveMrp}%)
                                </strong>
                                .
                              </p>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onPrefillComplaint({
                              target: 'COMPLAINT',
                              productName: selectedProduct.name,
                              barcode: selectedProduct.barcode,
                              bstiLicense: selectedProduct.bstiLicense,
                              registeredMrp: selectedProduct.registeredMrp,
                              sellingPrice: priceNum,
                              description: `Merchant charged BDT ${priceNum} for ${selectedProduct.name} (BSTI ${selectedProduct.bstiLicense}), which is BDT ${assessment.differenceBdt} (${assessment.percentAboveMrp}%) above registered MRP of BDT ${selectedProduct.registeredMrp}.`,
                            })
                          }
                          className="inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2.5 text-xs font-semibold text-white transition-transform active:scale-95 hover:bg-[#1A1A1A]"
                        >
                          File Prefilled DNCRP Complaint
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5 text-xs">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-white" />
                        <span>
                          Price Compliant — BDT {priceNum} is at or below official BSTI MRP (BDT{' '}
                          {selectedProduct.registeredMrp}).
                        </span>
                      </div>
                    )}
                  </motion.div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Camera / Simulated Barcode Scanner Modal */}
      <ModalSheet
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="BSTI Barcode Scanner"
        subtitle="Align barcode inside frame or trigger instant simulated scan"
      >
        <div className="space-y-4">
          <div className="relative flex h-52 items-center justify-center overflow-hidden rounded-xl border border-[#262626] bg-black">
            {cameraStatus === 'active' ? (
              <video
                ref={videoRef}
                muted
                playsInline
                className="h-full w-full object-cover grayscale"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-[#737373]">
                <ScanBarcode className="h-10 w-10 text-white" />
                <span className="text-xs">Monochrome Optical Scanner Ready</span>
              </div>
            )}
            {/* Animated Monochrome Scan Laser Line */}
            <motion.div
              animate={{ y: [-65, 65, -65] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-x-10 h-[1.5px] bg-white shadow-[0_0_12px_#ffffff]"
            />
            <div className="pointer-events-none absolute inset-8 rounded-lg border border-white/40" />
          </div>

          <div>
            <p className="text-xs font-medium text-[#A3A3A3]">
              Simulate Optical Barcode Capture:
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {products.slice(0, 4).map((p) => (
                <button
                  key={p.barcode}
                  type="button"
                  onClick={() => handleSimulatedScan(p)}
                  className="rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-left transition-colors hover:border-white"
                >
                  <p className="truncate text-xs font-semibold text-white">{p.brand}</p>
                  <p className="truncate text-[11px] text-[#8A8A8A]">{p.name}</p>
                  <p className="mt-1 font-mono text-[11px] text-white tabular-nums">
                    {p.barcode} · MRP BDT {p.registeredMrp}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </ModalSheet>
    </div>
  );
}
